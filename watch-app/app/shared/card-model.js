// The content of the shortcut card (SPEC.md, "Shortcut card";
// ha-integration/DESIGN.md 8.7), from the watch cache. The card cannot read
// HA, so the states are as old as the last answer that the app got.
// No @zos imports here, and no import of the full MDI_GLYPHS table.
//
// cardOf(cache, now, t, build): null when there is no cache, else
//   { title, age, old, restart, demo, tiles, select }
//   title:   card.title of the menu, else "HA Menu"
//   age:     "3 h ago", '' when the states have no time
//   old:     the states are OLD_MS or older (or have no time): no colors
//   restart: the cache comes from another build of the app ("Restart the watch")
//   demo:    the menu is the demo (the line "Demo")
//   tile:    { id, type, name, sub, tone, bad, grey, glyph, act, page }
//     act:   'call' (action, toggle: the action screen sends the call),
//            'pin' (an item with a PIN: the PIN screen), 'group' (open the
//            group screen), 'screen' (cover, level, select, info with
//            history: the screen of the item), 'app' (open a watch app),
//            'open' (open the app on the item: info with no history, or a
//            grey tile), 'home' (the tile "More": the home screen)
//     page:  { url, params } of 'open' and 'group' (list-model.js itemPageOf)
//   select:  the tile of card.select (the SELECT key, DESIGN.md 8.7): the
//            item at all levels, as a tile; null for "", no field, or an id
//            that is not in the cache (the card then opens the home screen)
// The tiles: the ids of card.tiles, looked up at all levels (an id that is
// not in the cache is skipped); an empty card.tiles gives the first
// CARD_ITEMS items of the menu. Then the tile "More".

import { rowFor, ROW_KINDS, findItem, itemPageOf, groupCount, GROUP_PAGE, HOME_PAGE } from './list-model.js'
import { ageText, groupTileText } from './texts.js'
import { LOGO_GLYPH } from './assets.js'
import { APP_BUILD } from './ctx.js'

export const OLD_MS = 10 * 60 * 1000
export const CARD_ITEMS = 3

// The items of the tiles.
export function tileItems(menu) {
  if (!menu || !Array.isArray(menu.items)) return []
  const ids = menu.card && Array.isArray(menu.card.tiles) ? menu.card.tiles : []
  if (ids.length === 0) return menu.items.slice(0, CARD_ITEMS)
  const out = []
  for (const id of ids.slice(0, CARD_ITEMS)) {
    const it = findItem(menu, id)
    if (it) out.push(it)
  }
  return out
}

function actOf(item, row) {
  if (item.visible === false) return 'open'
  switch (item.type) {
    case 'action':
    case 'toggle':
      return row.pin ? 'pin' : 'call'
    case 'group':
      return 'group'
    case 'cover':
    case 'level':
    case 'select':
      return 'screen'
    case 'info':
      return item.history === true ? 'screen' : 'open'
    case 'app':
      return 'app'
    default:
      return 'open'
  }
}

function tileOf(menu, item, old, t) {
  const row = rowFor(item, t)
  const grey = item.visible === false
  let sub = row.sub
  // The hint "tap" of an action does not show: the tile is too small for it.
  if (item.type === 'action' && !(typeof item.state === 'string' && item.state)) sub = ''
  if (row.kind === ROW_KINDS.group) {
    const c = groupCount(item)
    sub = typeof item.state === 'string' && item.state ? item.state : c.all > 0 ? groupTileText(c.on, c.all, t) : ''
  }
  if (grey) sub = ''
  const tone = old || grey || !sub ? 'muted' : row.tone
  const act = actOf(item, row)
  let page = null
  if (act === 'open') page = itemPageOf(menu, item.id)
  else if (act === 'group') page = { url: GROUP_PAGE, params: JSON.stringify({ id: item.id }) }
  return {
    id: item.id,
    type: item.type,
    name: row.name,
    sub: sub,
    tone: tone,
    bad: tone === 'bad',
    grey: grey,
    glyph: row.glyph,
    act: act,
    page: page
  }
}

// The item of the SELECT key (card.select), or null.
function selectItem(menu) {
  const id = menu.card && typeof menu.card.select === 'string' ? menu.card.select : ''
  return id ? findItem(menu, id) : null
}

// The tile that opens the app. It has no state, so it is grey.
function moreTile(t) {
  return {
    id: '',
    type: '',
    name: t('cardMore'),
    sub: t('appName'),
    tone: 'muted',
    bad: false,
    grey: false,
    glyph: LOGO_GLYPH,
    act: 'home',
    page: { url: HOME_PAGE, params: '' }
  }
}

// build: the app version code of the card (default: ctx.js APP_BUILD).
export function cardOf(cache, now, t, build) {
  if (!cache || !cache.menu || !Array.isArray(cache.menu.items) || !cache.menu.items.length) return null
  const menu = cache.menu
  const age = typeof cache.at === 'number' ? now - cache.at : null
  const old = age === null || age >= OLD_MS
  const own = typeof build === 'number' ? build : APP_BUILD
  const title = menu.card && typeof menu.card.title === 'string' && menu.card.title ? menu.card.title : t('appName')
  return {
    title: title,
    age: age === null ? '' : ageText(age, t),
    old: old,
    restart: cache.build !== own,
    demo: !!(menu.phone && menu.phone.demo === true),
    tiles: tileItems(menu)
      .map((it) => tileOf(menu, it, old, t))
      .concat([moreTile(t)]),
    select: selectItem(menu) ? tileOf(menu, selectItem(menu), old, t) : null
  }
}
