import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME, noteSignOut, rememberReturnTo, safeReturnPath, takeReturnTo } from './return-to'

// The test machine's Node may have no sessionStorage (it is a browser feature): use a small one in memory.
const memory = new Map<string, string>()
vi.stubGlobal('sessionStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, String(v)),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
})

describe('return to the page after signing in (HPD-186)', () => {
  beforeEach(() => sessionStorage.clear())

  it('opens the page the person was on', () => {
    rememberReturnTo('/dashboard/calendar?view=list')
    expect(takeReturnTo()).toBe('/dashboard/calendar?view=list')
  })

  it('is used once; the next sign-in opens Home', () => {
    rememberReturnTo('/dashboard/posts')
    takeReturnTo()
    expect(takeReturnTo()).toBe(HOME)
  })

  it('opens Home when nothing was remembered', () => {
    expect(takeReturnTo()).toBe(HOME)
  })

  it('never sends the person outside the app', () => {
    for (const bad of ['https://evil.example', '//evil.example', '/dashboard//evil.example', '/auth', '/dashboardx', '/\\evil', null, 42]) {
      expect(safeReturnPath(bad)).toBeNull()
    }
    rememberReturnTo('https://evil.example')
    expect(takeReturnTo()).toBe(HOME)
  })

  it('pressing Sign out is a fresh start: the next sign-in opens Home', () => {
    vi.useFakeTimers()
    try {
      rememberReturnTo('/dashboard/posts')
      noteSignOut()
      rememberReturnTo('/dashboard/calendar') // the redirect straight after signing out
      expect(takeReturnTo()).toBe(HOME)
      vi.advanceTimersByTime(60_000) // later, the login runs out on its own
      rememberReturnTo('/dashboard/calendar')
      expect(takeReturnTo()).toBe('/dashboard/calendar')
    } finally {
      vi.useRealTimers()
    }
  })

  it('accepts every page inside the dashboard', () => {
    for (const ok of ['/dashboard', '/dashboard/home', '/dashboard/posts/123', '/dashboard/settings#account']) {
      expect(safeReturnPath(ok)).toBe(ok)
    }
  })
})
