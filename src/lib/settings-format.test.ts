import { describe, expect, it } from 'vitest'
import { settingsFormatProblem } from '../../vite.config'

const URL_ = 'https://dyqmzgebcbalboecncjv.supabase.co'
const KEY = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoiYW5vbiJ9.abc-DEF_123'

describe('Vercel build refuses badly pasted Supabase settings (HPD-193)', () => {
  it('accepts a real address with an anon or publishable key', () => {
    expect(settingsFormatProblem(URL_, KEY)).toBeNull()
    expect(settingsFormatProblem(`${URL_}/`, 'sb_publishable_CXGUvgxD6j-5LmKoRGCpXQ_C2Sr-enc')).toBeNull()
  })
  it('refuses the slip that broke the live site: text and a tab before the key', () => {
    expect(settingsFormatProblem(URL_, `on\t${KEY}`)).toMatch(/ANON_KEY is not in the right format/)
    expect(settingsFormatProblem(URL_, `${KEY} `)).toMatch(/ANON_KEY/)
    expect(settingsFormatProblem(URL_, `"${KEY}"`)).toMatch(/ANON_KEY/)
  })
  it('refuses an address that is not a Supabase project address', () => {
    expect(settingsFormatProblem(`Production\t${URL_}`, KEY)).toMatch(/VITE_SUPABASE_URL/)
    expect(settingsFormatProblem('http://dyqmzgebcbalboecncjv.supabase.co', KEY)).toMatch(/VITE_SUPABASE_URL/)
  })
})
