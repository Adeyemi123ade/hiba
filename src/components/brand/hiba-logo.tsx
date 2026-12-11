import { clsx } from 'clsx'
import logoGreen from '@/assets/landing/logo-green.webp'
import logoWhite from '@/assets/landing/logo-white.webp'

/**
 * The Hiba logo (owner, 5 Dec 2026, HPD-203). The mark already spells the name, so no word sits beside it.
 * White on deep green, deep green on light backgrounds. The pictures are 600 x 193.
 */
export function HibaLogo({ tone = 'green', className, decorative = false }: {
  tone?: 'green' | 'white'
  className?: string
  /** True where the name is already said nearby, so screen readers do not hear it twice. */
  decorative?: boolean
}) {
  return (
    <img
      src={tone === 'white' ? logoWhite : logoGreen}
      alt={decorative ? '' : 'Hiba'}
      width={600}
      height={193}
      className={clsx('block h-5 w-auto', className)}
    />
  )
}
