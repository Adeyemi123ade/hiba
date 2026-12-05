// The Hiba API document is valid OpenAPI 3.1, the YAML says the same as the JSON, and every
// Edge Function and RPC the app calls is in it (HPD-200).
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import SwaggerParser from '@apidevtools/swagger-parser'
import { spec } from './spec.mjs'

const root = join(__dirname, '..', '..')

describe('Hiba OpenAPI document', () => {
  it('is valid OpenAPI 3.1 (JSON and YAML)', async () => {
    await SwaggerParser.validate(structuredClone(spec) as never)
    const fromYaml = await SwaggerParser.parse(join(root, 'docs/api/openapi.yaml'))
    const fromJson = JSON.parse(readFileSync(join(root, 'docs/api/openapi.json'), 'utf8'))
    expect(fromYaml).toEqual(fromJson)
    expect(fromJson).toEqual(JSON.parse(JSON.stringify(spec)))
  })

  it('documents every Edge Function', () => {
    const functions = readdirSync(join(root, 'supabase/functions')).filter((d) => d !== '_shared')
    for (const name of functions) expect(Object.keys(spec.paths)).toContain(`/functions/v1/${name}`)
  })

  it('documents every RPC function the app calls', () => {
    const source = readdirSync(join(root, 'src'), { recursive: true }) as string[]
    const called = new Set<string>()
    for (const file of source.filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))) {
      for (const m of readFileSync(join(root, 'src', file), 'utf8').matchAll(/\.rpc\(\s*'([a-z_]+)'/g)) called.add(m[1])
    }
    expect(called.size).toBeGreaterThan(5)
    for (const name of called) expect(Object.keys(spec.paths)).toContain(`/rest/v1/rpc/${name}`)
  })

  it('holds no keys or secrets', () => {
    const text = JSON.stringify(spec)
    expect(text).not.toMatch(/eyJhbGciOi/)
    expect(text).not.toMatch(/sb_secret_|sk-[A-Za-z0-9]{20}|service_role"/)
  })
})
