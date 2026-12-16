// URL helpers. No URL class: the Side Service runtime may not have it.

const SCHEME = /^https?:\/\//i

// An HA address: http(s)://host[:port], with an optional / at the end
// (DESIGN.md 8.2). host: a name, an IPv4 address, or an IPv6 address in [].
const ADDRESS = /^https?:\/\/(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)*)(:([0-9]{1,5}))?\/?$/i

export function isValidAddress(value) {
  const text = String(value === undefined || value === null ? '' : value).trim()
  const m = ADDRESS.exec(text)
  if (!m) return false
  if (m[6] !== undefined) {
    const port = Number(m[6])
    if (port < 1 || port > 65535) return false
  }
  return true
}

// Returns the base address without a trailing slash, or '' if it is not
// an http or https address.
export function normalizeBaseUrl(base) {
  const text = String(base === undefined || base === null ? '' : base).trim()
  if (!SCHEME.test(text)) return ''
  return text.replace(/\/+$/, '')
}

// joinUrl('https://ha.example', '/api/ha_menu/info') -> 'https://ha.example/api/ha_menu/info'
// An absolute path (http or https) is returned as it is.
export function joinUrl(base, path) {
  const p = String(path === undefined || path === null ? '' : path).trim()
  if (SCHEME.test(p)) return p
  const b = normalizeBaseUrl(base)
  if (!b) return ''
  if (!p) return b
  return b + '/' + p.replace(/^\/+/, '')
}

// The HA addresses to try, in order: the first, then the second. Only valid
// ones: the token never goes to an address that fails the check.
export function baseUrls(settings) {
  const out = []
  for (const value of [settings.haUrl, settings.haUrl2]) {
    if (!isValidAddress(value)) continue
    const b = normalizeBaseUrl(value)
    if (out.indexOf(b) === -1) out.push(b)
  }
  return out
}
