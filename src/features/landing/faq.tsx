import { useEffect, useRef } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { FAQS } from './faq-content'
import { useLockScroll } from './site'

/** Questions panel: from the right on computers, full screen on phones, one card per question (owner, 6 Dec 2026). */
export function FaqPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const title = useRef<HTMLHeadingElement>(null)
  useLockScroll(open)

  useEffect(() => {
    if (!open) return
    title.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <div className={open ? 'fq-panel open' : 'fq-panel'} aria-hidden={!open} inert={!open}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="fq-sheet" role="dialog" aria-modal="true" aria-labelledby="faq-title">
        <header className="fq-head">
          <div><h2 id="faq-title" ref={title} tabIndex={-1}>You have a question for Hiba?</h2><p>Explore the frequently asked questions.</p></div>
          <button className="fq-close" type="button" aria-label="Close questions" onClick={onClose}><X size={20} aria-hidden="true" /></button>
        </header>
        <div className="fq-body">
          <div className="qs">
            {FAQS.map(({ q, a }, i) => (
              <details key={q} open={i === 0}>
                <summary>{q}<ChevronRight size={20} aria-hidden="true" /></summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
