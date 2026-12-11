import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, FileText, Home, Images, LogOut, Mic, Settings, ShieldCheck } from 'lucide-react'
import { clsx } from 'clsx'
import { signOutUser } from '@/features/auth/api/auth-service'
import { useOnline } from '@/features/onboarding/use-online'
import { Banner } from '@/components/ui/banner'
import { TermsUpdateNotice } from '@/features/legal/terms-update-notice'
import { NotificationBell } from '@/features/notifications/notification-bell'
import { SuccessMessages } from '@/components/ui/success-message'
import { useSession } from '@/features/auth/use-session'
import { useIsAdmin } from '@/features/admin/admin-api'
import { SettingsPanel } from '@/features/settings/settings-panel'
import { HibaLogo } from '@/components/brand/hiba-logo'
import { openScreen, useSettingsLink } from '@/features/settings/settings-nav'
import { useTyping } from '@/app/layouts/use-typing'

const NAV = [
  { to: '/dashboard/home', label: 'Home', icon: Home },
  { to: '/dashboard/capture', label: 'Capture', icon: Mic },
  { to: '/dashboard/library', label: 'Posts', icon: FileText },
  // Shown as Media (owner, 5 Dec 2026, HPD-192); the address stays /dashboard/images so saved links keep working.
  { to: '/dashboard/images', label: 'Media', icon: Images },
  { to: '/dashboard/calendar', label: 'Calendar', icon: CalendarDays },
]

const linkClass = ({ isActive }: { isActive: boolean }) =>
  clsx(
    'flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-colors',
    isActive
      ? 'bg-[var(--color-primary-soft)] font-semibold text-[var(--color-primary-dark)]'
      : 'text-[var(--color-text-primary)] hover:bg-[var(--color-bg-light-green)]',
  )

const tab = (active: boolean) =>
  clsx(
    'flex flex-1 flex-col items-center gap-0.5 py-2 text-xs',
    active ? 'font-semibold text-[var(--color-primary-dark)]' : 'text-[var(--color-text-secondary)]',
  )

/** Dashboard shell: left nav on large screens, bottom nav on phones. */
export function DashboardLayout() {
  const online = useOnline()
  const navigate = useNavigate()
  const [signingOut, setSigningOut] = useState(false)
  // Only admins see the Admin link (HPD-184); for everyone else nothing changes.
  const { session } = useSession()
  const { data: isAdmin } = useIsAdmin(session?.user.id)
  // Settings opens as a panel over this page (HPD-194); while it is open, only Settings is highlighted.
  const location = useLocation()
  const settingsOpen = openScreen(location.search) !== null
  const settings = useSettingsLink()
  // While typing on a phone, the bottom menu steps aside so the keyboard never pushes it over the text.
  const typing = useTyping()
  const pageClass = ({ isActive }: { isActive: boolean }) => linkClass({ isActive: isActive && !settingsOpen })
  const tabClass = ({ isActive }: { isActive: boolean }) => tab(isActive && !settingsOpen)

  async function signOut() {
    setSigningOut(true)
    try {
      await signOutUser()
    } finally {
      navigate('/auth', { replace: true })
    }
  }

  return (
    <div className="flex min-h-screen bg-[var(--color-bg-cream)]">
      <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col gap-1 border-r border-[var(--color-border)] bg-[var(--color-surface)] p-4 lg:flex">
        <div className="mb-4 flex items-center justify-between px-3">
          <HibaLogo className="!h-6" />
          <NotificationBell where="sidebar" />
        </div>
        <nav aria-label="Main" className="flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={pageClass}>
              <Icon size={18} aria-hidden="true" /> {label}
            </NavLink>
          ))}
          <Link to={settings.to} state={settings.state} aria-current={settingsOpen ? 'page' : undefined}
            className={linkClass({ isActive: settingsOpen })}>
            <Settings size={18} aria-hidden="true" /> Settings
          </Link>
          {isAdmin && (
            <NavLink to="/admin" className={linkClass}>
              <ShieldCheck size={18} aria-hidden="true" /> Admin
            </NavLink>
          )}
        </nav>
        <button
          type="button"
          onClick={signOut}
          disabled={signingOut}
          // A clear button: green with white text (owner, 5 Dec 2026, HPD-198).
          className="mt-auto flex items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-primary-dark)] px-3 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#126a32] disabled:opacity-60"
        >
          <LogOut size={18} aria-hidden="true" /> {signingOut ? 'Signing out...' : 'Sign out'}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 lg:hidden">
          <HibaLogo />
          <div className="flex items-center gap-3">
            <NotificationBell where="header" />
            {isAdmin && <NavLink to="/admin" className="text-sm font-medium text-[var(--color-primary-dark)]">Admin</NavLink>}
            {/* Sign out on phones is in Settings, Profile (owner, 5 Dec 2026, HPD-190, HPD-194). */}
          </div>
        </header>
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-24 pt-6 lg:pb-10">
          {!online && <Banner tone="warning">You are offline. Anything you type stays on this page until you reconnect.</Banner>}
          <TermsUpdateNotice />
          <Outlet />
        </main>
      </div>

      <SuccessMessages />
      <SettingsPanel />

      <nav
        aria-label="Main"
        hidden={typing}
        className="fixed inset-x-0 bottom-0 z-10 flex border-t border-[var(--color-border)] bg-[var(--color-surface)] lg:hidden"
      >
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={tabClass}>
            <Icon size={20} aria-hidden="true" /> {label}
          </NavLink>
        ))}
        <Link to={settings.to} state={settings.state} aria-current={settingsOpen ? 'page' : undefined}
          className={tab(settingsOpen)}>
          <Settings size={20} aria-hidden="true" /> Settings
        </Link>
      </nav>
    </div>
  )
}
