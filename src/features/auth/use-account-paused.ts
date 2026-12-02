import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { signOutUser } from '@/features/auth/api/auth-service'
import { ACCOUNT_PAUSED } from '@/features/auth/api/auth-errors'
import { leaveSignInNotice } from '@/features/auth/sign-in-notice'

/**
 * A suspended person is signed out (HPD-184). Checked when the app opens and whenever the person
 * comes back to the tab, so a suspension takes effect without waiting for the login to expire.
 * If the check cannot run (offline, or before migration 0026) nothing happens.
 */
export function useAccountPaused(userId: string | undefined) {
  const navigate = useNavigate()
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    async function check() {
      const { data, error } = await supabase.rpc('my_account_paused')
      if (cancelled || error || data !== true) return
      // Signing out sends the person to the sign-in page at once, so leave the message for it first.
      leaveSignInNotice(ACCOUNT_PAUSED)
      try { await signOutUser() } catch { /* signed out locally anyway */ }
      navigate('/auth', { replace: true, state: { notice: ACCOUNT_PAUSED } })
    }
    void check()
    const onVisible = () => { if (document.visibilityState === 'visible') void check() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { cancelled = true; document.removeEventListener('visibilitychange', onVisible) }
  }, [userId, navigate])
}
