import { useLocation, type To } from 'react-router-dom'

/**
 * Settings opens as a panel over the page you are on (owner, 5 Dec 2026, HPD-194). Which screen is
 * open is kept in the address (?settings=accounts), so the browser back button, saved links and
 * "return to where I was" after signing in all work.
 */
export const SETTINGS_PARAM = 'settings'
export const SETTINGS_MENU = 'menu'

/** Screens, each with the screen it sits under (HPD-194, regrouped in HPD-196). */
export const SETTINGS_PARENT: Record<string, string | null> = {
  menu: null,
  profile: 'menu',
  voice: 'menu',
  hearing: 'voice',
  content: 'menu',
  drafting: 'content',
  comments: 'content',
  'auto-images': 'content',
  rhythm: 'menu',
  accounts: 'menu',
  notifications: 'menu',
  data: 'menu',
}

/** One question per screen (q-<question id>), under the card list it is on. */
export const QUESTION_PARENT: Record<string, string> = {
  craft: 'voice', intro: 'voice', writingSample: 'voice',
  goals: 'content', audience: 'content', tone: 'content', topics: 'content',
}
// No name question: the name comes from sign-up and is changed in Profile (owner, 12 Dec 2026, HPD-213).
export const VOICE_QUESTIONS = ['craft', 'intro', 'writingSample']
export const CONTENT_QUESTIONS = ['goals', 'audience', 'tone', 'topics']

/** Screens that moved in HPD-196, so earlier links still open the right place. */
const MOVED: Record<string, string> = { publishing: 'rhythm', approval: 'rhythm', platforms: 'accounts', about: 'voice' }

function known(id: string): string | null {
  if (id in SETTINGS_PARENT) return id
  if (MOVED[id]) return MOVED[id]
  if (id.startsWith('q-') && QUESTION_PARENT[id.slice(2)]) return id
  return null
}

/** The screen above this one, or null on the first screen. */
export function parentOf(id: string): string | null {
  return id.startsWith('q-') ? QUESTION_PARENT[id.slice(2)] ?? 'menu' : SETTINGS_PARENT[id] ?? null
}

/** The open screen, or null when Settings is closed. Unknown names open the first screen. */
export function openScreen(search: string): string | null {
  const params = new URLSearchParams(search)
  if (!params.has(SETTINGS_PARAM)) return null
  return known(params.get(SETTINGS_PARAM) ?? '') ?? SETTINGS_MENU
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
  return known(rest.replace(/^\/+|\/+$/g, '')) ?? SETTINGS_MENU
}
