// Plain-words helpers for the admin page, kept apart so they can be tested.

/** The publisher runs every 15 seconds; no run for 10 minutes means it has stopped. */
export const PUBLISHER_STALE_MINUTES = 10

export type PublisherState = { ok: boolean; text: string }

export function publisherState(lastRun: string | null, now = Date.now()): PublisherState {
  if (!lastRun) return { ok: false, text: 'Has not reported a run yet' }
  const minutes = Math.floor((now - Date.parse(lastRun)) / 60_000)
  if (minutes > PUBLISHER_STALE_MINUTES) return { ok: false, text: `Stopped: last run ${ago(lastRun, now)}` }
  return { ok: true, text: `Running: last run ${ago(lastRun, now)}` }
}

export function ago(when: string | null, now = Date.now()): string {
  if (!when) return 'never'
  const seconds = Math.max(0, Math.round((now - Date.parse(when)) / 1000))
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} h ago`
  return `${Math.round(hours / 24)} days ago`
}

/** Share of finished publishing attempts that went out. Retries are not counted as failures. */
export function successRate(published: number, failed: number): string {
  const finished = published + failed
  return finished === 0 ? 'No attempts yet' : `${Math.round((published / finished) * 100)}%`
}

const EVENTS: Record<string, string> = {
  user_signed_up: 'Signed up',
  linkedin_connected: 'Connected LinkedIn',
  linkedin_disconnected: 'Disconnected LinkedIn',
  publish_failed: 'Publishing failed',
  account_suspended: 'Account suspended',
  account_reactivated: 'Account reactivated',
  admin_added: 'Admin added',
  admin_removed: 'Admin removed',
}
export const eventLabel = (event: string) => EVENTS[event] ?? event

export const STATUS_ORDER = ['draft', 'needs_review', 'approved', 'scheduled', 'published', 'failed', 'archived'] as const
const STATUS_LABELS: Record<string, string> = {
  draft: 'Drafts', needs_review: 'Awaiting approval', approved: 'Approved', scheduled: 'Scheduled',
  published: 'Published', failed: 'Failed', archived: 'Archived',
}
export const statusLabel = (status: string) => STATUS_LABELS[status] ?? status

/** Every one of the last 30 days (UTC), oldest first, with 0 for days without sign-ups. */
export function lastThirtyDays(days: { day: string; count: number }[], now = Date.now()): { day: string; count: number }[] {
  const counts = new Map(days.map((d) => [d.day, d.count]))
  return Array.from({ length: 30 }, (_, i) => {
    const day = new Date(now - (29 - i) * 86_400_000).toISOString().slice(0, 10)
    return { day, count: counts.get(day) ?? 0 }
  })
}
