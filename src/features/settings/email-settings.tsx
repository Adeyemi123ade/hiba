import { Mail } from 'lucide-react'
import { CardIcon } from '@/components/ui/card-row'
import { useSession } from '@/features/auth/use-session'

/**
 * The email the person signed up with, shown in Profile under their name. It is read from the
 * sign-in account itself (email sign-up and Google alike), so it is always the one they sign in with
 * and there is no second copy to fall out of step. Shown only: it is not changed here.
 */
export function EmailSettings() {
  const { session } = useSession()
  const email = session?.user.email ?? ''
  return (
    <div className="flex w-full items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm">
      <CardIcon icon={Mail} size="lg" />
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold text-[var(--color-text-primary)]">Email</h2>
        <p className="mt-0.5 truncate text-sm text-[var(--color-text-secondary)]">{email || 'Not available'}</p>
      </div>
    </div>
  )
}
