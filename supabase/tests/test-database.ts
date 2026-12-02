// A throwaway Postgres (PGlite, in memory) with every migration applied, for testing database rules.
// The few Supabase pieces the migrations use (auth.users, auth.uid(), roles, storage) are stand-ins.
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const SUPABASE_STAND_INS = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, created_at timestamptz default now(),
  email_confirmed_at timestamptz, last_sign_in_at timestamptz, raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
grant usage on schema auth, storage, extensions, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`

export async function databaseWithMigrations(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pg_trgm } })
  await db.exec(SUPABASE_STAND_INS)
  const dir = fileURLToPath(new URL('../migrations/', import.meta.url))
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    try {
      await db.exec(readFileSync(join(dir, file), 'utf8'))
    } catch (e) {
      throw new Error(`${file}: ${(e as Error).message}`)
    }
  }
  return db
}

export type Result = { rows?: Record<string, unknown>[]; error?: string }

/** Runs one statement as a Supabase role, signed in as `userId` (or signed out). */
export async function runAs(db: PGlite, role: 'anon' | 'authenticated' | 'service_role', userId: string | null, sql: string, params: unknown[] = []): Promise<Result> {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${userId ?? ''}', false); set role ${role};`)
  try {
    return { rows: (await db.query<Record<string, unknown>>(sql, params)).rows }
  } catch (e) {
    return { error: (e as Error).message }
  } finally {
    await db.exec('reset role')
  }
}
