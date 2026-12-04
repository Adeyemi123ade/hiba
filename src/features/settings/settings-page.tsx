import { Card } from '@/components/ui/card'
import { LinkedInConnectionCard } from '@/features/linkedin/linkedin-components'
import { ProfileSettings } from '@/features/settings/profile-settings'
import { NameSettings } from '@/features/settings/name-settings'
import { VoiceSettings } from '@/features/settings/voice-settings'
import { PlatformSettings } from '@/features/settings/platform-settings'
import { DeleteAccount } from '@/features/settings/delete-account'
import { SignOutSettings } from '@/features/settings/sign-out-settings'
import { DownloadData } from '@/features/settings/download-data'
import { NotificationSettings } from '@/features/settings/notification-settings'
import { PlatformLogo } from '@/components/ui/platform-logo'
import { SwipeRow } from '@/components/ui/swipe-row'

const SECTIONS = [
  { id: 'settings-profile', label: 'Profile and preferences' },
  { id: 'settings-accounts', label: 'Connected accounts' },
  { id: 'settings-notifications', label: 'Notifications' },
  { id: 'settings-download', label: 'Download your data' },
  { id: 'settings-delete', label: 'Delete account' },
]

/** H11 Settings: profile and preferences (HPD-77, HPD-78), connected accounts (HPD-80), notifications (HPD-79), download your data (HPD-159), delete account (HPD-157). */
export function SettingsPage() {
  return (
    <div>
      <h1 className="mb-1 text-2xl font-bold text-[var(--color-text-primary)]">Settings</h1>
      <p className="mb-3 text-[var(--color-text-secondary)]">Change anything you told Hiba during onboarding, at any time.</p>
      {/* One row of green capsules, swiped right to left on a phone (owner, 30 Nov 2026, HPD-178). */}
      <nav aria-label="Settings sections" className="mb-5">
        <SwipeRow>
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`}
              className="whitespace-nowrap rounded-full border border-[var(--color-primary)] bg-[var(--color-primary-light)] px-4 py-1.5 text-sm font-medium text-black shadow-sm hover:bg-[var(--color-primary)] active:scale-95 active:bg-[var(--color-primary)]">
              {s.label}
            </a>
          ))}
        </SwipeRow>
      </nav>

      <section id="settings-profile" aria-label="Profile and preferences" className="scroll-mt-4">
        <NameSettings />
        <ProfileSettings />
        <VoiceSettings />
        <PlatformSettings />
      </section>

      <section id="settings-accounts" aria-labelledby="accounts-title" className="scroll-mt-4">
        <h2 id="accounts-title" className="mb-3 mt-2 text-xl font-bold text-[var(--color-text-primary)]">Connected accounts</h2>
        <LinkedInConnectionCard />
        <Card>
          <h3 className="flex items-center gap-2 text-lg font-semibold text-[var(--color-text-primary)]">
            <PlatformLogo platform="x" size={20} />
            <PlatformLogo platform="substack" size={20} />
            X and Substack
          </h3>
          <p className="text-sm text-[var(--color-text-secondary)]">
            No connection needed. Tick them under Platforms to write for, and Hiba writes those drafts too. You use Copy to post them yourself.
          </p>
        </Card>
      </section>

      <section id="settings-notifications" aria-labelledby="notifications-title" className="scroll-mt-4">
        <NotificationSettings />
      </section>

      <section id="settings-download" aria-labelledby="download-title" className="scroll-mt-4">
        <DownloadData />
      </section>

      <section id="settings-delete" aria-labelledby="delete-title" className="scroll-mt-4">
        <DeleteAccount />
      </section>

      <SignOutSettings />
    </div>
  )
}
