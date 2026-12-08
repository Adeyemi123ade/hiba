import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Menu, X } from 'lucide-react'
import { HibaLogo } from '@/components/brand/hiba-logo'
import { CONTACT_EMAIL } from '@/lib/legal'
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

/**
 * HPD-208 (owner, 8 Dec 2026): a full footer, so the Privacy Policy and Terms are easy to find from the
 * home page, with what Hiba does and why it asks for Google data (Google's sign-in review asks for both).
 */
export function SiteFooter({ faqHref = '/#faq' }: { faqHref?: string }) {
  return (
    <footer className="site-foot">
      <div className="wrap">
        <div className="cols">
          <div className="about">
            <HibaLogo tone="green" className="!h-[22px]" />
            <p>Hiba turns your spoken or typed ideas into LinkedIn posts that sound like you. You review every post before it goes out.</p>
          </div>
          <nav aria-label="Product">
            <h2>Product</h2>
            <Link to={LINKS.how}>How it works</Link>
            <Link to={faqHref}>Questions</Link>
            <Link to={LINKS.signIn}>Sign in</Link>
            <Link to={LINKS.start}>Get started</Link>
          </nav>
          <nav aria-label="Legal">
            <h2>Legal</h2>
            <Link to={LINKS.privacy}>Privacy Policy</Link>
            <Link to={LINKS.terms}>Terms of Service</Link>
          </nav>
          <div>
            <h2>Contact</h2>
            <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          </div>
        </div>
        <p className="google">
          If you continue with Google, Hiba receives only your name and email address from Google, to create your
          account and sign you in. Read the <Link to={LINKS.privacy}>Privacy Policy</Link> to see how Hiba uses and protects your data.
        </p>
        <p className="copy">&copy; {new Date().getFullYear()} Hiba. Your Professional Brand Manager.</p>
      </div>
    </footer>
  )
}
