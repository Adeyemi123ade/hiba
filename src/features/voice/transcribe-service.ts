import { FunctionsFetchError, FunctionsHttpError, FunctionsRelayError } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabase'
import { whenAvailable } from '@/features/content/api/content-service'

export type TranscribeErrorCode =
  | 'offline' | 'network' | 'session_expired' | 'too_large' | 'rate_limited' | 'not_configured' | 'failed' | 'empty' | 'busy' | 'daily_limit'

export class TranscribeError extends Error {
  readonly code: TranscribeErrorCode
  constructor(code: TranscribeErrorCode) {
    super(code)
    this.code = code
  }
}

/** When the next voice recording is allowed (from the last daily-limit answer). */
let voiceNextAt: string | null = null

/**
 * Plain messages (HPD-197). Where they say the recording is kept, it is: in memory while the page is
 * open, and on this device where the screen saves it. "Retry transcription" sends the same recording.
 */
export const TRANSCRIBE_ERROR_TEXT: Record<TranscribeErrorCode, string> = {
  offline: 'You are offline. Your recording is kept. Reconnect, then tap "Retry transcription".',
  network: 'We could not reach Hiba. Your recording is kept. Check your internet connection, then tap "Retry transcription".',
  session_expired: 'Your session expired. Sign in again, then record once more.',
  too_large: 'That recording is too long. Please keep it under 5 minutes.',
  rate_limited: 'You have used voice a lot this hour. Please wait a little, or type your idea.',
  not_configured: 'Voice is not available right now. Please type your idea for now.',
  failed: 'We could not transcribe your recording. Please try again. Your recording is kept.',
  busy: 'Hiba is very busy right now. Your recording is kept. Tap "Retry transcription" in a minute.',
  get daily_limit() {
    return `You have used all of today's voice recordings. You can record again ${whenAvailable(voiceNextAt)}.`
  },
  empty: 'I could not hear any words in that recording. Please try again a little closer to the microphone.',
}

/** Problems worth one quiet second try: the connection dropped, or the server was briefly unwell. */
const TEMPORARY: TranscribeErrorCode[] = ['network', 'busy', 'failed']

/**
 * Sends one recording to the server, which asks OpenAI for the text. A temporary problem is tried
 * once more after a short wait (never more, so nothing is sent over and over).
 */
export async function transcribeAudio(audio: Blob, seconds?: number, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<string> {
  try {
    return await transcribeOnce(audio, seconds)
  } catch (e) {
    if (!(e instanceof TranscribeError) || !TEMPORARY.includes(e.code)) throw e
    await wait(1500)
    return transcribeOnce(audio, seconds)
  }
}

async function transcribeOnce(audio: Blob, seconds?: number): Promise<string> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) throw new TranscribeError('offline')
  const form = new FormData()
  form.append('audio', audio, 'recording')
  // The recording's length, so the cost of each recording can be recorded.
  if (seconds && seconds > 0) form.append('seconds', String(Math.round(seconds)))
  const { data, error } = await supabase.functions.invoke<{ text: string }>('transcribe', { body: form })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const res = error.context as Response
      let code = ''
      try {
        const payload = (await res.json()) as { error?: string; nextAt?: string }
        code = payload.error ?? ''
        if (code === 'daily_limit') voiceNextAt = payload.nextAt ?? null
      } catch {
        // Not JSON; use the status below.
      }
      if (res.status === 401 || code === 'unauthorized') throw new TranscribeError('session_expired')
      if (res.status === 413 || code === 'too_large') throw new TranscribeError('too_large')
      if (code === 'daily_limit') throw new TranscribeError('daily_limit')
      if (code === 'rate_limited') throw new TranscribeError('rate_limited')
      if (code === 'busy') throw new TranscribeError('busy')
      if (code === 'not_configured') throw new TranscribeError('not_configured')
      throw new TranscribeError('failed')
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) throw new TranscribeError('offline')
    // The request never got an answer (connection dropped, or the browser refused to send it).
    if (error instanceof FunctionsFetchError || error instanceof FunctionsRelayError) throw new TranscribeError('network')
    throw new TranscribeError('failed')
  }
  const text = data?.text?.trim() ?? ''
  if (!text) throw new TranscribeError('empty')
  return text
}
