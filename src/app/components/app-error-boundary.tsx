import { Component, type ReactNode } from 'react'
import { reportError } from '@/lib/report-error'

function ErrorScreen({ title, message }: { title: string; message: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[var(--color-bg-cream)] px-6 text-center">
      <h1 className="text-xl font-semibold text-[var(--color-text-primary)]">{title}</h1>
      <p className="max-w-lg text-sm text-[var(--color-text-secondary)]">{message}</p>
    </div>
  )
}

/**
 * Shown if Hiba was built without its settings. People only see a plain line; the technical detail
 * goes to the browser console, and is shown on screen only while developing on this computer.
 * (Vercel builds without the settings now stop before going live: see vite.config.ts.)
 */
export function ConfigErrorScreen({ message }: { message: string }) {
  if (import.meta.env.DEV) return <ErrorScreen title="Hiba is not configured" message={message} />
  console.error(`Hiba setup problem: ${message}`)
  return <ErrorScreen title="Hiba is not available right now" message="We are working on it. Please try again in a few minutes." />
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    reportError('screen', error)
  }

  render() {
    if (this.state.error) {
      const detail = import.meta.env.DEV ? this.state.error.message : 'Please refresh the page.'
      return <ErrorScreen title="Something went wrong" message={detail} />
    }
    return this.props.children
  }
}
