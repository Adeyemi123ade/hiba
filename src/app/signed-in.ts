// HPD-212: every signed-in screen, in one file of its own. The public pages (landing, How it works,
// sign in) no longer download them, so they show sooner. The router loads this file once, when
// someone opens a signed-in screen; moving between screens afterwards is as instant as before.
export { DashboardLayout } from '@/app/layouts/dashboard-layout'
export { OnboardingPage } from '@/features/onboarding/onboarding-page'
export { AdminPage } from '@/features/admin/admin-page'
export { DashboardHomePage } from '@/features/dashboard/dashboard-home-page'
export { CapturePage } from '@/features/capture/capture-page'
export { CalendarPage } from '@/features/calendar/calendar-page'
export { LibraryPage } from '@/features/library/library-page'
export { ImagesPage } from '@/features/images/images-page'
export { LinkedInCallbackPage } from '@/features/linkedin/linkedin-callback-page'
export { SettingsRedirect } from '@/features/settings/settings-page'
