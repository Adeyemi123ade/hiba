import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))

import { TOPIC_STARTERS, applyStarter } from '@/features/capture/topic-starters-data'
import { checkScheduleTime } from '@/features/content/api/schedule-service'

const lesson = TOPIC_STARTERS.find((t) => t.label === 'Practical lesson')!.text
const story = TOPIC_STARTERS.find((t) => t.label === 'Personal story')!.text

describe('topic starters (HPD-206)', () => {
  it('fills an empty box and puts the caret at the end of the first line', () => {
    const r = applyStarter('', null, lesson, 3000)
    expect(r.text).toBe(lesson)
    expect(r.text.slice(0, r.caret)).toBe('5 lessons I learned from ')
  })

  it('swaps one untouched starter for another', () => {
    expect(applyStarter(lesson, lesson, story, 3000).text).toBe(story)
  })

  it("keeps the person's own words and adds the starter under them", () => {
    const r = applyStarter('My own thought.  ', null, story, 3000)
    expect(r.text).toBe(`My own thought.\n\n${story}`)
    expect(r.caret).toBe('My own thought.\n\n'.length + story.indexOf('\n'))
  })

  it('never goes over the idea limit', () => {
    const long = 'x'.repeat(2990)
    expect(applyStarter(long, null, story, 3000).text.length).toBe(3000)
  })
})

describe('schedule from 1 minute (HPD-206)', () => {
  it('accepts a time 1 minute away and refuses one already gone', () => {
    expect(checkScheduleTime(new Date(Date.now() + 60_000))).toBeNull()
    expect(checkScheduleTime(new Date(Date.now() + 5_000))).toBe('too_soon')
  })
})
