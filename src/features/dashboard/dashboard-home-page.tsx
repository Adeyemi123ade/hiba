import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, ClipboardCheck, ExternalLink, History, Keyboard, Mic, Send } from 'lucide-react'
import { useSession } from '@/features/auth/use-session'
import { useProfile } from '@/features/onboarding/use-profile'
import { Banner } from '@/components/ui/banner'
import { Card } from '@/components/ui/card'
import { loadCaptureDraft } from '@/features/capture/capture-draft'
import { AWAITING_REVIEW, ContentError, fetchHomePosts, type Post } from '@/features/content/api/content-service'
import { SignInAgainButton } from '@/features/auth/components/sign-in-again-button'
import { ActivityCard } from '@/features/dashboard/activity-card'
import { fetchActivity } from '@/features/dashboard/activity-service'
import { SummaryCard } from '@/features/dashboard/dashboard-cards'
import { PlatformLogo } from '@/components/ui/platform-logo'
import { SettingsLink } from '@/features/settings/settings-link'

function greeting(date = new Date()) {
  const h = date.getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** First line of a post, short enough for one line on a card. */
function firstLine(post: Post | undefined) {
  const source = post?.title || post?.body || ''
  const line = source.split('\n').find((l) => l.trim()) ?? source
  return line.length > 70 ? `${line.slice(0, 67)}...` : line
}

/** "sulaimon adeyemi" shows as "Sulaimon Adeyemi" (owner, 5 Dec 2026, HPD-198). Only first letters change. */
const capitalName = (name: string) => name.replace(/(^|[\s-])(\p{Ll})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase())

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/**
 * Home (owner's homepage brief, 5 Dec 2026, HPD-191): a short greeting, one place to share an idea,
 * then one card per kind of work. Each card opens the full list on the Posts page (already filtered)
 * or the Calendar, instead of every post being listed here.
 */
export function DashboardHomePage() {
  const navigate = useNavigate()
  const { session } = useSession()
  const userId = session?.user.id
  const { data: profile } = useProfile(userId)
  const posts = useQuery({ queryKey: ['home-posts', userId], queryFn: fetchHomePosts, enabled: Boolean(userId) })
  // Shared with the analytics card below (same key), so it is read once.
  const activity = useQuery({ queryKey: ['activity', userId], queryFn: fetchActivity, enabled: Boolean(userId), staleTime: 60_000 })
  const unfinished = loadCaptureDraft(userId)

  const name = profile?.preferred_name?.trim() ? capitalName(profile.preferred_name.trim()) : ''
  const all = posts.data ?? []
  const waiting = all.filter((p) => AWAITING_REVIEW.includes(p.status))
  const ready = all.filter((p) => p.status === 'approved')
  const weekAhead = Date.now() + 7 * 24 * 60 * 60 * 1000
  const upcoming = all
    .filter((p) => p.status === 'scheduled' && p.scheduled_for && new Date(p.scheduled_for).getTime() <= weekAhead)
    .sort((a, b) => a.scheduled_for!.localeCompare(b.scheduled_for!))
  const isEmpty = posts.isSuccess && all.length === 0
  const errorCode = posts.error instanceof ContentError ? posts.error.code : 'unknown'
  const last = activity.data?.lastPost ?? null

  return (
    <div>
      <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">
        {greeting()}{name ? `, ${name}` : ''}
      </h1>
      <p className="mb-5 text-[var(--color-text-secondary)]">
        Let the world hear a real moment or experience from your day that is worth sharing.
      </p>

      {unfinished && (unfinished.text.trim() || unfinished.ideaId) && (
        <Banner tone="info" action={<Link to="/dashboard/capture" className="font-semibold underline">Continue</Link>}>
          You have an unfinished idea saved on this device.
        </Banner>
      )}

      {/* Share your idea: the microphone stays the main element (owner, 5 Dec 2026). */}
      {/* Generous space under it, about one card's height, so it stands apart (owner, 5 Dec 2026, HPD-198). */}
      <Card className="!mb-14 flex flex-col items-center gap-3 py-8 text-center sm:!mb-20">
        <button
          type="button"
          onClick={() => navigate('/dashboard/capture?start=voice')}
          aria-label="Share your idea by voice"
          className="flex h-24 w-24 items-center justify-center rounded-full bg-[var(--color-primary)] text-white shadow-[0_0_0_10px_var(--color-primary-soft)] transition-transform hover:scale-105"
        >
          <Mic size={38} aria-hidden="true" />
        </button>
        <h2 className="mt-2 text-lg font-semibold text-[var(--color-text-primary)]">Share your idea</h2>
        <p className="max-w-md text-sm text-[var(--color-text-secondary)]">
          Share an idea by voice or type it. I&apos;ll help you save it for later, or turn it into a meaningful
          LinkedIn post that sounds just like you.
        </p>
        <div className="mt-1 flex flex-wrap justify-center gap-2">
          <Link to="/dashboard/capture?start=voice"
            className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--color-primary-dark)] px-4 py-2 text-sm font-semibold text-white">
            <Mic size={16} aria-hidden="true" /> Record an idea
          </Link>
          <Link to="/dashboard/capture?start=type"
            className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-dark)]">
            <Keyboard size={16} aria-hidden="true" /> Type it instead
          </Link>
        </div>
      </Card>

      {posts.isLoading && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-[var(--radius-lg)] bg-[var(--color-border)]" aria-hidden="true" />)}
        </div>
      )}

      {posts.isError && (
        <Banner
          tone="error"
          action={errorCode === 'session_expired' ? <SignInAgainButton /> : (
            <button type="button" className="font-semibold underline" onClick={() => posts.refetch()}>Try again</button>
          )}
        >
          {errorCode === 'offline' ? 'You are offline. Reconnect to see your posts.'
            : errorCode === 'session_expired' ? 'Your session expired. Sign in again to see your posts.' : 'We could not load your posts.'}
        </Banner>
      )}

      {posts.isSuccess && (
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <SummaryCard icon={ClipboardCheck} title="Waiting for approval" count={waiting.length} tone={waiting.length ? 'amber' : 'green'}
            to={waiting.length ? '/dashboard/library?status=review&from=home' : undefined}>
            {waiting.length ? `${plural(waiting.length, 'post needs', 'posts need')} your review before anything goes out.` : 'Nothing waiting. You are all caught up.'}
          </SummaryCard>

          <SummaryCard icon={Send} title="Ready to publish" count={ready.length} badge={<PlatformLogo platform="linkedin" size={14} />}
            to={ready.length ? '/dashboard/library?status=approved&from=home' : undefined}>
            {ready.length ? 'Approved and ready to go out on LinkedIn.' : 'Posts you approve wait here until they go out.'}
          </SummaryCard>

          <SummaryCard icon={History} title="Recent posts" to={all.length ? '/dashboard/library?from=home' : undefined}>
            {all.length ? <>Latest: <span className="text-[var(--color-text-primary)]">{firstLine(all[0]) || 'Untitled'}</span></> : 'Your posts will appear here once you draft one.'}
          </SummaryCard>

          {/* Always shown, also when nothing is scheduled (owner, 5 Dec 2026). */}
          <SummaryCard icon={CalendarDays} title="Coming up this week" count={upcoming.length} to="/dashboard/calendar?view=list">
            {upcoming.length ? (
              <>Next: {new Date(upcoming[0].scheduled_for!).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</>
            ) : (
              <><span className="font-semibold text-[var(--color-text-primary)]">Nothing scheduled yet.</span> Your next idea could be the start of it.</>
            )}
          </SummaryCard>
        </div>
      )}

      {/* Last published: its own small card, from the real published post (owner, 5 Dec 2026). */}
      {activity.isSuccess && (
        <section className="mb-4 flex flex-wrap items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm" aria-labelledby="last-published-title">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#0A66C2]/10" aria-hidden="true">
            <PlatformLogo platform="linkedin" size={22} />
          </span>
          <div className="min-w-0 flex-1 basis-48">
            <h2 id="last-published-title" className="text-base font-semibold text-[var(--color-text-primary)]">Last published</h2>
            <p className="text-sm text-[var(--color-text-secondary)]">
              {last ? (
                <>Your last post went out at {new Date(last.publishedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })} on{' '}
                  {new Date(last.publishedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.</>
              ) : 'Nothing published on LinkedIn from Hiba yet.'}
            </p>
          </div>
          {last?.url && (
            <a href={last.url} target="_blank" rel="noopener noreferrer"
              className="ml-[52px] inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-[var(--color-primary-dark)] underline sm:ml-0">
              See it on LinkedIn <ExternalLink size={14} aria-hidden="true" />
            </a>
          )}
        </section>
      )}

      <ActivityCard userId={userId} />

      {isEmpty && (
        <Card>
          <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold text-[var(--color-text-primary)]">
            <PlatformLogo platform="linkedin" size={18} /> Connect LinkedIn
          </h2>
          <p className="text-sm text-[var(--color-text-secondary)]">
            Connect LinkedIn to post approved drafts with one click. Hiba only posts when you say so.
          </p>
          <SettingsLink screen="accounts" className="mt-3 inline-block rounded-[var(--radius-sm)] border border-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-dark)]">
            Connect LinkedIn
          </SettingsLink>
        </Card>
      )}
    </div>
  )
}
