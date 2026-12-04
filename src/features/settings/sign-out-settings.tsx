import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { signOutUser } from '@/features/auth/api/auth-service'

/**
 * Sign out on phones lives here, at the end of Settings (owner, 5 Dec 2026, HPD-190).
 * On a computer the sidebar keeps its own Sign out, so this card is only shown on small screens.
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
    <Card className="lg:hidden">
      <button type="button" onClick={signOut} disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border)] px-4 py-2.5 text-sm font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-bg-light-green)] disabled:opacity-60">
        <LogOut size={18} aria-hidden="true" /> {busy ? 'Signing out...' : 'Sign out'}
      </button>
    </Card>
  )
}
