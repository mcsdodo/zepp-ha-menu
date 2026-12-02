// URL helpers. No URL class: the Side Service runtime may not have it.

const SCHEME = /^https?:\/\//i

// Returns the base address without a trailing slash, or '' if it is not
// an http or https address.
export function normalizeBaseUrl(base) {
  const text = String(base === undefined || base === null ? '' : base).trim()
  if (!SCHEME.test(text)) return ''
  return text.replace(/\/+$/, '')
}

// joinUrl('https://ha.example', '/local/x.json') -> 'https://ha.example/local/x.json'
// An absolute path (http or https) is returned as it is.
export function joinUrl(base, path) {
  const p = String(path === undefined || path === null ? '' : path).trim()
  if (SCHEME.test(p)) return p
  const b = normalizeBaseUrl(base)
  if (!b) return ''
  if (!p) return b
  return b + '/' + p.replace(/^\/+/, '')
}

// The HA addresses to try, in order: the first, then the second.
export function baseUrls(settings) {
  const out = []
  for (const value of [settings.haUrl, settings.haUrl2]) {
    const b = normalizeBaseUrl(value)
    if (b && out.indexOf(b) === -1) out.push(b)
  }
  return out
}
