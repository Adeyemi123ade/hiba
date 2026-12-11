import { useEffect, useState } from 'react'
import { useBlocker, type To } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, PenLine } from 'lucide-react'
import { clsx } from 'clsx'
import { Card, SkeletonCard } from '@/components/ui/card'
import { CardRow } from '@/components/ui/card-row'
import { Modal } from '@/components/ui/modal'
import { Banner } from '@/components/ui/banner'
import { showSuccess } from '@/components/ui/show-success'
import { SignInAgainButton } from '@/features/auth/components/sign-in-again-button'
import { useSession } from '@/features/auth/use-session'
import { useOnline } from '@/features/onboarding/use-online'
import { useProfile } from '@/features/onboarding/use-profile'
import { saveOnboarding } from '@/features/onboarding/api/onboarding-service'
import { DayPicker, StepInput } from '@/features/onboarding/components/step-input'
import { ICONS } from '@/features/onboarding/icons'
import { AUTO_PUBLISH } from '@/features/content/auto-schedule'
import {
  STEPS, defaultPrefs, formatAnswer, formatTime, isAnswered, postsPerWeek, readPrefs, sanitizeText, validateStep, writePrefs,
  type Answers, type OnboardingStep, type WorkingPrefs,
} from '@/features/onboarding/steps'

/*
 * The Settings forms (HPD-77, HPD-78, regrouped in HPD-196): every answer is a card row that opens
 * that one question (owner, 5 Dec 2026: no Edit buttons), Posting rhythm is one card, and drafting
 * help and follow-up comments have their own screens.
 */

const stepById = (id: string) => STEPS.find((s) => s.id === id)

const primaryBtn =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--color-primary-dark)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50'
const outlineBtn =
  'inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-dark)] disabled:cursor-not-allowed disabled:opacity-50'

/** Extra words shown under some answers in Settings, so nothing promises more than Hiba does today. */
const NOTES: Record<string, string> = {
  writingSample: 'Paste a post you wrote and like. Hiba copies its voice and its layout: line breaks, grouping and how it ends.',
}

const draftKey = (userId: string, stepId: string) => `hiba:settings-draft:${userId}:${stepId}`
function readDraft(userId: string, stepId: string): string | string[] | undefined {
  try {
    const raw = sessionStorage.getItem(draftKey(userId, stepId))
    return raw ? (JSON.parse(raw) as string | string[]) : undefined
  } catch {
    return undefined
  }
}
function writeDraft(userId: string, stepId: string, value: string | string[] | null) {
  try {
    if (value === null) sessionStorage.removeItem(draftKey(userId, stepId))
    else sessionStorage.setItem(draftKey(userId, stepId), JSON.stringify(value))
  } catch {
    // Storage unavailable: the edit stays on the page only.
  }
}

/** Short version of an answer, for one grey line on a card. */
function shortAnswer(step: OnboardingStep, value: string | string[] | undefined) {
  const text = formatAnswer(step, value)
  return text.length > 70 ? `${text.slice(0, 67)}...` : text
}

/** The person's saved answers, and one way to save them (used by every screen here). */
function useAnswers() {
  const { session } = useSession()
  const userId = session?.user.id
  const online = useOnline()
  const queryClient = useQueryClient()
  const profile = useProfile(userId)
  const answers: Answers = profile.data?.onboarding ?? {}

  /** Saves the whole answer set. Returns a problem to show ('session' when signed out), or null when saved. */
  async function save(merged: Answers): Promise<string | null> {
    if (!userId) return 'We could not save that.'
    if (!navigator.onLine) return 'You are offline. Check your network connection and try again.'
    try {
      await saveOnboarding(userId, merged, true)
      queryClient.setQueryData(['profile', userId], (old: typeof profile.data) =>
        old ? { ...old, onboarding: merged, preferred_name: typeof merged.preferredName === 'string' ? merged.preferredName : old.preferred_name } : old)
      await queryClient.invalidateQueries({ queryKey: ['profile', userId] })
      return null
    } catch (err) {
      const e = err as { code?: string; message?: string; status?: number }
      if (e.status === 401 || e.code === 'PGRST301' || /jwt/i.test(e.message ?? '')) return 'session'
      if (!navigator.onLine || /failed to fetch|network/i.test(e.message ?? '')) {
        return 'We could not connect. Your change is kept on this page. Check your internet connection, then press Save again.'
      }
      return 'We could not save that.'
    }
  }

  return { userId, online, profile, answers, save }
}

function LoadState({ profile, online, lines = 4 }: { profile: ReturnType<typeof useProfile>; online: boolean; lines?: number }) {
  if (profile.isPending) return <div role="status" aria-label="Loading your settings"><SkeletonCard lines={lines} /></div>
  return (
    <Banner tone="error" action={
      <button type="button" className="font-semibold underline" onClick={() => profile.refetch()} disabled={!online}>Try again</button>
    }>
      {online ? 'We could not load your settings.' : 'You are offline. Check your network connection and try again.'}
    </Banner>
  )
}

/** Leaving with an unsaved change: ask first (the change is also kept in this tab). */
function useLeaveGuard(dirty: boolean) {
  const blocker = useBlocker(dirty)
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  return blocker.state === 'blocked' ? (
    <Modal role="alertdialog" labelledBy="settings-leave" onClose={() => blocker.reset?.()}
      className="w-full max-w-sm rounded-[var(--radius-lg)] bg-[var(--color-surface)] p-5 shadow-xl">
      <h2 id="settings-leave" className="text-lg font-semibold text-[var(--color-text-primary)]">You have an unsaved change</h2>
      <p className="mt-2 text-sm text-[var(--color-text-secondary)]">It stays in this tab if you leave, but it is not saved to your profile.</p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={outlineBtn} onClick={() => blocker.reset?.()}>Stay</button>
        <button type="button" className={primaryBtn} onClick={() => blocker.proceed?.()}>Leave anyway</button>
      </div>
    </Modal>
  ) : null
}

/** Each answer as a card row with an arrow. The grey line is the saved answer; the card opens that one question. */
export function QuestionRows({ ids, link }: { ids: string[]; link: (screen: string) => { to: To; state: unknown } }) {
  const { online, profile, answers } = useAnswers()
  if (profile.isPending || profile.isError || !profile.data) return <LoadState profile={profile} online={online} />
  return (
    <ul className="flex flex-col gap-3">
      {ids.map((id) => {
        const step = stepById(id)
        if (!step) return null
        const target = link(`q-${id}`)
        return (
          <li key={id}>
            <CardRow icon={ICONS[step.icon] ?? PenLine} title={step.label} line={shortAnswer(step, answers[id])}
              to={target.to} state={target.state} />
          </li>
        )
      })}
    </ul>
  )
}

/** One question, opened from its card: the same input as onboarding, then Save or Cancel. */
export function QuestionEditor({ id, onDone }: { id: string; onDone: () => void }) {
  const { userId, online, profile, answers, save } = useAnswers()
  const step = stepById(id)
  const [value, setValue] = useState<string | string[] | null>(null)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)
  const guard = useLeaveGuard(dirty && !saving)

  // Start from an unsaved change kept in this tab, or the saved answer.
  useEffect(() => {
    if (!step || !userId || !profile.data || value !== null) return
    const saved = answers[step.id] ?? (step.kind === 'prefs' ? writePrefs(defaultPrefs()) : step.kind === 'multi' ? [] : '')
    const draft = readDraft(userId, step.id)
    setValue(draft ?? saved)
    setDirty(draft !== undefined)
  }, [step, userId, profile.data, answers, value])

  if (!step) return null
  if (profile.isPending || profile.isError || !profile.data || value === null) return <LoadState profile={profile} online={online} lines={3} />

  async function submit() {
    if (!step || value === null) return
    const clean =
      typeof value === 'string'
        ? sanitizeText(value, step.kind === 'longtext')
        : Array.isArray(value) && step.allowCustom ? value.map((v) => sanitizeText(v, false)).filter(Boolean) : value
    const problem = validateStep(step, clean)
    if (problem) return setError(problem)
    const merged: Answers = { ...answers }
    if (isAnswered(clean)) merged[step.id] = clean as string | string[]
    else delete merged[step.id]
    setSaving(true)
    setError(null)
    const failed = await save(merged)
    setSaving(false)
    if (failed === 'session') return setSessionExpired(true)
    if (failed) return setError(failed)
    if (userId) writeDraft(userId, step.id, null)
    setDirty(false)
    showSuccess('Saved. New drafts will use this.')
    // After the guard sees the change is saved.
    setTimeout(onDone, 0)
  }

  return (
    <>
      {guard}
      {sessionExpired && <Banner tone="warning" action={<SignInAgainButton />}>Your session expired. Sign in again to continue.</Banner>}
      {!online && <Banner tone="warning">You are offline. Check your network connection and try again.</Banner>}
      <Card aria-label={step.label}>
        <StepInput step={step} value={value}
          onChange={(v) => {
            setValue(v)
            setDirty(true)
            setError(null)
            if (userId) writeDraft(userId, step.id, v)
          }}
          onSubmit={() => void submit()} />
        {NOTES[id] && <p className="mt-3 text-xs text-[var(--color-text-secondary)]">{NOTES[id]}</p>}
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={primaryBtn} onClick={() => void submit()} disabled={saving || !online}>
            {saving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
            {saving ? 'Saving...' : 'Save'}
          </button>
          <button type="button" className={outlineBtn} disabled={saving}
            onClick={() => { if (userId) writeDraft(userId, step.id, null); setDirty(false); setTimeout(onDone, 0) }}>
            Cancel
          </button>
        </div>
      </Card>
    </>
  )
}

/** The question title and intro for a q-<id> screen. */
export const questionTitle = (id: string) => stepById(id)?.label ?? 'Settings'
export const questionIntro = (id: string) => stepById(id)?.description

function Toggle({ id, on, onChange, disabled }: { id: string; on: boolean; onChange: () => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-labelledby={id} onClick={onChange} disabled={disabled}
      className={clsx('relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50', on ? 'bg-[var(--color-primary-dark)]' : 'bg-slate-300')}>
      <span className={clsx('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'left-6' : 'left-1')} />
    </button>
  )
}

/**
 * Posting rhythm (owner, 5 Dec 2026, HPD-196): everything about when and how often you publish,
 * in one card. Posts per week, preferred days, the exact time, and who puts posts on the calendar.
 */
export function PostingRhythmSettings() {
  const { online, profile, answers, save } = useAnswers()
  const [form, setForm] = useState<{ perWeek: number; prefs: WorkingPrefs; auto: boolean } | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [sessionExpired, setSessionExpired] = useState(false)
  const guard = useLeaveGuard(dirty && !saving)

  useEffect(() => {
    if (!profile.data || form) return
    setForm({ perWeek: postsPerWeek(answers.frequency) ?? 3, prefs: readPrefs(answers.workingPrefs), auto: answers.approval === AUTO_PUBLISH })
  }, [profile.data, answers, form])

  if (profile.isPending || profile.isError || !profile.data || !form) return <LoadState profile={profile} online={online} />
  const current = form

  const change = (next: Partial<typeof current>) => { setForm({ ...current, ...next }); setDirty(true); setProblem(null) }

  async function submit() {
    setSaving(true)
    const failed = await save({
      ...answers,
      frequency: String(current.perWeek),
      approval: current.auto ? AUTO_PUBLISH : 'i-will-review-every-post',
      workingPrefs: writePrefs(current.prefs),
    })
    setSaving(false)
    if (failed === 'session') return setSessionExpired(true)
    if (failed) return setProblem(failed)
    setDirty(false)
    showSuccess('Rhythm saved.')
  }

  return (
    <>
      {guard}
      {sessionExpired && <Banner tone="warning" action={<SignInAgainButton />}>Your session expired. Sign in again to continue.</Banner>}
      <Card aria-label="Posting rhythm" className="flex flex-col gap-5">
        <div>
          <label htmlFor="rhythm-per-week" className="flex items-center justify-between text-sm font-semibold text-[var(--color-text-primary)]">
            <span>Posts per week</span>
            <span className="rounded-full bg-[var(--color-primary-soft)] px-2.5 py-0.5 text-[var(--color-primary-dark)]">{current.perWeek} a week</span>
          </label>
          <input id="rhythm-per-week" type="range" min={1} max={7} step={1} value={current.perWeek}
            onChange={(e) => change({ perWeek: Number(e.target.value) })}
            className="mt-3 w-full accent-[var(--color-primary-dark)]" />
        </div>

        <div>
          <span id="rhythm-days" className="block text-sm font-semibold text-[var(--color-text-primary)]">Preferred days</span>
          <DayPicker id="rhythm-days" days={current.prefs.postingDays} onChange={(postingDays) => change({ prefs: { ...current.prefs, postingDays } })} />
        </div>

        <div>
          <label htmlFor="rhythm-time" className="block text-sm font-semibold text-[var(--color-text-primary)]">
            Preferred time <span className="font-normal text-[var(--color-text-secondary)]">({current.prefs.timezone})</span>
          </label>
          <input id="rhythm-time" type="time" step={300} required value={current.prefs.postingTime}
            onChange={(e) => change({ prefs: { ...current.prefs, postingTime: e.target.value || current.prefs.postingTime } })}
            className="mt-2 rounded-full border border-[var(--color-border)] bg-[var(--color-bg-cream)] px-4 py-2 text-base text-[var(--color-text-primary)]" />
          <p className="mt-1 text-xs text-[var(--color-text-secondary)]">{formatTime(current.prefs.postingTime)} on your preferred days.</p>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-[var(--radius-md)] bg-[var(--color-bg-light-green)] p-4">
          <div>
            <span id="rhythm-auto" className="block text-sm font-semibold text-[var(--color-text-primary)]">Autopilot</span>
            <span className="block text-sm text-[var(--color-text-secondary)]">
              {current.auto
                ? 'On: when you approve a post, I put it on your next preferred day and time. Needs LinkedIn connected.'
                : 'Off: you approve each post and choose when it goes out.'}
            </span>
          </div>
          <Toggle id="rhythm-auto" on={current.auto} onChange={() => change({ auto: !current.auto })} />
        </div>

        {problem && <p role="alert" className="text-sm text-red-700">{problem}</p>}
        <div>
          <button type="button" className={primaryBtn} onClick={() => void submit()} disabled={saving || !online || !dirty}>
            {saving && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
            {saving ? 'Saving...' : 'Save rhythm'}
          </button>
        </div>
      </Card>
    </>
  )
}

/** Drafting help (HPD-196): drafts straight after capture, and suggested posting times. */
export function DraftingSettings() {
  const { online, profile, answers, save } = useAnswers()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  if (profile.isPending || profile.isError || !profile.data) return <LoadState profile={profile} online={online} lines={2} />
  const prefs = readPrefs(answers.workingPrefs)

  async function flip(key: 'autoDraft' | 'bestTimes') {
    setBusy(true)
    setProblem(null)
    const failed = await save({ ...answers, workingPrefs: writePrefs({ ...prefs, [key]: !prefs[key] }) })
    setBusy(false)
    if (failed) setProblem(failed === 'session' ? 'Your session expired. Sign in again to continue.' : failed)
  }

  const rows: { key: 'autoDraft' | 'bestTimes'; title: string; line: string }[] = [
    { key: 'autoDraft', title: 'Create drafts automatically', line: 'When you capture an idea, I start writing straight away.' },
    { key: 'bestTimes', title: 'Suggest the best times to post', line: 'I recommend times. You always pick the final one.' },
  ]
  return (
    <Card className="flex flex-col gap-3">
      {rows.map((r) => (
        <div key={r.key} className="flex items-start justify-between gap-4 rounded-[var(--radius-md)] bg-[var(--color-bg-light-green)] p-4">
          <div>
            <span id={`drafting-${r.key}`} className="block text-sm font-semibold text-[var(--color-text-primary)]">{r.title}</span>
            <span className="block text-sm text-[var(--color-text-secondary)]">{r.line}</span>
          </div>
          <Toggle id={`drafting-${r.key}`} on={prefs[r.key]} onChange={() => void flip(r.key)} disabled={busy || !online} />
        </div>
      ))}
      <PostLength saved={answers.postLength} disabled={!online}
        onSave={async (words) => {
          setProblem(null)
          const failed = await save({ ...answers, postLength: String(words) })
          if (failed) setProblem(failed === 'session' ? 'Your session expired. Sign in again to continue.' : failed)
        }} />
      {problem && <p role="alert" className="text-sm text-red-700">{problem}</p>}
    </Card>
  )
}

/** The lengths a new LinkedIn draft can be (owner, 11 Dec 2026, HPD-211). Same as the drafting function. */
const POST_LENGTHS = [100, 150, 200, 250] as const
const DEFAULT_POST_LENGTH = 150
function readPostLength(value: string | string[] | undefined): number {
  const n = Number(value)
  return (POST_LENGTHS as readonly number[]).includes(n) ? n : DEFAULT_POST_LENGTH
}

/** Post length (HPD-211): a slider on the Drafting card that moves in steps of 50 words. */
function PostLength({ saved, disabled, onSave }: { saved: string | string[] | undefined; disabled: boolean; onSave: (words: number) => Promise<void> }) {
  const [words, setWords] = useState(() => readPostLength(saved))
  function change(next: number) {
    if (next === words) return
    setWords(next)
    void onSave(next)
  }
  return (
    <div className="rounded-[var(--radius-md)] bg-[var(--color-bg-light-green)] p-4">
      <label htmlFor="drafting-length" className="flex items-center justify-between gap-4 text-sm font-semibold text-[var(--color-text-primary)]">
        <span>Post length</span>
        <span className="rounded-full bg-[var(--color-primary-soft)] px-2.5 py-0.5 text-[var(--color-primary-dark)]">{words} words</span>
      </label>
      <span className="block text-sm text-[var(--color-text-secondary)]">The longest I make a new draft.</span>
      <input id="drafting-length" type="range" min={POST_LENGTHS[0]} max={POST_LENGTHS[POST_LENGTHS.length - 1]} step={50} value={words}
        onChange={(e) => change(Number(e.target.value))} disabled={disabled}
        className="mt-3 w-full accent-[var(--color-primary-dark)] disabled:opacity-50" />
      <div aria-hidden className="mt-1 flex justify-between text-xs text-[var(--color-text-secondary)]">
        {POST_LENGTHS.map((n) => <span key={n}>{n}</span>)}
      </div>
    </div>
  )
}

/** Follow-up comments, with their own heading (owner's wording, 5 Dec 2026, HPD-196). */
export function FollowUpSettings() {
  const { online, profile, answers, save } = useAnswers()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  if (profile.isPending || profile.isError || !profile.data) return <LoadState profile={profile} online={online} lines={2} />
  const on = answers.followUpComments !== 'off'

  async function flip() {
    setSaving(true)
    setProblem(null)
    setDone(false)
    const failed = await save({ ...answers, followUpComments: on ? 'off' : 'on' })
    setSaving(false)
    if (failed) setProblem(failed === 'session' ? 'Your session expired. Sign in again to continue.' : failed)
    else setDone(true)
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-4 rounded-[var(--radius-md)] bg-[var(--color-bg-light-green)] p-4">
        <div>
          <span id="followups-title" className="block text-sm font-semibold text-[var(--color-text-primary)]">Write follow-up comments</span>
          <span className="block text-sm text-[var(--color-text-secondary)]">
            Posts with follow-up comments can attract deeper conversations. I write 5 to 10 comments that extend each post; you review and approve them.
          </span>
        </div>
        <Toggle id="followups-title" on={on} onChange={() => void flip()} disabled={saving || !online} />
      </div>
      <p className="mt-2 text-sm text-[var(--color-text-secondary)]" aria-live="polite">
        {saving ? 'Saving...' : done ? `Saved. Follow-up comments are ${on ? 'on' : 'off'}.` : on ? 'On' : 'Off'}
      </p>
      {problem && <p role="alert" className="mt-1 text-sm text-red-700">{problem}</p>}
    </Card>
  )
}
