import { Navigate, useLocation, useParams } from 'react-router-dom'
import { screenForOldAddress, withSettings } from '@/features/settings/settings-nav'

/**
 * Settings is a panel now (HPD-194). Old addresses such as /dashboard/settings#settings-accounts,
 * from saved links, emails and the bell, open the matching screen of the panel over Home.
 */
export function SettingsRedirect() {
  const { '*': rest = '' } = useParams()
  const { hash } = useLocation()
  return <Navigate replace to={`/dashboard/home${withSettings('', screenForOldAddress(rest, hash))}`} />
}
