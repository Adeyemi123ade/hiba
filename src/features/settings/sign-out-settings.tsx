import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { signOutUser } from '@/features/auth/api/auth-service'

/**
 * Sign out inside Settings, Profile, on phones only (owner, 5 Dec 2026, HPD-190, HPD-194).
 * On a computer the sidebar has its own Sign out, so this one is hidden there (owner, 14 Dec 2026, HPD-217).
 * Ends this device only (HPD-180).
 */
export function SignOutSettings() {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)

  async function signOut() {
    setBusy(true)
    try {
      await signOutUser()
    } finally {
      navigate('/auth', { replace: true })
    }
  }

  return (
    // Red (HPD-207). Owner, 14 Dec 2026 (HPD-217): low on the screen, a navigation bar's height above
    // the bottom edge so nothing there covers it; not on large screens, where the sidebar has Sign out.
    <div className="mt-auto pt-8 pb-[calc(env(safe-area-inset-bottom)+4rem)] lg:hidden">
      <button type="button" onClick={signOut} disabled={busy}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-red-600 px-4 text-base font-semibold text-white shadow-sm transition-colors hover:bg-red-700 disabled:opacity-60">
        <LogOut size={18} aria-hidden="true" /> {busy ? 'Signing out...' : 'Sign out'}
      </button>
    </div>
  )
}
