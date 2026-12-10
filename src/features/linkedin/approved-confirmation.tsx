import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, Loader2, Pencil, Send, Undo2 } from 'lucide-react'
import { useLinkedInConnection } from '@/features/linkedin/use-linkedin-connection'
import {
  LINKEDIN_ERROR_TEXT, LinkedInError, isExpired, linkedInFunctionIsCurrent, publishToLinkedIn, undoRepost, type LinkedInErrorCode,
} from '@/features/linkedin/linkedin-service'
import { CancelledNotice, ScheduledBox } from '@/features/linkedin/linkedin-components'
import { useConnectAction } from '@/features/linkedin/use-connect-action'
import { PostImageGrid } from '@/features/linkedin/post-image-grid'
import { PlatformLogo } from '@/components/ui/platform-logo'
import { imagePreviewUrl, type PostImageItem } from '@/features/content/api/image-service'
import type { PostAttachment } from '@/features/content/api/media-service'
import { AttachmentCard } from '@/features/capture/post-attachment'
import { fetchComments } from '@/features/content/api/comments-service'
import {
  SCHEDULE_ERROR_TEXT, SCHEDULE_MIN_LEAD_MIN, ScheduleError, cancelSchedule, checkScheduleTime, fromLocalInput, schedulePost, suggestedTime, timeZoneName, toLocalInput,
  type ScheduleErrorCode,
} from '@/features/content/api/schedule-service'

const primaryBtn =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--color-primary-dark)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50'
const outlineBtn =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-primary)] bg-[var(--color-surface)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-dark)] disabled:cursor-not-allowed disabled:opacity-50'

/**
 * HPD-177 (owner, 30 Nov 2026): the approved LinkedIn post as one final check, not another editing screen.
 * One card shows exactly what goes out: the text, the image(s) or attachment, and the approved follow-up
 * comments under it with how many. Three actions only: Schedule, Publish now (one tap; this screen is the
 * check) and Back to edit (the post stays Approved). Publishing and scheduling use the same calls as before.
 */
export function ApprovedConfirmation({
  postId, ideaId, text, images, attachment, followUps, scheduledFor, note, repost = false, onTakenBack, onBackToEdit, onScheduleChange, onPublished,
}: {
  /** HPD-209: after Post again, the buttons read Repost now and Reschedule (same actions). */
  repost?: boolean
  /** Take it back (owner, 10 Dec 2026): after Post again, back to Posted with the old link. */
  onTakenBack?: (url: string | null) => void
  postId: string
  ideaId: string
  text: string
  images: PostImageItem[]
  attachment: PostAttachment | null
  /** Whether follow-up comments are switched on in Settings. */
  followUps: boolean
  /** Set when the post is already scheduled. */
  scheduledFor: string | null
  /** For example "Scheduled for ..., your preferred posting time." after Approve. */
  note?: string | null
  onBackToEdit: () => void
  onScheduleChange: (scheduledFor: string | null) => void
  /** After posting. `problem` is a plain sentence when LinkedIn did not take everything. */
  onPublished: (url: string | null, problem?: string) => void
}) {
  const connection = useLinkedInConnection()
  const { busy: connecting, error: connectError, connect } = useConnectAction(`/dashboard/capture?idea=${ideaId}`)
  const comments = useQuery({ queryKey: ['comments', postId], queryFn: () => fetchComments(postId), enabled: followUps, retry: 1 })
  const [imageUrls, setImageUrls] = useState<(string | null)[]>([])
  const [when, setWhen] = useState(() => toLocalInput(suggestedTime()))
  const [busy, setBusy] = useState<'publish' | 'schedule' | 'takeback' | null>(null)
  const [slow, setSlow] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // A scheduling problem is shown under the schedule card (now at the top), others near the buttons.
  const [errorAt, setErrorAt] = useState<'schedule' | 'actions'>('actions')

  const imageKey = images.map((img) => img.path).join('|')
  useEffect(() => {
    let live = true
    void Promise.all(images.map((img) => imagePreviewUrl(img.path).catch(() => null))).then((urls) => { if (live) setImageUrls(urls) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageKey])

  const approved = (comments.data ?? []).filter((c) => c.included && c.status === 'approved')
  const notApproved = (comments.data ?? []).filter((c) => c.included && c.status === 'draft').length
  const c = connection.data
  const connected = Boolean(c) && !isExpired(c!)
  const name = c?.name?.trim() || 'You'

  async function takeBack() {
    setErrorAt('actions')
    setBusy('takeback')
    setError(null)
    try {
      onTakenBack?.(await undoRepost(postId))
    } catch (e) {
      setError(e instanceof Error ? e.message : LINKEDIN_ERROR_TEXT.unknown)
      setBusy(null)
    }
  }

  const takeBackBtn = repost && onTakenBack && (
    <button type="button" className={`${outlineBtn} h-12 px-6 text-base`} onClick={takeBack} disabled={busy !== null}>
      {busy === 'takeback' ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Undo2 size={18} aria-hidden="true" />}
      Take it back
    </button>
  )

  async function publish() {
    setErrorAt('actions')
    setBusy('publish')
    setError(null)
    setSlow(false)
    const timer = setTimeout(() => setSlow(true), 8000)
    try {
      if (!(await linkedInFunctionIsCurrent(images.length, Boolean(attachment)))) {
        setError('Posting to LinkedIn is being updated right now. Nothing was posted, so your post is safe. Please try again a little later.')
        return
      }
      // HPD-206: a scheduled post can go out now. Its time is cleared first, so it is never posted twice.
      if (scheduledFor) {
        try {
          await cancelSchedule(postId)
        } catch (e) {
          setError(SCHEDULE_ERROR_TEXT[e instanceof ScheduleError ? e.code : 'unknown'])
          return
        }
        onScheduleChange(null)
      }
      const res = await publishToLinkedIn(postId)
      const sent = typeof res.images === 'number' ? res.images : res.image ? 1 : 0
      const missing = attachment ? res.attachment === false : sent < images.length
      onPublished(res.url, missing
        ? 'LinkedIn reported the post went out without everything you attached. Please check the post on LinkedIn.'
        : res.warning ? 'It is live on LinkedIn, but Hiba could not update its status. Refresh to see it.' : undefined)
    } catch (e) {
      const code: LinkedInErrorCode = e instanceof LinkedInError ? e.code : 'unknown'
      if (code === 'already_published') onPublished(e instanceof LinkedInError ? e.detail ?? null : null)
      else setError(LINKEDIN_ERROR_TEXT[code])
      if (code === 'linkedin_expired' || code === 'not_connected') void connection.refetch()
    } finally {
      clearTimeout(timer)
      setBusy(null)
    }
  }

  async function schedule() {
    const at = fromLocalInput(when)
    const problem: ScheduleErrorCode | null = checkScheduleTime(at)
    setErrorAt('schedule')
    if (problem) { setError(SCHEDULE_ERROR_TEXT[problem]); return }
    setBusy('schedule')
    setError(null)
    try {
      onScheduleChange(await schedulePost(postId, at!))
    } catch (e) {
      setError(SCHEDULE_ERROR_TEXT[e instanceof ScheduleError ? e.code : 'unknown'])
    } finally {
      setBusy(null)
    }
  }

  return (
    <section aria-labelledby="final-check-title">
      <h2 id="final-check-title" className="mb-1 text-lg font-semibold text-[var(--color-text-primary)]">Final check</h2>
      <p className="mb-3 text-sm text-[var(--color-text-secondary)]">
        This is exactly what goes out <strong>publicly</strong> on your LinkedIn{c?.name ? ` (${c.name})` : ''}.
      </p>
      {note && <p role="status" className="mb-3 text-sm text-[var(--color-primary-dark)]">{note}</p>}

      {/* Owner, 5 Dec 2026 (HPD-190): the schedule card comes first, before the post itself. */}
      {scheduledFor ? (
        <div className="mb-3">
          <ScheduledBox postId={postId} scheduledFor={scheduledFor} followUps={followUps} onChange={onScheduleChange} />
        </div>
      ) : connected && (
        <div className="mb-3">
          {/* The date picker is in plain sight, large, on a light green panel (owner, 30 Nov 2026). */}
          <div className="rounded-[var(--radius-md)] border-2 border-[var(--color-primary-light)] bg-[var(--color-primary-soft)]/70 p-4">
            <label htmlFor={`when-${postId}`} className="flex items-center gap-2 text-base font-semibold text-[var(--color-ink)]">
              <CalendarClock size={20} aria-hidden="true" /> Schedule: when should it go out?
            </label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input id={`when-${postId}`} type="datetime-local" value={when} min={toLocalInput(new Date(Date.now() + SCHEDULE_MIN_LEAD_MIN * 60_000))}
                onChange={(e) => { setWhen(e.target.value); setError(null) }}
                className="h-12 w-full flex-1 rounded-[var(--radius-sm)] border-2 border-[var(--color-primary)] bg-white px-3 text-base font-medium text-[var(--color-text-primary)]" />
              <button type="button" className={`${outlineBtn} h-12 border-2 px-6 text-base`} onClick={schedule} disabled={busy !== null}>
                {busy === 'schedule' ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" /> Scheduling...</> : <><CalendarClock size={18} aria-hidden="true" /> {repost ? 'Reschedule' : 'Schedule'}</>}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[var(--color-text-secondary)]">In your time zone ({timeZoneName()}). Hiba posts it then, even if you are offline.</p>
            {error && errorAt === 'schedule' && <p role="alert" className="mt-2 text-sm text-[var(--color-error)]">{error}</p>}
          </div>
        </div>
      )}

      {/* The one preview card: the post as LinkedIn shows it, with its follow-up comments under it. */}
      <article className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-white shadow-sm">
        <header className="flex items-center gap-2 px-3 pt-3">
          <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-sm font-bold text-[var(--color-primary-dark)]">
            {name.charAt(0).toUpperCase()}
          </span>
          <span className="flex-1 text-sm font-semibold text-[var(--color-text-primary)]">{name}</span>
          <PlatformLogo platform="linkedin" size={18} />
        </header>
        <p className="whitespace-pre-line break-words px-3 pt-2 text-sm text-[var(--color-text-primary)]">{text}</p>
        {images.length > 0 && (
          <div className="mt-3">
            <PostImageGrid images={images.map((img, i) => ({ key: img.path, url: imageUrls[i] ?? null, alt: img.alt ?? '' }))} />
          </div>
        )}
        {attachment && <div className="px-3 pt-3"><AttachmentCard postId={postId} attachment={attachment} editable={false} /></div>}

        {followUps && (
          <div className="mt-3 border-t border-[var(--color-border)] px-3 py-3">
            {comments.isLoading ? (
              <p className="text-sm text-[var(--color-text-secondary)]">Loading your follow-up comments...</p>
            ) : comments.isError ? (
              <p className="text-sm text-amber-900">Your follow-up comments could not be loaded just now. Only approved comments are ever posted.</p>
            ) : approved.length === 0 ? (
              <p className="text-sm text-[var(--color-text-secondary)]">No follow-up comments.</p>
            ) : (
              <>
                <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                  {approved.length} follow-up comment{approved.length === 1 ? '' : 's'}, posted under it one by one
                </p>
                <ol className="mt-2 space-y-2">
                  {approved.map((cm) => (
                    <li key={cm.id} className="flex gap-2">
                      <span aria-hidden="true" className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-xs font-bold text-[var(--color-primary-dark)]">
                        {name.charAt(0).toUpperCase()}
                      </span>
                      <p className="min-w-0 flex-1 whitespace-pre-line break-words rounded-[var(--radius-md)] bg-[var(--color-bg-light-green)] px-3 py-2 text-sm text-[var(--color-text-primary)]">
                        {cm.body}
                      </p>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {notApproved > 0 && (
              <p className="mt-2 text-xs text-amber-900">
                {notApproved} more comment{notApproved === 1 ? ' is' : 's are'} not approved and will not be posted. Use Back to edit to approve {notApproved === 1 ? 'it' : 'them'}.
              </p>
            )}
          </div>
        )}
      </article>

      <CancelledNotice />

      {connection.isLoading ? (
        <p className="mt-4 text-sm text-[var(--color-text-secondary)]">Checking your LinkedIn connection...</p>
      ) : connection.isError ? (
        <p role="alert" className="mt-4 text-sm text-[var(--color-error)]">
          We could not check your LinkedIn connection.{' '}
          <button type="button" className="font-semibold underline" onClick={() => connection.refetch()}>Try again</button>
        </p>
      ) : !connected ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" className={primaryBtn} onClick={connect} disabled={connecting}>
            {connecting ? 'Opening LinkedIn...' : c ? 'Reconnect LinkedIn' : 'Connect LinkedIn'}
          </button>
          <button type="button" className={outlineBtn} onClick={onBackToEdit}><Pencil size={16} aria-hidden="true" /> Back to edit</button>
          {takeBackBtn}
          <p className="w-full text-xs text-[var(--color-text-secondary)]">
            {c ? 'Your LinkedIn connection expired. Reconnect, and you will come straight back here.' : 'Connect once, and you will come straight back to this post.'}
          </p>
          {connectError && <p role="alert" className="w-full text-sm text-[var(--color-error)]">{LINKEDIN_ERROR_TEXT[connectError]}</p>}
        </div>
      ) : (
        <>
          {/* Owner, 7 Dec 2026 (HPD-206): Publish now under the post, on the left; also for a scheduled post. */}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-start">
            <button type="button" className={`${primaryBtn} h-12 px-6 text-base`} onClick={publish} disabled={busy !== null}>
              {busy === 'publish' ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Send size={18} aria-hidden="true" />}
              {busy === 'publish' ? 'Posting...' : repost ? 'Repost now' : 'Publish now'}
            </button>
            <button type="button" className={`${outlineBtn} h-12 px-6 text-base`} onClick={onBackToEdit} disabled={busy !== null}>
              <Pencil size={18} aria-hidden="true" /> Back to edit
            </button>
            {takeBackBtn}
          </div>
        </>
      )}

      {busy === 'publish' && slow && <p role="status" className="mt-2 text-xs text-[var(--color-text-secondary)]">Still waiting for LinkedIn. Please keep this page open.</p>}
      {error && errorAt === 'actions' && <p role="alert" className="mt-2 text-sm text-[var(--color-error)]">{error}</p>}
      {!scheduledFor && <p className="mt-3 text-xs text-[var(--color-text-secondary)]">Live posts on LinkedIn cannot be deleted by Hiba.</p>}
    </section>
  )
}
