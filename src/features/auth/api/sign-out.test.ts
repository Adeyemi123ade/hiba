import { describe, expect, it, vi, beforeEach } from 'vitest'

const { signOut } = vi.hoisted(() => ({ signOut: vi.fn().mockResolvedValue({ error: null }) }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signOut } } }))

import { signOutEverywhere, signOutUser } from './auth-service'

describe('sign out (HPD-180)', () => {
  beforeEach(() => signOut.mockClear())

  it('Sign out ends the session on this device only, so the phone stays signed in', async () => {
    await signOutUser()
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
  })

  it('a password change still signs out every device', async () => {
    await signOutEverywhere()
    expect(signOut).toHaveBeenCalledWith({ scope: 'global' })
  })
})
