import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// HPD-214: Google, Vercel and browsers read these files on their own. A broken favicon.svg
// (a repeated attribute) made them fall back to a small, blurry icon, so they are checked here.
const read = (name: string) => readFileSync(new URL(`../../public/${name}`, import.meta.url))

describe('site icons', () => {
  it('favicon.svg is well formed: no tag repeats an attribute, and the logo inside is full size', () => {
    const svg = read('favicon.svg').toString('utf8')
    for (const tag of svg.match(/<[a-zA-Z][^>]*>/g) ?? []) {
      const names = [...tag.matchAll(/\s([a-zA-Z:-]+)=/g)].map((m) => m[1])
      expect(new Set(names).size, `repeated attribute in ${tag.slice(0, 60)}`).toBe(names.length)
    }
    const png = Buffer.from(svg.match(/base64,([^"]+)"/)![1], 'base64')
    expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(512) // PNG width
  })

  it('favicon.ico holds large sizes, up to 256', () => {
    const ico = read('favicon.ico')
    const count = ico.readUInt16LE(4)
    const widths = Array.from({ length: count }, (_, i) => ico[6 + i * 16] || 256)
    expect(widths).toEqual(expect.arrayContaining([16, 32, 48, 96, 256]))
  })

  it('the PNG icons are real images at their stated sizes', () => {
    for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]] as const) {
      const png = read(name)
      expect(png.subarray(1, 4).toString()).toBe('PNG')
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size])
    }
  })
})
