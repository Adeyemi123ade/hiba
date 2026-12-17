/**
 * Images for automatic posts (owner, 17 Dec 2026, HPD-223). In Settings the person marks images from
 * their library, writes one line about each, and chooses one as the default. Kept on this device,
 * like the library itself. Only the one-line notes are sent when an automatic post is written; the AI
 * picks the one that fits, and the default is used when none does.
 */

export const AUTO_IMAGES_MAX = 12
export const AUTO_IMAGE_NOTE_MAX = 160

export interface AutoImage {
  /** The library image (local-images id). */
  id: string
  /** The person's own one-line description. */
  note: string
}

export interface AutoImageSet {
  items: AutoImage[]
  /** One of the items, used when the AI finds no image that fits. */
  defaultId: string | null
}

export const EMPTY_AUTO_IMAGES: AutoImageSet = { items: [], defaultId: null }

const key = (userId: string) => `hiba-auto-images-${userId}`

/** Keeps only what makes sense: known images, short notes, a default that is one of the items. */
export function cleanAutoImages(raw: unknown, known?: Set<string>): AutoImageSet {
  const r = (raw ?? {}) as { items?: unknown; defaultId?: unknown }
  const items: AutoImage[] = []
  for (const i of Array.isArray(r.items) ? r.items : []) {
    const id = typeof i?.id === 'string' ? i.id : ''
    if (!id || items.some((x) => x.id === id) || (known && !known.has(id))) continue
    items.push({ id, note: typeof i?.note === 'string' ? i.note.slice(0, AUTO_IMAGE_NOTE_MAX) : '' })
    if (items.length >= AUTO_IMAGES_MAX) break
  }
  const defaultId = typeof r.defaultId === 'string' && items.some((i) => i.id === r.defaultId) ? r.defaultId : null
  return { items, defaultId }
}

/** The person's set on this device. `known` drops images deleted from the library since. */
export function loadAutoImages(userId: string, known?: Set<string>): AutoImageSet {
  try {
    return cleanAutoImages(JSON.parse(localStorage.getItem(key(userId)) ?? 'null'), known)
  } catch {
    return EMPTY_AUTO_IMAGES
  }
}

/** Saves the set. False when the browser blocks storage. */
export function saveAutoImages(userId: string, set: AutoImageSet): boolean {
  try {
    localStorage.setItem(key(userId), JSON.stringify(cleanAutoImages(set)))
    return true
  } catch {
    return false
  }
}

/** What the server needs: marked images that have a description (the AI judges by it). */
export function notesForServer(set: AutoImageSet): AutoImage[] {
  return set.items.map((i) => ({ id: i.id, note: i.note.replace(/\s+/g, ' ').trim() })).filter((i) => i.note)
}

/** The image to put on the post: the AI's choice if it is in the set, else the default, else none. */
export function imageForPost(set: AutoImageSet, chosen: string): string | null {
  if (chosen && set.items.some((i) => i.id === chosen)) return chosen
  return set.defaultId && set.items.some((i) => i.id === set.defaultId) ? set.defaultId : null
}
