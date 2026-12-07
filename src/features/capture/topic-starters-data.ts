/**
 * HPD-206 (owner, 7 Dec 2026): ready starting points for people with nothing in mind.
 * Tapping a topic fills the idea box with a short starter the person completes.
 */
export const TOPIC_STARTERS: readonly { label: string; text: string }[] = [
  { label: 'Personal story', text: 'A moment from my work that stayed with me:\n\nWhat happened:\nHow it made me feel:\nWhat I took from it:' },
  { label: 'Practical lesson', text: '5 lessons I learned from \n\n1.\n2.\n3.\n4.\n5.\n\nThe one I wish I had learned sooner:' },
  { label: 'Common mistake', text: 'A mistake I see people make with \n\nWhy it happens:\nWhat it costs them:\nWhat to do instead:' },
  { label: 'Opinion', text: 'My honest view on \n\nWhy I think this:\nWhat most people miss:' },
  { label: "Beginner's guide", text: 'If you are just starting out in \n\nStep 1:\nStep 2:\nStep 3:\nWhat I would skip:' },
  { label: 'Professional tip', text: 'One habit that makes my work easier:\n\nHow I do it:\nWhat changed after I started:' },
  { label: 'Behind the scenes', text: "What people don't see about my work:\n\nA normal day looks like:\nThe hard part:\nWhy I still love it:" },
  { label: 'Win or milestone', text: "Something I'm proud of this week:\n\nWhat it took:\nWho helped me:\nWhat comes next:" },
  { label: 'Question for my network', text: "A question I'd love my network's view on:\n\nWhy I'm asking:\nWhat I think so far:" },
]

/**
 * The box after choosing a starter: an empty box (or one holding only the last starter) gets the
 * starter; otherwise the person's own words are kept and the starter goes under them.
 * `caret` is where the person carries on writing: the end of the starter's first line.
 */
export function applyStarter(current: string, lastStarter: string | null, starter: string, max: number): { text: string; caret: number } {
  const replace = !current.trim() || current === lastStarter
  const before = replace ? '' : `${current.replace(/\s+$/, '')}\n\n`
  const text = (before + starter).slice(0, max)
  return { text, caret: Math.min(before.length + starter.indexOf('\n'), text.length) }
}
