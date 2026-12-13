import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { RegisterForm } from '@/features/auth/components/register-form'
import { LoginForm } from '@/features/auth/components/login-form'
import { OtpForm } from '@/features/auth/components/otp-form'
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form'
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form'
import { GoogleSignInButton } from '@/features/auth/components/google-signin-button'
import { resendRegistrationOtp } from '@/features/auth/api/auth-service'
import { authLink } from '@/features/auth/components/auth-ui'
import { HibaLogo } from '@/components/brand/hiba-logo'
import { useSession } from '@/features/auth/use-session'
import { takeSignInNotice } from '@/features/auth/sign-in-notice'
import { takeReturnTo } from '@/features/auth/return-to'

type Mode = 'register' | 'login' | 'otp' | 'forgot' | 'reset'

const HEADINGS: Record<Mode, string> = {
  register: 'Create your account',
  login: 'Welcome back',
  otp: 'Verify your email',
  forgot: 'Reset your password',
  reset: 'Choose a new password',
}


/**
 * Register -> verify email (OTP) -> onboarding -> dashboard.
 * Sign in, forgot password and reset password are all reachable from each other
 * without a page refresh. No Magic Link anywhere in this flow.
 */
export function AuthPage() {
  // After deleting an account, Settings sends the person here with a message to show.
  const arrivedWith = (useLocation().state as { notice?: unknown } | null)?.notice
  // The landing page Sign in link opens the sign-in form (/auth?mode=login, HPD-203); otherwise registration.
  const [mode, setMode] = useState<Mode>(() => (new URLSearchParams(window.location.search).get('mode') === 'login' ? 'login' : 'register'))
  const [email, setEmail] = useState('')
  // HPD-207 (owner, 7 Dec 2026): on Create account, Google waits for the Terms tick too.
  const [termsTicked, setTermsTicked] = useState(false)
  const [notice, setNotice] = useState<string | null>(() => takeSignInNotice() ?? (typeof arrivedWith === 'string' ? arrivedWith : null))
  // Signing out may open this page a moment before the message arrives, so pick it up then too.
  useEffect(() => {
    if (typeof arrivedWith === 'string') setNotice(arrivedWith)
  }, [arrivedWith])
  const navigate = useNavigate()

  // Already signed in when this page opens (for example after Google, or an email link that came
  // back to the site's main address): continue through the sign-in check instead of showing the form.
  // Checked once, on arrival only, so a password reset (which signs in part-way) is never cut short.
  const { session, isLoading } = useSession()
  const arrivalChecked = useRef(false)
  useEffect(() => {
    if (isLoading || arrivalChecked.current) return
    arrivalChecked.current = true
    if (session) navigate('/auth/callback', { replace: true })
  }, [isLoading, session, navigate])

  function go(next: Mode, nextEmail = email) {
    setEmail(nextEmail)
    setNotice(null)
    setMode(next)
  }

  const showSocial = mode === 'register' || mode === 'login'

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--color-bg-cream)] px-4 py-3 sm:py-6">
     {/* Its own card with the Hiba logo inside, top left, like every onboarding screen (owner, 12 Dec 2026, HPD-213). */}
     <div className="flex w-full max-w-sm flex-col items-stretch gap-2.5 rounded-[var(--radius-xl)] border border-[var(--color-border)] bg-[var(--color-surface)] p-5 shadow-sm">
      <title>{HEADINGS[mode]} · Hiba</title>
      <meta name="robots" content="noindex" />
      <HibaLogo className="!h-6 self-start" />
      <h1 className="text-center text-xl font-bold text-[var(--color-text-primary)]">{HEADINGS[mode]}</h1>

      {notice && (
        <p role="status" className="w-full rounded-lg bg-[var(--color-primary-soft)] px-3 py-2 text-sm text-[var(--color-primary-dark)]">
          {notice}
        </p>
      )}

      {mode === 'register' && (
        <RegisterForm initialEmail={email} onRegistered={(e) => go('otp', e)} onAcceptedChange={setTermsTicked} />
      )}

      {mode === 'login' && (
        <LoginForm
          onSignedIn={() => navigate(takeReturnTo(), { replace: true })}
          onForgotPassword={(e) => go('forgot', e)}
          onNeedsVerification={(e) => {
            void resendRegistrationOtp(e).catch(() => undefined)
            go('otp', e)
          }}
        />
      )}

      {mode === 'otp' && (
        <OtpForm
          email={email}
          onVerified={() => navigate(takeReturnTo(), { replace: true })}
          onChangeEmail={() => go('register')}
          onBackToSignIn={() => go('login')}
          onForgotPassword={() => go('forgot')}
        />
      )}

      {mode === 'forgot' && (
        <ForgotPasswordForm initialEmail={email} onSent={(e) => go('reset', e)} />
      )}

      {mode === 'reset' && (
        <ResetPasswordForm
          email={email}
          onDone={() => {
            go('login')
            setNotice('Password updated. Sign in with your new password.')
          }}
          onChangeEmail={() => go('forgot', '')}
          onBackToSignIn={() => go('login')}
        />
      )}

      {showSocial && (
        <>
          <div className="flex w-full items-center gap-4 text-sm text-[var(--color-text-secondary)]">
            <div className="h-px flex-1 bg-slate-200" />
            or
            <div className="h-px flex-1 bg-slate-200" />
          </div>
          <GoogleSignInButton needsTerms={mode === 'register' && !termsTicked} />
        </>
      )}

      <p className="text-center text-sm text-[var(--color-text-primary)]">
        {mode === 'register' && (
          <>Already have an account?{' '}
            <button type="button" onClick={() => go('login')} className={`${authLink} font-bold`}>Sign in</button></>
        )}
        {mode === 'login' && (
          <>New here?{' '}
            <button type="button" onClick={() => go('register')} className={`${authLink} font-bold`}>Create an account</button></>
        )}
        {mode === 'forgot' && (
          <button type="button" onClick={() => go('login')} className={`${authLink} font-bold`}>Back to sign in</button>
        )}
      </p>
      {/* Owner, 7 Dec 2026 (HPD-206): on Create account the checkbox already links both, so no second pair. */}
      {mode !== 'register' && (
        <p className="text-center text-xs text-[var(--color-text-secondary)]">
          <a href="/terms" className={`${authLink} underline`}>Terms of Service</a>
          {' · '}
          <a href="/privacy" className={`${authLink} underline`}>Privacy Policy</a>
        </p>
      )}
     </div>
    </div>
  )
}
