// Which web addresses may call a function from a browser (secret APP_ORIGINS, comma-separated).
// An entry may contain * for one part of a name, so the test project can allow every Vercel preview
// of Hiba with one entry such as https://hiba-*-teshoade2020-8495s-projects.vercel.app (HPD-197:
// each preview has its own address, and the browser blocked recordings from unlisted ones).
// * never matches a dot or a slash, so it cannot reach another site. Live keeps exact addresses.
// If APP_ORIGINS is not set, any address is allowed, as before. Every request also needs a login.

export function parseOrigins(value: string | undefined): string[] {
  return (value ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean)
}

function matches(entry: string, origin: string): boolean {
  if (!entry.includes('*')) return entry === origin
  const pattern = entry.split('*').map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[a-z0-9-]+')
  return new RegExp(`^${pattern}$`).test(origin)
}

/** The Access-Control-Allow-Origin value for this request. */
export function allowOrigin(allowed: string[], origin: string | null): string {
  if (!allowed.length) return '*'
  if (origin && allowed.some((entry) => matches(entry, origin))) return origin
  // Not allowed: answer with a fixed address (never a pattern), so the browser refuses.
  return allowed.find((entry) => !entry.includes('*')) ?? 'null'
}

const ALLOWED = parseOrigins(Deno.env.get('APP_ORIGINS') ?? Deno.env.get('ALLOWED_ORIGIN'))

export function withOrigin(res: Response, origin: string | null): Response {
  const headers = new Headers(res.headers)
  headers.set('Access-Control-Allow-Origin', allowOrigin(ALLOWED, origin))
  headers.set('Vary', 'Origin')
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}
