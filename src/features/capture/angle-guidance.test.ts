import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', () => ({ supabase: {} }))
import { ANGLE_KINDS, GUIDANCE_MAX, type AngleKind } from '@/features/content/api/content-service'
import { angleGuidance } from './angle-guidance'

describe('one angle at a time (HPD-188)', () => {
  it('asks for one rewrite marked as an angle, so it is never learned as a style preference', () => {
    for (const kind of Object.keys(ANGLE_KINDS) as AngleKind[]) {
      const g = angleGuidance(kind)
      expect(g.startsWith(`Angle: ${ANGLE_KINDS[kind]}. `)).toBe(true)
      expect(g.length).toBeLessThanOrEqual(GUIDANCE_MAX)
    }
  })
})
