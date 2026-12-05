import { useEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowLeft, AudioLines, Bell, CalendarClock, ClipboardCheck, Database, FingerprintPattern, IdCard, Lightbulb,
  Link2, MessagesSquare, Send, Settings, Share2, UserRound, X, type LucideIcon,
} from 'lucide-react'
import { Card } from '@/components/ui/card'
import { CardIcon, CardRow } from '@/components/ui/card-row'
import { Modal } from '@/components/ui/modal'
import { PlatformLogo } from '@/components/ui/platform-logo'
import { LinkedInConnectionCard } from '@/features/linkedin/linkedin-components'
import { FollowUpSettings, ProfileSettings } from '@/features/settings/profile-settings'
import { NameSettings } from '@/features/settings/name-settings'
import { VoiceSettings } from '@/features/settings/voice-settings'
import { PlatformSettings } from '@/features/settings/platform-settings'
import { DeleteAccount } from '@/features/settings/delete-account'
import { SignOutSettings } from '@/features/settings/sign-out-settings'
import { DownloadData } from '@/features/settings/download-data'
import { NotificationSettings } from '@/features/settings/notification-settings'
import { SETTINGS_PARENT, openScreen, withSettings, type SettingsHistory } from '@/features/settings/settings-nav'

interface Row { to: string; icon: LucideIcon; title: string; line: string }
interface Screen { title: string; intro?: string; rows?: Row[]; body?: () => ReactNode }

/**
 * What Settings holds (owner, 5 Dec 2026, HPD-194). The first screen only shows where you can go;
 * each card opens one topic. Short titles, one grey line each, and Hiba speaks as "I".
 */
const SCREENS: Record<string, Screen> = {
  menu: {
    title: 'Settings',
    rows: [
      { to: 'profile', icon: UserRound, title: 'Profile', line: 'Your name and sign out' },
      { to: 'voice', icon: AudioLines, title: 'Your voice', line: 'How I sound when I write for you' },
      { to: 'publishing', icon: Send, title: 'Publishing', line: 'Where, how often and who approves' },
      { to: 'accounts', icon: Link2, title: 'Accounts', line: 'LinkedIn, X and Substack' },
      { to: 'notifications', icon: Bell, title: 'Notifications', line: 'What I tell you about' },
      { to: 'data', icon: Database, title: 'Your data', line: 'Download it or delete your account' },
    ],
  },
  profile: {
    title: 'Profile',
    body: () => <><NameSettings /><SignOutSettings /></>,
  },
  voice: {
    title: 'Your voice',
    intro: 'Everything I use to write like you.',
    rows: [
      { to: 'about', icon: IdCard, title: 'About you', line: 'Your name, work and writing sample' },
      { to: 'hearing', icon: FingerprintPattern, title: 'How I hear you', line: 'My read of your tone and themes' },
      { to: 'content', icon: Lightbulb, title: 'What you write about', line: 'Goals, audience, tone and topics' },
    ],
  },
  about: {
    title: 'About you',
    intro: 'Who you are. I use this in every draft.',
    body: () => <ProfileSettings label="About you" ids={['preferredName', 'craft', 'intro', 'writingSample']} />,
  },
  hearing: { title: 'How I hear you', body: () => <VoiceSettings /> },
  content: {
    title: 'What you write about',
    intro: 'What you write about, why, and for whom.',
    body: () => <ProfileSettings label="What you write about" ids={['goals', 'audience', 'tone', 'topics']} />,
  },
  publishing: {
    title: 'Publishing',
    intro: 'Where you post, how often, and how much I do for you.',
    rows: [
      { to: 'platforms', icon: Share2, title: 'Platforms', line: 'Where you publish and what I draft for' },
      { to: 'rhythm', icon: CalendarClock, title: 'Posting rhythm', line: 'How often you want to post' },
      { to: 'approval', icon: ClipboardCheck, title: 'Approval', line: 'Who decides and how I help' },
      { to: 'comments', icon: MessagesSquare, title: 'Follow-up comments', line: 'Extra comments under each post' },
    ],
  },
  platforms: {
    title: 'Platforms',
    body: () => <><ProfileSettings label="Where you publish" ids={['platforms']} /><PlatformSettings /></>,
  },
  rhythm: { title: 'Posting rhythm', body: () => <ProfileSettings label="Posting rhythm" ids={['frequency']} /> },
  approval: { title: 'Approval', body: () => <ProfileSettings label="Approval" ids={['approval', 'workingPrefs']} /> },
  comments: { title: 'Follow-up comments', body: () => <FollowUpSettings /> },
  accounts: {
    title: 'Accounts',
    intro: 'Connect your accounts so I can publish for you when you say so.',
    body: () => (
      <>
        <LinkedInConnectionCard />
        <Card>
          <h3 className="flex items-center gap-2 text-lg font-semibold text-[var(--color-text-primary)]">
            <PlatformLogo platform="x" size={20} />
            <PlatformLogo platform="substack" size={20} />
            X and Substack
          </h3>
          <p className="text-sm text-[var(--color-text-secondary)]">
            No connection needed. Tick them under Publishing, Platforms, and Hiba writes those drafts too. You use Copy to post them yourself.
          </p>
        </Card>
      </>
    ),
  },
  notifications: { title: 'Notifications', body: () => <NotificationSettings /> },
  data: { title: 'Your data', body: () => <><DownloadData /><DeleteAccount /></> },
}

/** Settings, shown over the page you are on whenever the address has ?settings= (HPD-194). */
export function SettingsPanel() {
  const location = useLocation()
  const id = openScreen(location.search)
  return id ? <OpenPanel id={id} /> : null
}

function OpenPanel({ id }: { id: string }) {
  const location = useLocation()
  const navigate = useNavigate()
  const history = (location.state ?? {}) as SettingsHistory
  const depth = history.settingsDepth ?? 0
  const screen = SCREENS[id]
  const parent = SETTINGS_PARENT[id]
  const scroller = useRef<HTMLDivElement>(null)

  // A new screen starts at the top.
  useEffect(() => { scroller.current?.scrollTo?.({ top: 0 }) }, [id])

  // The page behind does not scroll while Settings is open.
  useEffect(() => {
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    return () => { root.style.overflow = before }
  }, [])

  const href = (screenId: string | null) => ({ pathname: location.pathname, search: withSettings(location.search, screenId) })

  function back() {
    if (!parent) return
    // Came here from the screen above: step back in the browser history, like the back button.
    if (history.settingsFrom === parent && depth > 0) navigate(-1)
    else navigate(href(parent), { replace: true, state: { settingsDepth: depth } satisfies SettingsHistory })
  }

  function close() {
    // Opened from a page: go back to it, so the browser back button does not reopen Settings.
    if (depth > 0) navigate(-depth)
    else navigate(href(null), { replace: true })
  }

  return (
    <Modal labelledBy="settings-panel-title" onClose={close} closeOnBackdrop placement="side"
      className="flex h-full w-full flex-col bg-[var(--color-bg-cream)] shadow-2xl sm:max-w-[460px] motion-safe:animate-[hiba-panel-in_220ms_ease-out]">
      <header className="flex items-center gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-4">
        {parent ? (
          <button type="button" onClick={back} aria-label="Back"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--color-text-primary)] hover:bg-[var(--color-bg-light-green)]">
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
        ) : (
          <CardIcon icon={Settings} />
        )}
        {/* Focus starts on the title, so screen readers hear where they are and no button looks pressed. */}
        <h2 id="settings-panel-title" tabIndex={-1} autoFocus
          className="min-w-0 flex-1 truncate text-xl font-bold text-[var(--color-ink)] outline-none">{screen.title}</h2>
        <button type="button" onClick={close} aria-label="Close settings"
          className="flex h-10 w-10 items-center justify-center rounded-full text-[var(--color-text-primary)] hover:bg-[var(--color-bg-light-green)]">
          <X size={22} aria-hidden="true" />
        </button>
      </header>

      <div ref={scroller} className="flex-1 overflow-y-auto px-4 py-5">
        {screen.intro && <p className="mb-4 text-[15px] leading-relaxed text-[var(--color-text-secondary)]">{screen.intro}</p>}
        {screen.rows && (
          <ul className="flex flex-col gap-3">
            {screen.rows.map((row) => (
              <li key={row.to}>
                <CardRow icon={row.icon} title={row.title} line={row.line} to={href(row.to)}
                  state={{ settingsDepth: depth + 1, settingsFrom: id } satisfies SettingsHistory} />
              </li>
            ))}
          </ul>
        )}
        {screen.body?.()}
      </div>
    </Modal>
  )
}
