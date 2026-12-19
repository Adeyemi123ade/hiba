import { describe, expect, it } from 'vitest'
import { ROOM_ABOVE, ROOM_BELOW, scrollNeeded } from './keep-caret-visible'

// Visible area of a phone with the keyboard open: from 0 to 400 px.
describe('keeping the line being typed above the keyboard', () => {
  it('does nothing while the line is in view', () => {
    expect(scrollNeeded(100, 124, 0, 400)).toBe(0)
  })
  it('scrolls down when the line goes under the keyboard, leaving some room', () => {
    expect(scrollNeeded(390, 414, 0, 400)).toBe(414 + ROOM_BELOW - 400)
  })
  it('scrolls down as soon as the line is closer to the keyboard than the room kept', () => {
    expect(scrollNeeded(360, 384, 0, 400)).toBe(384 + ROOM_BELOW - 400)
  })
  it('scrolls up when the line is above the top of the screen', () => {
    expect(scrollNeeded(-50, -26, 0, 400)).toBe(-50 - ROOM_ABOVE)
  })
  it('uses the visible area the keyboard leaves, wherever it starts', () => {
    expect(scrollNeeded(500, 524, 200, 600)).toBe(0)
    expect(scrollNeeded(590, 614, 200, 600)).toBe(614 + ROOM_BELOW - 600)
  })
})
