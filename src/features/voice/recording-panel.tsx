import { useEffect, useRef } from 'react'
import { Loader2, Pause, Play, Square, X } from 'lucide-react'
import { formatSeconds, type useSpeechInput } from '@/features/onboarding/use-speech-input'

type Speech = ReturnType<typeof useSpeechInput>

const btn =
  'inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50'

/** Bars that move with the pitch and loudness of the voice, drawn from the microphone many times a second. */
export function Waveform({ analyser, paused }: { analyser: AnalyserNode | null; paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    if (!el) return
    const ctx = el.getContext('2d')
    if (!ctx) return
    const color = getComputedStyle(el).color
    const bars = 40
    const data = analyser ? new Uint8Array(analyser.frequencyBinCount) : null
    let frame = 0
    const draw = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      const ratio = window.devicePixelRatio || 1
      if (el.width !== width * ratio) { el.width = width * ratio; el.height = height * ratio }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      ctx.fillStyle = color
      if (analyser && data && !paused) analyser.getByteFrequencyData(data)
      const gap = 3
      const w = Math.max(2, (width - gap * (bars - 1)) / bars)
      for (let i = 0; i < bars; i++) {
        // Low voice frequencies in the middle, higher ones towards both edges, so the shape stays balanced.
        const fromCentre = Math.abs(i - (bars - 1) / 2) / (bars / 2)
        const v = data && !paused ? data[Math.floor(fromCentre * data.length * 0.6)] / 255 : 0
        const h = Math.max(3, v * height)
        ctx.globalAlpha = paused ? 0.35 : 0.55 + v * 0.45
        ctx.fillRect(i * (w + gap), (height - h) / 2, w, h)
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [analyser, paused])
  return <canvas ref={canvas} aria-hidden="true" className="h-12 w-full text-[var(--color-primary-dark)]" />
}

/**
 * While recording: time, waveform, the words so far (where the browser can show them), and
 * Pause / Resume / Stop. While the recording is being written down: a short status line.
 */
export function RecordingPanel({ speech, slow = false }: { speech: Speech; slow?: boolean }) {
  if (speech.transcribing) {
    return (
      <div role="status" className="flex items-center gap-2 px-3 py-3 text-sm text-[var(--color-text-secondary)]">
        <Loader2 size={16} className="shrink-0 animate-spin" aria-hidden="true" />
        {slow ? 'Still working. Your connection seems slow, please keep this page open.' : 'Writing down what you said...'}
      </div>
    )
  }
  if (!speech.listening) return null
  return (
    <div className="flex flex-col gap-2 px-3 py-3">
      <p className="flex items-center gap-2 text-sm font-medium text-[var(--color-text-primary)]" aria-live="polite">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${speech.paused ? 'bg-[var(--color-text-secondary)]' : 'animate-pulse bg-[var(--color-error)]'}`} aria-hidden="true" />
        {speech.paused ? 'Paused' : 'Recording'} {formatSeconds(speech.seconds)}
      </p>
      {/* Owner, 10 Dec 2026: an X at the left edge of the wave throws the recording away (pressed by mistake). */}
      <div className="flex items-center gap-2">
        <button type="button" onClick={speech.cancel} aria-label="Cancel recording"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-light-green)]">
          <X size={18} aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1"><Waveform analyser={speech.analyser} paused={speech.paused} /></div>
      </div>
      {speech.live && (
        <p className="max-h-40 overflow-auto whitespace-pre-wrap text-sm italic text-[var(--color-text-secondary)]" aria-live="polite">
          {speech.live}
        </p>
      )}
      <div className="flex flex-wrap justify-center gap-2">
        {speech.canPause && (speech.paused ? (
          <button type="button" onClick={speech.resume}
            className={`${btn} border border-[var(--color-primary)] text-[var(--color-primary-dark)]`}>
            <Play size={16} aria-hidden="true" /> Resume
          </button>
        ) : (
          <button type="button" onClick={speech.pause}
            className={`${btn} border border-[var(--color-primary)] text-[var(--color-primary-dark)]`}>
            <Pause size={16} aria-hidden="true" /> Pause
          </button>
        ))}
        <button type="button" onClick={speech.stop} className={`${btn} bg-[var(--color-error)] text-white`}>
          <Square size={14} fill="currentColor" aria-hidden="true" /> Stop
        </button>
      </div>
    </div>
  )
}
