// The page a signed-out person was trying to open, kept in this tab so signing in (password,
// 6-digit code or Google, which leaves the site and comes back) opens it again (HPD-186).
const KEY = 'hiba.return-to'
export const HOME = '/dashboard/home'

/** Only pages inside the app; never another site, the sign-in pages, or anything odd. */
export function safeReturnPath(path: unknown): string | null {
  if (typeof path !== 'string') return null
  if (!/^\/dashboard(\/|$|\?|#)/.test(path)) return null
  if (path.includes('//') || path.includes('\\')) return null
  return path
}

// Pressing Sign out sends the person to the sign-in page too, but that is a fresh start, not an
// interruption: the next sign-in opens Home. Kept in memory, as the redirect follows straight away.
let signedOutAt = 0

export function noteSignOut() {
  signedOutAt = Date.now()
  try { sessionStorage.removeItem(KEY) } catch { /* nothing to clear */ }
}

export function rememberReturnTo(path: string) {
  if (Date.now() - signedOutAt < 10_000) return
  const safe = safeReturnPath(path)
  if (!safe) return
  try { sessionStorage.setItem(KEY, safe) } catch { /* private window: Home is used instead */ }
}

/** Where to go after signing in. Read once: the next sign-in starts from Home again. */
export function takeReturnTo(): string {
  try {
    const saved = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return safeReturnPath(saved) ?? HOME
  } catch {
    return HOME
  }
}
