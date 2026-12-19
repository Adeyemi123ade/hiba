import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { clsx } from 'clsx'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, SkeletonCard } from '@/components/ui/card'
import { Modal } from '@/components/ui/modal'
import {
  PAGE_SIZE, useAuditLog, useErrors, useOverview, useSetSuspended, useUsers, type AdminUser, type Overview,
} from '@/features/admin/admin-api'
import { ConnectedAccountsPanel, FailureLogPanel } from '@/features/admin/admin-details'
import { STATUS_ORDER, ago, eventLabel, lastThirtyDays, publisherState, statusLabel, successRate } from '@/features/admin/admin-format'

/**
 * Hiba admin (HPD-183, HPD-184). Admins only: the route checks the role, and every number comes
 * from a database function that refuses non-admins. Shows account facts and counts, never post
 * text, tokens or passwords.
 */
export function AdminPage() {
  return (
    <div className="min-h-dvh bg-[var(--color-bg-cream)]">
      <title>Admin · Hiba</title>
      <meta name="robots" content="noindex" />
      <header className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3">
        <span className="text-lg font-bold text-[var(--color-ink)]">Hiba admin</span>
        <Link to="/dashboard/home" className="text-sm font-medium text-[var(--color-primary-dark)] underline">Back to Hiba</Link>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6">
        <OverviewSection />
        <UsersSection />
        <div className="grid gap-4 lg:grid-cols-2">
          <ErrorsSection />
          <AuditSection />
        </div>
      </main>
    </div>
  )
}

function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">{children}</h2>
      {hint && <p className="text-xs text-[var(--color-text-secondary)]">{hint}</p>}
    </div>
  )
}

function Stat({ label, value, tone = 'plain' }: { label: string; value: ReactNode; tone?: 'plain' | 'bad' | 'good' }) {
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-3">
      <p className="text-xs text-[var(--color-text-secondary)]">{label}</p>
      <p className={clsx('mt-1 text-xl font-semibold tabular-nums',
        tone === 'bad' ? 'text-red-700' : tone === 'good' ? 'text-[var(--color-primary-dark)]' : 'text-[var(--color-text-primary)]')}>
        {value}
      </p>
    </div>
  )
}

/**
 * A number that opens its details under the card (owner, 19 Dec 2026, HPD-219): same look as the
 * other numbers, with a small arrow, and no new card.
 */
function ExpandStat({ label, value, tone = 'plain', open, controls, onToggle }: {
  label: string; value: ReactNode; tone?: 'plain' | 'bad' | 'good'; open: boolean; controls: string; onToggle: () => void
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={clsx('rounded-[var(--radius-md)] border bg-[var(--color-surface)] px-3 py-3 text-left transition-colors hover:border-[var(--color-primary)] active:bg-[var(--color-bg-cream)]',
        open ? 'border-[var(--color-primary)]' : 'border-[var(--color-border)]')}
    >
      <p className="flex items-center justify-between gap-1 text-xs text-[var(--color-text-secondary)]">
        {label}
        <ChevronDown size={14} aria-hidden="true" className={clsx('shrink-0 transition-transform', open && 'rotate-180')} />
      </p>
      <p className={clsx('mt-1 text-xl font-semibold tabular-nums',
        tone === 'bad' ? 'text-red-700' : tone === 'good' ? 'text-[var(--color-primary-dark)]' : 'text-[var(--color-text-primary)]')}>
        {value}
      </p>
    </button>
  )
}

function LoadError({ what, retry }: { what: string; retry: () => void }) {
  return (
    <Card>
      <p className="text-sm text-[var(--color-text-secondary)]">Could not load {what}.</p>
      <Button variant="ghost" className="mt-3" onClick={retry}>Try again</Button>
    </Card>
  )
}

function OverviewSection() {
  const { data, isLoading, isError, refetch } = useOverview()
  const [open, setOpen] = useState<'connected' | 'failed' | null>(null)
  const toggle = (which: 'connected' | 'failed') => setOpen((o) => (o === which ? null : which))
  if (isLoading) return <SkeletonCard lines={4} />
  if (isError || !data) return <LoadError what="the overview" retry={() => void refetch()} />
  return (
    <>
      <HealthCard health={data.health} />
      <Card aria-labelledby="admin-usage">
        <SectionTitle hint="Active: captured an idea, used the AI or had a post published in the last 7 days. Signing in alone does not count.">
          <span id="admin-usage">Usage</span>
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Registered" value={data.users.total} />
          <Stat label="Email verified" value={data.users.verified} />
          <Stat label="Active (7 days)" value={data.users.active_7d} />
          <Stat label="New (7 days)" value={data.users.new_7d} />
          <Stat label="Suspended" value={data.users.suspended} />
        </div>
        <SignupBars days={data.users.signups_by_day} />
      </Card>
      <Card aria-labelledby="admin-content">
        <SectionTitle><span id="admin-content">Content</span></SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Ideas captured" value={data.content.ideas} />
          {STATUS_ORDER.map((s) => (
            <Stat key={s} label={statusLabel(s)} value={data.content.by_status[s] ?? 0} tone={s === 'failed' && data.content.by_status[s] ? 'bad' : 'plain'} />
          ))}
        </div>
      </Card>
      <Card aria-labelledby="admin-linkedin">
        <SectionTitle hint="Publishing attempts in the last 30 days. A retry is not a failure.">
          <span id="admin-linkedin">LinkedIn</span>
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <ExpandStat label="Connected" value={data.linkedin.connected} open={open === 'connected'} controls="admin-connected-panel" onToggle={() => toggle('connected')} />
          <Stat label="Expiring in 7 days" value={data.linkedin.expiring_7d} />
          <Stat label="Expired" value={data.linkedin.expired} tone={data.linkedin.expired ? 'bad' : 'plain'} />
          <Stat label="Published" value={data.linkedin.published_30d} />
          <ExpandStat label="Failed" value={data.linkedin.failed_30d} tone={data.linkedin.failed_30d ? 'bad' : 'plain'} open={open === 'failed'} controls="admin-failed-panel" onToggle={() => toggle('failed')} />
          <Stat label="Success rate" value={successRate(data.linkedin.published_30d, data.linkedin.failed_30d)} />
        </div>
        {open === 'connected' && <ConnectedAccountsPanel />}
        {open === 'failed' && <FailureLogPanel />}
      </Card>
    </>
  )
}

function HealthCard({ health }: { health: Overview['health'] }) {
  const publisher = publisherState(health.publisher_last_run)
  return (
    <Card aria-labelledby="admin-health">
      <SectionTitle hint="Refreshes every minute. A short email goes to admins each morning when something here failed.">
        <span id="admin-health">System health</span>
      </SectionTitle>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Scheduled publisher" value={<span className="block text-sm leading-snug">{publisher.text}</span>} tone={publisher.ok ? 'good' : 'bad'} />
        <Stat label="Posts over 10 min late" value={health.overdue_posts} tone={health.overdue_posts ? 'bad' : 'plain'} />
        <Stat label="App errors (24 h)" value={health.errors_24h} tone={health.errors_24h ? 'bad' : 'plain'} />
        <Stat label="Publishing failures (24 h)" value={health.publish_failures_24h} tone={health.publish_failures_24h ? 'bad' : 'plain'} />
        <Stat label="AI failures (24 h)" value={health.ai_failures_24h} tone={health.ai_failures_24h ? 'bad' : 'plain'} />
      </div>
    </Card>
  )
}

function SignupBars({ days }: { days: { day: string; count: number }[] }) {
  if (days.length === 0) return <p className="mt-4 text-sm text-[var(--color-text-secondary)]">No sign-ups in the last 30 days.</p>
  const series = lastThirtyDays(days)
  const max = Math.max(1, ...series.map((d) => d.count))
  return (
    <figure className="mt-4">
      <figcaption className="mb-2 text-xs text-[var(--color-text-secondary)]">Sign-ups per day, last 30 days</figcaption>
      <ol className="flex h-20 items-end gap-0.5 border-b border-[var(--color-border)]" aria-label="Sign-ups per day">
        {series.map((d) => (
          <li key={d.day} className="flex h-full flex-1 items-end" title={`${d.day}: ${d.count}`}>
            <span className="sr-only">{d.day}: {d.count}</span>
            {d.count > 0 && (
              <span aria-hidden="true" className="block w-full rounded-t-sm bg-[var(--color-primary)]" style={{ height: `${Math.max(8, (d.count / max) * 100)}%` }} />
            )}
          </li>
        ))}
      </ol>
    </figure>
  )
}

function UsersSection() {
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [confirming, setConfirming] = useState<AdminUser | null>(null)
  const { data, isLoading, isError, refetch, isFetching } = useUsers(search, page)
  const total = data?.[0]?.total ?? 0

  return (
    <Card aria-labelledby="admin-users">
      <SectionTitle hint="Account facts and counts only. Post text and LinkedIn tokens are never shown here.">
        <span id="admin-users">Users</span>
      </SectionTitle>
      <form
        className="mb-3 flex gap-2"
        role="search"
        onSubmit={(e) => { e.preventDefault(); setPage(0); setSearch(typed.trim()) }}
      >
        <label htmlFor="admin-search" className="sr-only">Search by email or name</label>
        <input
          id="admin-search"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Search by email or name"
          className="min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white px-3 py-2 text-sm"
        />
        <Button type="submit">Search</Button>
      </form>

      {isLoading && <p className="text-sm text-[var(--color-text-secondary)]">Loading users…</p>}
      {isError && <LoadError what="users" retry={() => void refetch()} />}
      {data && data.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">{search ? `No users match "${search}".` : 'No users yet.'}</p>}

      {data && data.length > 0 && (
        <ul className={clsx('divide-y divide-[var(--color-border)]', isFetching && 'opacity-60')}>
          {data.map((u) => (
            <li key={u.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--color-text-primary)]">
                  {u.name ?? u.email}
                  {u.is_admin && <span className="ml-2 rounded-full bg-[var(--color-primary-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-primary-dark)]">Admin</span>}
                  {u.suspended && <span className="ml-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800">Suspended</span>}
                </p>
                {u.name && <p className="truncate text-xs text-[var(--color-text-secondary)]">{u.email}</p>}
                <p className="text-xs text-[var(--color-text-secondary)]">
                  Joined {new Date(u.created_at).toLocaleDateString()} · {u.verified ? 'verified' : 'not verified'} · {u.onboarded ? 'onboarded' : 'not onboarded'}
                  {' · '}last active {ago(u.last_activity_at)} · LinkedIn {u.linkedin} · {u.posts} posts, {u.published} published · {u.plan}
                </p>
              </div>
              {!u.is_admin && (
                <Button variant="ghost" className="shrink-0 self-start sm:self-center" onClick={() => setConfirming(u)}>
                  {u.suspended ? 'Reactivate' : 'Suspend'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {total > PAGE_SIZE && (
        <div className="mt-3 flex items-center justify-between text-sm">
          <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span className="text-[var(--color-text-secondary)]">Page {page + 1} of {Math.ceil(total / PAGE_SIZE)}</span>
          <Button variant="secondary" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}

      {confirming && <SuspendDialog user={confirming} onClose={() => setConfirming(null)} />}
    </Card>
  )
}

function SuspendDialog({ user, onClose }: { user: AdminUser; onClose: () => void }) {
  const setSuspended = useSetSuspended()
  const [reason, setReason] = useState('')
  const suspend = !user.suspended
  const who = user.name ?? user.email
  return (
    <Modal onClose={onClose} canClose={!setSuspended.isPending} role="alertdialog" labelledBy="suspend-title" className="max-w-md">
      <h2 id="suspend-title" className="text-lg font-semibold">{suspend ? `Suspend ${who}?` : `Reactivate ${who}?`}</h2>
      <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
        {suspend
          ? 'They are signed out and cannot sign in. The sign-in page tells them the account is paused. Their scheduled posts wait. Nothing is deleted.'
          : 'They can sign in again, and their scheduled posts go out again.'}
      </p>
      {suspend && (
        <label className="mt-3 block text-sm">
          <span className="font-medium">Reason (only admins see it)</span>
          <input
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2"
          />
        </label>
      )}
      {setSuspended.isError && <p role="alert" className="mt-3 text-sm text-red-700">That did not work. Please try again.</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={setSuspended.isPending}>Cancel</Button>
        <Button
          disabled={setSuspended.isPending}
          onClick={() => setSuspended.mutate({ userId: user.id, suspend, reason: reason.trim() || undefined }, { onSuccess: onClose })}
        >
          {setSuspended.isPending ? 'Saving…' : suspend ? 'Suspend' : 'Reactivate'}
        </Button>
      </div>
    </Modal>
  )
}

function ErrorsSection() {
  const { data, isLoading, isError, refetch } = useErrors()
  return (
    <Card aria-labelledby="admin-errors">
      <SectionTitle hint="Latest 50, from the app, the server functions and the publisher.">
        <span id="admin-errors">Recent errors</span>
      </SectionTitle>
      {isLoading && <p className="text-sm text-[var(--color-text-secondary)]">Loading…</p>}
      {isError && <LoadError what="errors" retry={() => void refetch()} />}
      {data && data.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">No errors recorded.</p>}
      {data && data.length > 0 && (
        <ul className="max-h-96 divide-y divide-[var(--color-border)] overflow-y-auto">
          {data.map((e) => (
            <li key={e.id} className="py-2 text-sm">
              <p className="font-medium">{e.source} · {e.area}</p>
              <p className="break-words text-[var(--color-text-secondary)]">{e.message}</p>
              <p className="text-xs text-[var(--color-text-secondary)]">{ago(e.created_at)}{e.path ? ` · ${e.path}` : ''}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function AuditSection() {
  const { data, isLoading, isError, refetch } = useAuditLog()
  return (
    <Card aria-labelledby="admin-audit">
      <SectionTitle hint="Latest 50 account, LinkedIn, publishing and admin events.">
        <span id="admin-audit">Audit log</span>
      </SectionTitle>
      {isLoading && <p className="text-sm text-[var(--color-text-secondary)]">Loading…</p>}
      {isError && <LoadError what="the audit log" retry={() => void refetch()} />}
      {data && data.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">Nothing recorded yet.</p>}
      {data && data.length > 0 && (
        <ul className="max-h-96 divide-y divide-[var(--color-border)] overflow-y-auto">
          {data.map((e) => (
            <li key={e.id} className="py-2 text-sm">
              <p className="font-medium">{eventLabel(e.event)}{e.subject_email ? `: ${e.subject_email}` : ''}</p>
              <p className="text-xs text-[var(--color-text-secondary)]">
                {ago(e.created_at)}
                {e.actor_email && e.actor_email !== e.subject_email ? ` · by ${e.actor_email}` : ''}
                {typeof e.detail.reason === 'string' && e.detail.reason ? ` · ${e.detail.reason}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
