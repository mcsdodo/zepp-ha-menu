// Small DOM helpers for the panel. No framework (DESIGN.md 11.1: plain ES
// modules, no build step).

// h('div', {class: 'x', onclick: fn, style: {...}}, child, [children], 'text')
export function h(tag, props, ...children) {
  const el = document.createElement(tag)
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue
      if (k === 'class') el.className = v
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v)
      else if (k === 'dataset') Object.assign(el.dataset, v)
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v)
      else if (k.startsWith('.')) el[k.slice(1)] = v
      else if (v === true) el.setAttribute(k, '')
      else el.setAttribute(k, String(v))
    }
  }
  append(el, children)
  return el
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === undefined || c === null || c === false) continue
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)))
  }
  return el
}

// Adds children at the end of el. Lists are flattened; null, undefined and
// false are left out (Element.append would show them as text).
export function add(el, ...children) {
  return append(el, children)
}

// Replaces the children of el. null, undefined and false are left out
// (replaceChildren would show them as text).
export function fill(el, ...children) {
  clear(el)
  return append(el, children)
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild)
  return el
}

export function debounce(fn, ms) {
  let t = null
  const d = (...args) => {
    clearTimeout(t)
    t = setTimeout(() => { t = null; fn(...args) }, ms)
  }
  d.cancel = () => { clearTimeout(t); t = null }
  return d
}

// An inline stroke icon from an SVG path (the look of the boards), used when
// ha-icon is not there.
export function svgIcon(d, size = 18) {
  const ns = 'http://www.w3.org/2000/svg'
  const s = document.createElementNS(ns, 'svg')
  s.setAttribute('width', size)
  s.setAttribute('height', size)
  s.setAttribute('viewBox', '0 0 24 24')
  s.setAttribute('fill', 'none')
  s.setAttribute('stroke', 'currentColor')
  s.setAttribute('stroke-width', '2')
  s.setAttribute('stroke-linecap', 'round')
  s.setAttribute('stroke-linejoin', 'round')
  s.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS(ns, 'path')
  p.setAttribute('d', d)
  s.appendChild(p)
  return s
}

export const PATHS = {
  drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  right: 'M9 6l6 6-6 6',
  pin: 'M12 17v5M8 3h8l-1 6 3 3H6l3-3z',
  eyeoff: 'M3 3l18 18M10.6 6.1A9 9 0 0 1 21 12a14 14 0 0 1-2.2 3M6.6 6.6A14 14 0 0 0 3 12s3 7 9 7a8.6 8.6 0 0 0 4.4-1.2',
  close: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  warn: 'M12 3l10 18H2zM12 10v5M12 18h.01',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  lockOpen: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 7.5-2',
  pause: 'M9 5v14M15 5v14',
  dot: 'M12 12h.01',
}

// Saves a JSON object as a file through the browser.
export function downloadJson(fileName, data) {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = h('a', { href: url, download: fileName, style: { display: 'none' } })
  document.body.appendChild(a)
  a.click()
  setTimeout(() => { URL.revokeObjectURL(url); a.remove() }, 1000)
}

// The age of a unix time in seconds, as a short text key and number.
export function ageParts(unixS, nowMs = Date.now()) {
  if (!unixS) return null
  const s = Math.max(0, Math.round(nowMs / 1000 - unixS))
  if (s < 60) return { key: 'age.now', n: 0 }
  if (s < 3600) return { key: 'age.min', n: Math.floor(s / 60) }
  if (s < 86400) return { key: 'age.hour', n: Math.floor(s / 3600) }
  return { key: 'age.day', n: Math.floor(s / 86400) }
}
