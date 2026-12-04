import { ANGLE_KINDS, type AngleKind } from '@/features/content/api/content-service'

/** How each angle is asked for. Only the person's own facts are used; the angle changes how it is told. */
const HOW: Record<AngleKind, string> = {
  personal_story: 'Tell it as a personal story, using only what I said.',
  practical_lesson: 'Turn it into a practical lesson people can use.',
  common_mistake: 'Frame it around the common mistake it helps people avoid.',
  opinion: 'Make it a clear opinion, with my reasons.',
  beginners_guide: 'Explain it simply for someone new to this.',
  professional_insight: 'Share it as an insight from my work.',
  audience_question: 'Build it around a question for my audience.',
  motivational: 'Make it a short, encouraging post.',
}

/** The guidance sent with the rewrite. It starts with "Angle:" so it is not learned as a style preference. */
export const angleGuidance = (kind: AngleKind) => `Angle: ${ANGLE_KINDS[kind]}. ${HOW[kind]}`
