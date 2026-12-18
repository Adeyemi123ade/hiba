import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The site's security policy, as Vercel sends it (vercel.json).
const config = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')) as {
  headers: { headers: { key: string; value: string }[] }[]
}
const policy = config.headers.flatMap((h) => h.headers).find((h) => h.key === 'Content-Security-Policy')!.value
const sources = (name: string) => policy.split(';').map((d) => d.trim().split(/\s+/)).find(([n]) => n === name)!.slice(1)

describe('security policy', () => {
  it('lets attached videos play from storage wherever images load from it', () => {
    const storage = sources('img-src').filter((s) => s.endsWith('.supabase.co'))
    expect(storage.length).toBeGreaterThan(0)
    for (const origin of storage) expect(sources('media-src')).toContain(origin)
  })
})
