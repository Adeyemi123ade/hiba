import { useState } from 'react'
import { clsx } from 'clsx'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { PlatformLogo, type LogoName } from '@/components/ui/platform-logo'
import {
  PAGE_SIZE, useFailurePatterns, useFailures, useUsers, type ConnectedAccount, type FailureFilters, type FailureRecord,
} from '@/features/admin/admin-api'
import {
  OPERATION_OPTIONS, ago, failureSource, failureStatusLabel, operationLabel, platformNames, retryLabel,
} from '@/features/admin/admin-format'

/**
 * What opens under the LinkedIn card's "Connected" and "Failed" numbers (owner, 19 Dec 2026, HPD-219):
 * no new cards, the numbers expand in place. Account facts and failure reasons only: never post
 * text, idea text or tokens.
 */

const LOGOS: string[] = ['linkedin', 'x', 'substack', 'facebook']
const dateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'not recorded'
const dateOnly = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'not recorded')

function PlatformMark({ platform }: { platform: string }) {
  return LOGOS.includes(platform)
    ? <PlatformLogo platform={platform as LogoName} size={18} />
    : <span className="text-xs font-semibold">{platformNames(platform)}</span>
}

const input = 'min-w-0 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white px-2 py-1.5 text-sm'
const muted = 'text-xs text-[var(--color-text-secondary)]'

// ---------- Connected: each user and the accounts they connected ----------

export function ConnectedAccountsPanel() {
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const { data, isLoading, isError, refetch, isFetching } = useUsers(search, page)
  const total = data?.[0]?.total ?? 0

  return (
    <div className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg-cream)] p-3" id="admin-connected-panel">
      <form className="mb-3 flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); setPage(0); setSearch(typed.trim()) }}>
        <label htmlFor="connected-search" className="sr-only">Search by email, name or connected account</label>
        <input id="connected-search" value={typed} onChange={(e) => setTyped(e.target.value)}
          placeholder="Email, name or connected account" className={clsx(input, 'flex-1')} />
        <Button type="submit">Search</Button>
      </form>
      {isLoading && <p className="text-sm text-[var(--color-text-secondary)]">Loading…</p>}
      {isError && <p className="text-sm text-[var(--color-text-secondary)]">Could not load the accounts. <button type="button" className="underline" onClick={() => void refetch()}>Try again</button></p>}
      {data && data.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">No users match.</p>}
      {data && data.length > 0 && (
        <ul className={clsx('divide-y divide-[var(--color-border)]', isFetching && 'opacity-60')}>
          {data.map((u) => (
            <li key={u.id} className="py-3">
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">Hiba account</p>
              <p className="truncate text-sm font-semibold text-[var(--color-text-primary)]">{u.email}</p>
              <p className={muted}>{u.name ? `${u.name} · ` : ''}Registered {dateOnly(u.created_at)} · ID {u.id}</p>
              <p className="mt-2 text-xs font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">Connected accounts</p>
              {(u.accounts ?? []).length === 0
                ? <p className="text-sm text-[var(--color-text-secondary)]">None connected.</p>
                : (
                  <ul className="mt-1 space-y-2">
                    {(u.accounts ?? []).map((a) => <AdminAccountRow key={`${a.platform}-${a.account_id}`} account={a} />)}
                  </ul>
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
    </div>
  )
}

function AdminAccountRow({ account: a }: { account: ConnectedAccount }) {
  return (
    <li className="flex items-start gap-2 rounded-[var(--radius-sm)] bg-[var(--color-surface)] p-2">
      <span className="mt-0.5 shrink-0"><PlatformMark platform={a.platform} /></span>
      <div className="min-w-0 text-sm">
        <p className="font-medium text-[var(--color-text-primary)]">
          {a.display_name ?? 'Name not provided by the platform'}
          {a.username && <span className="ml-1 font-normal text-[var(--color-text-secondary)]">@{a.username}</span>}
          <span className={clsx('ml-2 rounded-full px-2 py-0.5 text-xs font-medium',
            a.status === 'connected' ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)]' : 'bg-red-50 text-red-800')}>
            {a.status === 'connected' ? 'Connected' : 'Expired'}
          </span>
        </p>
        <p className={clsx(muted, 'break-all')}>{platformNames(a.platform)} account ID {a.account_id ?? 'not provided'}{a.email ? ` · ${a.email}` : ''}</p>
        <p className={muted}>
          Connected {dateTime(a.connected_at)} · last worked {a.last_verified_at ? ago(a.last_verified_at) : 'not recorded'} · {a.status === 'connected' ? 'works until' : 'expired'} {dateOnly(a.expires_at)}
        </p>
        {a.last_error && a.last_error_at && (!a.last_verified_at || a.last_error_at > a.last_verified_at) && (
          <p className="text-xs text-red-700">Last refusal {ago(a.last_error_at)}: {a.last_error}</p>
        )}
      </div>
    </li>
  )
}

// ---------- Failed: what went wrong, for whom, on which account, and why ----------

const NO_FILTERS: FailureFilters = {
  search: '', platform: '', operation: '', status: 'failures',
  from: new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10), to: '',
}

export function FailureLogPanel() {
  const [draft, setDraft] = useState<FailureFilters>(NO_FILTERS)
  const [filters, setFilters] = useState<FailureFilters>(NO_FILTERS)
  const [page, setPage] = useState(0)
  const { data, isLoading, isError, refetch, isFetching } = useFailures(filters, page, true)
  const patterns = useFailurePatterns(true)
  const total = data?.[0]?.total ?? 0
  const set = (k: keyof FailureFilters) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }))

  return (
    <div className="mt-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg-cream)] p-3" id="admin-failed-panel">
      <p className={clsx(muted, 'mb-2')}>
        AI requests and publishing attempts that did not go out. Clarifying questions are not failures: choose "Asked to clarify" to see them.
      </p>
      <form
        className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
        onSubmit={(e) => { e.preventDefault(); setPage(0); setFilters({ ...draft, search: draft.search.trim() }) }}
      >
        <label className="col-span-2 flex flex-col text-xs sm:col-span-1">User
          <input className={input} value={draft.search} onChange={set('search')} placeholder="Email, name or ID" />
        </label>
        <label className="flex flex-col text-xs">Platform
          <select className={input} value={draft.platform} onChange={set('platform')}>
            <option value="">All</option>
            <option value="linkedin">LinkedIn</option>
            <option value="x">X</option>
            <option value="substack">Substack</option>
          </select>
        </label>
        <label className="flex flex-col text-xs">Operation
          <select className={input} value={draft.operation} onChange={set('operation')}>
            <option value="">All</option>
            {OPERATION_OPTIONS.map((o) => <option key={o} value={o}>{operationLabel(o)}</option>)}
          </select>
        </label>
        <label className="flex flex-col text-xs">Status
          <select className={input} value={draft.status} onChange={set('status')}>
            <option value="failures">Failures</option>
            <option value="retry">Will retry</option>
            <option value="clarification">Asked to clarify</option>
            <option value="all">All of these</option>
          </select>
        </label>
        <label className="flex flex-col text-xs">From
          <input type="date" className={input} value={draft.from} onChange={set('from')} />
        </label>
        <label className="flex flex-col text-xs">To
          <input type="date" className={input} value={draft.to} onChange={set('to')} />
        </label>
        <div className="col-span-2 flex gap-2 sm:col-span-3 lg:col-span-6">
          <Button type="submit">Show</Button>
          <Button type="button" variant="ghost" onClick={() => { setDraft(NO_FILTERS); setFilters(NO_FILTERS); setPage(0) }}>Clear</Button>
        </div>
      </form>

      {patterns.data && patterns.data.length > 0 && (
        <details className="mt-3 rounded-[var(--radius-sm)] bg-[var(--color-surface)] p-2">
          <summary className="cursor-pointer text-sm font-medium">Recurring reasons, last 30 days</summary>
          <ul className="mt-2 divide-y divide-[var(--color-border)]">
            {patterns.data.map((p, i) => (
              <li key={i} className="py-1.5 text-sm">
                <span className="font-semibold tabular-nums">{p.occurrences}×</span>{' '}
                {operationLabel(p.operation)} · {failureStatusLabel(p.status)} · {failureSource({ kind: p.kind, status: p.status, error_code: p.error_code, message: p.reason })}
                <span className="block break-words text-[var(--color-text-secondary)]">{p.reason}</span>
                <span className={muted}>{p.people} {p.people === 1 ? 'person' : 'people'} · last {ago(p.last_at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-3">
        {isLoading && <p className="text-sm text-[var(--color-text-secondary)]">Loading…</p>}
        {isError && <p className="text-sm text-[var(--color-text-secondary)]">Could not load the failure log. <button type="button" className="underline" onClick={() => void refetch()}>Try again</button></p>}
        {data && data.length === 0 && <p className="text-sm text-[var(--color-text-secondary)]">Nothing recorded for these filters.</p>}
        {data && data.length > 0 && (
          <>
            <p className={clsx(muted, 'mb-1')}>{total} record{total === 1 ? '' : 's'}</p>
            <ul className={clsx('space-y-2', isFetching && 'opacity-60')}>
              {data.map((r) => <FailureRow key={r.ref} r={r} />)}
            </ul>
          </>
        )}
        {total > PAGE_SIZE && (
          <div className="mt-3 flex items-center justify-between text-sm">
            <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
            <span className="text-[var(--color-text-secondary)]">Page {page + 1} of {Math.ceil(total / PAGE_SIZE)}</span>
            <Button variant="secondary" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>Next</Button>
          </div>
        )}
      </div>
    </div>
  )
}

function FailureRow({ r }: { r: FailureRecord }) {
  const [open, setOpen] = useState(false)
  const source = failureSource(r)
  return (
    <li className="rounded-[var(--radius-sm)] bg-[var(--color-surface)]">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="flex w-full items-start gap-2 p-2 text-left text-sm">
        <span className="mt-0.5 shrink-0">{r.platform ? <PlatformMark platform={r.platform.split(',')[0]} /> : <span className="inline-block w-[18px]" />}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-[var(--color-text-primary)]">
            {operationLabel(r.operation)}
            <span className={clsx('ml-2 rounded-full px-2 py-0.5 text-xs font-medium',
              r.status === 'clarification' ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)]'
                : r.status === 'retry' ? 'bg-amber-50 text-amber-900' : 'bg-red-50 text-red-800')}>
              {failureStatusLabel(r.status)}
            </span>
          </span>
          <span className="block truncate text-xs text-[var(--color-text-secondary)]">
            {r.email ?? r.user_id} · {source} · {ago(r.created_at)}
          </span>
          <span className="block break-words text-xs text-[var(--color-text-primary)]">{r.message ?? r.error_code ?? 'No reason recorded'}</span>
        </span>
        <ChevronDown size={16} aria-hidden="true" className={clsx('mt-1 shrink-0 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-[var(--color-border)] p-2 text-xs">
          <dt className="text-[var(--color-text-secondary)]">When</dt><dd>{dateTime(r.created_at)}</dd>
          <dt className="text-[var(--color-text-secondary)]">Hiba user</dt><dd className="break-all">{r.email ?? 'unknown'}{r.user_name ? ` (${r.user_name})` : ''} · ID {r.user_id}</dd>
          <dt className="text-[var(--color-text-secondary)]">Platform</dt><dd>{platformNames(r.platform) || 'None (no platform involved)'}</dd>
          <dt className="text-[var(--color-text-secondary)]">Connected account</dt>
          <dd className="break-all">{r.account_name || r.account_id ? `${r.account_name ?? 'Name not provided'}${r.account_id ? ` · ID ${r.account_id}` : ''}` : r.platform ? 'None connected now' : 'Not involved'}</dd>
          <dt className="text-[var(--color-text-secondary)]">Operation</dt>
          <dd>{operationLabel(r.operation)}{r.via ? (r.via === 'manual' ? ' (Publish now)' : ' (scheduled)') : ''}{r.model ? ` · model ${r.model}` : ''}</dd>
          <dt className="text-[var(--color-text-secondary)]">Source</dt><dd>{source}</dd>
          <dt className="text-[var(--color-text-secondary)]">Error code</dt><dd>{r.error_code ?? 'not recorded'}</dd>
          <dt className="text-[var(--color-text-secondary)]">Reason</dt><dd className="break-words">{r.message ?? 'not recorded'}</dd>
          <dt className="text-[var(--color-text-secondary)]">Status</dt><dd>{failureStatusLabel(r.status)}</dd>
          <dt className="text-[var(--color-text-secondary)]">Retried</dt><dd>{retryLabel(r)}{r.later_at ? ` (${dateTime(r.later_at)})` : ''}</dd>
          <dt className="text-[var(--color-text-secondary)]">References</dt>
          <dd className="break-all">{[r.idea_id && `idea ${r.idea_id}`, r.post_id && `post ${r.post_id}`, r.comment_id && `comment ${r.comment_id}`].filter(Boolean).join(' · ') || 'none'}</dd>
        </dl>
      )}
    </li>
  )
}
