import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Bell, Calendar, FileText, Home, Image, Loader2, Mic, PenLine, Send, Settings } from 'lucide-react'
import { HibaLogo } from '@/components/brand/hiba-logo'
import { PlatformLogo } from '@/components/ui/platform-logo'
import { PageMeta } from '@/components/seo/page-meta'
import { DEMO_COMMENTS, DEMO_COMMENT_COUNT, DEMO_IDEA, DEMO_POST } from './demo-post'
import { ClosingBand, SiteFooter, SiteHeader } from './site-chrome'
import './landing.css'

type View = 'capture' | 'working' | 'review' | 'final' | 'published'
type Tap = 'draft' | 'approve' | 'publish' | null

const STEPS = [
  { title: 'Capture your idea', text: 'Talk for up to five minutes or type it. Your words land in one box, ready to fix.', icon: Mic },
  { title: 'Review your post', text: 'Hiba drafts it in your voice. Edit it, write it again, or add comments and attachments.', icon: PenLine },
  { title: 'Approve and publish', text: 'See exactly what goes out, then publish now or pick a time. Nothing posts without you.', icon: Send },
]
/** How long each step plays before the next one, in ms. */
const STEP_MS = [9000, 5600, 8000]
// Typing: the opening is typed letter by letter, then the rest arrives quickly, as when speaking or pasting.
const TYPE_END = 150, TYPE_STEP = 3, TYPE_MS = 45, FAST_STEP = 40, FAST_MS = 30

function words(s: string) { const t = s.trim(); return t ? t.split(/\s+/).length : 0 }
function countText(s: string) { const w = words(s); return `${w} ${w === 1 ? 'word' : 'words'} · ${s.length} characters` }

/** The How it works page: Hiba's own screens playing a real post (owner, 5 and 6 Dec 2026, HPD-203). */
export function HowItWorksPage() {
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const [view, setView] = useState<View>('review')
  const [typed, setTyped] = useState(0)
  const [tap, setTap] = useState<Tap>(null)
  const [step, setStep] = useState(1)
  const timers = useRef<number[]>([])
  const started = useRef(0)
  const bars = useRef<(HTMLSpanElement | null)[]>([])

  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)) }
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = [] }
  const press = (t: Tap) => { setTap(t); later(() => setTap(null), 380) }

  const play = useCallback((i: number) => {
    clear()
    setStep(i)
    started.current = performance.now()
    const next = () => play((i + 1) % 3)
    if (i === 0) {
      setView('capture'); setTyped(0)
      let n = 0
      const type = () => {
        n = n < TYPE_END ? n + TYPE_STEP : n + FAST_STEP
        setTyped(Math.min(n, DEMO_IDEA.length))
        if (n < DEMO_IDEA.length) later(type, n < TYPE_END ? TYPE_MS : FAST_MS)
      }
      later(type, 600)
      const done = 600 + (TYPE_END / TYPE_STEP) * TYPE_MS + ((DEMO_IDEA.length - TYPE_END) / FAST_STEP) * FAST_MS
      later(() => press('draft'), done + 900)
      later(() => setView('working'), done + 1300)
    } else if (i === 1) {
      setView('review')
      later(() => press('approve'), 4700)
    } else {
      setView('final')
      later(() => press('publish'), 4000)
      later(() => setView('published'), 4500)
    }
    later(next, STEP_MS[i])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function choose(i: number) {
    if (!still) return play(i)
    clear(); setStep(i)
    setView((['capture', 'review', 'final'] as View[])[i]); setTyped(DEMO_IDEA.length)
  }

  useEffect(() => {
    if (!still) play(0)
    return clear
  }, [still, play])

  // Progress line on the active step card.
  useEffect(() => {
    bars.current.forEach((b, k) => { if (b && k !== step) b.style.width = '0' })
    if (still) return
    let frame = 0
    const tick = () => {
      const bar = bars.current[step]
      if (bar) bar.style.width = `${Math.min(100, ((performance.now() - started.current) / STEP_MS[step]) * 100)}%`
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [step, still])

  const idea = DEMO_IDEA.slice(0, typed)
  const on = (v: View) => (view === v ? 'view on' : 'view')

  return (
    <div className="lp">
      <title>How Hiba works</title>
      <PageMeta path="/how-it-works" description="Watch one real idea become a LinkedIn post." />
      <SiteHeader faqHref="/#faq" />
      <main>
        <div className="wrap demo">
          <div className="stage">
            <div className="phone" aria-hidden="true">
              <div className="screen">
                <div className="abar"><HibaLogo tone="green" decorative /><Bell size={15} /></div>
                <div className="views">
                  <div className={on('capture')}>
                    <div className="acard">
                      <div className="t4">Record your idea</div>
                      <p className="sub">Talk it through or type it. I'll help you shape it into a post.</p>
                      <div className="ibox">
                        {typed ? <div className="t">{idea}<span className="caret" /></div> : <div className="t ph">Type or tap the microphone to talk.</div>}
                        <div className="f"><span className={typed ? 'reveal' : 'reveal hide'}>Clear</span><span className="mic"><Mic size={12} /></span></div>
                      </div>
                      <div className="cnt">{typed ? countText(idea) : ''}</div>
                      <div className={typed ? 'reveal' : 'reveal hide'}>
                        <div className="to"><span>Posting to</span><b><PlatformLogo platform="linkedin" size={12} />LinkedIn</b></div>
                        <div className="two"><span className="b">Save for later</span><span className={tap === 'draft' ? 'b f tap' : 'b f'}>Draft my post</span></div>
                      </div>
                    </div>
                  </div>
                  <div className={on('working')}>
                    <div className="acard">
                      <div className="t4" style={{ display: 'flex', gap: 6, alignItems: 'center' }}><Loader2 size={14} className="spin" />Turning your idea into posts...</div>
                      <p className="sub" style={{ marginTop: 3 }}>This can take a few seconds.</p>
                    </div>
                    <div className="acard"><div className="sk" style={{ width: '70%', marginTop: 0 }} /><div className="sk" /><div className="sk" style={{ width: '85%' }} /></div>
                  </div>
                  <div className={on('review')}>
                    <p className="pt">Your drafts</p>
                    <div className="acard">
                      <div style={{ fontSize: 10.5, color: 'var(--text-2)' }}>Status: <span className="pill rev">Needs review</span></div>
                      <div className="chiprow"><span className="chip"><PlatformLogo platform="linkedin" size={12} />LinkedIn</span></div>
                      <div className="draft"><div className="t">{DEMO_POST}</div><div className="f"><span className="att">Add attachment</span><span className="mic" style={{ width: 22, height: 22 }}><Mic size={10} /></span></div></div>
                      <div className="cnt">{countText(DEMO_POST)}</div>
                      <div className="three"><span className="b">Write it again</span><span className="b">Copy</span><span className={tap === 'approve' ? 'b f tap' : 'b f'}>Approve</span></div>
                    </div>
                    <div className="acard peek"><div className="t5">Follow-up comments</div><p>Posts with follow-up comments can attract deeper conversations.</p></div>
                  </div>
                  <div className={on('final')}>
                    <p className="pt">Your post</p>
                    <div className="acard">
                      <div className="t4">Final check</div>
                      <p className="sub">This is exactly what goes out <b>publicly</b> on your LinkedIn.</p>
                      <div className="sched"><div className="t5">Schedule: when should it go out?</div><div className="in"><span>Pick a date and time</span><span>&#9662;</span></div></div>
                      <div className="li">
                        <div className="who"><span className="av">Y</span>You</div>
                        <div className="t">{DEMO_POST}</div>
                        <div className="cm">{DEMO_COMMENT_COUNT} follow-up comments, posted under it one by one</div>
                        {DEMO_COMMENTS.map((c) => <div className="cmt" key={c.slice(0, 20)}><i /><span>{c.replace(/\s+/g, ' ')}</span></div>)}
                      </div>
                      <div style={{ marginTop: 7 }}><span className={tap === 'publish' ? 'b f wide tap' : 'b f wide'}><Send size={11} />Publish now</span></div>
                    </div>
                  </div>
                  <div className={on('published')}>
                    <p className="pt">Your drafts</p>
                    <div className="acard">
                      <div style={{ fontSize: 10.5, color: 'var(--text-2)' }}>Status: <span className="pill pub">Published</span></div>
                      <div className="draft"><div className="t" style={{ height: 120 }}>{DEMO_POST}</div></div>
                      <div className="done"><b>Published.</b><div className="r"><span>Posted on LinkedIn.</span><span className="vl">View on LinkedIn</span></div></div>
                    </div>
                    <div className="acard peek"><div className="t5">Follow-up comments</div><p>{DEMO_COMMENT_COUNT} posted under it, one by one.</p></div>
                  </div>
                </div>
                <div className="tabs">
                  <span><Home size={15} />Home</span>
                  <span className="on"><Mic size={15} />Capture</span>
                  <span><FileText size={15} />Posts</span>
                  <span><Image size={15} />Media</span>
                  <span><Calendar size={15} />Calendar</span>
                  <span><Settings size={15} />Settings</span>
                </div>
              </div>
            </div>
          </div>

          <div className="side">
            <div className="head">
              <Link className="back" to="/"><ArrowLeft size={16} aria-hidden="true" />Back to home</Link>
              <span className="eyebrow" style={{ display: 'block' }}>How it works</span>
              <h1>Watch one real idea become a LinkedIn post.</h1>
              <p>The phone plays Hiba's own screens with a real post: written by Hiba from its author's idea and published on LinkedIn with its follow-up comments. Tap a step to jump to it.</p>
            </div>
            <ol className="stages">
              {STEPS.map(({ title, text, icon: Icon }, i) => (
                <li key={title}>
                  <button className={step === i ? 'stg on' : 'stg'} type="button" aria-pressed={step === i} onClick={() => choose(i)}>
                    <span className="ic"><Icon size={20} aria-hidden="true" /></span>
                    <span className="t3">{title}</span><p>{text}</p>
                    <span className="bar" ref={(el) => { bars.current[i] = el }} />
                  </button>
                </li>
              ))}
            </ol>
            <p className="fine">Each step has more inside the app, such as another angle, attachments and scheduling.</p>
          </div>
        </div>
        <ClosingBand />
      </main>
      <SiteFooter />
    </div>
  )
}
