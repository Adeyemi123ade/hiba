import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
const { ACCEPT, MEDIA_MAX_BYTES, checkMedia } = await import('./media-service')

const file = (name: string, type: string, size = 1000) => {
  const f = new File(['x'], name, { type })
  Object.defineProperty(f, 'size', { value: size })
  return f
}

describe('video from the phone gallery', () => {
  it('asks the phone for any video, so the gallery opens and shows its videos', () => {
    expect(ACCEPT.video).toBe('video/*')
  })

  it('takes MP4 and MOV after picking, also when the phone gives no file type', () => {
    expect(checkMedia(file('clip.mp4', 'video/mp4'), 'video')).toBeNull()
    expect(checkMedia(file('IMG_0001.MOV', 'video/quicktime'), 'video')).toBeNull()
    expect(checkMedia(file('IMG_0002.MOV', ''), 'video')).toBeNull()
  })

  it('still refuses other video types and files over the limit, with the plain message', () => {
    expect(checkMedia(file('clip.webm', 'video/webm'), 'video')).toBe('type')
    expect(checkMedia(file('clip.mp4', 'video/mp4', MEDIA_MAX_BYTES + 1), 'video')).toBe('size')
  })
})
