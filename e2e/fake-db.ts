// A tiny in-memory stand-in for Supabase's database API (PostgREST), for browser tests.
// It understands what Hiba's screens send: column filters (eq, neq, in, is, gt/gte/lt/lte, ilike),
// embedded rows such as `posts(...)`, order, limit, insert, update, upsert and delete.
// It does not check permissions: database rules are tested separately (supabase/tests/*.db.test.ts).

export type Row = Record<string, unknown>
export type Tables = Record<string, Row[]>

/** Which table links to which: parent table -> child table -> the child's column holding the parent id. */
const LINKS: Record<string, Record<string, string>> = {
  ideas: { posts: 'idea_id', angles: 'idea_id' },
  posts: { post_comments: 'post_id', post_versions: 'post_id', publish_attempts: 'post_id' },
}

let counter = 0
export const newId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`

function splitTop(s: string): string[] {
  const out: string[] = []
  let depth = 0, cur = ''
  for (const ch of s) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue }
    cur += ch
  }
  if (cur) out.push(cur)
  return out.map((x) => x.trim()).filter(Boolean)
}

function project(tables: Tables, table: string, row: Row, select: string | null): Row {
  if (!select || select === '*') return { ...row }
  const out: Row = {}
  for (const part of splitTop(select)) {
    const embed = /^(?:(\w+):)?(\w+)(?:!\w+)?\((.*)\)$/.exec(part)
    if (embed) {
      const [, alias, child, inner] = embed
      const fk = LINKS[table]?.[child]
      const children = fk ? (tables[child] ?? []).filter((c) => c[fk] === row.id) : []
      out[alias ?? child] = children.map((c) => project(tables, child, c, inner))
      continue
    }
    if (part === '*') Object.assign(out, row)
    else {
      const [col, alias] = part.split(':').reverse()
      out[alias ?? col] = row[col] ?? null
    }
  }
  return out
}

function matches(row: Row, col: string, expr: string): boolean {
  const negate = expr.startsWith('not.')
  const e = negate ? expr.slice(4) : expr
  const dot = e.indexOf('.')
  const op = e.slice(0, dot), raw = e.slice(dot + 1)
  const v = row[col]
  let ok: boolean
  switch (op) {
    case 'eq': ok = String(v) === raw; break
    case 'neq': ok = String(v) !== raw; break
    case 'is': ok = raw === 'null' ? v === null || v === undefined : String(v) === raw; break
    case 'in': ok = raw.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(v)); break
    case 'gt': ok = String(v ?? '') > raw; break
    case 'gte': ok = String(v ?? '') >= raw; break
    case 'lt': ok = v !== null && v !== undefined && String(v) < raw; break
    case 'lte': ok = v !== null && v !== undefined && String(v) <= raw; break
    case 'ilike': ok = new RegExp(`^${raw.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i').test(String(v ?? '')); break
    case 'cs': ok = Array.isArray(v) && JSON.parse(raw.replace(/^\{/, '[').replace(/\}$/, ']')).every((x: unknown) => (v as unknown[]).includes(x)); break
    default: ok = true
  }
  return negate ? !ok : ok
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

export interface RestResult { status: number; body: unknown; headers?: Record<string, string> }

export function handleRest(tables: Tables, method: string, table: string, url: URL, headers: Record<string, string>, body: unknown, defaults: (table: string, row: Row) => Row): RestResult {
  const rows = (tables[table] ??= [])
  const filters = [...url.searchParams.entries()].filter(([k]) => !RESERVED.has(k))
  const filtered = () => rows.filter((r) => filters.every(([k, v]) => matches(r, k, v)))
  const select = url.searchParams.get('select')
  const single = (headers['accept'] ?? '').includes('vnd.pgrst.object')
  const prefer = headers['prefer'] ?? ''
  const reply = (list: Row[], status = 200): RestResult => {
    const out = list.map((r) => project(tables, table, r, select))
    if (single) {
      if (out.length === 0) return (headers['accept'] ?? '').includes('nulls=stripped') ? { status: 200, body: null } : { status: 406, body: { code: 'PGRST116', message: 'no rows' } }
      return { status, body: out[0] }
    }
    const count = prefer.includes('count=') ? { 'content-range': `0-${Math.max(0, out.length - 1)}/${out.length}` } : undefined
    return { status, body: method === 'HEAD' ? null : out, headers: count }
  }

  if (method === 'GET' || method === 'HEAD') {
    let list = filtered()
    const order = url.searchParams.get('order')
    if (order) {
      const [col, dir] = order.split(',')[0].split('.')
      list = [...list].sort((a, b) => (String(a[col] ?? '') < String(b[col] ?? '') ? -1 : 1) * (dir === 'desc' ? -1 : 1))
    }
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const limit = url.searchParams.get('limit')
    list = list.slice(offset, limit ? offset + Number(limit) : undefined)
    if (single && list.length === 0 && (headers['accept'] ?? '').includes('vnd.pgrst.object')) return { status: 200, body: null }
    return reply(list)
  }
  if (method === 'POST') {
    const items = (Array.isArray(body) ? body : [body]) as Row[]
    const upsert = prefer.includes('resolution=merge-duplicates')
    const created: Row[] = []
    for (const item of items) {
      const existing = upsert ? rows.find((r) => r.id !== undefined && r.id === item.id) : undefined
      if (existing) { Object.assign(existing, item); created.push(existing); continue }
      const row = defaults(table, { id: newId(), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...item })
      rows.push(row)
      created.push(row)
    }
    return prefer.includes('return=representation') ? reply(created, 201) : { status: 201, body: null }
  }
  if (method === 'PATCH') {
    const list = filtered()
    for (const r of list) Object.assign(r, body as Row, { updated_at: new Date().toISOString() })
    return prefer.includes('return=representation') ? reply(list) : { status: 204, body: null }
  }
  if (method === 'DELETE') {
    const list = filtered()
    tables[table] = rows.filter((r) => !list.includes(r))
    return prefer.includes('return=representation') ? reply(list) : { status: 204, body: null }
  }
  return { status: 405, body: null }
}
