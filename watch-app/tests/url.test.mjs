import { test } from 'node:test'
import assert from 'node:assert/strict'

import { joinUrl, normalizeBaseUrl, baseUrls } from '../app/shared/url.js'

test('joinUrl joins base and relative path with one slash', () => {
  const want = 'https://homeassistant.example.com/local/garmin/menu.json'
  assert.equal(joinUrl('https://homeassistant.example.com', '/local/garmin/menu.json'), want)
  assert.equal(joinUrl('https://homeassistant.example.com/', '/local/garmin/menu.json'), want)
  assert.equal(joinUrl('https://homeassistant.example.com//', 'local/garmin/menu.json'), want)
  assert.equal(joinUrl(' https://homeassistant.example.com ', ' /local/garmin/menu.json '), want)
})

test('joinUrl keeps a path prefix of the base', () => {
  assert.equal(joinUrl('http://10.0.0.5:8123/ha', '/api/template'), 'http://10.0.0.5:8123/ha/api/template')
})

test('joinUrl returns an absolute path as it is', () => {
  assert.equal(joinUrl('https://a.example', 'http://b.example/m.json'), 'http://b.example/m.json')
  assert.equal(joinUrl('', 'HTTPS://b.example/m.json'), 'HTTPS://b.example/m.json')
})

test('joinUrl with a bad base gives an empty string', () => {
  assert.equal(joinUrl('homeassistant.example.com', '/x'), '')
  assert.equal(joinUrl('', '/x'), '')
  assert.equal(joinUrl(undefined, '/x'), '')
  assert.equal(joinUrl('https://a.example', ''), 'https://a.example')
})

test('normalizeBaseUrl', () => {
  assert.equal(normalizeBaseUrl('https://a.example/'), 'https://a.example')
  assert.equal(normalizeBaseUrl('ftp://a.example'), '')
  assert.equal(normalizeBaseUrl(null), '')
})

test('baseUrls: first, then second, no empty and no duplicate', () => {
  assert.deepEqual(baseUrls({ haUrl: 'https://a.example', haUrl2: '' }), ['https://a.example'])
  assert.deepEqual(baseUrls({ haUrl: 'https://a.example/', haUrl2: 'https://b.example' }), [
    'https://a.example',
    'https://b.example'
  ])
  assert.deepEqual(baseUrls({ haUrl: 'https://a.example', haUrl2: 'https://a.example/' }), ['https://a.example'])
  assert.deepEqual(baseUrls({ haUrl: 'nope', haUrl2: '' }), [])
})
