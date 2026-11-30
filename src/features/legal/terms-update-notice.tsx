import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Banner } from '@/components/ui/banner'
import { useSession } from '@/features/auth/use-session'
import { useProfile } from '@/features/onboarding/use-profile'
import { acceptTerms } from '@/features/onboarding/api/onboarding-service'
import { EFFECTIVE_DATE, TERMS_VERSION } from '@/lib/legal'

/**
 * HPD-156: tells people who signed up under an older version that the Privacy Policy and Terms
 * changed (Privacy Policy section 13 promises this). Pressing Got it records the new version on
 * their profile, so it does not come back on any device.
 * HPD-178: it also remembers Got it on this device, so it never pops up again here even when
 * saving to the profile fails (the owner saw it coming back). Saving is retried quietly.
 */
const seenKey = (userId: string) => `hiba:terms-seen:${userId}:${TERMS_VERSION}`

function seenHere(userId: string): boolean {
  try { return localStorage.getItem(seenKey(userId)) === '1' } catch { return false }
}

function markSeenHere(userId: string) {
  try { localStorage.setItem(seenKey(userId), '1') } catch { /* private window: the profile still records it */ }
}

export function TermsUpdateNotice() {
  const userId = useSession().session?.user.id
  const profile = useProfile(userId)
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [hidden, setHidden] = useState(false)

  const current = profile.data?.terms_version === TERMS_VERSION
  const seen = Boolean(userId) && seenHere(userId!)

  // Seen on this device but the profile never got it: save it quietly, without showing the notice.
  useEffect(() => {
    if (!userId || !profile.data || current || !seen) return
    acceptTerms(userId)
      .then(() => queryClient.invalidateQueries({ queryKey: ['profile', userId] }))
      .catch(() => undefined)
  }, [userId, profile.data, current, seen, queryClient])

  if (hidden || seen || !userId || !profile.data || current) return null

  async function dismiss() {
    setBusy(true)
    markSeenHere(userId!)
    try {
      await acceptTerms(userId!)
      await queryClient.invalidateQueries({ queryKey: ['profile', userId] })
    } catch {
      // Not saved: this device remembers Got it, and the next visit saves it quietly.
    } finally {
      setHidden(true)
      setBusy(false)
    }
  }

  const link = 'font-semibold underline'
  return (
    <Banner tone="info" action={
      <button type="button" onClick={dismiss} disabled={busy}
        className="rounded-[var(--radius-sm)] border border-sky-300 bg-white px-3 py-1 text-sm font-semibold text-sky-900 disabled:opacity-50">
        {busy ? 'Saving...' : 'Got it'}
      </button>
    }>
      We updated our <a href="/privacy" target="_blank" rel="noopener noreferrer" className={link}>Privacy Policy</a> and{' '}
      <a href="/terms" target="_blank" rel="noopener noreferrer" className={link}>Terms</a> on {EFFECTIVE_DATE}: images on your
      posts now stay with the post after it is published, until you delete the post.
    </Banner>
  )
}
