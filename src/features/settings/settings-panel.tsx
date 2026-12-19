import { Suspense, lazy, useEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigate, type To } from 'react-router-dom'
import {
  ArrowLeft, AudioLines, Bell, CalendarClock, Database, FingerprintPattern, ImageIcon, Lightbulb, Link2, MessagesSquare,
  Settings, Sparkles, UserRound, X, type LucideIcon,
} from 'lucide-react'
import { CardIcon, CardRow } from '@/components/ui/card-row'
import { Modal } from '@/components/ui/modal'
import { PlatformLogo, type LogoName } from '@/components/ui/platform-logo'
import { LinkedInConnectionCard } from '@/features/linkedin/linkedin-components'
import {
  DraftingSettings, FollowUpSettings, PostingRhythmSettings, QuestionEditor, QuestionRows, questionIntro, questionTitle,
} from '@/features/settings/settings-forms'
import { EmailSettings } from '@/features/settings/email-settings'
import { HibaAccountSummary } from '@/features/settings/hiba-account-summary'
import { NameSettings } from '@/features/settings/name-settings'
import { VoiceSettings } from '@/features/settings/voice-settings'
import { DeleteAccount } from '@/features/settings/delete-account'
import { SignOutSettings } from '@/features/settings/sign-out-settings'
import { DownloadData } from '@/features/settings/download-data'
import { NotificationSettings } from '@/features/settings/notification-settings'
import {
  CONTENT_QUESTIONS, VOICE_QUESTIONS, openScreen, parentOf, withSettings, type SettingsHistory,
} from '@/features/settings/settings-nav'

interface Row { to: string; icon: LucideIcon; title: string; line: string }
type Link = (screen: string) => { to: To; state: unknown }
interface Screen { title: string; intro?: string; rows?: Row[]; body?: (link: Link, back: () => void) => ReactNode }

// HPD-223: loaded only when opened. It uses the image library, which the layout must not load up
// front (doing so made the Images page fail to start).
const AutoImageSettings = lazy(() => import('@/features/settings/auto-image-settings').then((m) => ({ default: m.AutoImageSettings })))

/** Platforms coming later (owner, 5 Dec 2026, HPD-196): shown greyed out, never selectable. */
const COMING_SOON: { logo: LogoName; name: string }[] = [{ logo: 'x', name: 'X' }, { logo: 'facebook', name: 'Facebook' }]

/**
 * What Settings holds (owner, 5 Dec 2026, HPD-194 and HPD-196). The first screen only shows where
 * you can go; each card opens one topic. Short titles, one grey line each, and Hiba speaks as "I".
 */
const SCREENS: Record<string, Screen> = {
  menu: {
    title: 'Settings',
    rows: [
      { to: 'profile', icon: UserRound, title: 'Profile', line: 'Your name, email and sign out' },
      { to: 'voice', icon: AudioLines, title: 'Your voice', line: 'How I sound when I write for you' },
      { to: 'content', icon: Lightbulb, title: 'Content and drafting', line: 'Goals, audience, tone, topics and comments' },
      { to: 'rhythm', icon: CalendarClock, title: 'Posting rhythm', line: 'How often, which days and when' },
      { to: 'accounts', icon: Link2, title: 'Accounts', line: 'Your LinkedIn connection' },
      { to: 'notifications', icon: Bell, title: 'Notifications', line: 'What I tell you about' },
      { to: 'data', icon: Database, title: 'Your data', line: 'Download it or delete your account' },
    ],
  },
  profile: {
    title: 'Profile',
    // A full-height column, so Sign out can sit low on the screen (HPD-217).
    body: () => <div className="flex min-h-full flex-col"><div className="flex flex-col gap-3"><NameSettings /><EmailSettings /></div><SignOutSettings /></div>,
  },
  voice: {
    title: 'Your voice',
    intro: 'Everything I use to write like you.',
    body: (link) => {
      const hearing = link('hearing')
      return (
        <div className="flex flex-col gap-3">
          <QuestionRows ids={VOICE_QUESTIONS} link={link} />
          <CardRow icon={FingerprintPattern} title="How I hear you" line="My read of your tone and themes" to={hearing.to} state={hearing.state} />
        </div>
      )
    },
  },
  hearing: { title: 'How I hear you', body: () => <VoiceSettings /> },
  content: {
    title: 'Content and drafting',
    intro: 'What do you like writing about, why, and for whom.',
    body: (link) => {
      const drafting = link('drafting')
      const comments = link('comments')
      const autoImages = link('auto-images')
      return (
        <div className="flex flex-col gap-3">
          <QuestionRows ids={CONTENT_QUESTIONS} link={link} />
          <CardRow icon={Sparkles} title="Drafting" line="Automatic drafts and suggested times" to={drafting.to} state={drafting.state} />
          <CardRow icon={MessagesSquare} title="Follow-up comments" line="Deeper conversations under each post" to={comments.to} state={comments.state} />
          <CardRow icon={ImageIcon} title="Images for automatic posts" line="Which images I may use, and your default" to={autoImages.to} state={autoImages.state} />
        </div>
      )
    },
  },
  drafting: { title: 'Drafting', body: () => <DraftingSettings /> },
  comments: { title: 'Follow-up comments', body: () => <FollowUpSettings /> },
  'auto-images': { title: 'Images for automatic posts', body: () => <Suspense fallback={null}><AutoImageSettings /></Suspense> },
  rhythm: {
    title: 'Posting rhythm',
    intro: 'Tell me how often to post and when. I schedule around this.',
    body: () => <PostingRhythmSettings />,
  },
  accounts: {
    title: 'Accounts',
    intro: 'Connect your accounts so I can publish for you when you say so.',
    body: () => (
      <>
        <HibaAccountSummary />
        <LinkedInConnectionCard />
        <ul className="flex flex-col gap-3" aria-label="Coming soon">
          {COMING_SOON.map((p) => (
            <li key={p.name} aria-disabled="true"
              className="flex items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 opacity-70">
              <PlatformLogo platform={p.logo} size={32} />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold text-[var(--color-text-primary)]">{p.name}</span>
                <span className="block text-sm text-[var(--color-text-secondary)]">Not available yet</span>
              </span>
              <span className="rounded-full bg-[var(--color-bg-soft-green)] px-3 py-1 text-xs font-semibold text-[var(--color-text-secondary)]">Coming soon</span>
            </li>
          ))}
        </ul>
      </>
    ),
  },
  notifications: { title: 'Notifications', body: () => <NotificationSettings /> },
  data: { title: 'Your data', body: () => <><DownloadData /><DeleteAccount /></> },
}

/** The screen for an id, including one-question screens (q-<question id>). */
function screenFor(id: string): Screen {
  if (id.startsWith('q-')) {
    const question = id.slice(2)
    return { title: questionTitle(question), intro: questionIntro(question), body: (_link, back) => <QuestionEditor id={question} onDone={back} /> }
  }
  return SCREENS[id] ?? SCREENS.menu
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
  const screen = screenFor(id)
  const parent = parentOf(id)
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
  const link: Link = (screenId) => ({ to: href(screenId), state: { settingsDepth: depth + 1, settingsFrom: id } satisfies SettingsHistory })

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
        {/* Owner, 5 Dec 2026 (HPD-202): the Back arrow is for computers only. Phones use their own back key. */}
        {parent ? (
          <button type="button" onClick={back} aria-label="Back"
            className="hidden h-10 w-10 items-center justify-center rounded-full sm:flex text-[var(--color-text-primary)] hover:bg-[var(--color-bg-light-green)]">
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
            {screen.rows.map((row) => {
              const target = link(row.to)
              return (
                <li key={row.to}>
                  <CardRow icon={row.icon} title={row.title} line={row.line} to={target.to} state={target.state} />
                </li>
              )
            })}
          </ul>
        )}
        {screen.body?.(link, back)}
      </div>
    </Modal>
  )
}
