import { Link, type To } from 'react-router-dom'
import { ChevronRight, type LucideIcon } from 'lucide-react'
import { clsx } from 'clsx'

/**
 * One look for every card icon (HPD-191, HPD-194): same stroke, rounded square and soft background,
 * so cards across Hiba read as one set. The picture is chosen for its meaning, not decoration.
 */
export function CardIcon({ icon: Icon, tone = 'green', size = 'md' }: {
  icon: LucideIcon
  tone?: 'green' | 'amber' | 'red'
  size?: 'md' | 'lg'
}) {
  return (
    <span aria-hidden="true" className={clsx(
      'flex shrink-0 items-center justify-center',
      size === 'lg' ? 'h-12 w-12 rounded-[14px]' : 'h-10 w-10 rounded-[12px]',
      tone === 'amber' ? 'bg-amber-100 text-amber-800'
        : tone === 'red' ? 'bg-red-50 text-red-700'
          : 'bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)]',
    )}>
      <Icon size={size === 'lg' ? 22 : 20} strokeWidth={1.75} />
    </span>
  )
}

/**
 * A card that opens something (owner, 5 Dec 2026, HPD-194): icon tile, a short title, one grey line
 * saying what is inside, and a chevron. Used for Settings first, then across the app.
 */
export function CardRow({ icon, title, line, to, state, tone }: {
  icon: LucideIcon
  title: string
  line: string
  to: To
  state?: unknown
  tone?: 'green' | 'amber' | 'red'
}) {
  return (
    <Link to={to} state={state}
      className="group flex items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm transition hover:border-[var(--color-primary-light)] hover:shadow-md focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]">
      <CardIcon icon={icon} tone={tone} size="lg" />
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-[var(--color-text-primary)]">{title}</span>
        <span className="mt-0.5 block text-sm text-[var(--color-text-secondary)]">{line}</span>
      </span>
      <ChevronRight size={20} aria-hidden="true"
        className="shrink-0 text-[var(--color-text-secondary)] transition-transform group-hover:translate-x-0.5" />
    </Link>
  )
}
