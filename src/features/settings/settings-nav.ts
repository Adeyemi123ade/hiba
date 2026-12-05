import { useLocation, type To } from 'react-router-dom'

/**
 * Settings opens as a panel over the page you are on (owner, 5 Dec 2026, HPD-194). Which screen is
 * open is kept in the address (?settings=accounts), so the browser back button, saved links and
 * "return to where I was" after signing in all work.
 */
export const SETTINGS_PARAM = 'settings'
export const SETTINGS_MENU = 'menu'

/** Screens, each with the screen it sits under. */
export const SETTINGS_PARENT: Record<string, string | null> = {
  menu: null,
  profile: 'menu',
  voice: 'menu',
  about: 'voice',
  hearing: 'voice',
  content: 'voice',
  publishing: 'menu',
  platforms: 'publishing',
  rhythm: 'publishing',
  approval: 'publishing',
  comments: 'publishing',
  accounts: 'menu',
  notifications: 'menu',
  data: 'menu',
}

/** The open screen, or null when Settings is closed. Unknown names open the first screen. */
export function openScreen(search: string): string | null {
  const params = new URLSearchParams(search)
  if (!params.has(SETTINGS_PARAM)) return null
  const id = params.get(SETTINGS_PARAM) ?? ''
  return id in SETTINGS_PARENT ? id : SETTINGS_MENU
}

/** The same page's query, with Settings on `screen` (or closed when null). Other filters are kept. */
export function withSettings(search: string, screen: string | null): string {
  const params = new URLSearchParams(search)
  if (screen === null) params.delete(SETTINGS_PARAM)
  else params.set(SETTINGS_PARAM, screen)
  const s = params.toString()
  return s ? `?${s}` : ''
}

/** How many Settings steps were added to the browser history since the panel opened. */
export interface SettingsHistory { settingsDepth?: number; settingsFrom?: string }

/** A link that opens Settings on `screen` over the current page, for example from Capture. */
export function useSettingsLink(screen: string = SETTINGS_MENU): { to: To; state: SettingsHistory } {
  const location = useLocation()
  return { to: { pathname: location.pathname, search: withSettings(location.search, screen) }, state: { settingsDepth: 1 } }
}

/** Old addresses (/dashboard/settings and its #sections) open the matching screen instead. */
const OLD_SECTIONS: Record<string, string> = {
  'settings-profile': 'profile',
  'settings-accounts': 'accounts',
  'settings-notifications': 'notifications',
  'settings-download': 'data',
  'settings-delete': 'data',
}

export function screenForOldAddress(rest: string, hash: string): string {
  const fromHash = OLD_SECTIONS[hash.replace(/^#/, '')]
  if (fromHash) return fromHash
  const id = rest.replace(/^\/+|\/+$/g, '')
  return id in SETTINGS_PARENT ? id : SETTINGS_MENU
}
