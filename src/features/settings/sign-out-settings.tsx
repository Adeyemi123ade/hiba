import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { signOutUser } from '@/features/auth/api/auth-service'

/**
 * Sign out inside Settings, Profile (owner, 5 Dec 2026, HPD-190, HPD-194).
 * On a computer the sidebar also keeps its own Sign out.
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
    // Owner, 7 Dec 2026 (HPD-207): red, around the middle of the screen, so nothing at the bottom covers it.
    <div className="mt-[22vh]">
      <button type="button" onClick={signOut} disabled={busy}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-md)] bg-red-600 px-4 text-base font-semibold text-white shadow-sm transition-colors hover:bg-red-700 disabled:opacity-60">
        <LogOut size={18} aria-hidden="true" /> {busy ? 'Signing out...' : 'Sign out'}
      </button>
    </div>
  )
}
