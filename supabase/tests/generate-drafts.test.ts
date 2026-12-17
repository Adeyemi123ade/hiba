// The checks the drafting function (supabase/functions/generate-drafts) runs on what the AI
// writes: the owner's word limits and writing rules, and how its answers are read.
import { describe, expect, it } from 'vitest'
import './deno-stub'
import {
  ANGLE_KINDS, COMMENTS_MAX, DEFAULT_POST_LENGTH, buildAnglePrompt, buildCommentsPrompt, buildPrompt, commentProblems, excessWords, measureVoice, nextKinds, overLimits, parseAngles,
  AUTO_QUALITY, asksQuestion, classicModel, takeKind, dropQuestions, fillerCount, outsiderWords, voiceNotes, limitQuestions, parseClarify, parseComments, parseHold, parseOneComment, postLength, qualityScore, recentFeedback, sourcesHash, styleProblems, voiceProblems, voiceStatsText, layoutComment, readAutoImages, parseImageChoice,
  type AngleKind, type VoiceStats,
} from '../functions/generate-drafts/index.ts'

const words = (n: number, w = 'word') => Array(n).fill(w).join(' ')
type Drafts = Parameters<typeof styleProblems>[0]
const good: Drafts = {
  linkedin: 'I cancelled two standing meetings last week.\nMy team shipped faster.\n\nWhich meeting would you cancel first?',
  x: ['I cancelled two standing meetings.\nMy team shipped faster.', 'Which one would you cancel?'],
  substack: { title: 'Fewer meetings', body: 'I cancelled two meetings. The team shipped faster.\n\nHere is what changed.' },
}
const drafts = (d: Partial<Drafts>): Drafts => ({ ...good, ...d })

describe('word limits (LinkedIn 300, X 150 in total, Substack 3000)', () => {
  it('passes drafts at the limits', () => {
    const d = drafts({ linkedin: words(300), x: [words(100), words(50)], substack: { title: 'T', body: words(3000) } })
    expect(overLimits(d)).toEqual([])
    expect(excessWords(d)).toBe(0)
  })

  it('names each draft over its limit, with the numbers', () => {
    const d = drafts({ linkedin: words(301), x: [words(100), words(51)], substack: { title: 'T', body: words(3002) } })
    expect(overLimits(d)).toEqual([
      'LinkedIn was 301 words; the limit is 300',
      'the X thread was 151 words in total; the limit is 150',
      'Substack was 3002 words; the limit is 3000',
    ])
    expect(excessWords(d)).toBe(1 + 1 + 2)
  })
})

describe('writing rules (owner\'s content prompt, 11 Dec 2026, HPD-211)', () => {
  it('finds nothing wrong with a draft that follows them', () => {
    expect(styleProblems(good)).toEqual([])
    expect(qualityScore(good)).toBe(0)
  })

  it('catches the generic expressions the prompt lists, also with a curly apostrophe', () => {
    const problems = styleProblems(drafts({ linkedin: 'In today’s fast-paced world, focus wins.\n\nThe truth is, few people try.' }))
    expect(problems).toContain('it used generic expressions: "The truth is...", "In today\'s fast-paced world..."')
  })

  it('catches lines with more than three sentences, not three', () => {
    expect(styleProblems(drafts({ linkedin: 'One. Two. Three.\n\nThat is it.' }))).toEqual([])
    expect(styleProblems(drafts({ linkedin: 'One. Two. Three. Four.\n\nThat is it.' })))
      .toContain('LinkedIn had 1 line(s) with more than three sentences; keep paragraphs short for phones')
  })

  it('does not count e.g. or Dr. as the end of a sentence', () => {
    expect(styleProblems(drafts({ linkedin: 'Ask Dr. Bello, e.g. on Monday. Then decide.\n\nWould you ask?' }))).toEqual([])
  })

  it('allows lists and numbered steps', () => {
    expect(styleProblems(drafts({ linkedin: 'Three steps:\n1. focus\n2. rest\n3. review\n\nThat order matters.' }))).toEqual([])
  })

  it('catches a blank line inside an X post', () => {
    expect(styleProblems(drafts({ x: ['First line.\n\nSecond line.'] })))
      .toContain('an X post contained a blank line; use single line breaks inside a post')
  })

  it('catches long Substack paragraphs', () => {
    expect(styleProblems(drafts({ substack: { title: 'T', body: 'One. Two. Three. Four.' } })))
      .toContain('Substack had 1 paragraph(s) with more than three sentences')
  })

  it('does not require a closing question: a post may end on a statement', () => {
    expect(styleProblems(drafts({ linkedin: 'I cancelled two meetings.\n\nThat is all.' }))).toEqual([])
  })

  it('weighs a broken rule far more than a few extra words', () => {
    expect(qualityScore(drafts({ linkedin: words(305) }))).toBe(5)
    expect(qualityScore(drafts({ linkedin: 'The truth is, focus wins.' }))).toBeGreaterThan(5)
  })
})

describe('post length (HPD-211)', () => {
  it('new LinkedIn drafts keep to the length the person chose, 150 when not chosen', () => {
    expect(DEFAULT_POST_LENGTH).toBe(150)
    expect(postLength(null)).toBe(150)
    expect(postLength({ onboarding: { postLength: '200' } })).toBe(200)
    expect(postLength({ onboarding: { postLength: '175' } })).toBe(150)
    expect(overLimits(drafts({ linkedin: words(201) }), 200)).toEqual(['LinkedIn was 201 words; the limit is 200'])
    expect(overLimits(drafts({ linkedin: words(200) }), 200)).toEqual([])
  })

  it('tells the AI the chosen length', () => {
    const { system, user } = buildPrompt({ onboarding: { postLength: '100' } }, 'idea', undefined, undefined, undefined, ['linkedin'])
    expect(user).toContain('Preferred length: 100 words')
    expect(system).toContain('### 10. CONTENT LENGTH')
    expect(buildPrompt(null, 'idea').user).toContain('Preferred length: 150 words')
  })
})

describe('reading the AI clarifying question', () => {
  it('returns the question when the AI asked one instead of writing', () => {
    expect(parseClarify('{"clarify":" Who is this for? "}')).toBe('Who is this for?')
  })

  it('ignores it when drafts came too, or the answer is not JSON', () => {
    expect(parseClarify('{"clarify":"Who?","linkedin":"A post"}')).toBeNull()
    expect(parseClarify('not json')).toBeNull()
    expect(parseClarify('{"clarify":""}')).toBeNull()
  })
})

describe('angle ideas', () => {
  const all = Object.keys(ANGLE_KINDS) as AngleKind[]

  it('offers new kinds first, three at a time', () => {
    expect(nextKinds([])).toEqual(all.slice(0, 3))
    expect(nextKinds(all.slice(0, 3))).toEqual(all.slice(3, 6))
  })

  it('still offers three when almost every kind was used, so "more angles" always works', () => {
    const offered = nextKinds(all.slice(0, 7))
    expect(offered).toHaveLength(3)
    expect(offered[0]).toBe(all[7])
  })

  it('keeps one well-formed angle per requested kind and never invents text', () => {
    const raw = JSON.stringify({
      angles: [
        { kind: 'opinion', title: 'Meetings are a tax', summary: 'Why most should go.' },
        { kind: 'opinion', title: 'Duplicate', summary: 'Same kind again.' },
        { kind: 'personal_story', title: 'Not asked for', summary: 'Wrong kind.' },
        { kind: 'common_mistake', title: 'No summary' },
      ],
    })
    expect(parseAngles(raw, ['opinion', 'common_mistake'])).toEqual([
      { kind: 'opinion', title: 'Meetings are a tax', summary: 'Why most should go.' },
    ])
  })

  it('returns nothing when no angle is usable', () => {
    expect(parseAngles('{"angles":[]}', ['opinion'])).toBeNull()
    expect(parseAngles('{"other":1}', ['opinion'])).toBeNull()
    expect(parseAngles('nope', ['opinion'])).toBeNull()
  })
})

describe('the person\'s voice', () => {
  const sample = (spelling: string) =>
    `I don't plan every day. I ${spelling} my week on Sunday.\nIt's simple and it works.\n\nYou'll find your own rhythm. Start with one small change and keep it for a month.`

  it('needs at least 30 words of their writing', () => {
    expect(measureVoice(['Too short to learn from.'])).toBeNull()
  })

  it('notices British or American spelling and contractions', () => {
    const british = measureVoice([sample('organise'), sample('prioritise')])!
    expect(british.spelling).toBe('british')
    expect(british.usesContractions).toBe(true)
    expect(british.emoji).toBe(false)
    expect(measureVoice([sample('organize'), sample('prioritize')])!.spelling).toBe('american')
  })

  const stats: VoiceStats = {
    samples: 3, words: 200, avgSentenceWords: 8, oneSentenceLineShare: 0.9, avgGroupLines: 2,
    questionsPer100Words: 1, usesContractions: true, spelling: 'british', exclamationsPer100Words: 0, emoji: false, hashtags: false,
  }
  const inVoice = "I don't plan every day.\nI organise my week on Sunday.\nIt's simple and it works for me.\nYou'll find your own rhythm too.\nStart with one small change.\nKeep it for a whole month.\n\nWhat would you change first?"

  it('accepts a draft that sounds like them', () => {
    expect(voiceProblems(drafts({ linkedin: inVoice }), stats)).toEqual([])
  })

  it('flags the other spelling and missing contractions, but not a different sentence length (HPD-221)', () => {
    const off = `I do not plan every single day of the week because it would organize everything far too tightly for the team and for me. ${words(30, 'and')}.\n\nWhat would you change first?`
    const problems = voiceProblems(drafts({ linkedin: off }), stats)
    // Sentence length is a loose reference now: the kind of post decides the rhythm.
    expect(problems.some((p) => p.includes('sentences average'))).toBe(false)
    expect(problems).toContain('it used American spelling (organize); this person writes british English')
    expect(problems).toContain('LinkedIn uses no contractions, but this person writes with contractions')
  })

  it('checks nothing when too little of their writing is known', () => {
    expect(voiceProblems(drafts({ linkedin: 'organize' }), null)).toEqual([])
    expect(voiceProblems(drafts({ linkedin: 'organize' }), { ...stats, words: 50 })).toEqual([])
  })

  it('fingerprints the source texts so the description is redone when they change', async () => {
    const a = await sourcesHash(['one', 'two'])
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(await sourcesHash(['one', 'two'])).toBe(a)
    expect(await sourcesHash(['one', 'three'])).not.toBe(a)
  })
})

describe('follow-up comments', () => {
  const ok = 'What surprised me most was how quickly the team adjusted. Nobody missed the meetings, and we finally had whole afternoons to think about the work that matters.'

  // The owner's own examples (brief of 28 Nov 2026, HPD-176).
  const prdPost = 'Having a PRD is great and important\n\nbut the context behind the requirements matters just as much.'
  const goodSet = [
    'Two people can read the same requirement and walk away with completely different pictures of what to build.',
    "Here's the simple version I'd start with:\n✅ What we decided\n✅ Why we chose it over the other option\n✅ What would make us revisit it\n\nThree lines that save a lot of confusion later.",
    'The best test I know is to ask a new engineer to explain the requirement back to you 🙂\n\nIf their version surprises you, the context is missing, not the detail.\n\nFix that before the sprint starts, because it only gets more expensive after.',
    'Context also ages. A requirement that made sense in March can mislead someone in June.',
  ]

  it('accepts comments of very different lengths, with icon steps and one emoji', () => {
    expect(commentProblems([ok], 'The post')).toEqual([])
    expect(commentProblems(goodSet, prdPost)).toEqual([])
  })

  it('allows a buzzword the person uses in their own post or writing', () => {
    const c = 'The real leverage is in writing the why next to each requirement, not in adding more pages.'
    expect(commentProblems([c], 'The post')).toEqual([expect.stringContaining('"leverage"')])
    expect(commentProblems([c], 'We leverage PRDs every day.')).toEqual([])
    expect(commentProblems([c], 'The post', { own: 'I leverage templates.' })).toEqual([])
  })

  it('rejects the owner\'s bad example: praise opener and buzzwords', () => {
    const bad = 'Absolutely! Context is the cornerstone of successful product execution. It bridges the gap between strategic alignment and operational excellence, ensuring stakeholders leverage clarity. That is why it matters so much.'
    const problems = commentProblems([bad], prdPost)
    expect(problems).toEqual(expect.arrayContaining([
      'comment 1 used generic expressions: "Absolutely!"',
      'comment 1 opens with "absolutely"; start with the point itself, not praise or agreement',
      expect.stringMatching(/^comment 1 sounds artificial \(.*"leverage".*"cornerstone".*\)/),
      'comment 1 has a long block; split it into two or three short paragraphs',
    ]))
  })

  it('does not mistake a real opening for a praise opener, or "also true" for "so true"', () => {
    expect(commentProblems(['Absolutely nothing changes until someone writes down the why.'], 'The post')).toEqual([])
    expect(commentProblems(['That is also true for the people who join the team later on.'], 'The post')).toEqual([])
    expect(commentProblems(['Well said, and the why is the part people skip most often.'], 'The post'))
      .toContain('comment 1 opens with "well said"; start with the point itself, not praise or agreement')
  })

  it('names every broken rule, by comment number', () => {
    const problems = commentProblems([
      'Great point, thanks.',
      words(91),
      `${ok} #focus`,
      `Comment 4: ${ok}`,
      'One here. Two here. Three here. Four here.',
      'Nice 🎉 and more 🚀 words to reach the minimum length.',
    ], 'The post')
    expect(problems).toEqual(expect.arrayContaining([
      'comment 1 used generic expressions: "Great point."',
      'comment 1 opens with "great point"; start with the point itself, not praise or agreement',
      'comment 1 has 3 words; it is too short to add anything',
      'comment 2 has 91 words; aim for 12 to 60',
      'comment 3 has hashtags',
      'comment 4 starts with a label',
      'comment 5 has a long block; split it into two or three short paragraphs',
      'comment 6 has 2 emojis; use at most one',
    ]))
  })

  it('allows lists for real steps, with dashes, numbers or one icon', () => {
    expect(commentProblems(['The order I would use:\n1. Write the decision\n2. Write why\n3. Note what would change it'], 'The post')).toEqual([])
    expect(commentProblems(['Three things to write down:\n- the decision\n- the reason\n- the trigger to revisit'], 'The post')).toEqual([])
  })

  it('wants a set that opens differently, keeps questions few and does not put an emoji in every comment', () => {
    const same = [
      `The truth is ${words(12, 'that')}?`, `The truth is ${words(14, 'this')}?`,
      `Most teams ${words(13, 'skip')} 🙂?`, `Context ages ${words(12, 'fast')} 🚀`,
    ]
    const problems = commentProblems(same.map((c, i) => (i < 2 ? `${c} 😀` : c)), 'The post')
    expect(problems).toEqual(expect.arrayContaining([
      'comments 1 and 2 open the same way ("the truth"); open every comment differently',
      'the set has 3 questions; use at most 2, only where they move the discussion forward',
      'every comment uses an emoji; use them in only a few, where they fit',
    ]))
  })

  it('allows three questions in a set of ten', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `Point ${'abcdefghij'[i]} ${words(10, `w${i}`)}${i < 3 ? '?' : '.'}`)
    expect(commentProblems(ten, 'The post').filter((p) => p.includes('questions'))).toEqual([])
  })

  it('never lets more than 3 of 10 comments ask a question, whatever the AI wrote (HPD-216)', () => {
    const ten = Array.from({ length: 10 }, (_, i) => `Point ${'abcdefghij'[i]} ${words(12, `w${i}`)}. What would you add here?`)
    const out = limitQuestions(ten, 3)
    expect(out).toHaveLength(10)
    expect(out.filter(asksQuestion)).toHaveLength(3)
    expect(out[3]).toBe(`Point d ${words(12, 'w3')}.`)
  })

  it('never lets more than 2 of 5 comments ask a question', () => {
    const five = Array.from({ length: 5 }, (_, i) => `Point ${'abcde'[i]} ${words(12, `w${i}`)}. Have you seen this too?`)
    expect(limitQuestions(five, 2).filter(asksQuestion)).toHaveLength(2)
  })

  it('leaves a set within the limit untouched', () => {
    const set = ['A plain point that stands on its own without asking anything.', 'Why does this matter? Because the plan changes every week anyway.']
    expect(limitQuestions(set, 2)).toBe(set)
  })

  it('keeps questions first in comments that are only a question, and drops one that cannot fit', () => {
    const set = [
      `Opening point ${words(10, 'a')}. Does that match your team?`,
      'What would change in your team if every decision had a written reason next to it?',
      'Which part of this would you test first if the deadline moved up by a full week?',
    ]
    const out = limitQuestions(set, 1)
    expect(out).toEqual([`Opening point ${words(10, 'a')}.`, set[1]])
    expect(dropQuestions(set[2])).toBe('')
  })

  it('takes out question sentences in the middle and across lines', () => {
    expect(dropQuestions('The fix is simple. Why? Nobody reads the doc twice.\n\nWhat do you think?\nWrite the reason next to the decision every time.'))
      .toBe('The fix is simple. Nobody reads the doc twice.\n\nWrite the reason next to the decision every time.')
  })

  it('allows one stock "It\'s easy to" line in a set, not more (HPD-216)', () => {
    const set = [
      `It's easy to dream, but ${words(10, 'doing')}.`, `It’s important to reflect ${words(10, 'back')}.`,
      `Clarity of intent ${words(10, 'matters')}.`, `It is a reminder that ${words(10, 'focus')}.`,
    ]
    expect(set.map(fillerCount)).toEqual([1, 1, 0, 1])
    expect(commentProblems(set, 'The post')).toContain(
      'comments 1, 2, 4 use stock lines such as "It\'s easy to", "It\'s important to", "It\'s essential to" 3 times; use one at most in the whole set, and say the point directly')
    expect(commentProblems([set[0], set[2]], 'The post').filter((p) => p.includes('stock'))).toEqual([])
  })

  it('counts stock lines already under the post when rewriting or adding', () => {
    expect(commentProblems([`It's essential to plan ${words(10, 'ahead')}.`], 'The post', { others: [`It's easy to forget ${words(10, 'this')}.`] }))
      .toContain('it uses a stock line such as "It\'s easy to", "It\'s important to", "It\'s essential to", and the set already has one; say the point directly')
    expect(fillerCount('Its easy fix is a written reason.')).toBe(0)
  })

  it('tells the AI the stock-line rule in every comment task', () => {
    expect(buildCommentsPrompt(null, 'idea', 'post', { count: 10 }).user)
      .toContain('Stock lines: "It\'s easy to", "It\'s important to", "It\'s essential to", "It\'s a reminder that", "It\'s not just about" and lines like them may appear at most once in the whole set of comments.')
  })

  // Owner, 16 Dec 2026 (HPD-219): real comments that read like a stranger praising the post, in hard words.
  const outsiderSet = [
    "It's inspiring to see how you've transformed your promises into tangible results. Building products that respect users' data is vital in today's digital landscape.",
    'Kudos for dedicating yourself to these projects! Balancing personal growth with professional demands isn’t easy.',
    'Your focus on user data protection is commendable. In an era where privacy is paramount, trust matters.',
    'As you look forward to 2027, what new challenges are you anticipating? Each year brings new problems.',
    'Have you considered how these products will evolve in the coming years? Feedback shapes future iterations.',
    'The pride you feel in your accomplishments is well-deserved. Small wins keep people going.',
  ]

  it('catches comments written like an outsider praising the author (HPD-219)', () => {
    expect(outsiderSet.map(outsiderWords)).toEqual(["you've transformed", 'kudos', 'commendable', 'as you look', 'have you considered how these products', 'your accomplishments'])
    expect(voiceNotes(outsiderSet[0])).toEqual([
      'it talks about the author from the outside ("you\'ve transformed"); you are the author, so speak as yourself ("I", "my", "we") and never praise, thank or congratulate yourself',
      'it uses a stock phrase ("in today\'s..."); say the point plainly',
    ])
  })

  it('lets the author speak as themself, and advise the reader as "you"', () => {
    expect(voiceNotes('I wrote the plan down first. It stopped me from changing my mind every week.')).toEqual([])
    expect(voiceNotes('If you are building your first app, write down who it is for before you write any code.')).toEqual([])
    expect(voiceNotes('We kept the data on our own server. That way nobody else decides what happens to it.')).toEqual([])
  })

  it('leaves professional words and sentence length to context (HPD-221)', () => {
    expect(voiceNotes('A data retention policy decides how long records stay and when the system deletes them.')).toEqual([])
    const long = 'I built the first version on weekends while working a full time job and looking after my family and planning the next steps for the app.'
    expect(voiceNotes(long)).toEqual([])
  })

  it('does not ask for a fixed share of "I" comments (HPD-221)', () => {
    expect(commentProblems(outsiderSet, 'The post').some((p) => p.includes('speak as the author'))).toBe(false)
    const mine = ['I wrote the plan down first. It stopped me from changing my mind.', 'My first users were my family. They told me what was missing.',
      'Data stays with the person who owns it. That was the rule from day one.']
    expect(commentProblems(mine, 'The post').filter((p) => p.startsWith('only'))).toEqual([])
  })

  it('tells the AI to write as the author, with the perspective each comment needs', () => {
    const { user } = buildCommentsPrompt(null, 'idea', 'post', { count: 10 })
    expect(user).toContain('Voice: you wrote this post, and these comments are you adding to it.')
    expect(user).toContain('Not like this (an outsider): "It\'s inspiring to see how you\'ve turned your promises into tangible results."')
    expect(user).toContain('Use the perspective that fits each contribution.')
    expect(user).toContain('Language: use clear, accessible language while preserving the author\'s professional depth.')
  })

  it('tells the AI how many questions the task may use', () => {
    expect(buildCommentsPrompt(null, 'idea', 'post', { count: 10, questions: 3 }).user)
      .toContain('Questions allowed: at most 3 of these comments may ask a question')
    expect(buildCommentsPrompt(null, 'idea', 'post', { count: 5, existing: ['One?', 'Two?'], questions: 0 }).user)
      .toContain('Questions allowed: none.')
    expect(buildCommentsPrompt(null, 'idea', 'post', { rewrite: 2, current: 'Old', others: ['A?'], questions: 0 }).user)
      .toContain('Questions allowed: none.')
    expect(buildCommentsPrompt(null, 'idea', 'post', { rewrite: 2, current: 'Old', others: [] }).user).not.toContain('Questions allowed')
  })

  it('checks a rewritten comment against the opening of the others', () => {
    expect(commentProblems(['The truth is that nobody reads a PRD twice before building.'], 'The post', { others: ['The truth is simple: write it down.'] }))
      .toContain('it opens the same way as another comment ("the truth")')
  })

  it('adding more comments (HPD-189): the existing ones are context, and copies are caught', () => {
    const existing = ['The truth is simple: write it down.', 'Two people can read the same line and build different things.']
    const { system, user } = buildCommentsPrompt(null, 'idea', prdPost, { count: 5, existing })
    expect(user).toContain('Task type: adding more')
    expect(user).toContain('Requested number of comments: 5 additional comments')
    expect(user).toContain('(2) Two people can read the same line and build different things.')
    expect(system).toContain('For additional comments, return exactly the requested number of new comments.')
    const fresh = buildCommentsPrompt(null, 'idea', prdPost, { count: 5 })
    expect(fresh.user).toContain('Task type: new set')
    expect(fresh.user).toContain('Requested number of comments: 5')
    expect(fresh.system).toContain('Separate comments with a line containing only `---`.')
    const problems = commentProblems(
      ['Two people can read the same line and build different things.', 'The truth is that nobody reads a PRD twice before building.'],
      'The post', { others: existing },
    )
    expect(problems).toContain('comment 1 repeats a comment that is already there')
    expect(problems).toContain('comment 2 opens the same way as another comment ("the truth")')
  })

  it('uses the owner\'s comment prompt, with their voice profile and past change requests as content', () => {
    const profile = { preferred_name: 'Ada', onboarding: { craft: ['product-manager'], tone: ['friendly'] } }
    const voice = { stats: measureVoice([words(40, 'Short line.')]), description: null, examples: [] }
    const { system, user } = buildCommentsPrompt(profile, 'idea', prdPost, { count: 5 }, voice, ['Less formal'])
    expect(system).toContain('# HIBA: SUPPORTING COMMENTS AND CONVERSATION CONTINUITY ENGINE')
    expect(system).toContain('You are the person who wrote the original LinkedIn post.')
    expect(system).toContain('Use 12–60 words as a loose guide for many comments, not a target or a fixed range.')
    expect(system).toContain('For a set of ten comments, use no more than three questions by default.')
    expect(user).toContain('Brand voice profile:\n- Their historical average sentence length is about')
    expect(user).toContain('<feedback>\n- Less formal\n</feedback>')
    const rewrite = buildCommentsPrompt(profile, 'idea', prdPost, { rewrite: 2, current: 'Old text.', others: ['Other one.'] })
    expect(rewrite.user).toContain('Comment to rewrite (comment 2):\n<current>\nOld text.\n</current>')
    expect(rewrite.system).toContain('After the first line, return only the new version of that comment.')
    expect(rewrite.user).toContain('Brand voice profile: not measured yet')
  })

  it('uses the owner\'s content prompt: closing question optional, past change requests as content', () => {
    const { system, user } = buildPrompt(null, 'idea', undefined, undefined, undefined, ['linkedin'], ['Shorter'])
    expect(system).toContain('# HIBA BRAND QUALITY AND CONTENT GENERATION ENGINE')
    expect(system).toContain('A question is optional.')
    expect(system).toContain('{"clarify":')
    expect(system).toContain('{"linkedin":"The complete final LinkedIn draft."}')
    expect(system).not.toContain('"x":')
    expect(user).toContain('<feedback>\n- Shorter\n</feedback>')
    expect(buildPrompt(null, 'idea').user).not.toContain('<feedback>')
    const rewrite = buildPrompt(null, 'idea', { platform: 'linkedin', guidance: 'Shorter', current: 'Old' })
    expect(rewrite.system).not.toContain('clarify')
    expect(rewrite.user).toContain('Requested changes:\n<change>\nShorter\n</change>')
  })

  it('learns from what the person asked to change, without angle notes or repeats', () => {
    expect(recentFeedback(['Less formal', 'Angle: Common mistake', 'less formal', '  Shorter  sentences ', null, 7]))
      .toEqual(['Less formal', 'Shorter sentences'])
    expect(recentFeedback(Array.from({ length: 10 }, (_, i) => `note ${i}`))).toHaveLength(6)
  })

  it('catches a comment that repeats a line of the post word for word', () => {
    const line = 'Nobody missed the meetings, not even the managers.'
    expect(commentProblems([`${line}\n${words(20, 'more')}`], `Intro\n${line}`))
      .toContain('comment 1 repeats a line from the post')
  })

  it('reads comments sent as plain text separated by ---', () => {
    expect(parseComments('"First comment."\n---\nSecond comment.\n***\nFirst comment.')).toEqual(['First comment.', 'Second comment.'])
  })

  it('reads comments sent as JSON in the shapes the AI uses', () => {
    expect(parseComments('{"comments":["A","B"]}')).toEqual(['A', 'B'])
    expect(parseComments('[{"text":"A"},{"comment":"B"},{"position":3,"body":"C"}]')).toEqual(['A', 'B', 'C'])
    expect(parseComments('{"items":["A"]}')).toEqual(['A'])
  })

  it(`keeps at most ${COMMENTS_MAX}, and nothing when the answer is unusable`, () => {
    expect(parseComments(JSON.stringify({ comments: Array.from({ length: 14 }, (_, i) => `Comment ${i}`) }))).toHaveLength(COMMENTS_MAX)
    expect(parseComments('{"comments":[]}')).toBeNull()
    expect(parseComments('{broken')).toBeNull()
  })

  it('reads a single rewritten comment', () => {
    expect(parseOneComment('A better comment.')).toBe('A better comment.')
    expect(parseOneComment('{"comment":"From JSON."}')).toBe('From JSON.')
    expect(parseOneComment('{"comments":["First of a list."]}')).toBe('First of a list.')
    expect(parseOneComment('{"comment":""}')).toBeNull()
  })
})

describe('publish automatically: the quality process (HPD-215)', () => {
  const profile = { onboarding: { approval: 'publish-automatically' } }

  it('new automatic drafts get the quality process and a "hold" field; nothing else does', () => {
    const auto = buildPrompt(profile, 'My idea', undefined, undefined, undefined, ['linkedin'], [], true)
    expect(auto.system).toContain(AUTO_QUALITY)
    expect(auto.system).toContain('{"linkedin":"The complete final LinkedIn draft.","hold":""}')
    const plain = buildPrompt(profile, 'My idea', undefined, undefined, undefined, ['linkedin'], [])
    expect(plain.system).not.toContain('AUTOMATIC PUBLISHING QUALITY PROCESS')
    expect(plain.system).not.toContain('"hold"')
    // A rewrite is never the automatic first draft.
    const rewrite = buildPrompt(profile, 'My idea', { platform: 'linkedin', guidance: 'shorter', current: 'Old' }, undefined, undefined, ['linkedin'], [], true)
    expect(rewrite.system).not.toContain('AUTOMATIC PUBLISHING QUALITY PROCESS')
  })

  it('the owner\'s steps are thought through, and the answer is ONE post', () => {
    for (const step of ['five possible openings', 'lose interest', 'genuine, defensible view', 'three biggest doubts', 'Grade 5', 'Never manufacture statistics', 'Final check']) {
      expect(AUTO_QUALITY).toContain(step)
    }
    expect(AUTO_QUALITY).toContain('Do not write the steps, the alternatives or your notes in the answer. The answer is one finished post.')
  })

  it('reads the hold reason, and treats anything missing or unreadable as "go ahead"', () => {
    expect(parseHold('{"linkedin":"Post","hold":"Check the 40% figure."}')).toBe('Check the 40% figure.')
    expect(parseHold('{"linkedin":"Post","hold":""}')).toBe('')
    expect(parseHold('{"linkedin":"Post"}')).toBe('')
    expect(parseHold('not json')).toBe('')
  })
})

describe('models (HPD-219)', () => {
  it('sends a temperature and short limits only to the gpt-4o family and older; newer models get room to think', () => {
    expect(['gpt-4o-mini', 'gpt-4o', 'gpt-4.1', 'gpt-4.1-mini', 'gpt-4o-2024-08-06'].every(classicModel)).toBe(true)
    expect(['gpt-5', 'gpt-5.2', 'o3', 'gpt-6.2'].some(classicModel)).toBe(false)
  })
})

describe('content intent (HPD-221)', () => {
  it('has the drafting prompt pick one intent first and develop the post for it', () => {
    const { system } = buildPrompt(null, 'idea')
    expect(system).toContain('### 5. CONTENT INTENT ROUTING: CHOOSE THE THINKING MODE BEFORE THE WRITING STYLE')
    expect(system).toContain('A personal story must not become an educational explainer just because the author works in a professional field.')
    expect(system).toContain('14. Does the structure genuinely fit the selected content intent')
    expect(system).not.toContain('\\n14.')
  })

  it('has the comment prompt continue the post\'s purpose, not only its topic', () => {
    const { system } = buildCommentsPrompt(null, 'idea', 'post', { count: 5 })
    expect(system).toContain('### 3A. IDENTIFY THE KIND OF POST BEFORE CHOOSING COMMENT CONTRIBUTIONS')
    expect(system).toContain('The comments must continue the post\'s purpose, not merely its topic.')
    expect(system).toContain('14. Does its approach fit the original post\'s intent')
  })

  it('asks angles for a different route, and lets the chosen angle shape the draft', () => {
    const { system } = buildAnglePrompt(null, 'idea', ['personal_story'], [])
    expect(system).toContain('The angle must change what is foregrounded, not merely rename the same message.')
    const draft = buildPrompt(null, 'idea', undefined, { kind: 'opinion', title: 'T', summary: 'S' })
    expect(draft.user).toContain('Build the post around this angle')
  })
})

describe('kind of post (HPD-220, HPD-221)', () => {
  it('reads and removes the "Kind:" line the AI starts with, for every intent', () => {
    expect(takeKind('Kind: journey\n\nFirst comment.\n---\nSecond.')).toEqual({ kind: 'journey', rest: '\nFirst comment.\n---\nSecond.' })
    expect(takeKind('**Kind:** Education\n---\nA comment.')).toEqual({ kind: 'education', rest: 'A comment.' })
    expect(takeKind('Kind: project_update\nA comment.').kind).toBe('project_update')
    expect(takeKind('Kind: celebration\nA comment.').kind).toBe('celebration')
    expect(takeKind('Kind: rant\nA comment.').kind).toBeNull()
    expect(takeKind('A comment with no kind line.')).toEqual({ kind: null, rest: 'A comment with no kind line.' })
  })

  it('asks for the kind line with the owner\'s ten intents, and the answer shape allows it', () => {
    const { system, user } = buildCommentsPrompt(null, 'idea', 'post', { count: 10 })
    expect(user).toContain('"Kind: journey", "Kind: education", "Kind: advice", "Kind: opinion", "Kind: reflection", "Kind: project_update", "Kind: announcement", "Kind: celebration", "Kind: discussion", "Kind: promotion"')
    expect(system).toContain("- PERSONAL STORY / JOURNEY: Continue the author's reflection.")
    expect(system).toContain('- PROMOTION: Clarify who the offer helps')
    expect(system).toContain('First line: `Kind: ` followed by the post\'s primary intent (section 3A)')
    expect(user).toContain('Never add a fact, tool, step or result that is in neither the post nor the idea notes.')
    // One list of intents, not two.
    expect(user).not.toContain('Mostly "I" and "we"')
  })

  it('never asks for a fixed share of "I" comments, whatever the kind (owner\'s brief, HPD-221)', () => {
    const set = [
      'When dealing with prioritization, it is not just about choosing between two options. Details like pricing matter.',
      'Another thing to think about is staying flexible. Unexpected problems can come up after research.',
      'Documentation might not cover all scenarios, especially for charges across borders.',
      'Testing assumptions quickly matters. Real feedback shows what the plan missed.',
    ]
    for (const kind of ['journey', 'education', 'announcement'] as const) {
      expect(commentProblems(set, 'The post', { kind }).some((p) => p.includes('speak as the author'))).toBe(false)
    }
  })
})

describe('layout stays the person\'s own, whatever the intent (HPD-222)', () => {
  const oneLine = measureVoice([Array(12).fill('I tried it.\nIt worked well for me.\n\nThe team saw it too.').join('\n')])!
  const blank = measureVoice([Array(12).fill('I tried it this week.\n\nIt worked well for me and the team.').join('\n\n')])!

  it('tells the AI to keep the layout, firmly', () => {
    expect(voiceStatsText(oneLine)).toContain('- Layout: almost every line is a single sentence. Keep that layout.')
    expect(voiceStatsText(blank)).toContain('- Layout: most thoughts stand alone, separated by blank lines. Keep that layout.')
  })

  it('sends back a draft written like a note when the person writes one sentence per line', () => {
    const note = 'I tried a new plan this week. It was hard at first. Then it got easier.\n\nThe team noticed the change. We shipped two days early. I will keep doing it.\n\nSmall steps add up.'
    expect(voiceProblems(drafts({ linkedin: note }), oneLine))
      .toContain('LinkedIn puts several sentences on one line, but this person writes one sentence per line; put each sentence on its own line')
    const fine = 'I tried a new plan this week.\nIt was hard at first.\n\nThen it got easier.\nThe team noticed.\n\nSmall steps add up.'
    expect(voiceProblems(drafts({ linkedin: fine }), oneLine).filter((p) => p.startsWith('LinkedIn puts'))).toEqual([])
  })

  it('sends back big blocks when the person separates thoughts with blank lines', () => {
    const blocks = 'Line one here.\nLine two here.\nLine three here.\nLine four here.\n\nLine five here.\nLine six here.\nLine seven here.'
    expect(voiceProblems(drafts({ linkedin: blocks }), blank))
      .toContain('LinkedIn groups many lines into blocks, but this person separates most thoughts with blank lines; add blank lines between thoughts')
  })
})

describe('comments: first line alone, then small paragraphs, never one block (HPD-222)', () => {
  const block = 'I chose Agora because calls stayed clear on slow networks. Twilio cost more for calls across borders, and that added up fast. That decided it for me. I would test the costs much earlier next time, before writing a single line of code for the calling feature.'

  it('puts the first sentence alone, then small paragraphs with space between them', () => {
    expect(layoutComment(block)).toBe([
      'I chose Agora because calls stayed clear on slow networks.',
      'Twilio cost more for calls across borders, and that added up fast. That decided it for me.',
      'I would test the costs much earlier next time, before writing a single line of code for the calling feature.',
    ].join('\n\n'))
  })

  it('never puts every sentence on its own line, and lets three short sentences share a paragraph', () => {
    const out = layoutComment('We cut two meetings. Nobody missed them. The team shipped sooner. Focus time grew. I keep it that way.')
    expect(out).toBe('We cut two meetings.\n\nNobody missed them. The team shipped sooner. Focus time grew.\n\nI keep it that way.')
    expect(out.split('\n').filter(Boolean).length).toBeLessThan(5)
  })

  it('never changes the words, and leaves short comments and lists alone', () => {
    expect(layoutComment(block).replace(/\s+/g, ' ')).toBe(block)
    expect(layoutComment('Short one. Still fine.')).toBe('Short one. Still fine.')
    expect(layoutComment('Three steps help:\n\n1. Ask Dr. Bello first.\n2. Write it down.')).toBe('Three steps help:\n\n1. Ask Dr. Bello first.\n2. Write it down.')
  })

  it('tells the AI the same layout', () => {
    const { system } = buildCommentsPrompt(null, 'idea', 'post', { count: 5 })
    expect(system).toContain('- The first line is one sentence on its own.')
    expect(system).toContain('- After it, use small paragraphs of two or three sentences, with a blank line between them. Do not put every sentence on its own line.')
    expect(system).toContain('- Never write a comment as one block of text.')
  })
})

describe('images for automatic posts (HPD-223)', () => {
  it('reads only well-formed notes, at most 12, without repeats', () => {
    const list = readAutoImages([
      { id: 'a1', note: '  me   speaking at a meetup ' }, { id: 'a1', note: 'again' }, { id: 'bad id!', note: 'x' },
      { id: 'b2', note: '' }, ...Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, note: 'n' })),
    ])
    expect(list[0]).toEqual({ id: 'a1', note: 'me speaking at a meetup' })
    expect(list.some((i) => i.id === 'b2' || i.id === 'bad id!')).toBe(false)
    expect(readAutoImages(Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, note: 'n' })))).toHaveLength(12)
    expect(readAutoImages('nope')).toEqual([])
  })

  it('accepts only an image it offered', () => {
    const imgs = [{ id: 'a1', note: 'meetup' }]
    expect(parseImageChoice('{"linkedin":"x","hold":"","image":"a1"}', imgs)).toBe('a1')
    expect(parseImageChoice('{"image":"zz"}', imgs)).toBe('')
    expect(parseImageChoice('not json', imgs)).toBe('')
  })

  it('offers the images only to automatic drafts, as content, with an "image" field', () => {
    const imgs = [{ id: 'a1', note: 'me speaking at a meetup' }]
    const auto = buildPrompt(null, 'idea', undefined, undefined, undefined, ['linkedin'], [], true, imgs)
    expect(auto.user).toContain('<images>\n- a1: me speaking at a meetup\n</images>')
    expect(auto.system).toContain('"hold":"","image":""')
    const manual = buildPrompt(null, 'idea', undefined, undefined, undefined, ['linkedin'], [], false, imgs)
    expect(manual.user).not.toContain('<images>')
    expect(manual.system).not.toContain('"image"')
  })
})

