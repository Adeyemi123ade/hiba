import { useEffect } from 'react'

/** Where the landing buttons go. Sign in opens the sign-in form of the existing auth page. */
export const LINKS = { start: '/auth', signIn: '/auth?mode=login', how: '/how-it-works', terms: '/terms', privacy: '/privacy' }

/** Keeps the page behind still while a panel is open. */
export function useLockScroll(locked: boolean) {
  useEffect(() => {
    if (!locked) return
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    return () => { root.style.overflow = before }
  }, [locked])
}
