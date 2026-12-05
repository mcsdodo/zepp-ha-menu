// The content of the shortcut card (SPEC.md, "Shortcut card"), from the watch
// cache. The card cannot read HA, so the states are as old as the last answer
// that the app got. No @zos imports here.
//
// cardOf(cache, now): null when there is no cache, else { age, old, tiles }
//   age:   "pred 3 h", '' when the states have no time
//   old:   the states are OLD_MS or older (or have no time): no colors
//   tile:  { path, group, name, sub, tone, bad, glyph, act }
//   act:   'call' (a tap opens the action screen, which sends the call),
//          'open' (a group), 'none' (a tap opens the app on the item) or
//          'home' (the tile "Ďalšie": a tap opens the home screen)
// The tiles: the first CARD_ITEMS items of the menu, then the tile "Ďalšie"
// (decided by the operator 2026-12-05).

import { rowFor, ROW_KINDS } from './list-model.js'
import { ageText, TEXTS } from './texts.js'
import { LOGO_GLYPH } from './assets.js'

export const OLD_MS = 10 * 60 * 1000
export const CARD_ITEMS = 3

// The state line of a tile. The hint "ťukni" of a tap item does not show:
// the tile is too small for it. A group shows only "2 z 5".
function subOf(item, row) {
  if (item.type === 'tap') return ''
  if (row.kind === ROW_KINDS.group) return row.sub.replace(' ' + TEXTS.toggleOn, '')
  return row.sub
}

function tileOf(item, old) {
  const row = rowFor(item)
  const sub = subOf(item, row)
  const tone = old || !sub ? 'muted' : row.tone
  return {
    path: row.path,
    group: row.kind === ROW_KINDS.group,
    name: row.name,
    sub: sub,
    tone: tone,
    bad: tone === 'bad',
    glyph: row.glyph,
    act: row.action
  }
}

// The tile that opens the app. It has no state, so it is grey.
const MORE_TILE = {
  path: '',
  group: false,
  name: TEXTS.cardMore,
  sub: TEXTS.appName,
  tone: 'muted',
  bad: false,
  glyph: LOGO_GLYPH,
  act: 'home'
}

export function cardOf(cache, now) {
  if (!cache || !cache.menu || !cache.menu.items.length) return null
  const age = cache.at === null ? null : now - cache.at
  const old = age === null || age >= OLD_MS
  return {
    age: age === null ? '' : ageText(age),
    old: old,
    tiles: cache.menu.items.slice(0, CARD_ITEMS).map((it) => tileOf(it, old)).concat([MORE_TILE])
  }
}
