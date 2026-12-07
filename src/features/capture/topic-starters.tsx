import { useRef, useState } from 'react'
import { clsx } from 'clsx'
import { TOPIC_STARTERS, applyStarter } from '@/features/capture/topic-starters-data'

/** HPD-206: the row of topics above the idea box. */
export function TopicStarters({ value, max, disabled, onPick }: {
  value: string
  max: number
  disabled?: boolean
  onPick: (text: string, caret: number) => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const lastStarter = useRef<string | null>(null)
  // Emptied or rewritten by the person: no topic is shown as chosen any more.
  const active = picked && value.trim() ? picked : null

  return (
    <div className="relative mb-3">
      <div role="group" aria-label="Pick a topic to start from" className="flex gap-2 overflow-x-auto px-0.5 pb-1 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {TOPIC_STARTERS.map((t) => (
          <button
            key={t.label}
            type="button"
            disabled={disabled}
            aria-pressed={active === t.label}
            onClick={() => {
              const next = applyStarter(value, lastStarter.current, t.text, max)
              lastStarter.current = next.text === t.text ? t.text : null
              setPicked(t.label)
              onPick(next.text, next.caret)
            }}
            className={clsx(
              'shrink-0 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-colors disabled:opacity-50',
              active === t.label
                ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary-dark)]'
                : 'border-[var(--color-border)] bg-white text-[var(--color-text-primary)] hover:border-[var(--color-primary-light)] hover:bg-[var(--color-bg-light-green)]',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {/* A soft fade on the right says the row scrolls. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 w-9 bg-gradient-to-r from-transparent to-[var(--color-surface)]" />
    </div>
  )
}
