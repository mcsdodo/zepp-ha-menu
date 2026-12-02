// One request for all states (SPEC.md, "Messages", "One request for all states").
//
// The Side Service builds one Jinja template that renders a JSON object keyed
// by item path: the content of each `template` item and the state of the
// entity of each `toggle` item. It sends the template once with
// POST /api/template. One HTTP call per refresh, not one per row.
//
// Template form (one line, no text outside the tags, so the output is only
// the JSON). The names hm_ns and hm_v are not likely in a menu content:
//   {% set hm_ns = namespace(d={}) %}
//   {% set hm_v %}<content of item 0>{% endset %}{% set hm_ns.d = dict(hm_ns.d, **{"0": hm_v}) %}
//   {% set hm_ns.d = dict(hm_ns.d, **{"4/0": states("light.x")}) %}
//   {% set hm_ns.d = dict(hm_ns.d, **{"4/0#icon": state_attr("light.x", "icon")}) %}
//   {{ hm_ns.d | tojson }}
// The "<path>#icon" keys: the icon attribute of the entity of each item that
// has one (SPEC.md, "Row icons"). null when the entity has no icon attribute.
// HA renders templates in an immutable sandbox, so the template makes a new
// dict for each value and does not call dict.update().

import { walkMenu } from './menu.js'
import { splitEmoji } from './emoji.js'
import { iconFromHa, glyphOf } from './icons.js'
import { ERROR_CODES, haError } from './errors.js'

const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/

// A JSON string is also a valid Jinja string literal for these keys and ids
// (digits, "/", lowercase letters, "_" and ".").
function lit(text) {
  return JSON.stringify(String(text))
}

// The items that have a state in the template, in menu order.
// Returns [{ path, type, content? , entity? }].
export function stateSources(menu) {
  const out = []
  walkMenu(menu, (node) => {
    const raw = node.raw || {}
    if (node.type === 'template' && typeof raw.content === 'string' && raw.content !== '') {
      out.push({ path: node.path, type: 'template', content: raw.content })
    } else if (node.type === 'toggle' && typeof raw.entity === 'string' && ENTITY_ID.test(raw.entity)) {
      out.push({ path: node.path, type: 'toggle', entity: raw.entity })
    }
  })
  return out
}

// The items whose entity can have an icon attribute in HA, in menu order:
// every item with a valid `entity`, except a group (its icon comes from its
// children). Returns [{ path, entity }].
export function iconSources(menu) {
  const out = []
  walkMenu(menu, (node) => {
    const raw = node.raw || {}
    if (node.type !== 'group' && typeof raw.entity === 'string' && ENTITY_ID.test(raw.entity)) {
      out.push({ path: node.path, entity: raw.entity })
    }
  })
  return out
}

export const ICON_KEY_SUFFIX = '#icon'

// menu: the output of parseMenu(). Returns { template, paths, iconPaths }.
// template is null when no item has a state or an icon source.
// onlyPaths: optional list of paths; the template then has only these items
// (CALL reads the state of one item again).
export function buildStateTemplate(menu, onlyPaths) {
  let sources = stateSources(menu)
  let icons = iconSources(menu)
  if (Array.isArray(onlyPaths)) {
    sources = sources.filter((s) => onlyPaths.indexOf(s.path) !== -1)
    icons = icons.filter((s) => onlyPaths.indexOf(s.path) !== -1)
  }
  if (sources.length === 0 && icons.length === 0) return { template: null, paths: [], iconPaths: [] }
  let t = '{% set hm_ns = namespace(d={}) %}'
  for (const s of sources) {
    if (s.type === 'template') {
      t += '{% set hm_v %}' + s.content + '{% endset %}'
      t += '{% set hm_ns.d = dict(hm_ns.d, **{' + lit(s.path) + ': hm_v}) %}'
    } else {
      t += '{% set hm_ns.d = dict(hm_ns.d, **{' + lit(s.path) + ': states(' + lit(s.entity) + ')}) %}'
    }
  }
  for (const s of icons) {
    t += '{% set hm_ns.d = dict(hm_ns.d, **{' + lit(s.path + ICON_KEY_SUFFIX) + ': state_attr(' + lit(s.entity) + ', "icon")}) %}'
  }
  t += '{{ hm_ns.d | tojson }}'
  return { template: t, paths: sources.map((s) => s.path), iconPaths: icons.map((s) => s.path) }
}

// body: the answer of POST /api/template, a string or an already parsed object.
// Returns a plain object { path: value }.
export function parseStateResult(body) {
  let data = body
  if (typeof body === 'string') {
    try {
      data = JSON.parse(body)
    } catch (e) {
      throw haError(ERROR_CODES.BAD_BODY, { message: 'template result is not JSON' })
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw haError(ERROR_CODES.BAD_BODY, { message: 'template result is not an object' })
  }
  return data
}

function asText(value) {
  if (value === undefined || value === null) return ''
  return typeof value === 'string' ? value : String(value)
}

// The states for the watch, from the parsed template result.
// Returns { path: record }:
//   template: { state, color, lead }  (emoji removed, see emoji.js)
//   toggle:   { state, on }           (state is the raw HA state, for example "on")
//   and icon, glyph when the entity has an MDI icon of the app font in HA
//   (the record replaces the icon of the rules, menu.js toWatchItem)
// A path with no value in the result gets no record.
export function decorateStates(menu, result) {
  const out = {}
  for (const s of stateSources(menu)) {
    if (!Object.prototype.hasOwnProperty.call(result, s.path)) continue
    const value = asText(result[s.path]).trim()
    if (s.type === 'template') {
      out[s.path] = splitEmoji(value)
    } else {
      out[s.path] = { state: value, on: value === 'on' }
    }
  }
  for (const s of iconSources(menu)) {
    const icon = iconFromHa(result[s.path + ICON_KEY_SUFFIX])
    if (icon === null) continue
    out[s.path] = Object.assign(out[s.path] || {}, { icon: icon, glyph: glyphOf(icon) })
  }
  return out
}
