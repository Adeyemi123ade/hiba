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

// ---------- failure log (HPD-219) ----------

const OPERATIONS: Record<string, string> = {
  draft: 'Write drafts from an idea',
  rewrite: 'Rewrite a draft',
  angles: 'Suggest angles',
  comments: 'Write follow-up comments',
  comment_rewrite: 'Rewrite one comment',
  voice: 'Turn a voice note into text',
  publish_post: 'Publish a post',
  publish_comment: 'Post a follow-up comment',
}
export const operationLabel = (op: string) => OPERATIONS[op] ?? op
export const OPERATION_OPTIONS = Object.keys(OPERATIONS)

const FAILURE_STATUS: Record<string, string> = {
  failed: 'Failed',
  unconfirmed: 'Not confirmed',
  retry: 'Will retry',
  clarification: 'Asked to clarify',
  succeeded: 'Succeeded',
  published: 'Published',
}
export const failureStatusLabel = (status: string) => FAILURE_STATUS[status] ?? status

const PLATFORM_NAMES: Record<string, string> = { linkedin: 'LinkedIn', x: 'X', substack: 'Substack', facebook: 'Facebook', tiktok: 'TikTok' }
/** "linkedin,x" -> "LinkedIn, X". */
export const platformNames = (platform: string | null) =>
  platform ? platform.split(',').map((p) => PLATFORM_NAMES[p.trim()] ?? p.trim()).join(', ') : ''

export type FailureSource =
  | 'Unclear idea (not a failure)' | 'AI settings or account' | 'AI provider busy' | 'AI processing'
  | 'Authentication' | 'Permissions' | 'API limits' | 'Platform integration' | 'Server'

/** Where a failure came from, from its code and reason, so patterns can be read at a glance. */
export function failureSource(r: { kind: 'ai' | 'publish'; status: string; error_code: string | null; message: string | null }): FailureSource {
  const code = r.error_code ?? ''
  const text = r.message ?? ''
  if (r.status === 'clarification' || code === 'needs_clarification') return 'Unclear idea (not a failure)'
  // An OpenAI key or credit problem (its own 401/429) is about Hiba's AI account, not the person's login.
  if (r.kind === 'ai' && (code === 'not_configured' || /OPENAI_BAD_KEY|OPENAI_NO_CREDIT|not set|does not know the model/i.test(text))) return 'AI settings or account'
  if (code === 'unauthorized' || code === 'not_connected' || code === 'linkedin_expired' || /refused the access|refused your connection|\(401\)|expired|not connected/i.test(text)) return 'Authentication'
  if (code === 'linkedin_forbidden' || code === 'comment_not_allowed' || /\(403\)|did not allow/i.test(text)) return 'Permissions'
  if (r.kind === 'ai') {
    if (code === 'ai_busy' || code === 'busy' || /rate limit|took longer|could not reach|\(429\)/i.test(text)) return 'AI provider busy'
    if (code === 'server_error' || /^status_5/.test(code)) return 'Server'
    return 'AI processing'
  }
  if (code === 'linkedin_rate_limited' || /\(429\)|rate limit/i.test(text)) return 'API limits'
  if (code === 'server_error' || code === 'not_configured') return 'Server'
  return 'Platform integration'
}

/** What happened next: retries inside the request, and the next try of the same thing. */
export function retryLabel(r: { kind: 'ai' | 'publish'; attempts: number; later_status: string | null; later_at: string | null }): string {
  const tried = r.kind === 'ai'
    ? (r.attempts > 1 ? `AI called ${r.attempts} times in this request` : r.attempts === 0 ? 'Stopped before the AI was called' : 'AI called once')
    : (r.attempts > 1 ? `Attempt ${r.attempts}` : 'First attempt')
  if (!r.later_status) return `${tried}. Not tried again yet.`
  return `${tried}. Tried again: ${failureStatusLabel(r.later_status).toLowerCase()}.`
}
