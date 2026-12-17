import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanAutoImages, imageForPost, loadAutoImages, notesForServer, saveAutoImages } from '@/features/images/auto-images'

describe('images for automatic posts (HPD-223)', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    })
  })

  it('saves and loads per person, dropping images no longer in the library', () => {
    saveAutoImages('u1', { items: [{ id: 'a', note: 'meetup' }, { id: 'b', note: '' }], defaultId: 'b' })
    expect(loadAutoImages('u1')).toEqual({ items: [{ id: 'a', note: 'meetup' }, { id: 'b', note: '' }], defaultId: 'b' })
    expect(loadAutoImages('u1', new Set(['a']))).toEqual({ items: [{ id: 'a', note: 'meetup' }], defaultId: null })
    expect(loadAutoImages('u2')).toEqual({ items: [], defaultId: null })
  })

  it('keeps the default only when it is one of the images', () => {
    expect(cleanAutoImages({ items: [{ id: 'a', note: '' }], defaultId: 'z' }).defaultId).toBeNull()
  })

  it('sends only images with a description', () => {
    expect(notesForServer({ items: [{ id: 'a', note: ' me  at work ' }, { id: 'b', note: '  ' }], defaultId: 'b' }))
      .toEqual([{ id: 'a', note: 'me at work' }])
  })

  it('uses the AI choice, else the default, else nothing', () => {
    const set = { items: [{ id: 'a', note: 'x' }, { id: 'b', note: '' }], defaultId: 'b' }
    expect(imageForPost(set, 'a')).toBe('a')
    expect(imageForPost(set, '')).toBe('b')
    expect(imageForPost(set, 'unknown')).toBe('b')
    expect(imageForPost({ items: set.items, defaultId: null }, '')).toBeNull()
  })
})
