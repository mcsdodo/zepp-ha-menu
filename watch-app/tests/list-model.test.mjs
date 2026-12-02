import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import { buildScreen, scrollListData, ROW_KINDS } from '../app/shared/list-model.js'
import { parseMenu, toWatchMenu } from '../app/shared/menu.js'
import { FIXTURE_MENU } from './mock_ha.mjs'

const watchMenu = toWatchMenu(parseMenu(readFileSync(FIXTURE_MENU, 'utf8')))

test('home screen: title and one row for each top-level item', () => {
  const screen = buildScreen(watchMenu, '')
  assert.equal(screen.title, 'Home')
  assert.deepEqual(
    screen.rows.map((r) => [r.path, r.name, r.kind, r.more]),
    [
      ['0', 'Garáž', ROW_KINDS.item, ''],
      ['1', 'Auto', ROW_KINDS.item, ''],
      ['2', 'Front door', ROW_KINDS.item, ''],
      ['3', 'TV', ROW_KINDS.item, ''],
      ['4', 'Kids room', ROW_KINDS.group, '>']
    ]
  )
})

test('group screen (for M2): title and its children', () => {
  const screen = buildScreen(watchMenu, '4')
  assert.equal(screen.title, 'Kids room')
  assert.equal(screen.rows.length, 5)
  assert.equal(screen.rows[4].path, '4/4')
  assert.equal(buildScreen(watchMenu, '3'), null, 'a non-group path has no screen')
  assert.equal(buildScreen(watchMenu, '9'), null)
  assert.equal(buildScreen(null, ''), null)
})

test('an unsupported item is a grey row with "nepodporované"', () => {
  const screen = buildScreen({ title: 't', items: [{ path: '0', name: 'x', type: 'numeric' }] }, '')
  assert.equal(screen.rows[0].kind, ROW_KINDS.unsupported)
  assert.equal(screen.rows[0].sub, 'nepodporované')
})

test('scrollListData: closed intervals for each run of the same kind', () => {
  const rows = buildScreen(watchMenu, '').rows
  const d = scrollListData(rows)
  assert.equal(d.data_count, 5)
  assert.deepEqual(d.data_array[4], { name: 'Kids room', sub: '', more: '>' })
  assert.deepEqual(d.data_type_config, [
    { start: 0, end: 3, type_id: ROW_KINDS.item },
    { start: 4, end: 4, type_id: ROW_KINDS.group }
  ])
  assert.equal(d.data_type_config_count, 2)
})

test('scrollListData: mixed kinds and an empty list', () => {
  const k = ROW_KINDS
  const rows = [k.item, k.group, k.group, k.unsupported, k.item].map((kind, i) => ({ kind, name: 'n' + i, sub: '', more: '' }))
  assert.deepEqual(scrollListData(rows).data_type_config, [
    { start: 0, end: 0, type_id: k.item },
    { start: 1, end: 2, type_id: k.group },
    { start: 3, end: 3, type_id: k.unsupported },
    { start: 4, end: 4, type_id: k.item }
  ])
  const empty = scrollListData([])
  assert.equal(empty.data_count, 0)
  assert.equal(empty.data_type_config_count, 0)
})
