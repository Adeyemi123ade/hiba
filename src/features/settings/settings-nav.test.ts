import { describe, expect, it } from 'vitest'
import { SETTINGS_PARENT, openScreen, screenForOldAddress, withSettings } from './settings-nav'

describe('Settings panel address (HPD-194)', () => {
  it('reads the open screen, and falls back to the first screen for unknown names', () => {
    expect(openScreen('')).toBeNull()
    expect(openScreen('?status=review')).toBeNull()
    expect(openScreen('?settings=accounts')).toBe('accounts')
    expect(openScreen('?settings=')).toBe('menu')
    expect(openScreen('?settings=nonsense')).toBe('menu')
  })

  it('keeps the page filters when opening or closing Settings', () => {
    expect(withSettings('?status=review&from=home', 'voice')).toBe('?status=review&from=home&settings=voice')
    expect(withSettings('?status=review&settings=voice', null)).toBe('?status=review')
    expect(withSettings('?settings=voice', null)).toBe('')
  })

  it('opens the right screen for old /dashboard/settings links', () => {
    expect(screenForOldAddress('', '#settings-accounts')).toBe('accounts')
    expect(screenForOldAddress('', '#settings-delete')).toBe('data')
    expect(screenForOldAddress('', '')).toBe('menu')
    expect(screenForOldAddress('notifications/', '')).toBe('notifications')
    expect(screenForOldAddress('whatever', '#account')).toBe('menu')
  })

  it('every screen leads back to the first one', () => {
    for (const id of Object.keys(SETTINGS_PARENT)) {
      let at: string | null = id
      for (let i = 0; at && i < 5; i++) at = SETTINGS_PARENT[at]
      expect(at).toBeNull()
    }
  })
})
