// A one-time line for the sign-in page, kept in this tab until the page shows it.
const KEY = 'hiba.sign-in-notice'

export function leaveSignInNotice(text: string) {
  try { sessionStorage.setItem(KEY, text) } catch { /* private window: the route state still carries it */ }
}

export function takeSignInNotice(): string | null {
  try {
    const text = sessionStorage.getItem(KEY)
    if (text) sessionStorage.removeItem(KEY)
    return text
  } catch {
    return null
  }
}
