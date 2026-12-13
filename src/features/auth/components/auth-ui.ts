// Shared look for every sign-in screen (owner's registration design, 17 Nov 2026).
// Compact (22 Nov 2026): the whole form fits on one phone screen without scrolling.
// Smaller again (owner, 6 Dec 2026, HPD-205): 40 px fields and buttons, so the whole form fits on a laptop screen.
// Smaller again (owner, 12 Dec 2026, HPD-213): 36 px, inside its own card, so nothing needs scrolling.
// The button green is the darker brand green so white text stays readable (WCAG contrast).
export const authLabel = 'text-[13px] font-medium text-[var(--color-text-primary)]'
export const authInput =
  'h-9 w-full rounded-[10px] border border-slate-300 bg-white px-3 text-[15px] text-[var(--color-text-primary)] outline-none transition-colors focus:border-[var(--color-primary-dark)] focus:ring-2 focus:ring-[var(--color-primary-soft)] aria-[invalid=true]:border-[var(--color-error)]'
export const authPrimary =
  'inline-flex h-9 w-full items-center justify-center rounded-[10px] bg-[var(--color-primary-dark)] px-4 text-[15px] font-semibold text-white transition-colors hover:bg-[#126a32] disabled:cursor-not-allowed disabled:opacity-60'
export const authOutline =
  'inline-flex h-9 w-full items-center justify-center gap-3 rounded-[10px] border border-slate-700 bg-white px-4 text-[15px] font-semibold text-[var(--color-text-primary)] transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60'
export const authLink = 'font-medium text-blue-700 underline-offset-2 hover:underline'
export const authFieldError = 'text-sm text-red-700'
