/**
 * Owner, 19 Dec 2026: while typing or editing on a phone, the line being typed must stay in view,
 * above the keyboard, the whole time. Before, the text box was brought into view once when the
 * keyboard opened (11 Dec), but tall boxes (the idea, the draft, comments) grow as you type, so the
 * line being typed slid down behind the keyboard.
 *
 * Now, after every keystroke, tap and cursor move, and whenever the keyboard changes the visible
 * area, the page scrolls just enough to keep the cursor's line above the keyboard. Phones and
 * tablets only (touch screens): nothing changes on a computer.
 */

/** Room kept between the line being typed and the keyboard, and below the top of the screen. */
export const ROOM_BELOW = 28
export const ROOM_ABOVE = 16

/**
 * How far to scroll (positive = down) so the line from `top` to `bottom` sits inside the visible
 * area from `visibleTop` to `visibleBottom`, with some room. 0 when it is already in view.
 */
export function scrollNeeded(top: number, bottom: number, visibleTop: number, visibleBottom: number): number {
  if (bottom + ROOM_BELOW > visibleBottom) {
    // A line taller than the visible area: keep its end (where the cursor is) in view.
    return Math.round(bottom + ROOM_BELOW - visibleBottom)
  }
  if (top - ROOM_ABOVE < visibleTop) return Math.round(top - ROOM_ABOVE - visibleTop)
  return 0
}

const NOT_TYPED = new Set(['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image', 'hidden'])

function textField(el: Element | null): HTMLTextAreaElement | HTMLInputElement | HTMLElement | null {
  if (!(el instanceof HTMLElement)) return null
  if (el.tagName === 'TEXTAREA' || el.isContentEditable) return el
  if (el.tagName === 'INPUT' && !NOT_TYPED.has((el as HTMLInputElement).type)) return el
  return null
}

const COPIED = [
  'boxSizing', 'width', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'fontStyle', 'fontVariant', 'fontWeight',
  'fontStretch', 'fontSize', 'lineHeight', 'fontFamily', 'textAlign', 'textTransform', 'textIndent',
  'letterSpacing', 'wordSpacing', 'tabSize', 'wordBreak',
] as const

/** Where the cursor's line is inside a text box, from the box's top edge, in pixels. */
function caretLine(el: HTMLTextAreaElement): { top: number; height: number } {
  const style = getComputedStyle(el)
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5 || 24
  const position = el.selectionEnd ?? el.value.length
  // An invisible copy of the box, laid out the same way, measures where the cursor falls.
  const copy = document.createElement('div')
  for (const p of COPIED) copy.style[p] = style[p]
  Object.assign(copy.style, {
    position: 'absolute', visibility: 'hidden', top: '0', left: '-9999px', height: 'auto', overflow: 'hidden',
    whiteSpace: 'pre-wrap', overflowWrap: 'break-word',
  })
  copy.textContent = el.value.slice(0, position)
  const mark = document.createElement('span')
  mark.textContent = '​'
  copy.appendChild(mark)
  document.body.appendChild(copy)
  const top = mark.offsetTop - el.scrollTop
  copy.remove()
  return { top, height: lineHeight }
}

/** The nearest parent that scrolls (a panel such as Settings), or null for the page itself. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p)
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

export function keepCaretInView() {
  const el = textField(document.activeElement)
  const vv = window.visualViewport
  if (!el || !vv) return
  const box = el.getBoundingClientRect()
  let top = box.top
  let bottom = Math.min(box.bottom, box.top + 48)
  if (el.tagName === 'TEXTAREA') {
    const line = caretLine(el as HTMLTextAreaElement)
    top = Math.max(box.top, Math.min(box.bottom, box.top + line.top))
    bottom = Math.min(box.bottom, top + line.height)
  }
  // The visible area: what the keyboard leaves of the screen.
  let move = scrollNeeded(top, bottom, vv.offsetTop, vv.offsetTop + vv.height)
  if (!move) return
  const panel = scroller(el)
  if (panel) {
    const before = panel.scrollTop
    panel.scrollTop = before + move
    move -= panel.scrollTop - before
  }
  if (move) window.scrollBy(0, move)
}

let installed = false

/** Starts keeping the cursor in view on touch screens. Called once when the app starts. */
export function installKeepCaretVisible() {
  if (installed || typeof window === 'undefined' || !window.matchMedia?.('(pointer: coarse)').matches) return
  installed = true
  // After the screen has updated (boxes grow with their text after each keystroke).
  let pending = 0
  const soon = () => {
    cancelAnimationFrame(pending)
    pending = requestAnimationFrame(() => { pending = requestAnimationFrame(keepCaretInView) })
  }
  document.addEventListener('input', soon, true)
  document.addEventListener('focusin', soon, true)
  document.addEventListener('click', soon, true)
  document.addEventListener('keyup', soon, true)
  document.addEventListener('selectionchange', soon)
  window.visualViewport?.addEventListener('resize', soon)
}
