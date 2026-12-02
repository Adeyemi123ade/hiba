import { Outlet } from 'react-router-dom'
import { useSession } from '@/features/auth/use-session'
import { useIsAdmin } from '@/features/admin/admin-api'
import { NotFoundPage } from '@/app/routes/not-found-page'

/**
 * Shows the admin page to admins only. This is for a clean screen; the real protection is in the
 * database, which refuses every admin read and action from anyone who is not an admin.
 * A non-admin sees the ordinary "page not found", so the page's existence is not advertised.
 */
export function RequireAdmin() {
  const { session } = useSession()
  const { data: isAdmin, isLoading } = useIsAdmin(session?.user.id)
  if (isLoading) return <div className="min-h-dvh bg-[var(--color-bg-cream)]" aria-busy="true" />
  if (!isAdmin) return <NotFoundPage />
  return <Outlet />
}
