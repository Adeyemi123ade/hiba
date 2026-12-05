import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useSettingsLink } from '@/features/settings/settings-nav'

/** Opens one Settings screen over the current page, so nothing typed on the page is lost (HPD-194). */
export function SettingsLink({ screen, className, children }: { screen: string; className?: string; children: ReactNode }) {
  const { to, state } = useSettingsLink(screen)
  return <Link to={to} state={state} className={className}>{children}</Link>
}
