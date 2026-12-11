import { createBrowserRouter, Navigate } from 'react-router-dom'
import { LandingPage } from '@/features/landing/landing-page'
import { HowItWorksPage } from '@/features/landing/how-it-works-page'
import { NotFoundPage } from '@/app/routes/not-found-page'
import { ProfilePage } from '@/app/routes/profile-page'
import { AuthPage } from '@/features/auth/auth-page'
import { RequireAuth, RequireOnboarded } from '@/features/auth/guards/route-guards'
import { PrivacyPage, TermsPage } from '@/features/legal/legal-page'
import { AuthCallbackPage } from '@/features/auth/auth-callback-page'
import { RequireAdmin } from '@/features/admin/require-admin'

// HPD-212: the signed-in screens come in one file of their own (see signed-in.ts), loaded once.
type SignedIn = typeof import('@/app/signed-in')
function screen(name: keyof SignedIn) {
  return async () => ({ Component: (await import('@/app/signed-in'))[name] })
}

// Route map — Front-end Architecture, section 2 (Routing Structure).
export const router = createBrowserRouter([
  { path: '/', element: <LandingPage /> },
  { path: '/how-it-works', element: <HowItWorksPage /> },
  { path: '/auth', element: <AuthPage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  { path: '/terms', element: <TermsPage /> },
  { path: '/privacy', element: <PrivacyPage /> },
  {
    element: <RequireAuth />,
    children: [
      { path: '/onboarding', lazy: screen('OnboardingPage') },
      // Admins only (HPD-184). The database refuses every admin read and action from anyone else.
      { element: <RequireAdmin />, children: [{ path: '/admin', lazy: screen('AdminPage') }] },
      {
        element: <RequireOnboarded />,
        children: [
          {
            path: '/dashboard',
            lazy: screen('DashboardLayout'),
            children: [
              { index: true, element: <Navigate to="home" replace /> },
              { path: 'home', lazy: screen('DashboardHomePage') },
              { path: 'capture', lazy: screen('CapturePage') },
              { path: 'calendar', lazy: screen('CalendarPage') },
              { path: 'library', lazy: screen('LibraryPage') },
              { path: 'images', lazy: screen('ImagesPage') },
              { path: 'linkedin/callback', lazy: screen('LinkedInCallbackPage') },
              { path: 'settings/*', lazy: screen('SettingsRedirect') },
            ],
          },
        ],
      },
    ],
  },
  { path: '/profile/:id', element: <ProfilePage /> },
  { path: '/not-found', element: <NotFoundPage /> },
  { path: '*', element: <NotFoundPage /> },
])
