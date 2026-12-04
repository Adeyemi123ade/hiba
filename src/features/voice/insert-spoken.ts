/**
 * Adds what the person said to text that is already there, at `at` (the cursor) or at the end.
 * It never removes or replaces anything (owner, 5 Dec 2026, HPD-188). A space is added on either
 * side when needed, so words never run together. Returns the new text and where the cursor goes.
 */
export function insertSpoken(text: string, heard: string, at: number | null = null): { text: string; caret: number } {
  const words = heard.trim()
  if (!words) return { text, caret: at ?? text.length }
  const pos = at === null || at < 0 || at > text.length ? text.length : at
  const before = text.slice(0, pos)
  const after = text.slice(pos)
  const lead = before && !/\s$/.test(before) ? ' ' : ''
  const trail = after && !/^\s/.test(after) ? ' ' : ''
  const added = `${lead}${words}${trail}`
  return { text: `${before}${added}${after}`, caret: before.length + lead.length + words.length }
}
