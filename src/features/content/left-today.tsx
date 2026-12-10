import { whenAvailable, type LimitedAction } from '@/features/content/api/content-service'
import { useAllowances } from '@/features/content/use-allowances'

const WHAT: Record<LimitedAction, [string, string]> = {
  draft: ['new draft', 'new drafts'],
  rewrite: ['rewrite', 'rewrites'],
  angles: ['angle request', 'angle requests'],
  comments: ['comment set', 'comment sets'],
  comment_rewrite: ['comment rewrite', 'comment rewrites'],
  voice: ['voice recording', 'voice recordings'],
}

/**
 * Shown only when a daily limit is actually reached, with the time more become available.
 * Owner, 5 Dec 2026 (HPD-187): no "3 of 5 left today" counters while there is room.
 */
export function LeftToday({ action, className = '' }: { action: LimitedAction; className?: string }) {
  const { data } = useAllowances()
  const a = data?.[action]
  if (!a || a.used < a.per_day) return null
  const [, many] = WHAT[action]
  return (
    <p className={`text-xs text-amber-800 ${className}`}>
      No {many} left {action === 'comments' ? 'for now' : 'today'}. You can do more {whenAvailable(a.next_at)}.
    </p>
  )
}
