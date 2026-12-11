import { NoIndex } from '@/components/seo/page-meta'

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg-cream)]">
      <title>Page not found · Hiba</title>
      <NoIndex />
      <h1 className="text-[var(--color-text-secondary)]">Page not found.</h1>
    </div>
  )
}
