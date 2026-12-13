import { useRef, useState } from 'react'
import { Check, ClipboardPaste, Loader2, Lock, Mic, Plus, X } from 'lucide-react'
import clsx from 'clsx'
import {
  APPROVAL_STEP, CUSTOM_MAX, DAYS, DAY_NAMES, FREQUENCY_STEP, labelFor, readPrefs, sanitizeText, writePrefs,
  type Answers, type Day, type OnboardingStep, type StepOption, type WorkingPrefs,
} from '@/features/onboarding/steps'
import { useSpeechInput } from '@/features/onboarding/use-speech-input'
import { RecordingPanel } from '@/features/voice/recording-panel'
import { ICONS } from '@/features/onboarding/icons'
import { PlatformLogo } from '@/components/ui/platform-logo'
import type { LogoName } from '@/components/ui/platform-logo'
import { useSession } from '@/features/auth/use-session'

interface StepInputProps {
  step: OnboardingStep
  value: string | string[]
  onChange: (value: string | string[]) => void
  onSubmit: () => void
  /** The working preferences screen also sets posts per week and approval (HPD-213). */
  answers?: Answers
  onAnswers?: (change: Answers) => void
}

export function StepInput({ step, value, onChange, onSubmit, answers = {}, onAnswers }: StepInputProps) {
  if (step.kind === 'prefs') {
    return <PrefsEditor value={value} onChange={onChange} answers={answers} onAnswers={onAnswers ?? (() => {})} />
  }
  if (step.kind === 'multi' || step.kind === 'single') {
    return <ChipPicker step={step} value={value} onChange={onChange} />
  }
  return (
    <TextEntry step={step} value={typeof value === 'string' ? value : ''} onChange={onChange} onSubmit={onSubmit} />
  )
}

const clearBtn =
  'inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-soft-green)] hover:text-[var(--color-text-primary)]'

function ChipPicker({ step, value, onChange }: Pick<StepInputProps, 'step' | 'value' | 'onChange'>) {
  const selected = Array.isArray(value) ? value : value ? [value] : []
  const [draft, setDraft] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const optionValues = new Set(step.options?.map((o) => o.value))
  const customItems = selected.filter((v) => !optionValues.has(v))
  const single = step.kind === 'single'

  function toggle(v: string) {
    setMessage(null)
    if (single) return onChange(v)
    if (selected.includes(v)) return onChange(selected.filter((s) => s !== v))
    if (step.maxSelect && selected.length >= step.maxSelect) {
      return setMessage(`You can choose up to ${step.maxSelect}. Tap one to remove it first.`)
    }
    onChange([...selected, v])
  }

  function addCustom() {
    const text = sanitizeText(draft, false)
    if (!text) return
    if (text.length > CUSTOM_MAX) return setMessage(`Keep it under ${CUSTOM_MAX} characters.`)
    if (selected.some((s) => s.toLowerCase() === text.toLowerCase())) return setDraft('')
    if (step.maxSelect && selected.length >= step.maxSelect) {
      return setMessage(`You can choose up to ${step.maxSelect}. Tap one to remove it first.`)
    }
    onChange([...selected, text])
    setDraft('')
    setMessage(null)
  }

  const chip = (on: boolean) =>
    clsx(
      'rounded-full border px-4 py-2 text-sm font-medium transition-colors',
      on
        ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)]'
        : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:border-[var(--color-primary-light)]',
    )

  return (
    <div>
      <div role="group" aria-label={step.label} className={groupClass(step.display)}>
        {step.options?.map((opt) => (
          <OptionButton key={opt.value} step={step} option={opt} on={selected.includes(opt.value)}
            onClick={() => toggle(opt.value)} />
        ))}
      </div>
      {customItems.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {customItems.map((c) => (
            <button key={c} type="button" aria-pressed="true" aria-label={`Remove ${labelFor(step, c)}`}
              onClick={() => onChange(selected.filter((s) => s !== c))}
              className={clsx(chip(true), 'inline-flex items-center gap-1')}>
              {labelFor(step, c)}
              <X size={14} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {step.allowCustom && (
        <div className="mt-4 flex items-center gap-2">
          <input
            type="text"
            value={draft}
            maxLength={CUSTOM_MAX}
            aria-label="Add your own answer"
            placeholder={step.customLabel ?? 'Or type your own and press Enter'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addCustom()
              }
            }}
            className="min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg-cream)] px-3 py-2 text-sm outline-none"
          />
          <button type="button" onClick={addCustom} disabled={!draft.trim()}
            className="inline-flex items-center gap-1 rounded-[var(--radius-md)] bg-[var(--color-primary)] px-3 py-2 text-sm font-medium text-white hover:bg-[var(--color-primary-dark)] disabled:opacity-50">
            <Plus size={16} aria-hidden="true" />Add
          </button>
          {draft && (
            <button type="button" onClick={() => setDraft('')} className={clearBtn}>
              <X size={14} aria-hidden="true" />Clear
            </button>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
        <span>
          {!single && step.maxSelect ? `${selected.length} of ${step.maxSelect} chosen` : !single ? `${selected.length} chosen` : ''}
        </span>
        {selected.length > 0 && !single && (
          <button type="button" onClick={() => { setMessage(null); onChange([]) }} className={clearBtn}>
            <X size={14} aria-hidden="true" />Clear all
          </button>
        )}
      </div>
      {message && <p role="alert" className="mt-2 text-sm text-[var(--color-error)]">{message}</p>}
    </div>
  )
}

function groupClass(display: OnboardingStep['display']) {
  switch (display) {
    case 'cards':
      return 'grid grid-cols-2 gap-3 sm:grid-cols-3'
    case 'icons':
      return 'grid grid-cols-2 gap-3 sm:grid-cols-3'
    // Professions side by side, two or three to a row (owner, 12 Dec 2026, HPD-213).
    case 'grid':
      return 'grid grid-cols-2 gap-2 sm:grid-cols-3'
    case 'platforms':
    case 'list':
      return 'flex flex-col gap-3'
    default:
      return 'flex flex-wrap gap-2'
  }
}

// The real logos (owner, 25 Nov 2026), keyed by the onboarding answer.
const BRAND: Record<string, LogoName> = { linkedin: 'linkedin', 'x-twitter': 'x', substack: 'substack', facebook: 'facebook' }

function OptionButton({ step, option, on, onClick }: { step: OnboardingStep; option: StepOption; on: boolean; onClick: () => void }) {
  const Icon = option.icon ? ICONS[option.icon] : undefined
  const base = 'transition-colors text-left'
  const state = on
    ? 'border-[var(--color-primary)] bg-[var(--color-bg-light-green)]'
    : 'border-[var(--color-border)] bg-[var(--color-surface)] hover:border-[var(--color-primary-light)]'
  const tick = (
    <span className={clsx('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border',
      on ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white' : 'border-[var(--color-border)]')}>
      {on && <Check size={12} aria-hidden="true" />}
    </span>
  )

  if (step.display === 'cards') {
    return (
      <button type="button" aria-pressed={on} onClick={onClick}
        className={clsx(base, state, 'relative flex flex-col items-center gap-2 rounded-[var(--radius-lg)] border p-3 text-center')}>
        <span className="absolute right-2 top-2">{tick}</span>
        {Icon && <span className="mt-2 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)]"><Icon size={20} aria-hidden="true" /></span>}
        <span className="text-sm font-semibold text-[var(--color-ink)]">{option.label}</span>
        {option.description && <span className="text-xs text-[var(--color-text-secondary)]">{option.description}</span>}
      </button>
    )
  }
  if (step.display === 'icons') {
    return (
      <button type="button" aria-pressed={on} onClick={onClick}
        className={clsx(base, state, 'relative flex flex-col items-center gap-2 rounded-[var(--radius-lg)] border px-3 py-4 text-center')}>
        <span className="absolute right-2 top-2">{tick}</span>
        {Icon && <Icon size={22} aria-hidden="true" className="text-[var(--color-text-secondary)]" />}
        <span className="text-sm font-medium text-[var(--color-ink)]">{option.label}</span>
      </button>
    )
  }
  if (step.display === 'platforms' || step.display === 'list') {
    const brand = step.display === 'platforms' ? BRAND[option.value] : undefined
    // Coming soon (HPD-196): greyed out and cannot be chosen; an earlier choice can still be removed.
    const soon = option.soon && !on
    return (
      <button type="button" aria-pressed={on} onClick={onClick} disabled={soon}
        className={clsx(base, state, 'flex items-center gap-3 rounded-[var(--radius-lg)] border px-4 py-3', soon && 'cursor-not-allowed opacity-60 hover:border-[var(--color-border)]')}>
        {brand ? (
          <PlatformLogo platform={brand} size={32} />
        ) : Icon ? (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)]"><Icon size={18} aria-hidden="true" /></span>
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-[var(--color-ink)]">{option.label}</span>
          {option.description && !option.soon && <span className="block text-xs text-[var(--color-text-secondary)]">{option.description}</span>}
        </span>
        {soon ? (
          <span className="rounded-full bg-[var(--color-bg-soft-green)] px-2.5 py-1 text-xs font-semibold text-[var(--color-text-secondary)]">Coming soon</span>
        ) : tick}
      </button>
    )
  }
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={clsx(base, state, 'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium text-[var(--color-ink)]',
        step.display === 'grid' && 'w-full px-3')}>
      {on ? <Check size={16} aria-hidden="true" className="text-[var(--color-primary)]" /> : Icon ? <Icon size={16} aria-hidden="true" className="text-[var(--color-text-secondary)]" /> : null}
      {option.label}
    </button>
  )
}

function TextEntry({ step, value, onChange, onSubmit }: Omit<StepInputProps, 'value'> & { value: string }) {
  const valueRef = useRef(value)
  valueRef.current = value
  const limit = (text: string) => (step.maxLength ? text.slice(0, step.maxLength) : text)
  const { session } = useSession()
  const userId = session?.user.id
  // Kept on this device until its text arrives (HPD-197).
  const speech = useSpeechInput((text) => onChange(limit(`${valueRef.current} ${text}`.trim())),
    { keepAs: userId ? `${userId}:step:${step.id}` : null })
  const [pasteError, setPasteError] = useState<string | null>(null)

  async function paste() {
    setPasteError(null)
    try {
      const text = await navigator.clipboard.readText()
      onChange(limit(`${valueRef.current} ${text}`.trim()))
    } catch {
      setPasteError('Your browser blocked paste. Press Ctrl+V (or Cmd+V) inside the box instead.')
    }
  }

  const common = {
    id: 'step-field',
    value,
    maxLength: step.maxLength,
    placeholder: step.placeholder,
    autoFocus: true,
    'aria-label': step.label,
    className:
      'w-full resize-none bg-transparent text-base text-[var(--color-text-primary)] outline-none placeholder:text-[var(--color-text-secondary)]/60',
  }

  return (
    <div>
      <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-bg-cream)] px-4 py-2">
        {step.kind === 'longtext' ? (
          <textarea {...common} rows={3} onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onSubmit() }} />
        ) : (
          <input {...common} type="text" autoComplete="off" onChange={(e) => onChange(e.target.value)} />
        )}
        <div className="flex shrink-0 items-center gap-2">
          {speech.supported && !speech.listening && (
            <button
              type="button"
              onClick={() => void speech.start()}
              disabled={speech.transcribing}
              aria-label="Speak your answer"
              className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-dark)] disabled:opacity-60"
            >
              {speech.transcribing ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
            </button>
          )}
          <button type="button" onClick={paste} aria-label="Paste from clipboard"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-soft-green)]">
            <ClipboardPaste size={18} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* The same recorder as Capture (owner, 12 Dec 2026, HPD-213): X throws the recording away unheard, Pause, Stop. */}
      {(speech.listening || speech.transcribing) && (
        <div className="mt-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)]">
          <RecordingPanel speech={speech} />
        </div>
      )}
      {(speech.error || pasteError) && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {speech.error ?? pasteError}{' '}
          {speech.error && speech.canRetry && (
            <>
              <button type="button" className="font-semibold underline" onClick={speech.retry} disabled={speech.transcribing}>Retry transcription</button>
              {' '}
              <button type="button" className="font-semibold text-[var(--color-text-secondary)] underline" onClick={speech.removeRecording}>Remove recording</button>
            </>
          )}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
        <Lock size={14} aria-hidden="true" />
        <span>You can type, speak, or paste anytime.</span>
        <span className="ml-auto flex items-center gap-2">
          {step.maxLength && <span className="tabular-nums">{value.length}/{step.maxLength}</span>}
          {value.length > 0 && (
            <button type="button" onClick={() => { speech.cancel(); onChange('') }} className={clearBtn}>
              <X size={14} aria-hidden="true" />Clear
            </button>
          )}
        </span>
      </div>
    </div>
  )
}

function Switch({ id, label, hint, checked, onChange }: {
  id: string; label: string; hint: string; checked: boolean; onChange: (on: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3">
      <span>
        <label htmlFor={id} className="block cursor-pointer text-sm font-semibold text-[var(--color-ink)]">{label}</label>
        <span id={`${id}-hint`} className="block text-xs text-[var(--color-text-secondary)]">{hint}</span>
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={`${id}-hint`}
        onClick={() => onChange(!checked)}
        className={clsx(
          'relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
          checked ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-border)]',
        )}
      >
        <span className={clsx('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5' : 'translate-x-0.5')} />
        <span className="sr-only">{checked ? 'On' : 'Off'}</span>
      </button>
    </div>
  )
}

/** Preferred posting days (HPD-196): at least one stays chosen. */
export function DayPicker({ days, onChange, id = 'pref-days' }: { days: Day[]; onChange: (days: Day[]) => void; id?: string }) {
  return (
    <div role="group" aria-labelledby={id} className="mt-2 flex flex-wrap gap-2">
      {DAYS.map((d) => {
        const on = days.includes(d)
        return (
          <button key={d} type="button" aria-pressed={on} disabled={on && days.length === 1}
            onClick={() => onChange(on ? days.filter((x) => x !== d) : DAYS.filter((x) => x === d || days.includes(x)))}
            className={clsx(
              'min-w-12 rounded-full border px-3 py-1.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed',
              on ? 'border-[var(--color-primary-dark)] bg-[var(--color-primary-dark)] text-white'
                : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:border-[var(--color-primary-light)]',
            )}>
            {DAY_NAMES[d]}
          </button>
        )
      })}
    </div>
  )
}

/**
 * HPD-37 and HPD-213: one screen for posts per week, who approves, the preferred days and time, and the
 * two switches. Posts per week and approval are saved as their own answers, as before.
 */
function PrefsEditor({ value, onChange, answers, onAnswers }: {
  value: string | string[]; onChange: (value: string[]) => void; answers: Answers; onAnswers: (change: Answers) => void
}) {
  const prefs = readPrefs(Array.isArray(value) ? value : undefined)
  const set = (change: Partial<WorkingPrefs>) => onChange(writePrefs({ ...prefs, ...change }))
  const perWeek = typeof answers.frequency === 'string' ? answers.frequency : ''
  const approval = typeof answers.approval === 'string' ? answers.approval : ''
  const box = 'rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3'

  return (
    <div className="flex flex-col gap-3">
      <div className={box}>
        <span id="pref-per-week" className="block text-sm font-semibold text-[var(--color-ink)]">{FREQUENCY_STEP.title}</span>
        <div role="group" aria-labelledby="pref-per-week" className="mt-2 grid grid-cols-7 gap-1.5">
          {FREQUENCY_STEP.options!.map((o) => {
            const on = perWeek === o.value
            return (
              <button key={o.value} type="button" aria-pressed={on} aria-label={o.label} onClick={() => onAnswers({ frequency: o.value })}
                className={clsx('h-9 rounded-full border text-sm font-semibold transition-colors',
                  on ? 'border-[var(--color-primary-dark)] bg-[var(--color-primary-dark)] text-white'
                    : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:border-[var(--color-primary-light)]')}>
                {o.value}
              </button>
            )
          })}
        </div>
      </div>
      <div className={box}>
        <span id="pref-approval" className="block text-sm font-semibold text-[var(--color-ink)]">{APPROVAL_STEP.title}</span>
        <div role="group" aria-labelledby="pref-approval" className="mt-2 grid gap-2 sm:grid-cols-2">
          {APPROVAL_STEP.options!.map((o) => {
            const on = approval === o.value
            return (
              <button key={o.value} type="button" aria-pressed={on} onClick={() => onAnswers({ approval: o.value })}
                className={clsx('flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-left transition-colors',
                  on ? 'border-[var(--color-primary)] bg-[var(--color-bg-light-green)]' : 'border-[var(--color-border)] hover:border-[var(--color-primary-light)]')}>
                <span className={clsx('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                  on ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white' : 'border-[var(--color-border)]')}>
                  {on && <Check size={10} aria-hidden="true" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-[var(--color-ink)]">{o.label}</span>
                  <span className="block text-xs text-[var(--color-text-secondary)]">{o.description}</span>
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <div className={box}>
        <span id="pref-days" className="block text-sm font-semibold text-[var(--color-ink)]">Your preferred posting days</span>
        <DayPicker days={prefs.postingDays} onChange={(postingDays) => set({ postingDays })} />
      </div>
      <div className={box}>
        <label htmlFor="pref-time" className="block text-sm font-semibold text-[var(--color-ink)]">
          Your preferred posting time
        </label>
        <span id="pref-time-hint" className="block text-xs text-[var(--color-text-secondary)]">
          Scheduled posts go out at this time unless you choose another. Your time zone: {prefs.timezone}.
        </span>
        <input
          id="pref-time"
          type="time"
          step={300}
          required
          value={prefs.postingTime}
          aria-describedby="pref-time-hint"
          onChange={(e) => set({ postingTime: e.target.value })}
          className="mt-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-bg-cream)] px-3 py-1.5 text-base text-[var(--color-text-primary)]"
        />
      </div>
      <Switch id="pref-auto-draft" label="Create drafts automatically" checked={prefs.autoDraft}
        hint="When you capture an idea, Hiba starts writing drafts straight away."
        onChange={(on) => set({ autoDraft: on })} />
      <Switch id="pref-best-times" label="Suggest the best times to post" checked={prefs.bestTimes}
        hint="Hiba recommends posting times. You always pick the final time."
        onChange={(on) => set({ bestTimes: on })} />
    </div>
  )
}
