import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useBlocker, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Bookmark, Check, Copy, Eye, Loader2, Mic, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { clsx } from 'clsx'
import { useSession } from '@/features/auth/use-session'
import { SignInAgainButton } from '@/features/auth/components/sign-in-again-button'
import { useOnline } from '@/features/onboarding/use-online'
import { useSpeechInput } from '@/features/onboarding/use-speech-input'
import { RecordingPanel } from '@/features/voice/recording-panel'
import { insertSpoken } from '@/features/voice/insert-spoken'
import { Banner } from '@/components/ui/banner'
import { Card, SkeletonCard } from '@/components/ui/card'
import { Modal } from '@/components/ui/modal'
import { StatusBadge } from '@/components/ui/status-badge'
import { RewriteBox, VersionHistory } from '@/features/capture/rewrite-and-versions'
import { LinkedInPublishPanel } from '@/features/linkedin/linkedin-components'
import { ApprovedConfirmation } from '@/features/linkedin/approved-confirmation'
import { SCHEDULE_ERROR_TEXT, ScheduleError, backToApproved } from '@/features/content/api/schedule-service'
import { PostMedia, type PostMediaHandle } from '@/features/capture/post-attachment'
import { AttachmentMenu } from '@/features/capture/attachment-menu'
import { PostTextBox } from '@/features/capture/post-text-box'
import { attachChoices } from '@/features/capture/attachment-choices'
import { IMAGE_MAX_COUNT, addImages, imageFields, imagesOf } from '@/features/content/api/image-service'
import { imageForPost, loadAutoImages, notesForServer } from '@/features/images/auto-images'
import { getLocalFile, listLocalImages } from '@/lib/local-images'
import { AngleChooser } from '@/features/capture/angle-chooser'
import { TopicStarters } from '@/features/capture/topic-starters'
import { CommentsPanel } from '@/features/capture/comments-panel'
import { COMMENTS_MAX, approveComments, generateComments } from '@/features/content/api/comments-service'
import { LeftToday } from '@/features/content/left-today'
import { ALLOWANCES_KEY, useDraftPlatforms } from '@/features/content/use-allowances'
import { useProfile } from '@/features/onboarding/use-profile'
import { readPrefs } from '@/features/onboarding/steps'
import { canTakeBack, fetchLinkedInConnection, isExpired } from '@/features/linkedin/linkedin-service'
import { fetchCalendarPosts, formatWhen, scheduleNextFree } from '@/features/content/api/schedule-service'
import { AUTO_PUBLISH, candidateSlots } from '@/features/content/auto-schedule'
import { DeletePostDialog } from '@/features/library/delete-post-dialog'
import { clearCaptureDraft, loadCaptureDraft, saveCaptureDraft } from '@/features/capture/capture-draft'
import {
  SAVED_IDEAS_KEY, deleteSavedIdea, saveIdeaForLater, AWAITING_REVIEW, ContentError, ERROR_TEXT, IDEA_MAX, PLATFORMS, STATUS_LABELS, approvePost, countText, lengthCheck, cleanIdea, fetchIdea, generateAutoDrafts, generateDrafts, saveIdea,
  restoreVersion, savePostBody, archivePost, restorePost, wasPublished, type ContentErrorCode, type Platform, type Post, type PostVersion,
} from '@/features/content/api/content-service'
import { showSuccess } from '@/components/ui/show-success'
import { PlatformLogo } from '@/components/ui/platform-logo'
import { SwipeRow } from '@/components/ui/swipe-row'

type Phase = 'loading' | 'write' | 'working' | 'drafts'
type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

const primaryBtn =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--color-primary-dark)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50'
const outlineBtn =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-dark)] disabled:cursor-not-allowed disabled:opacity-50'

const codeOf = (e: unknown): ContentErrorCode => (e instanceof ContentError ? e.code : 'unknown')
const order = (p: Platform) => PLATFORMS.findIndex((x) => x.id === p)

/** What publishing looks like for each platform until accounts can be connected. */
const NEXT_STEP: Record<Platform, string> = {
  linkedin: 'Post it to your LinkedIn profile now, or copy it and post it yourself.',
  x: 'Copy it and post it on X yourself.',
  substack: 'Substack has no automatic posting. Copy it and paste it into a new Substack post.',
}

function countLabel(platform: Platform, body: string) {
  return lengthCheck(platform, body)
}

/**
 * Publish automatically: puts the LinkedIn post on the calendar at the preferred posting time, on the
 * next free day. HPD-215: a new automatic draft goes straight from Draft to Scheduled (no Approve);
 * HPD-163: a post approved by hand in this mode is scheduled the same way. The database claims the
 * day, so two devices never take the same one. If it cannot happen, the post stays as it was.
 */
async function autoSchedule(postId: string, workingPrefs: string | string[] | undefined, draft = false): Promise<{ at?: string; note: string }> {
  const stays = draft ? ' It is saved in your drafts.' : ''
  try {
    const connection = await fetchLinkedInConnection()
    if (!connection || isExpired(connection)) return { note: `Connect LinkedIn in Settings so Hiba can schedule your posts automatically.${stays}` }
    const prefs = readPrefs(workingPrefs)
    const busy = (await fetchCalendarPosts(0))
      .filter((p) => p.status === 'scheduled' && p.scheduled_for).map((p) => new Date(p.scheduled_for!))
    const slots = candidateSlots({ now: new Date(), postingTime: prefs.postingTime, timeZone: prefs.timezone, busy, days: prefs.postingDays })
    const at = slots.length ? await scheduleNextFree(postId, slots, prefs.timezone) : null
    if (!at) return { note: draft ? 'It could not be scheduled automatically. It is saved in your drafts.' : 'It could not be scheduled automatically. Choose a time below.' }
    return { at, note: `Scheduled for ${formatWhen(at)}, your next preferred day and time.` }
  } catch {
    return { note: draft ? 'It could not be scheduled automatically. It is saved in your drafts.' : 'It could not be scheduled automatically. Choose a time below.' }
  }
}

export function CapturePage() {
  const { session } = useSession()
  const userId = session?.user.id
  const online = useOnline()
  const queryClient = useQueryClient()
  // Follow-up comments are on unless switched off in Settings.
  const { data: profile } = useProfile(userId)
  const followUps = profile?.onboarding?.followUpComments !== 'off'
  // HPD-215: "Publish automatically" writes, then schedules, without Approve.
  const automatic = profile?.onboarding?.approval === AUTO_PUBLISH
  const [params, setParams] = useSearchParams()
  const ideaParam = params.get('idea')
  // HPD-171: opened from Posts > Saved ideas. It leaves that list once posts are drafted from it.
  const [openedSavedId, setOpenedSavedId] = useState<string | null>(() => (params.get('from') === 'saved' ? params.get('idea') : null))
  const [savingLater, setSavingLater] = useState(false)

  const [phase, setPhase] = useState<Phase>(ideaParam ? 'loading' : 'write')
  const [text, setText] = useState(() => loadCaptureDraft(userId)?.text ?? '')
  const [ideaId, setIdeaId] = useState<string | null>(() => ideaParam ?? loadCaptureDraft(userId)?.ideaId ?? null)
  const [savedText, setSavedText] = useState<string | null>(null)
  const [source, setSource] = useState<'typed' | 'voice'>('typed')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [limitNotice, setLimitNotice] = useState<string | null>(null)
  const [error, setError] = useState<ContentErrorCode | null>(null)
  // The AI's question when an idea is too unclear to write about (owner rule: ask, do not guess).
  const [clarify, setClarify] = useState<string | null>(null)
  const [slow, setSlow] = useState(false)
  const [posts, setPosts] = useState<Post[]>([])
  const [tab, setTab] = useState<Platform>('linkedin')
  // Where posts go is set in Settings only (owner, 5 Dec 2026, HPD-187): no second choice on this screen.
  const defaultPlatforms = useDraftPlatforms(Boolean(userId))
  // LinkedIn only during testing (owner, 5 Dec 2026, HPD-196), whatever was saved earlier.
  const platforms: Platform[] = defaultPlatforms.isSuccess ? ['linkedin'] : []
  const [adding, setAdding] = useState<Platform | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [copied, setCopied] = useState<'ok' | 'failed' | null>(null)
  const [approving, setApproving] = useState(false)
  // Publish automatically (HPD-163): what happened after Approve, for the post it applies to.
  const [autoNote, setAutoNote] = useState<{ postId: string; text: string } | null>(null)
  /** HPD-209: posts being posted again, whose final check reads Repost now and Reschedule. */
  const [reposting, setReposting] = useState<string[]>([])
  // HPD-177: approved LinkedIn posts open on the final check; these were reopened with Back to edit.
  const [editingApproved, setEditingApproved] = useState<string[]>([])
  // HPD-57: archive, restore and permanent delete of the open post.
  const [lifecycle, setLifecycle] = useState<{ busy: boolean; confirmScheduled: boolean; deleteOpen: boolean; message: string | null; error: string | null }>(
    { busy: false, confirmScheduled: false, deleteOpen: false, message: null, error: null },
  )
  const navigate = useNavigate()
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // HPD-53: the edit waiting to be saved, so it is never dropped when the person leaves.
  const pending = useRef<Post | null>(null)
  const loadedIdea = useRef<string | null>(null)
  const mediaRef = useRef<PostMediaHandle>(null)

  // HPD-188: the microphone in the draft editor adds to the draft where the cursor was, never replacing text.
  const caret = useRef<number | null>(null)
  const ideaBox = useRef<HTMLTextAreaElement>(null)
  // HPD-206: the idea box grows with its text (like a chat box), so the whole idea is always in view.
  useEffect(() => {
    const box = ideaBox.current
    if (!box) return
    box.style.height = 'auto'
    box.style.height = `${box.scrollHeight}px`
  }, [text])
  const activeRef = useRef<Post | undefined>(undefined)
  const draftSpeech = useSpeechInput(
    useCallback((heard: string) => {
      const post = activeRef.current
      if (!post) return
      const next = insertSpoken(post.body, heard, caret.current)
      caret.current = next.caret
      editActiveRef.current?.({ body: next.text })
    }, []),
  )
  const editActiveRef = useRef<((change: Partial<Pick<Post, 'title' | 'body'>>) => void) | null>(null)

  const [voiceSlow, setVoiceSlow] = useState(false)
  // HPD-215 (owner, 13 Dec 2026): after Stop, once the recording is text, drafting starts by itself.
  const draftAfterVoice = useRef(false)
  const speech = useSpeechInput(
    useCallback((heard: string) => {
      draftAfterVoice.current = true
      setSource('voice')
      setFieldError(null)
      setText((t) => {
        const joined = t.trim() ? `${t.trimEnd()} ${heard.trim()}` : heard.trim()
        if (joined.length > IDEA_MAX) {
          setLimitNotice(`Your idea reached the ${IDEA_MAX} character limit, so the last words you said were not added.`)
        }
        return joined.slice(0, IDEA_MAX)
      })
    }, []),
    // Kept on this device until its text arrives (HPD-197).
    { keepAs: userId ? `${userId}:capture-idea` : null },
  )

  // From Home (HPD-191): "Record an idea" starts the microphone, "Type it instead" puts the cursor in the box.
  // If the browser does not allow starting the microphone this way, the microphone button is there to tap.
  const startedFromHome = useRef(false)
  useEffect(() => {
    const start = params.get('start')
    if (!start || startedFromHome.current || phase !== 'write') return
    startedFromHome.current = true
    if (start === 'voice' && speech.supported && !speech.listening && !speech.transcribing) speech.toggle()
    if (start === 'type') document.getElementById('idea')?.focus()
    setParams((p) => { p.delete('start'); return p }, { replace: true })
  }, [params, phase, speech, setParams])

  // After the AI asks a question, put the cursor in the idea box so the answer can be added straight away.
  useEffect(() => {
    if (clarify && phase === 'write') document.getElementById('idea')?.focus()
  }, [clarify, phase])

  // Slow network while turning a recording into text: say so after 10 seconds.
  useEffect(() => {
    setVoiceSlow(false)
    if (!speech.transcribing) return
    const t = setTimeout(() => setVoiceSlow(true), 10_000)
    return () => clearTimeout(t)
  }, [speech.transcribing])

  // Keep the idea on this device while the user works, so nothing is lost.
  useEffect(() => {
    if (phase === 'write' || phase === 'working') saveCaptureDraft(userId, { text, ideaId })
  }, [userId, text, ideaId, phase])

  // Opening an existing idea from Home (?idea=...).
  useEffect(() => {
    if (!ideaParam || !userId || loadedIdea.current === ideaParam) return
    let cancelled = false
    setPhase('loading')
    setError(null)
    fetchIdea(ideaParam)
      .then((idea) => {
        if (cancelled) return
        loadedIdea.current = idea.id
        setIdeaId(idea.id)
        setText(idea.body)
        setSavedText(idea.body)
        const sorted = [...idea.posts].sort((a, b) => order(a.platform) - order(b.platform))
        setPosts(sorted)
        // Opening one post from the Posts page (?platform=...) shows that post first.
        const wanted = params.get('platform')
        setTab(sorted.find((p) => p.platform === wanted)?.platform ?? sorted[0]?.platform ?? 'linkedin')
        setPhase(sorted.length ? 'drafts' : 'write')
      })
      .catch((e) => {
        if (cancelled) return
        setError(codeOf(e))
        setPhase('write')
      })
    return () => {
      cancelled = true
    }
    // Only the idea and user decide when to load; the platform is read once at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ideaParam, userId])

  // Leaving the page within a second of typing: save the last edit straight away.
  useEffect(() => () => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const last = pending.current
    if (last) void savePostBody(last.id, last.title, last.body).catch(() => {})
  }, [])

  const unsaved = saveState === 'saving' || saveState === 'failed'

  // Closing or reloading the tab with unsaved edits: the browser asks first.
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  // After each recording is turned into text, refresh what is left today.
  useEffect(() => {
    if (!speech.transcribing) void queryClient.invalidateQueries({ queryKey: ALLOWANCES_KEY })
  }, [speech.transcribing, queryClient])

  // HPD-215: the recording has become text in the idea box, so draft it now (the same as tapping
  // Draft my post). A typed idea still needs that one tap; Hiba cannot know when typing is done.
  useEffect(() => {
    if (!draftAfterVoice.current || speech.listening || speech.transcribing || phase !== 'write') return
    draftAfterVoice.current = false
    void makePosts()
    // Runs when the spoken text arrives; makePosts reads the latest idea text itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, speech.listening, speech.transcribing, phase])

  // Moving to another page in Hiba after a save failed: ask before leaving.
  const blocker = useBlocker(saveState === 'failed')

  /**
   * HPD-218: an automatic post's follow-up comments, written and approved here when the server could
   * not fit them into the drafting request. If this fails, the person can still write them on the post.
   */
  async function autoComments(ideaId: string, postId: string) {
    try {
      const written = await generateComments(ideaId, postId, COMMENTS_MAX)
      await approveComments(written.filter((c) => c.status === 'draft').map((c) => c.id))
    } catch { /* the comments panel offers to write them */ }
    void queryClient.invalidateQueries({ queryKey: ['comments', postId] })
    void queryClient.invalidateQueries({ queryKey: ALLOWANCES_KEY })
  }

  /** The person's approved images for automatic posts, without any deleted from the library since. */
  async function autoImageSet(uid: string) {
    try {
      const known = new Set((await listLocalImages(uid)).map((i) => i.id))
      const set = loadAutoImages(uid, known)
      return set.items.length ? set : null
    } catch {
      return null
    }
  }

  /** Puts one approved image on the automatic post. Best effort: the post still goes out without it. */
  async function attachAutoImage(uid: string, post: Post, imageId: string | null, set: { items: { id: string; note: string }[] }): Promise<Post | null> {
    if (!imageId || imagesOf(post).length) return null
    try {
      const file = await getLocalFile(imageId)
      const note = set.items.find((i) => i.id === imageId)?.note ?? null
      const images = await addImages(uid, post.id, [], [file], [note])
      return { ...post, ...imageFields(images) }
    } catch {
      return null
    }
  }

  async function makePosts() {
    if (speech.listening || speech.transcribing) {
      setFieldError('Finish your recording first: tap stop, then check the text below.')
      return
    }
    const clean = cleanIdea(text)
    if (!clean) {
      setFieldError('Tell me your idea first. Type it or tap the mic.')
      return
    }
    if (clean.length > IDEA_MAX) {
      setFieldError(`Please keep your idea under ${IDEA_MAX} characters.`)
      return
    }
    if (!online) {
      setError('offline')
      return
    }
    setClarify(null)
    setFieldError(null)
    setError(null)
    setSlow(false)
    setPhase('working')
    const slowTimer = setTimeout(() => setSlow(true), 10_000)
    try {
      // Save the idea first (once per wording), so a drafting failure never loses it.
      let id = ideaId
      if (!id || savedText !== clean) {
        id = await saveIdea(clean, source)
        setIdeaId(id)
        setSavedText(clean)
        saveCaptureDraft(userId, { text: clean, ideaId: id })
      }
      // While Settings is still loading, the server uses the person's saved platforms itself.
      // HPD-215: in "Publish automatically" the post is written with the quality process, then goes
      // straight onto the next free slot (no Approve), unless the AI held it for the person.
      let result: Post[]
      if (automatic) {
        // HPD-223: the images approved for automatic posts (Settings), still in the library.
        const imageSet = userId ? await autoImageSet(userId) : null
        const out = await generateAutoDrafts(id, platforms, imageSet ? notesForServer(imageSet) : [])
        result = out.posts
        let linkedin = out.auto ? result.find((p) => p.platform === 'linkedin') : undefined
        // The chosen image (or the default) goes on before the post is scheduled, so it goes out with it.
        if (linkedin && imageSet && userId) {
          const withImage = await attachAutoImage(userId, linkedin, imageForPost(imageSet, out.image), imageSet)
          if (withImage) {
            linkedin = withImage
            result = result.map((p) => (p.id === withImage.id ? withImage : p))
          }
        }
        if (linkedin && out.hold) {
          setAutoNote({ postId: linkedin.id, text: `Hiba held this post for you to check before it goes out: ${out.hold}` })
        } else if (linkedin && AWAITING_REVIEW.includes(linkedin.status)) {
          const auto = await autoSchedule(linkedin.id, profile?.onboarding?.workingPrefs, true)
          if (auto.at) {
            result = result.map((p) => (p.id === linkedin.id ? { ...p, status: 'scheduled', scheduled_for: auto.at! } : p))
            queryClient.invalidateQueries({ queryKey: ['calendar'] })
          }
          setAutoNote({ postId: linkedin.id, text: auto.note })
          // HPD-218: its follow-up comments, approved so they go out after it. The server writes them
          // with the post; if it ran out of time, they are written here in the background.
          if (followUps && !out.comments) void autoComments(id, linkedin.id)
        }
      } else {
        result = await generateDrafts(id, platforms.length ? { platforms } : undefined)
      }
      if (openedSavedId && openedSavedId !== id) void deleteSavedIdea(openedSavedId).catch(() => {})
      setOpenedSavedId(null)
      void queryClient.invalidateQueries({ queryKey: SAVED_IDEAS_KEY })
      const sorted = [...result].sort((a, b) => order(a.platform) - order(b.platform))
      setPosts(sorted)
      setTab(sorted.find((p) => AWAITING_REVIEW.includes(p.status))?.platform ?? sorted[0]?.platform ?? 'linkedin')
      setPhase('drafts')
      loadedIdea.current = id
      setParams({ idea: id }, { replace: true })
      clearCaptureDraft(userId)
      queryClient.invalidateQueries({ queryKey: ['home-posts'] })
      queryClient.invalidateQueries({ queryKey: ['library'] })
    } catch (e) {
      if (e instanceof ContentError && e.code === 'needs_clarification' && e.detail) {
        setClarify(e.detail)
        setPhase('write')
        return
      }
      setError(codeOf(e))
      setPhase('write')
    } finally {
      clearTimeout(slowTimer)
      void queryClient.invalidateQueries({ queryKey: ALLOWANCES_KEY })
    }
  }

  // Write this idea for a platform it does not have yet (X or Substack, when the person asks).
  async function addPlatform(p: Platform) {
    if (!ideaId || adding) return
    await saveNow()
    setAdding(p)
    setError(null)
    try {
      const result = await generateDrafts(ideaId, { platforms: [p] })
      setPosts([...result].sort((a, b) => order(a.platform) - order(b.platform)))
      setTab(p)
      setCopied(null)
      queryClient.invalidateQueries({ queryKey: ['home-posts'] })
      queryClient.invalidateQueries({ queryKey: ['library'] })
    } catch (e) {
      setError(codeOf(e))
    } finally {
      setAdding(null)
      void queryClient.invalidateQueries({ queryKey: ALLOWANCES_KEY })
    }
  }

  /** HPD-171: keep the idea for later instead of drafting it now (Posts > Saved ideas). */
  async function saveForLater() {
    if (speech.listening || speech.transcribing) {
      setFieldError('Finish your recording first: tap stop, then check your idea.')
      return
    }
    const clean = cleanIdea(text)
    if (!clean) {
      setFieldError('Tell me your idea first. Type it or tap the microphone.')
      return
    }
    if (!online) {
      setError('offline')
      return
    }
    setSavingLater(true)
    setFieldError(null)
    setError(null)
    try {
      // An opened saved idea that was not changed is already saved. A changed one replaces the old copy.
      if (!(openedSavedId && savedText === clean)) {
        await saveIdeaForLater(clean, source)
        if (openedSavedId) await deleteSavedIdea(openedSavedId).catch(() => {})
      }
      startOver()
      showSuccess('Saved for later.')
      void queryClient.invalidateQueries({ queryKey: SAVED_IDEAS_KEY })
    } catch (e) {
      setError(codeOf(e))
    } finally {
      setSavingLater(false)
    }
  }

  function startOver() {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    flushSave()
    speech.cancel()
    clearCaptureDraft(userId)
    setText('')
    setIdeaId(null)
    setSavedText(null)
    setSource('typed')
    setOpenedSavedId(null)
    setPosts([])
    setError(null)
    setFieldError(null)
    setLimitNotice(null)
    setClarify(null)
    setSaveState('idle')
    setCopied(null)
    loadedIdea.current = null
    setParams({}, { replace: true })
    setPhase('write')
  }

  const active = posts.find((p) => p.platform === tab)
  activeRef.current = active
  // Take it back after Post again: also known after a refresh, from the saved old link.
  const takeBackable = useQuery({
    queryKey: ['take-back', active?.id],
    queryFn: () => canTakeBack(active!.id),
    enabled: Boolean(active && active.platform === 'linkedin' && (active.status === 'approved' || active.status === 'scheduled')),
    retry: false,
  })

  function editActive(change: Partial<Pick<Post, 'title' | 'body'>>) {
    if (!active) return
    const next = { ...active, ...change }
    setPosts((list) => list.map((p) => (p.id === active.id ? next : p)))
    setCopied(null)
    setFieldError(null)
    setSaveState('saving')
    pending.current = next
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(flushSave, 1000)
  }

  editActiveRef.current = editActive

  /** HPD-188: keep a copy of the original idea in Posts > Saved ideas, to tell it again another time. */
  async function saveIdeaCopy() {
    const clean = cleanIdea(text)
    if (!clean || savingLater) return
    setSavingLater(true)
    try {
      await saveIdeaForLater(clean, source)
      showSuccess('Idea saved. Find it in Posts, under Saved ideas.')
      void queryClient.invalidateQueries({ queryKey: SAVED_IDEAS_KEY })
    } catch (e) {
      setError(codeOf(e))
    } finally {
      setSavingLater(false)
    }
  }

  function flushSave() {
    const item = pending.current
    if (!item) return
    pending.current = null
    setSaveState('saving')
    savePostBody(item.id, item.title, item.body)
      .then(() => setSaveState((s) => (pending.current ? s : 'saved')))
      .catch(() => {
        // Keep the edit so "Try saving again" and leaving the page can still save it.
        if (!pending.current) pending.current = item
        setSaveState('failed')
      })
  }

  async function approve() {
    if (!active) return
    if (!active.body.trim()) {
      setError(null)
      setFieldError('This draft is empty. Write something or tap "Write it again".')
      return
    }
    const length = lengthCheck(active.platform, active.body)
    if (length.warning) {
      setError(null)
      setFieldError(length.warning)
      return
    }
    setApproving(true)
    setError(null)
    try {
      if (saveTimer.current) clearTimeout(saveTimer.current)
      await approvePost(active.id, active.title, active.body)
      pending.current = null
      setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: 'approved' } : p)))
      setSaveState('saved')
      if (active.platform === 'linkedin' && profile?.onboarding?.approval === AUTO_PUBLISH) {
        const auto = await autoSchedule(active.id, profile.onboarding.workingPrefs)
        if (auto.at) {
          setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: 'scheduled', scheduled_for: auto.at! } : p)))
          queryClient.invalidateQueries({ queryKey: ['calendar'] })
        }
        setAutoNote({ postId: active.id, text: auto.note })
      }
      queryClient.invalidateQueries({ queryKey: ['home-posts'] })
      queryClient.invalidateQueries({ queryKey: ['library'] })
    } catch (e) {
      setError(codeOf(e))
    } finally {
      setApproving(false)
    }
  }

  /** Saves a waiting edit now (throws if it cannot), so a rewrite or version switch starts from it. */
  async function saveNow() {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    const item = pending.current
    if (!item) return
    pending.current = null
    try {
      await savePostBody(item.id, item.title, item.body)
      setSaveState('saved')
    } catch (e) {
      pending.current = item
      setSaveState('failed')
      throw e
    }
  }

  // HPD-50: new version of the open draft, optionally guided. The function keeps the old text.
  async function rewriteActive(guidance: string) {
    if (!active || !ideaId) return
    await saveNow()
    const result = await generateDrafts(ideaId, { platform: active.platform, guidance })
      .finally(() => queryClient.invalidateQueries({ queryKey: ALLOWANCES_KEY }))
    setPosts([...result].sort((a, b) => order(a.platform) - order(b.platform)))
    setSaveState('idle')
    setCopied(null)
    queryClient.invalidateQueries({ queryKey: ['versions', active.id] })
    queryClient.invalidateQueries({ queryKey: ['home-posts'] })
    queryClient.invalidateQueries({ queryKey: ['library'] })
  }

  async function switchVersion(version: PostVersion, all: PostVersion[]) {
    if (!active) return
    await saveNow()
    const current = posts.find((p) => p.id === active.id) ?? active
    await restoreVersion(current, version, all)
    setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, title: version.title, body: version.body } : p)))
    setSaveState('saved')
    setCopied(null)
    queryClient.invalidateQueries({ queryKey: ['home-posts'] })
    queryClient.invalidateQueries({ queryKey: ['library'] })
  }

  function lifecycleError(e: unknown) {
    const code = codeOf(e)
    return code === 'offline' ? 'You are offline. Reconnect, then try again.'
      : code === 'session_expired' ? 'Your session expired. Sign in again, then try again.'
        : code === 'not_found' ? 'This post has changed or was removed. Reload the page.'
          : 'Something went wrong. Please try again.'
  }

  function refreshLists() {
    queryClient.invalidateQueries({ queryKey: ['home-posts'] })
    queryClient.invalidateQueries({ queryKey: ['library'] })
  }

  async function archiveActive() {
    if (!active) return
    setLifecycle((l) => ({ ...l, busy: true, error: null, message: null }))
    try {
      await saveNow()
      await archivePost(active.id)
      setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: 'archived', scheduled_for: null } : p)))
      setLifecycle((l) => ({ ...l, busy: false, confirmScheduled: false,
        message: wasPublished(active) ? 'Archived. It stays on LinkedIn; only Hiba hides it.' : 'Archived. It is hidden from your lists.' }))
      refreshLists()
    } catch (e) {
      setLifecycle((l) => ({ ...l, busy: false, error: lifecycleError(e) }))
    }
  }

  async function restoreActive() {
    if (!active) return
    setLifecycle((l) => ({ ...l, busy: true, error: null, message: null }))
    try {
      const back = await restorePost(active.id)
      setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: back } : p)))
      setLifecycle((l) => ({ ...l, busy: false, message: `Restored. It is back as ${STATUS_LABELS[back]}.` }))
      refreshLists()
    } catch (e) {
      setLifecycle((l) => ({ ...l, busy: false, error: lifecycleError(e) }))
    }
  }

  function afterDelete() {
    if (!active) return
    const text = wasPublished(active) ? 'Post deleted from Hiba for good. It is still on LinkedIn.' : 'Post deleted for good.'
    const remaining = posts.filter((p) => p.id !== active.id)
    refreshLists()
    if (!remaining.length) {
      clearCaptureDraft(userId)
      navigate('/dashboard/library', { state: { notice: text } })
      return
    }
    setPosts(remaining)
    setTab(remaining[0].platform)
    setLifecycle({ busy: false, confirmScheduled: false, deleteOpen: false, message: text, error: null })
  }

  async function copyActive() {
    if (!active) return
    const content = active.title ? `${active.title}\n\n${active.body}` : active.body
    try {
      await navigator.clipboard.writeText(content)
      setCopied(null)
      showSuccess('Copied. Paste it wherever you like.')
    } catch {
      setCopied('failed')
    }
  }

  const errorBanner = error && (
    <Banner
      tone={error === 'offline' || error === 'rate_limited' || error === 'daily_limit' || error === 'ai_busy' ? 'warning' : 'error'}
      action={
        error === 'session_expired' ? (
          <SignInAgainButton />
        ) : error === 'not_found' ? (
          <button type="button" className="font-semibold underline" onClick={startOver}>Start a new idea</button>
        ) : phase === 'write' && (error === 'ai_failed' || error === 'ai_busy' || error === 'unknown' || error === 'not_configured') ? (
          <button type="button" className="font-semibold underline" onClick={makePosts} disabled={!online}>
            Try again
          </button>
        ) : undefined
      }
    >
      {ERROR_TEXT[error]}
    </Banner>
  )

  const leaveDialog = blocker.state === 'blocked' && (
    <Modal role="alertdialog" labelledBy="leave-title" onClose={() => blocker.reset?.()}
      className="w-full max-w-sm rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 shadow-xl">
      <h2 id="leave-title" className="text-lg font-semibold text-[var(--color-text-primary)]">Your latest changes are not saved</h2>
      <p className="mt-2 text-sm text-[var(--color-text-secondary)]">
        If you leave now, your most recent edit to this draft may be lost.
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={outlineBtn} onClick={() => blocker.reset?.()}>Stay and try again</button>
        <button type="button" className={primaryBtn} onClick={() => blocker.proceed?.()}>Leave anyway</button>
      </div>
    </Modal>
  )

  if (phase === 'loading') {
    return (
      <div>
        <h1 className="sr-only">Capture</h1>
        <SkeletonCard lines={4} />
      </div>
    )
  }

  if (phase === 'working') {
    return (
      <div>
        <h1 className="sr-only">Capture</h1>
        <Card role="status">
          <h2 className="mb-1 flex items-center gap-2 text-lg font-semibold text-[var(--color-text-primary)]">
            <Loader2 className="animate-spin" size={20} aria-hidden="true" /> Turning your idea into posts...
          </h2>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {slow ? 'Still working. Your connection seems slow, please keep this page open.' : 'This can take a few seconds.'}
          </p>
        </Card>
        <SkeletonCard />
      </div>
    )
  }

  if (phase === 'drafts' && active) {
    const count = countLabel(active.platform, active.body)
    const isApproved = !AWAITING_REVIEW.includes(active.status)
    // HPD-171 (owner, 25 Nov 2026): the text stays editable, also while working on the comments under it,
    // until the post is on LinkedIn. Editing keeps the status; the new text is what gets posted.
    const locked = active.status === 'published' || active.status === 'archived'
    // Owner, 25 Nov 2026: wherever the text can be edited, attachments can be added too (people often remember
    // the image late). The publisher reads the images when it posts, so a scheduled post sends the latest ones.
    const mediaEditable = !locked
    const canAttach = active.platform === 'linkedin' && Boolean(userId) && mediaEditable
    const anyDraft = posts.some((p) => AWAITING_REVIEW.includes(p.status))
    // Swipe right to left when they do not all fit (owner, 25 Nov 2026).
    const platformTabs = (withAdd: boolean) => (
      <SwipeRow role="tablist" aria-label="Platforms" className="mb-3">
        {posts.map((p) => (
          <button
            key={p.id}
            role="tab"
            type="button"
            aria-selected={p.platform === tab}
            onClick={() => {
              setTab(p.platform)
              setCopied(null)
              setFieldError(null)
              setLifecycle({ busy: false, confirmScheduled: false, deleteOpen: false, message: null, error: null })
            }}
            className={clsx(
              'flex items-center gap-1.5 whitespace-nowrap rounded-full border px-4 py-1.5 text-sm shadow-sm',
              p.platform === tab
                ? 'border-[var(--color-primary)] bg-[var(--color-surface)] font-semibold text-[var(--color-primary-dark)] ring-2 ring-[var(--color-primary-light)]'
                : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)]',
            )}
          >
            <PlatformLogo platform={p.platform} />
            {PLATFORMS.find((x) => x.id === p.platform)?.name}
            {!AWAITING_REVIEW.includes(p.status) && <Check size={14} aria-label={STATUS_LABELS[p.status]} />}
          </button>
        ))}
        {/* Only platforms switched on in Settings can be added (owner, 5 Dec 2026, HPD-187). */}
        {withAdd && PLATFORMS.filter((x) => platforms.includes(x.id) && !posts.some((p) => p.platform === x.id)).map((x) => (
          <button key={x.id} type="button" onClick={() => addPlatform(x.id)} disabled={!online || adding !== null}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-[var(--color-primary-light)] bg-[var(--color-surface)]/70 px-4 py-1.5 text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-50">
            {adding === x.id ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
            <PlatformLogo platform={x.id} />
            {adding === x.id ? `Writing the ${x.name}...` : `Also write ${x.name}`}
          </button>
        ))}
      </SwipeRow>
    )
    // HPD-177: an approved (or scheduled) LinkedIn post opens on one final check: Schedule, Publish now, Back to edit.
    const finalCheck = active.platform === 'linkedin' && Boolean(ideaId) && !editingApproved.includes(active.id)
      && (active.status === 'approved' || (active.status === 'scheduled' && Boolean(active.scheduled_for)))
    if (finalCheck) {
      return (
        <div>
          <h1 id="drafts-title" className="mb-4 scroll-mt-4 text-2xl font-bold text-[var(--color-text-primary)]">Your post</h1>
          {leaveDialog}
          {errorBanner}
          {/* Only what goes to LinkedIn (owner, 30 Nov 2026): no platform chips, angles, comment editor or new idea here. */}
          <Card>
            <ApprovedConfirmation
              key={active.id}
              postId={active.id}
              ideaId={ideaId!}
              text={active.body}
              images={imagesOf(active)}
              attachment={active.attachment ?? null}
              followUps={followUps}
              scheduledFor={active.status === 'scheduled' ? active.scheduled_for ?? null : null}
              note={autoNote?.postId === active.id ? autoNote.text : null}
              repost={reposting.includes(active.id) || takeBackable.data === true}
              onTakenBack={(url) => {
                // Take it back: Posted again with the old link, as before Post again.
                setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: 'published', external_url: url, scheduled_for: null } : p)))
                setReposting((ids) => ids.filter((id) => id !== active.id))
                queryClient.invalidateQueries({ queryKey: ['take-back', active.id] })
                queryClient.invalidateQueries({ queryKey: ['home-posts'] })
                queryClient.invalidateQueries({ queryKey: ['library'] })
                queryClient.invalidateQueries({ queryKey: ['calendar'] })
              }}
              onBackToEdit={() => setEditingApproved((ids) => [...ids, active.id])}
              onScheduleChange={(at) => {
                setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: at ? 'scheduled' : 'approved', scheduled_for: at } : p)))
                setAutoNote(null)
                queryClient.invalidateQueries({ queryKey: ['home-posts'] })
                queryClient.invalidateQueries({ queryKey: ['calendar'] })
                queryClient.invalidateQueries({ queryKey: ['library'] })
              }}
              onPublished={(url, problem) => {
                setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: 'published', external_url: url } : p)))
                setLifecycle({ busy: false, confirmScheduled: false, deleteOpen: false, message: null, error: problem ?? null })
                queryClient.invalidateQueries({ queryKey: ['home-posts'] })
                queryClient.invalidateQueries({ queryKey: ['library'] })
              }}
            />
          </Card>
        </div>
      )
    }
    return (
      <div>
        <h1 id="drafts-title" className="mb-4 scroll-mt-4 text-2xl font-bold text-[var(--color-text-primary)]">Your drafts</h1>
        {leaveDialog}
        {errorBanner}
        <Card>
          <p className="mb-3 flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
            Status: <StatusBadge status={active.status} />
          </p>
          {platformTabs(true)}

          {active.platform === 'substack' && (
            <label className="mb-3 block text-sm font-medium text-[var(--color-text-primary)]">
              Title
              <input
                value={active.title ?? ''}
                maxLength={200}
                readOnly={locked}
                onChange={(e) => editActive({ title: e.target.value })}
                className="mt-1 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg-cream)] px-3 py-2"
              />
            </label>
          )}
          <label htmlFor="draft-text" className="sr-only">Draft text</label>
          <PostTextBox value={active.body} readOnly={locked || draftSpeech.listening || draftSpeech.transcribing}
            onChange={(body) => editActive({ body })} describedBy="draft-count"
            onCaret={(at) => { caret.current = at }}
            below={(draftSpeech.listening || draftSpeech.transcribing) && (
              <div className="border-t border-[var(--color-border)]"><RecordingPanel speech={draftSpeech} /></div>
            )}
            bar={(canAttach || (!locked && draftSpeech.supported)) && (
              <div className="flex w-full items-center justify-between gap-2">
                {canAttach ? (
                  <AttachmentMenu disabled={!online}
                    enabled={attachChoices(imagesOf(active).length, IMAGE_MAX_COUNT, Boolean(active.attachment))}
                    onChoose={(choice) => mediaRef.current?.choose(choice)} />
                ) : <span />}
                {/* HPD-188: talk to add to the draft. What is said goes in at the cursor; nothing is removed. */}
                {!locked && draftSpeech.supported && !draftSpeech.listening && (
                  <button type="button" onClick={() => void draftSpeech.start()} disabled={draftSpeech.transcribing || !online}
                    aria-label="Talk to add to your draft"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)] hover:bg-[var(--color-primary-light)] disabled:opacity-50">
                    <Mic size={18} aria-hidden="true" />
                  </button>
                )}
              </div>
            )} />
          {draftSpeech.error && (
            <div role="alert" className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--color-error)]">
              <span>{draftSpeech.error}</span>
              {draftSpeech.canRetry && <button type="button" className="font-semibold underline" onClick={draftSpeech.retry} disabled={!online}>Try again</button>}
            </div>
          )}
          {draftSpeech.reachedLimit && !draftSpeech.listening && (
            <p role="status" className="mt-1 text-xs text-[var(--color-text-secondary)]">Recording stopped at 5 minutes. Everything you said was added.</p>
          )}
          <div id="draft-count" className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-text-secondary)]">
            <span className="flex flex-wrap items-center gap-1">
              {count.text}
              {active.platform === 'x' && ' · leave an empty line between posts'}
            </span>
            <span aria-live="polite">
              {saveState === 'saving' && 'Saving...'}
              {saveState === 'saved' && 'All changes saved'}
              {saveState === 'failed' && (
                <span className="text-[var(--color-error)]">
                  Changes not saved. Check your connection.{' '}
                  <button type="button" className="font-semibold underline" onClick={flushSave}>Try saving again</button>
                </span>
              )}
            </span>
          </div>
          {count.warning && <p className="mt-1 text-sm text-[var(--color-error)]">{count.warning}</p>}
          {fieldError && <p role="alert" className="mt-1 text-sm text-[var(--color-error)]">{fieldError}</p>}

          {active.platform === 'linkedin' && userId && (
            <PostMedia
              ref={mediaRef}
              key={active.id}
              userId={userId}
              postId={active.id}
              posted={wasPublished(active)}
              images={imagesOf(active)}
              attachment={active.attachment ?? null}
              editable={mediaEditable}
              online={online}
              onImagesChange={(images) => {
                setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, ...imageFields(images) } : p)))
                queryClient.invalidateQueries({ queryKey: ['home-posts'] })
                queryClient.invalidateQueries({ queryKey: ['library'] })
              }}
              onAttachmentChange={(attachment) => {
                setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, attachment } : p)))
              }}
            />
          )}

          {isApproved ? (
            <div className="mt-4 rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] p-4" role="status">
              <p className="font-semibold text-[var(--color-primary-dark)]">{STATUS_LABELS[active.status]}.</p>
              {autoNote?.postId === active.id && <p className="mt-1 text-sm text-[var(--color-text-primary)]">{autoNote.text}</p>}
              {active.status === 'approved' && (
                <p className="mt-1 text-sm text-[var(--color-text-primary)]">{NEXT_STEP[active.platform]}</p>
              )}
              {active.status === 'failed' && (
                <p className="mt-1 text-sm text-[var(--color-error)]">
                  {active.failure_reason || 'Publishing did not work. Copy the post and share it yourself, or try again later.'}
                </p>
              )}
              {active.status === 'archived' && (
                <>
                  <p className="mt-1 text-sm text-[var(--color-text-primary)]">
                    It is hidden from your lists. Restore it to use it again, or delete it for good.
                  </p>
                  {active.external_url && (
                    <p className="mt-2 flex gap-2 text-sm text-[var(--color-primary-dark)]">
                      <ShieldCheck size={18} className="shrink-0" aria-hidden="true" />
                      Your post is still on LinkedIn. Archiving or deleting it here never removes it there.
                    </p>
                  )}
                </>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={primaryBtn} onClick={copyActive}>
                  <Copy size={16} aria-hidden="true" /> Copy
                </button>
                {active.status === 'archived' && (
                  <>
                    <button type="button" className={outlineBtn} onClick={restoreActive} disabled={lifecycle.busy || !online}>
                      {lifecycle.busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <ArchiveRestore size={16} aria-hidden="true" />} Restore
                    </button>
                    <button type="button" disabled={lifecycle.busy || !online}
                      onClick={() => setLifecycle((l) => ({ ...l, deleteOpen: true, message: null, error: null }))}
                      className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-red-700 px-4 py-2 text-sm font-semibold text-red-700 disabled:cursor-not-allowed disabled:opacity-50">
                      <Trash2 size={16} aria-hidden="true" /> Delete permanently
                    </button>
                  </>
                )}
              </div>
              {active.platform === 'linkedin' && active.status === 'failed' && (
                <BackToApproved
                  postId={active.id}
                  online={online}
                  onDone={() => {
                    setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: 'approved', failure_reason: null, scheduled_for: null } : p)))
                    queryClient.invalidateQueries({ queryKey: ['home-posts'] })
                  }}
                />
              )}
              {active.platform === 'linkedin' && ideaId && (active.status === 'approved'
                || (active.status === 'scheduled' && Boolean(active.scheduled_for))) && (
                <button type="button" className={`${primaryBtn} mt-3`}
                  onClick={() => { flushSave(); setEditingApproved((ids) => ids.filter((id) => id !== active.id)) }}>
                  <Eye size={16} aria-hidden="true" /> Done editing: final check
                </button>
              )}
              {active.platform === 'linkedin' && ideaId && active.status === 'published' && (
                <LinkedInPublishPanel
                  postId={active.id}
                  ideaId={ideaId}
                  isPublished
                  text={active.body}
                  images={imagesOf(active)}
                  attachment={active.attachment ?? null}
                  followUps={followUps}
                  publishedUrl={active.external_url ?? null}
                  scheduledFor={null}
                  onScheduleChange={(at) => {
                    setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: at ? 'scheduled' : 'approved', scheduled_for: at } : p)))
                    queryClient.invalidateQueries({ queryKey: ['home-posts'] })
                    queryClient.invalidateQueries({ queryKey: ['calendar'] })
                    queryClient.invalidateQueries({ queryKey: ['library'] })
                  }}
                  onPublished={(url) => {
                    setPosts((list) => list.map((p) => (p.id === active.id ? { ...p, status: 'published', external_url: url } : p)))
                    queryClient.invalidateQueries({ queryKey: ['home-posts'] })
                    queryClient.invalidateQueries({ queryKey: ['library'] })
                    queryClient.invalidateQueries({ queryKey: ['calendar'] })
                  }}
                  onRepostReady={() => {
                    // Yes on "Are you sure?": back to Approved, so the final posting screen opens with Repost now and Reschedule.
                    setPosts((list) => list.map((p) => (p.id === active.id
                      ? { ...p, status: 'approved', external_url: null, scheduled_for: null }
                      : p)))
                    setReposting((ids) => [...ids, active.id])
                    queryClient.invalidateQueries({ queryKey: ['home-posts'] })
                    queryClient.invalidateQueries({ queryKey: ['library'] })
                    queryClient.invalidateQueries({ queryKey: ['calendar'] })
                  }}
                />
              )}
            </div>
          ) : (
            <>
            {/* HPD-215: why an automatic post is still in drafts (held by the AI, or not scheduled). */}
            {autoNote?.postId === active.id && (
              <p role="status" className="mt-4 text-sm text-[var(--color-text-primary)]">{autoNote.text}</p>
            )}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <RewriteBox
                key={active.id}
                platformName={PLATFORMS.find((x) => x.id === active.platform)?.name ?? 'draft'}
                online={online}
                onRewrite={rewriteActive}
              />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={outlineBtn} onClick={copyActive}>
                  <Copy size={16} aria-hidden="true" /> Copy
                </button>
                <button type="button" className={primaryBtn} onClick={approve} disabled={approving || !online}>
                  {approving ? 'Approving...' : 'Approve'}
                </button>
              </div>
            </div>
            </>
          )}
          {copied === 'failed' && (
            <p role="alert" className="mt-2 text-sm text-[var(--color-error)]">
              Your browser blocked copying. Select the text above and copy it yourself.
            </p>
          )}
          <VersionHistory post={active} readOnly={locked} onUse={switchVersion} />

          {active.status !== 'archived' && (
            <div className="mt-3 border-t border-[var(--color-border)] pt-3 text-sm">
              {lifecycle.confirmScheduled ? (
                <div className="rounded-[var(--radius-sm)] bg-amber-50 p-3 text-amber-900">
                  Archiving cancels its scheduled time. If you restore it, it comes back as Approved with no time set.
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className={outlineBtn} onClick={archiveActive} disabled={lifecycle.busy || !online}>Archive anyway</button>
                    <button type="button" className="font-semibold underline" onClick={() => setLifecycle((l) => ({ ...l, confirmScheduled: false }))}>Keep it scheduled</button>
                  </div>
                </div>
              ) : (
                <button type="button" disabled={lifecycle.busy || !online}
                  onClick={() => (active.status === 'scheduled' ? setLifecycle((l) => ({ ...l, confirmScheduled: true })) : archiveActive())}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] disabled:cursor-not-allowed disabled:opacity-50">
                  {lifecycle.busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Archive size={16} aria-hidden="true" />}
                  Archive this post
                </button>
              )}
              <p className="mt-1 text-xs text-[var(--color-text-secondary)]">Hides it from your lists. You can restore it at any time.</p>
            </div>
          )}
          {lifecycle.message && <p role="status" className="mt-2 text-sm text-[var(--color-primary-dark)]">{lifecycle.message}</p>}
          {lifecycle.error && (
            <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm text-red-700">
              {lifecycle.error}
              {lifecycle.error.startsWith('Your session expired') && <SignInAgainButton />}
            </div>
          )}
          {lifecycle.deleteOpen && (
            <DeletePostDialog
              post={active}
              online={online}
              onClose={() => setLifecycle((l) => ({ ...l, deleteOpen: false }))}
              onDeleted={afterDelete}
            />
          )}
        </Card>

        {ideaId && active.platform === 'linkedin' && active.body.trim() && active.status !== 'archived' && (
          <CommentsPanel key={active.id} ideaId={ideaId} postId={active.id} online={online} enabled={followUps} postStatus={active.status} postUrl={active.external_url ?? null} automatic={automatic} />
        )}

        {/* Owner, 5 Dec 2026 (HPD-188): another angle (one at a time), keep the idea, or start a new one. */}
        <Card>
          {ideaId && AWAITING_REVIEW.includes(active.status) && (
            <div className="mb-4 border-b border-[var(--color-border)] pb-4">
              <AngleChooser key={active.id} online={online} onRewrite={rewriteActive} />
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {cleanIdea(text) && (
              <button type="button" className={outlineBtn} onClick={() => void saveIdeaCopy()} disabled={!online || savingLater}>
                <Bookmark size={16} aria-hidden="true" /> {savingLater ? 'Saving...' : 'Save this idea for later'}
              </button>
            )}
            <button type="button" className={outlineBtn} onClick={startOver}>Capture another idea</button>
            <Link to="/dashboard/home" className={outlineBtn}>Back to Home</Link>
          </div>
        </Card>
        {!anyDraft && (
          <p className="mt-3 text-sm text-[var(--color-text-secondary)]">All drafts for this idea are approved.</p>
        )}
      </div>
    )
  }

  // Write phase. Owner, 5 Dec 2026 (HPD-187): the empty screen is only the box and the microphone.
  // Counts, Save for later, Draft my post and the destination appear once there is text,
  // and stay hidden while recording.
  const recording = speech.listening || speech.transcribing
  const hasText = text.trim().length > 0
  const showActions = hasText && !recording
  return (
    <div>
      <h1 className="sr-only">Capture</h1>
      {errorBanner}
      {clarify && (
        <Banner tone="info">
          <span>
            <span className="font-semibold">Before I write, one question: </span>{clarify}
            <span className="mt-1 block">Add your answer to your idea below, then press Draft my post again. Your idea is saved.</span>
          </span>
        </Banner>
      )}

      {/* Owner, 5 Dec 2026 (HPD-202): a short heading so the card is not blank, and it answers the pointer. */}
      {/* HPD-207: the card sits a little lower, with space above it. */}
      <Card className="mt-6 transition-[border-color,box-shadow] duration-200 hover:border-[var(--color-primary-light)] hover:shadow-md focus-within:border-[var(--color-primary-light)] focus-within:shadow-md sm:mt-12">
        {/* Owner, 7 Dec 2026 (HPD-206): one heading, then topics that fill the box with a starter. */}
        <h2 className="mb-3 text-lg font-semibold text-[var(--color-text-primary)] [text-wrap:balance]">
          Share your moment, and I&apos;ll help you turn it into a post that sounds just like you.
        </h2>
        <TopicStarters
          value={text}
          max={IDEA_MAX}
          disabled={recording}
          onPick={(next, at) => {
            setText(next)
            setFieldError(null)
            setLimitNotice(null)
            requestAnimationFrame(() => {
              const box = ideaBox.current
              if (!box) return
              box.focus()
              box.setSelectionRange(at, at)
            })
          }}
        />
        <label htmlFor="idea" className="sr-only">Your idea</label>
        {openedSavedId && (
          <p role="status" className="mb-2 rounded-[var(--radius-sm)] bg-[var(--color-primary-soft)] px-3 py-2 text-sm text-[var(--color-primary-dark)]">
            Saved idea opened. It leaves your saved ideas once your posts are drafted.
          </p>
        )}
        {/* HPD-171 (owner, 25 Nov 2026): one box. The microphone lives inside it, and what is said is written into it. */}
        <div className={clsx(
          'flex flex-col rounded-[var(--radius-md)] border bg-[var(--color-bg-cream)] focus-within:border-[var(--color-primary)] focus-within:ring-2 focus-within:ring-[var(--color-primary-soft)]',
          fieldError ? 'border-[var(--color-error)]' : 'border-[var(--color-border)]',
        )}>
          <textarea
            ref={ideaBox}
            id="idea"
            value={text}
            maxLength={IDEA_MAX}
            readOnly={recording}
            onChange={(e) => {
              setText(e.target.value)
              setFieldError(null)
              setLimitNotice(e.target.value.length >= IDEA_MAX ? `Your idea reached the ${IDEA_MAX} character limit.` : null)
            }}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text')
              const el = e.currentTarget
              const total = text.length - (el.selectionEnd - el.selectionStart) + pasted.length
              if (total > IDEA_MAX) {
                setLimitNotice(
                  `What you pasted made your idea ${total} characters long. Only ${IDEA_MAX} fit, so the end was cut off. Please check the last part.`,
                )
              }
            }}
            aria-invalid={Boolean(fieldError)}
            aria-describedby={fieldError ? 'idea-error idea-count' : 'idea-count'}
            placeholder={speech.supported ? 'Speak or type' : 'Type your idea'}
            // HPD-206: the box grows with what is written, never an inner scroll; the placeholder is very faint.
            // While recording it stays short so the waveform and Stop stay in view on phones.
            className={clsx('w-full resize-none overflow-hidden rounded-t-[var(--radius-md)] bg-transparent p-3 text-[var(--color-text-primary)] placeholder:text-[var(--color-text-primary)] placeholder:opacity-30 focus:outline-none',
              recording ? 'max-h-40 min-h-[64px] !overflow-y-auto' : 'min-h-[110px] sm:min-h-[130px]')}
          />
          {recording ? (
            <div className="border-t border-[var(--color-border)]">
              <RecordingPanel speech={speech} slow={voiceSlow} />
            </div>
          ) : (
            <div className="flex min-h-12 items-end justify-between gap-2 pb-3 pl-3 pr-3">
              <div className="min-w-0 text-sm text-[var(--color-text-secondary)]">
                {hasText && (
                  <button type="button" onClick={startOver} className="rounded px-1.5 py-1 font-medium hover:text-[var(--color-primary-dark)]">Clear</button>
                )}
              </div>
              {speech.supported && (
                <button
                  type="button"
                  onClick={() => void speech.start()}
                  aria-label={hasText ? 'Talk to add more' : 'Talk instead of typing'}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)] transition-[background-color,transform] hover:scale-105 hover:bg-[var(--color-primary-light)]"
                >
                  <Mic size={21} aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
        <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[var(--color-text-secondary)]">
          {fieldError ? (
            <span id="idea-error" role="alert" className="text-sm text-[var(--color-error)]">{fieldError}</span>
          ) : <span />}
          <span id="idea-count" aria-live="polite">{showActions ? countText(text) : ''}</span>
        </div>
        {speech.reachedLimit && !recording && (
          <p role="status" className="mt-1 text-xs text-[var(--color-text-secondary)]">Recording stopped at 5 minutes. Everything you said is kept.</p>
        )}
        {speech.error && (
          <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-sm text-red-700">
            <span>{speech.error} You can also type your idea.</span>
            {speech.canRetry && (
              <>
                <button type="button" className={outlineBtn} onClick={speech.retry} disabled={!online || speech.transcribing}>Retry transcription</button>
                <button type="button" className="text-sm font-semibold text-[var(--color-text-secondary)] underline" onClick={speech.removeRecording}>Remove recording</button>
              </>
            )}
          </div>
        )}
        {limitNotice && (
          <p role="status" className="mt-2 rounded-[var(--radius-sm)] bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {limitNotice}
          </p>
        )}
        {showActions && (
          <>
            {/* Where it goes comes from Settings (owner, 5 Dec 2026, HPD-187). */}
            {defaultPlatforms.isSuccess && (platforms.length ? (
              <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--color-text-primary)]">
                <span className="text-[var(--color-text-secondary)]">Posting to</span>
                {platforms.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1.5 font-semibold">
                    <PlatformLogo platform={id} /> {PLATFORMS.find((x) => x.id === id)?.name}
                  </span>
                ))}
              </p>
            ) : null)}
            {/* Side by side (owner, 25 Nov 2026). */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button type="button" className={outlineBtn} onClick={saveForLater} disabled={!online || savingLater}>
                {savingLater ? 'Saving...' : 'Save for later'}
              </button>
              <button type="button" className={primaryBtn} onClick={makePosts}
                disabled={!online || savingLater || (defaultPlatforms.isSuccess && !platforms.length)}>
                Draft my post
              </button>
            </div>
          </>
        )}
        {/* Shown only when a daily limit is actually reached. */}
        <div className="mt-1 flex flex-wrap justify-between gap-x-3">
          {speech.supported ? <LeftToday action="voice" /> : <span />}
          {hasText && <LeftToday action="draft" />}
        </div>
      </Card>
    </div>
  )
}

/** A LinkedIn post that failed goes back to Approved, so it can be posted or scheduled again. */
function BackToApproved({ postId, online, onDone }: { postId: string; online: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  async function run() {
    setBusy(true)
    setError(null)
    try {
      await backToApproved(postId)
      onDone()
    } catch (e) {
      setError(SCHEDULE_ERROR_TEXT[e instanceof ScheduleError ? e.code : 'unknown'])
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-3">
      <button type="button" onClick={run} disabled={busy || !online}
        className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-dark)] disabled:cursor-not-allowed disabled:opacity-50">
        {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : null} Try again: move back to Approved
      </button>
      <p className="mt-1 text-xs text-[var(--color-text-secondary)]">Then you can post it now or schedule it again. Check LinkedIn first if the message above asks you to.</p>
      {error && <p role="alert" className="mt-1 text-sm text-[var(--color-error)]">{error}</p>}
    </div>
  )
}
