import { useEffect, useState } from 'react'

const NOT_TYPED = new Set(['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image', 'hidden'])

/** A box the phone keyboard opens for. */
function isTextField(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true
  return el.tagName === 'INPUT' && !NOT_TYPED.has((el as HTMLInputElement).type)
}

/**
 * Owner, 11 Dec 2026: while typing on a phone, the bottom menu must not sit above the keyboard and
 * cover the text. True while a text box has focus. When the keyboard opens, the box is brought back
 * into view if the keyboard covers it.
 */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(() => isTextField(document.activeElement))

  useEffect(() => {
    const update = () => setTyping(isTextField(document.activeElement))
    // Check again once this screen is on view: the box that had focus while it was rendering (the
    // sign-in password, for example) may have gone without a focusout, which left the menu hidden.
    update()
    // focusout fires before the next field gets focus: check once focus has settled.
    const onFocusOut = () => setTimeout(update, 0)
    const vv = window.visualViewport
    const keepInView = () => {
      const el = document.activeElement
      if (!vv || !isTextField(el)) return
      const box = el.getBoundingClientRect()
      if (box.top > vv.height || box.bottom > vv.height) el.scrollIntoView({ block: 'nearest' })
    }
    document.addEventListener('focusin', update)
    document.addEventListener('focusout', onFocusOut)
    vv?.addEventListener('resize', keepInView)
    return () => {
      document.removeEventListener('focusin', update)
      document.removeEventListener('focusout', onFocusOut)
      vv?.removeEventListener('resize', keepInView)
    }
  }, [])

  return typing
}
