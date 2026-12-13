// The name from sign-up is the name across Hiba (migration 0032, HPD-213). Google only sends a full name,
// so it is split into first name and surname. Email sign-up keeps its own two fields.
import { beforeAll, describe, expect, it } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { databaseWithMigrations } from './test-database'

let db: PGlite

async function signUp(meta: Record<string, unknown>) {
  const { rows } = await db.query<{ id: string }>('insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id',
    [`${crypto.randomUUID()}@example.com`, JSON.stringify(meta)])
  return (await db.query<Record<string, unknown>>('select first_name, last_name, preferred_name from public.profiles where id = $1', [rows[0].id])).rows[0]
}

beforeAll(async () => {
  db = await databaseWithMigrations()
}, 60_000)

describe('names from sign-up (HPD-213)', () => {
  it('splits a Google full name into first name and surname, and calls the person by the first name', async () => {
    expect(await signUp({ full_name: 'Mary Ann Smith', name: 'Mary Ann Smith' }))
      .toEqual({ first_name: 'Mary', last_name: 'Ann Smith', preferred_name: 'Mary' })
  })

  it('keeps a one-word Google name as the first name only', async () => {
    expect(await signUp({ name: 'Ada' })).toEqual({ first_name: 'Ada', last_name: null, preferred_name: 'Ada' })
  })

  it('uses the two fields from email sign-up as they are', async () => {
    expect(await signUp({ first_name: 'Jo', last_name: 'Bloggs', full_name: 'Something Else' }))
      .toEqual({ first_name: 'Jo', last_name: 'Bloggs', preferred_name: 'Jo' })
  })

  it('cannot be called from the app', async () => {
    const owner = (await db.query<{ ok: boolean }>(
      "select has_function_privilege('authenticated', 'public.first_of_full_name(text)', 'execute') as ok")).rows[0]
    expect(owner.ok).toBe(false)
  })
})
