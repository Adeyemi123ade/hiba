import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { clsx } from 'clsx'

/**
 * One look for every dashboard card icon (HPD-191): same size, stroke, rounded square and soft
 * green background, so the cards read as one set.
 */
export function CardIcon({ icon: Icon, tone = 'green' }: { icon: LucideIcon; tone?: 'green' | 'amber' }) {
  return (
    <span aria-hidden="true" className={clsx(
      'flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]',
      tone === 'amber' ? 'bg-amber-100 text-amber-800' : 'bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)]',
    )}>
      <Icon size={20} strokeWidth={2} />
    </span>
  )
}

/**
 * A summary card on Home: icon, title, a count, and one short line. With `to` the whole card opens
 * that list (hover and a chevron show it); without it the card is plain, so it never looks
 * clickable when it does nothing.
 */
export function SummaryCard({ icon, title, count, children, to, tone, badge }: {
  icon: LucideIcon
  title: string
  count?: number
  children: ReactNode
  to?: string
  tone?: 'green' | 'amber'
  /** Something small next to the title, for example the LinkedIn logo. */
  badge?: ReactNode
}) {
  const body = (
    <>
      <div className="flex items-start gap-3">
        <CardIcon icon={icon} tone={tone} />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 text-base font-semibold text-[var(--color-text-primary)]">
            {title}{badge}
          </h2>
          <div className="mt-0.5 text-sm text-[var(--color-text-secondary)]">{children}</div>
        </div>
        {typeof count === 'number' && (
          <span className="text-2xl font-bold tabular-nums leading-none text-[var(--color-ink)]" aria-label={`${count}`}>{count}</span>
        )}
      </div>
      {to && (
        <span className="mt-3 flex items-center justify-end gap-1 text-sm font-semibold text-[var(--color-primary-dark)]">
          Open <ChevronRight size={16} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
        </span>
      )}
    </>
  )
  const base = 'flex h-full flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm'
  return to ? (
    <Link to={to} className={clsx(base, 'group transition hover:-translate-y-0.5 hover:border-[var(--color-primary-light)] hover:shadow-md focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]')}>
      {body}
    </Link>
  ) : (
    <section className={base}>{body}</section>
  )
}
