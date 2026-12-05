import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Menu, X } from 'lucide-react'
import { HibaLogo } from '@/components/brand/hiba-logo'
import { LINKS, useLockScroll } from './site'

/** Top bar: the white logo, Get started, and the three-line menu (owner, 6 Dec 2026, HPD-203). */
export function SiteHeader({ faqHref }: { faqHref: string }) {
  const [open, setOpen] = useState(false)
  const burger = useRef<HTMLButtonElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  useLockScroll(open)

  useEffect(() => {
    if (!open) return
    close.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') shut() }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open])

  function shut() { setOpen(false); burger.current?.focus() }

  return (
    <>
      <header className="nav">
        <div className="wrap">
          <Link className="home" to="/" aria-label="Hiba home"><HibaLogo tone="white" decorative /></Link>
          <div className="act">
            <Link className="btn btn-primary" to={LINKS.start}>Get started</Link>
            <button ref={burger} className="burger" type="button" aria-label="Open menu" aria-expanded={open} aria-controls="site-menu" onClick={() => setOpen(true)}>
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>
      <div id="site-menu" className={open ? 'menu open' : 'menu'} aria-hidden={!open} inert={!open}
        onClick={(e) => { if (e.target === e.currentTarget) shut() }}>
        <nav className="panel" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="top">
            <HibaLogo tone="white" />
            <button ref={close} className="burger" type="button" aria-label="Close menu" onClick={shut}><X size={20} aria-hidden="true" /></button>
          </div>
          <Link className="item" to={LINKS.start} onClick={() => setOpen(false)}>Get started <span aria-hidden="true">&rarr;</span></Link>
          <Link className="item" to={LINKS.how} onClick={() => setOpen(false)}>How it works <span aria-hidden="true">&rarr;</span></Link>
          <Link className="item" to={LINKS.signIn} onClick={() => setOpen(false)}>Sign in <span aria-hidden="true">&rarr;</span></Link>
          <Link className="item" to={faqHref} onClick={() => setOpen(false)}>Questions <span aria-hidden="true">&rarr;</span></Link>
        </nav>
      </div>
    </>
  )
}

export function ClosingBand() {
  return (
    <section className="band fin" aria-labelledby="fin-title">
      <div className="wrap">
        <div><h2 id="fin-title">Your next post starts with one thought.</h2><p>Create your account and share your first moment.</p></div>
        <Link className="btn btn-primary" to={LINKS.start}>Create your account <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </section>
  )
}

export function SiteFooter() {
  return (
    <footer>
      <div className="wrap">
        <div className="l-row"><HibaLogo tone="green" className="!h-[18px]" /><span>&copy; {new Date().getFullYear()} Hiba</span></div>
        <nav aria-label="Legal"><Link to={LINKS.terms}>Terms of Service</Link><Link to={LINKS.privacy}>Privacy Policy</Link></nav>
      </div>
    </footer>
  )
}
