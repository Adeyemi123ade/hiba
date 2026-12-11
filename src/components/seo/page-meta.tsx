import { useEffect } from 'react'

/** The public address. Search engines are told this is the one true copy of each public page. */
export const SITE_URL = 'https://www.hellohiba.app'

function setMeta(selector: string, attr: 'content' | 'href', value: string) {
  const el = document.head.querySelector(selector)
  if (el) el.setAttribute(attr, value)
}

/**
 * Search details for a public page (HPD-212). index.html holds one set of tags that page code
 * cannot duplicate safely, so this updates those tags in place: the description, the canonical
 * address and the share address.
 */
export function PageMeta({ path, description }: { path: string; description: string }) {
  useEffect(() => {
    const url = `${SITE_URL}${path}`
    setMeta('meta[name="description"]', 'content', description)
    setMeta('link[rel="canonical"]', 'href', url)
    setMeta('meta[property="og:url"]', 'content', url)
  }, [path, description])
  return null
}

/** Pages that should never appear in search results (not found, private screens). */
export function NoIndex() {
  return <meta name="robots" content="noindex" />
}
