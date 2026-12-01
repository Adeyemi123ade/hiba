import { supabase, isSupabaseConfigured } from '@/lib/supabase'

/**
 * Records a browser error for the admin page (HPD-183). Silent: the person never sees it.
 * Only the area, a short message and the page path (no query string) are sent: never post text,
 * tokens or form contents. The same message is sent at most once per page load, and the database
 * also caps it at 30 an hour per person.
 */
const sent = new Set<string>()
const MAX_PER_LOAD = 10

export function reportError(area: string, error: unknown): void {
  if (!isSupabaseConfigured || import.meta.env.MODE === 'test') return
  const message = describe(error)
  const key = `${area}|${message}`
  if (sent.has(key) || sent.size >= MAX_PER_LOAD) return
  sent.add(key)
  void supabase
    .rpc('report_app_error', {
      p_source: 'browser',
      p_area: area.slice(0, 80),
      p_message: message,
      p_path: typeof window === 'undefined' ? null : window.location.pathname,
    })
    .then(({ error: rpcError }) => {
      // Before migration 0026 the function does not exist yet; nothing else to do.
      if (rpcError && import.meta.env.DEV) console.warn('Error report not saved', rpcError.message)
    })
}

export function describe(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : typeof error === 'string' ? error : 'Unknown error'
  // Strip anything that looks like an email address or a long token before it leaves the browser.
  return raw
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]')
    .replace(/[A-Za-z0-9_-]{32,}/g, '[token]')
    .slice(0, 500)
}

/** Catches errors nothing else handled. Installed once, in main.tsx. */
export function installErrorReporting(): void {
  window.addEventListener('error', (event) => {
    // A script from another site gives no detail ("Script error."): nothing useful to record.
    if (!event.error && /^Script error\.?$/.test(event.message)) return
    reportError('page', event.error ?? event.message)
  })
  window.addEventListener('unhandledrejection', (event) => reportError('promise', event.reason))
}
