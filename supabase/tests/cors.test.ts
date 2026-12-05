// Which web addresses may call the functions (HPD-197): exact addresses, and one * pattern for
// Hiba's own Vercel previews on the test project.
import { describe, expect, it } from 'vitest'
import './deno-stub'
import { allowOrigin, parseOrigins } from '../functions/_shared/cors'

const TEST = parseOrigins('http://localhost:5173, https://hiba-*-teshoade2020-8495s-projects.vercel.app/')
const LIVE = parseOrigins('https://hiba-neon.vercel.app')

describe('allowed origins', () => {
  it('allows every preview of Hiba on the test project', () => {
    const preview = 'https://hiba-git-feat-settings-panel-teshoade2020-8495s-projects.vercel.app'
    expect(allowOrigin(TEST, preview)).toBe(preview)
    expect(allowOrigin(TEST, 'http://localhost:5173')).toBe('http://localhost:5173')
  })

  it('never lets the pattern reach another site', () => {
    for (const bad of [
      'https://hiba-x.evil.com-teshoade2020-8495s-projects.vercel.app',
      'https://evil.com/hiba-a-teshoade2020-8495s-projects.vercel.app',
      'https://hiba--teshoade2020-8495s-projects.vercel.app.evil.com',
      'https://other-teshoade2020-8495s-projects.vercel.app',
    ]) expect(allowOrigin(TEST, bad)).toBe('http://localhost:5173')
  })

  it('live keeps its exact address; no setting allows any address', () => {
    expect(allowOrigin(LIVE, 'https://hiba-neon.vercel.app')).toBe('https://hiba-neon.vercel.app')
    expect(allowOrigin(LIVE, 'https://hiba-git-x-teshoade2020-8495s-projects.vercel.app')).toBe('https://hiba-neon.vercel.app')
    expect(allowOrigin([], 'https://anything.example')).toBe('*')
    expect(allowOrigin(parseOrigins('https://hiba-*-x.vercel.app'), 'https://y.example')).toBe('null')
  })
})
