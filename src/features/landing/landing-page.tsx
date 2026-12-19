import { useCallback, useEffect, useRef } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Check } from 'lucide-react'
import hero from '@/assets/landing/hero.webp'
import { FaqPanel } from './faq'
import { ClosingBand, SiteFooter, SiteHeader } from './site-chrome'
import { LINKS } from './site'
import { useSession } from '@/features/auth/use-session'
import { PageMeta } from '@/components/seo/page-meta'
import './landing.css'

const SETUP = [
  ['Tell Hiba about your work', 'Your role, goals, audience, voice and topics.'],
  ['Share your first moment', 'Record or type what happened. Hiba turns it into a draft.'],
  ['Review, then publish', 'Edit until it sounds like you. Connect LinkedIn when you are ready.'],
]

const JOURNEY: [string, string, string[]][] = [
  ['A moment shared', 'You record a voice note or type it. What you say is written into text, so you can fix any word.', ['Voice or text', 'Save for later']],
  ['Hiba drafts it in your voice', 'It uses your chosen profession, goals, audience, tone and preferred topics, and learns from your published posts.', ['Content draft']],
  ['Make it yours', 'Edit freely, or ask Hiba to write it again from another angle: a story, a lesson, an opinion.', ['Another angle']],
  ['Add what goes with it', 'Attach images, a video or a document to the post, and write follow-up comments that go out under your post one by one.', ['Follow-up comments', 'Attachments']],
  ['Final check, then approve', 'See exactly what appears to the public before it finally goes out.', ['You approve']],
  ['Publish or schedule, then follow it', 'Publish now or pick a time. Hiba posts it then, even if you are offline, and shows it in your calendar and posts.', ['Calendar', 'Published']],
]

const TRUST = ['Free to start', 'No post without your approval', 'No card needed']

/** The public landing page (owner-approved design, 5 and 6 Dec 2026, HPD-203). */
export function LandingPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const faqOpen = location.hash === '#faq'
  const closeFaq = useCallback(() => navigate({ pathname: location.pathname, search: location.search, hash: '' }, { replace: true }), [navigate, location.pathname, location.search])

  // The journey cards arrive diagonally once, from a visible resting state.
  const cascade = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const cards = cascade.current?.querySelectorAll('.cc')
    if (!cards || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.remove('pre'); io.unobserve(e.target) } }), { threshold: 0.2 })
    cards.forEach((c, k) => { c.classList.add('pre'); (c as HTMLElement).style.transitionDelay = `${(k % 3) * 0.12}s`; io.observe(c) })
    return () => io.disconnect()
  }, [])

  // HPD-207: someone already signed in goes to their Home, so the phone's Back button never walks
  // out through the landing page, and reopening Hiba lands on Home.
  const { session } = useSession()
  if (session) return <Navigate to="/dashboard/home" replace />

  return (
    <div className="lp">
      <title>Hiba. Your Professional Brand Manager.</title>
      <PageMeta path="/" description="Share an idea by voice or type it. Hiba shapes it into a polished post that sounds like you and stays true to your brand, then publishes it on your schedule, only after you review and approve it." />
      <SiteHeader faqHref="#faq" />
      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="bg"><img src={hero} width={1100} height={1100} fetchPriority="high" alt="A smiling woman with headphones shares an idea on her phone." /></div>
          <div className="wrap">
            <div className="copy">
              <h1 id="hero-title">Let's showcase<em>your values to the world.</em></h1>
              <p className="lede">Share an idea by voice or type it. I'll save it for later, or shape it into a polished post that sounds like you and stays true to your brand, then publish it on your schedule, only after you review and approve it.</p>
              <div className="cta">
                <Link className="btn btn-primary" to={LINKS.start}>Get started <ArrowRight size={16} aria-hidden="true" /></Link>
                <Link className="btn btn-line" to={LINKS.how}>See how it works</Link>
              </div>
            </div>
            <ul className="trust" aria-label="What you get">
              {TRUST.map((t) => <li key={t}><Check size={14} strokeWidth={3} aria-hidden="true" />{t}</li>)}
            </ul>
          </div>
        </section>

        <section className="band setup" aria-labelledby="setup-title">
          <div className="wrap"><div className="inner">
            <h2 id="setup-title">Set up in a few steps</h2>
            <ol className="zz">
              {SETUP.map(([h, p]) => <li key={h} className="zi"><h3>{h}</h3><p>{p}</p></li>)}
            </ol>
          </div></div>
        </section>

        <section className="band journey" aria-labelledby="journey-title">
          <div className="wrap">
            <div className="alone"><h2>You don't need to do it all alone.</h2><p>Let's help you manage your content while you focus on what matters most.</p></div>
            <div className="head c">
              <span className="eyebrow">The journey</span>
              <h2 id="journey-title">From thought to a brand voice that sounds just like you</h2>
              <p>Every stage is yours to steer. Hiba does the writing and the timing while you make the decisions.</p>
            </div>
            <ol className="casc" ref={cascade}>
              {JOURNEY.map(([h, p, tags], i) => (
                <li key={h} className="cc">
                  <div className="n">{i + 1}</div><h3>{h}</h3><p>{p}</p>
                  <div className="tags">{tags.map((t) => <span key={t}>{t}</span>)}</div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="band ask" aria-labelledby="ask-title">
          <div className="wrap">
            <div className="askbox">
              <div><h2 id="ask-title">You have a question for Hiba?</h2><p>Explore the frequently asked questions.</p></div>
              <Link className="btn btn-ink" to="#faq">Explore the questions <ArrowRight size={16} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>

        <ClosingBand />
      </main>
      <SiteFooter />
      <FaqPanel open={faqOpen} onClose={closeFaq} />
    </div>
  )
}
