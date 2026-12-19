import { useQuery } from '@tanstack/react-query'
import { UserRound } from 'lucide-react'
import { CardIcon } from '@/components/ui/card-row'
import { useSession } from '@/features/auth/use-session'
import { supabase } from '@/lib/supabase'

/**
 * Top of Settings > Accounts (owner, 19 Dec 2026, HPD-219): who is signed in to Hiba, so the person
 * can compare it with the social accounts listed below. The email is the Hiba sign-in email, labelled
 * as such: it is never presented as the email of a connected account.
 */
export function HibaAccountSummary() {
  const { session } = useSession()
  const userId = session?.user.id
  const email = session?.user.email ?? ''
  const names = useQuery({
    queryKey: ['profile-names', userId],
    enabled: Boolean(userId),
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('first_name, last_name').eq('id', userId as string).maybeSingle()
      if (error) throw error
      return (data ?? { first_name: null, last_name: null }) as { first_name: string | null; last_name: string | null }
    },
  })
  const name = [names.data?.first_name, names.data?.last_name].filter(Boolean).join(' ')
  return (
    <div className="flex w-full items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 shadow-sm">
      <CardIcon icon={UserRound} size="lg" />
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold text-[var(--color-text-primary)]">{name || 'Your Hiba account'}</h2>
        <p className="mt-0.5 truncate text-sm text-[var(--color-text-secondary)]">Hiba sign-in email: {email || 'Not available'}</p>
      </div>
    </div>
  )
}
