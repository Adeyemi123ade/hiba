import type { ReactNode } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'
import { CardIcon } from '@/features/dashboard/dashboard-cards'

/**
 * A card that shows its icon, title and count, and opens its list on tap (HPD-192). Built on the
 * browser's own details/summary, so it works with the keyboard and screen readers.
 */
export function CollapsibleCard({ icon, title, count, defaultOpen = false, children }: {
  icon: LucideIcon
  title: string
  count: number
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <details open={defaultOpen}
      className="group mb-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-sm">
      <summary className="flex cursor-pointer list-none items-center gap-3 rounded-[var(--radius-lg)] p-4 hover:bg-[var(--color-bg-light-green)] [&::-webkit-details-marker]:hidden">
        <CardIcon icon={icon} />
        <span className="flex-1 text-base font-semibold text-[var(--color-text-primary)]">{title}</span>
        <span className="text-xl font-bold tabular-nums text-[var(--color-ink)]">{count}</span>
        <ChevronDown size={18} aria-hidden="true" className="text-[var(--color-text-secondary)] transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-[var(--color-border)] px-4 pb-4 pt-2">{children}</div>
    </details>
  )
}
