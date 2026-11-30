import { useState } from 'react'
import { LinkedInError, startLinkedInConnect, type LinkedInErrorCode } from '@/features/linkedin/linkedin-service'

/** Sends the person to LinkedIn to connect, then straight back to `returnTo`. */
export function useConnectAction(returnTo: string) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<LinkedInErrorCode | null>(null)
  async function connect() {
    setBusy(true)
    setError(null)
    try {
      await startLinkedInConnect(returnTo)
      // The browser is now leaving for LinkedIn.
    } catch (e) {
      setError(e instanceof LinkedInError ? e.code : 'unknown')
      setBusy(false)
    }
  }
  return { busy, error, connect }
}

