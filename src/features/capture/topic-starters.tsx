import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { clsx } from 'clsx'
import { TOPIC_STARTERS, applyStarter } from '@/features/capture/topic-starters-data'

const arrowBtn =
  'hidden h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[var(--color-primary-dark)] shadow-sm transition-colors hover:bg-[var(--color-primary-soft)] sm:flex'

/**
 * HPD-206: the row of topics above the idea box.
 * HPD-207 (owner, 7 Dec 2026): light green so they read as things to tap; on a computer, arrows at
 * each end scroll the row (a phone swipes it).
 */
export function TopicStarters({ value, max, disabled, onPick }: {
  value: string
  max: number
  disabled?: boolean
  onPick: (text: string, caret: number) => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  const lastStarter = useRef<string | null>(null)
  const row = useRef<HTMLDivElement>(null)
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(false)
  // Emptied or rewritten by the person: no topic is shown as chosen any more.
  const active = picked && value.trim() ? picked : null

  const measure = useCallback(() => {
    const el = row.current
    if (!el) return
    setCanLeft(el.scrollLeft > 4)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
  }, [])
  useEffect(() => {
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [measure])
  const scroll = (by: number) => row.current?.scrollBy({ left: by, behavior: 'smooth' })

  return (
    <div className="mb-3 flex items-center gap-1.5">
      {canLeft && (
        <button type="button" className={arrowBtn} onClick={() => scroll(-240)} aria-label="Show earlier topics">
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
      )}
      <div ref={row} onScroll={measure} role="group" aria-label="Pick a topic to start from"
        className="flex min-w-0 flex-1 gap-2 overflow-x-auto scroll-smooth px-0.5 pb-1 pt-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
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
                ? 'border-[var(--color-primary-dark)] bg-[var(--color-primary-dark)] text-white'
                : 'border-green-200 bg-green-50 text-green-800 hover:border-[var(--color-primary-light)] hover:bg-[var(--color-primary-soft)]',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {canRight && (
        <button type="button" className={arrowBtn} onClick={() => scroll(240)} aria-label="Show more topics">
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
