// A page must not use a field name that zml puts on the page.
//
// The pages are made with BasePage of @zeppos/zml (dist/zml-page.js). Its
// plugins put members on each page: methods such as call() and request(),
// and fields such as this.state.messaging. A page field with the same name
// breaks the page on the watch: this.call = createItemCall(...) gave
// "not a function" on the cover and select screens, because the page still
// had the call() of zml. The other tests run the pages with a stub BasePage,
// so they cannot see this. This test reads the names from zml itself.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const APP = join(HERE, '..', 'app')
const ZML = join(APP, 'node_modules', '@zeppos', 'zml', 'dist', 'zml-page.js')

// The life cycle hooks: a page defines them on purpose.
const HOOKS = new Set(['build', 'onInit', 'onDestroy', 'onPause', 'onResume', 'onCreate', 'constructor'])

function zmlNames() {
  const src = readFileSync(ZML, 'utf8')
  const names = new Set()
  for (const m of src.matchAll(/this\.([A-Za-z_]\w*)/g)) names.add(m[1])
  for (const m of src.matchAll(/[,{]\s*([A-Za-z_]\w*)\s*\([\w,.={}[\]]*\)\s*\{/g)) names.add(m[1])
  for (const h of HOOKS) names.delete(h)
  return names
}

function pageFiles(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...pageFiles(p))
    else if (name.endsWith('.js')) out.push(p)
  }
  return out
}

test('zml names: the list from zml has the names that broke pages', () => {
  const names = zmlNames()
  for (const n of ['call', 'request', 'messaging', 'state']) assert.ok(names.has(n), 'zml-page.js has ' + n)
})

test('zml names: no page assigns a field with a zml member name', () => {
  const names = zmlNames()
  const bad = []
  for (const f of pageFiles(join(APP, 'page'))) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(/this\.([A-Za-z_]\w*)\s*=[^=]/g)) {
      if (names.has(m[1])) bad.push(f.slice(APP.length + 1) + ': this.' + m[1])
    }
  }
  assert.deepEqual(bad, [])
})
