import { useState } from 'react'
import { Check, Compass, Loader2 } from 'lucide-react'
import { clsx } from 'clsx'
import { ANGLE_KINDS, ContentError, ERROR_TEXT, type AngleKind, type ContentErrorCode } from '@/features/content/api/content-service'
import { angleGuidance } from '@/features/capture/angle-guidance'
import { SwipeRow } from '@/components/ui/swipe-row'

const codeOf = (e: unknown): ContentErrorCode => (e instanceof ContentError ? e.code : 'unknown')

/**
 * Owner, 5 Dec 2026 (HPD-188): another angle on the same idea, one at a time. Nothing is written until the
 * person picks an angle and confirms; then Hiba rewrites this draft once. The text it had before stays in
 * Earlier versions. Choosing another angle later is a separate, deliberate request.
 */
export function AngleChooser({ online, onRewrite }: { online: boolean; onRewrite: (guidance: string) => Promise<void> }) {
  const [picked, setPicked] = useState<AngleKind | null>(null)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<ContentErrorCode | null>(null)
  const [done, setDone] = useState<AngleKind | null>(null)

  async function run() {
    if (!picked) return
    setWorking(true)
    setError(null)
    setDone(null)
    try {
      await onRewrite(angleGuidance(picked))
      setDone(picked)
      setPicked(null)
      document.getElementById('drafts-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (e) {
      setError(codeOf(e))
    } finally {
      setWorking(false)
    }
  }

  return (
    <div>
      <h2 className="flex items-center gap-2 text-lg font-semibold text-[var(--color-text-primary)]">
        <Compass size={20} aria-hidden="true" /> Tell it from another angle
      </h2>
      <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
        We can change the rhythm of this conversation and tell your story from another angle. It could become a story,
        a lesson, an opinion, or something else entirely. Pick an angle you like, and Hiba will rewrite your draft.
      </p>
      <SwipeRow role="group" aria-label="Angles" outerClassName="mt-3">
        {(Object.keys(ANGLE_KINDS) as AngleKind[]).map((kind) => {
          const on = picked === kind
          return (
            <button key={kind} type="button" aria-pressed={on} disabled={working}
              onClick={() => { setPicked(on ? null : kind); setError(null); setDone(null) }}
              className={clsx(
                'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm shadow-sm transition active:scale-95 disabled:opacity-50',
                on
                  ? 'border-[var(--color-primary-dark)] bg-[var(--color-primary-dark)] font-semibold text-white'
                  : 'border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:border-[var(--color-primary-light)]',
              )}>
              {on && <Check size={14} aria-hidden="true" />}
              {ANGLE_KINDS[kind]}
            </button>
          )
        })}
      </SwipeRow>
      {picked && !working && (
        <button type="button" onClick={run} disabled={!online}
          className="mt-3 inline-flex items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-[var(--color-primary-dark)] px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
          Rewrite my draft as: {ANGLE_KINDS[picked]}
        </button>
      )}
      {working && (
        <p role="status" className="mt-3 flex items-center gap-2 text-sm text-[var(--color-text-secondary)]">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Rewriting your draft from this angle...
        </p>
      )}
      {done && (
        <p role="status" className="mt-3 text-sm text-[var(--color-primary-dark)]">
          Your draft is now written as: {ANGLE_KINDS[done]}. The text before is in Earlier versions.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-[var(--color-error)]">
          {ERROR_TEXT[error].replace('Your idea is saved.', 'Your draft is unchanged.')}
        </p>
      )}
    </div>
  )
}
