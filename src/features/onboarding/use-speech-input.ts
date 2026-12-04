import { useCallback, useEffect, useRef, useState } from 'react'
import { TRANSCRIBE_ERROR_TEXT, TranscribeError, transcribeAudio } from '@/features/voice/transcribe-service'

/** Longest recording, so the file stays well under the server's 10 MB limit. */
export const MAX_SECONDS = 5 * 60
const MIN_MS = 1000

/** Recording formats in order of preference. Safari records mp4; Chrome, Edge and Firefox record webm. */
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

function pickMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return undefined
  return MIME_TYPES.find((t) => MediaRecorder.isTypeSupported(t))
}

const MIC_ERRORS: Record<string, string> = {
  NotAllowedError: 'Microphone is blocked. Click the lock icon in the address bar and allow the microphone.',
  SecurityError: 'Microphone is blocked. Click the lock icon in the address bar and allow the microphone.',
  NotFoundError: 'No microphone was found on this device.',
  NotReadableError: 'Your microphone is being used by another app. Close it, then try again.',
}

export const formatSeconds = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

// The browser's own speech recognition, used only for a live preview of the words while recording
// (owner, 5 Dec 2026, HPD-187). The text that is kept always comes from Hiba's transcription afterwards.
interface LiveRecognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}
type RecognitionCtor = new () => LiveRecognition

/**
 * The live preview runs on computers only. On phones the browser's recognition and the recorder fight
 * over the one microphone, and the recording can come out silent, so phones show the waveform only.
 */
export function livePreviewCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
  if (!ctor) return null
  const nav = navigator as Navigator & { userAgentData?: { mobile?: boolean } }
  const phone = nav.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent)
  return phone ? null : ctor
}

/**
 * Voice input. Records the person's voice, then sends it to OpenAI's transcription service
 * (through Hiba's server) for far better accuracy than the browser's own voice typing.
 * `onText` receives the finished text. The last recording is kept, so a failed attempt can be retried.
 */
export function useSpeechInput(onText: (text: string) => void) {
  const supported =
    typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
  const [listening, setListening] = useState(false)
  const [paused, setPaused] = useState(false)
  const [transcribing, setTranscribing] = useState(false)
  const [seconds, setSeconds] = useState(0)
  // True when the last recording stopped itself at the 5 minute limit.
  const [reachedLimit, setReachedLimit] = useState(false)
  // What the browser heard so far, shown while recording (computers only, see livePreviewCtor).
  const [live, setLive] = useState('')
  // For the waveform: the microphone's sound, read by the screen many times a second.
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null)
  const audioCtx = useRef<AudioContext | null>(null)
  const recognition = useRef<LiveRecognition | null>(null)
  const heardFinal = useRef('')
  // Recorded time so far, without the paused parts.
  const elapsedMs = useRef(0)
  const [error, setError] = useState<string | null>(null)
  const [canRetry, setCanRetry] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const chunks = useRef<Blob[]>([])
  const lastAudio = useRef<Blob | null>(null)
  const startedAt = useRef(0)
  // Length of the last recording in seconds, sent with it (also on "Try again").
  const lastLength = useRef(0)
  const discard = useRef(false)
  const tick = useRef<ReturnType<typeof setInterval> | null>(null)
  const cbRef = useRef(onText)
  useEffect(() => {
    cbRef.current = onText
  }, [onText])

  const stopPreview = useCallback(() => {
    const r = recognition.current
    recognition.current = null
    if (r) { r.onend = null; try { r.abort() } catch { /* already stopped */ } }
  }, [])

  const startPreview = useCallback(() => {
    const Ctor = livePreviewCtor()
    if (!Ctor || recognition.current) return
    try {
      const r = new Ctor()
      r.continuous = true
      r.interimResults = true
      r.lang = navigator.language || 'en-US'
      r.onresult = (e) => {
        let interimText = ''
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const piece = e.results[i][0]?.transcript ?? ''
          if (e.results[i].isFinal) heardFinal.current = `${heardFinal.current} ${piece}`.trim()
          else interimText += piece
        }
        setLive(`${heardFinal.current} ${interimText}`.trim())
      }
      // The preview is a nicety: if it fails, recording carries on without it.
      r.onerror = () => {}
      // Browsers end recognition after a silence; start it again while still recording.
      r.onend = () => {
        if (recognition.current !== r) return
        try { r.start() } catch { recognition.current = null }
      }
      recognition.current = r
      r.start()
    } catch {
      recognition.current = null
    }
  }, [])

  const releaseMic = useCallback(() => {
    if (tick.current) clearInterval(tick.current)
    tick.current = null
    stopPreview()
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    void audioCtx.current?.close().catch(() => {})
    audioCtx.current = null
    setAnalyser(null)
    setPaused(false)
  }, [stopPreview])

  // Leaving the page while recording: stop and throw the recording away, and free the microphone.
  useEffect(() => () => {
    discard.current = true
    if (recorder.current?.state === 'recording') recorder.current.stop()
    releaseMic()
  }, [releaseMic])

  const send = useCallback(async (audio: Blob) => {
    setTranscribing(true)
    setError(null)
    setCanRetry(false)
    try {
      const text = await transcribeAudio(audio, lastLength.current)
      lastAudio.current = null
      setLive('')
      cbRef.current(text)
    } catch (e) {
      const code = e instanceof TranscribeError ? e.code : 'failed'
      setError(TRANSCRIBE_ERROR_TEXT[code])
      setCanRetry(code === 'offline' || code === 'failed' || code === 'busy')
    } finally {
      setTranscribing(false)
    }
  }, [])

  /** Finish recording and turn it into text. */
  const stop = useCallback(() => {
    const state = recorder.current?.state
    if (state === 'recording' || state === 'paused') recorder.current!.stop()
  }, [])

  /** Pause the recording; nothing is lost and the time stops. */
  const pause = useCallback(() => {
    const rec = recorder.current
    if (rec?.state !== 'recording' || typeof rec.pause !== 'function') return
    rec.pause()
    elapsedMs.current += Date.now() - startedAt.current
    startedAt.current = 0
    stopPreview()
    setPaused(true)
  }, [stopPreview])

  /** Carry on recording after a pause, into the same recording. */
  const resume = useCallback(() => {
    const rec = recorder.current
    if (rec?.state !== 'paused') return
    startedAt.current = Date.now()
    rec.resume()
    startPreview()
    setPaused(false)
  }, [startPreview])

  /** Stop and throw the recording away (for example "Capture another idea"). */
  const cancel = useCallback(() => {
    discard.current = true
    if (recorder.current?.state === 'recording' || recorder.current?.state === 'paused') recorder.current.stop()
    lastAudio.current = null
    setCanRetry(false)
    setError(null)
    setLive('')
  }, [])

  const start = useCallback(async () => {
    setError(null)
    setCanRetry(false)
    let media: MediaStream
    try {
      media = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ''
      setError(MIC_ERRORS[name] ?? 'The microphone could not start. Please try again, or type instead.')
      return
    }
    const mimeType = pickMimeType()
    let rec: MediaRecorder
    try {
      rec = new MediaRecorder(media, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64_000 })
    } catch {
      media.getTracks().forEach((t) => t.stop())
      setError('Recording is not supported in this browser. Please type instead.')
      return
    }
    stream.current = media
    chunks.current = []
    discard.current = false
    rec.ondataavailable = (ev) => { if (ev.data.size > 0) chunks.current.push(ev.data) }
    // Pausing adds the time so far to elapsedMs and sets startedAt to 0 until Resume.
    const recordedMs = () => elapsedMs.current + (startedAt.current ? Date.now() - startedAt.current : 0)
    rec.onstop = () => {
      const length = elapsedMs.current + (startedAt.current ? Date.now() - startedAt.current : 0)
      releaseMic()
      setListening(false)
      if (discard.current) { setLive(''); return }
      const audio = new Blob(chunks.current, { type: rec.mimeType || mimeType || 'audio/webm' })
      if (length < MIN_MS || audio.size === 0) {
        setLive('')
        setError('That was too short. Tap the mic, say your idea, then tap stop.')
        return
      }
      lastAudio.current = audio
      lastLength.current = length / 1000
      void send(audio)
    }
    recorder.current = rec
    elapsedMs.current = 0
    heardFinal.current = ''
    setLive('')
    setReachedLimit(false)
    startedAt.current = Date.now()
    setSeconds(0)
    rec.start(1000)
    setListening(true)
    // The waveform reads the same microphone. Without Web Audio the recording still works, just without it.
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Ctx) {
        const ctx = new Ctx()
        const node = ctx.createAnalyser()
        node.fftSize = 256
        node.smoothingTimeConstant = 0.6
        ctx.createMediaStreamSource(media).connect(node)
        audioCtx.current = ctx
        setAnalyser(node)
      }
    } catch { /* no waveform */ }
    startPreview()
    tick.current = setInterval(() => {
      const s = Math.floor(recordedMs() / 1000)
      setSeconds(s)
      if (s >= MAX_SECONDS && rec.state !== 'inactive') {
        setReachedLimit(true)
        rec.stop()
      }
    }, 250)
  }, [releaseMic, send, startPreview])

  const toggle = useCallback(() => {
    if (transcribing) return
    if (listening) stop()
    else void start()
  }, [listening, transcribing, start, stop])

  const canPause = typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.prototype?.pause === 'function'

  /** Sends the last recording again after a failure. */
  const retry = useCallback(() => {
    if (lastAudio.current && !transcribing) void send(lastAudio.current)
  }, [send, transcribing])

  const interim = listening
    ? `Recording ${formatSeconds(seconds)} of ${formatSeconds(MAX_SECONDS)}. Tap stop when you are done.`
    : transcribing ? 'Turning your voice into text...' : ''

  return {
    supported, listening, paused, transcribing, seconds, interim, error, canRetry, reachedLimit, live, analyser, canPause,
    toggle, start, stop, pause, resume, cancel, retry,
  }
}
