import { test } from 'node:test'
import assert from 'node:assert/strict'

import { joinUrl, normalizeBaseUrl, baseUrls, isValidAddress } from '../app/shared/url.js'

test('joinUrl joins base and relative path with one slash', () => {
  const want = 'https://ha.example/api/ha_menu/info'
  assert.equal(joinUrl('https://ha.example', '/api/ha_menu/info'), want)
  assert.equal(joinUrl('https://ha.example/', '/api/ha_menu/info'), want)
  assert.equal(joinUrl('https://ha.example//', 'api/ha_menu/info'), want)
  assert.equal(joinUrl(' https://ha.example ', ' /api/ha_menu/info '), want)
})

test('joinUrl returns an absolute path as it is, and a bad base gives an empty string', () => {
  assert.equal(joinUrl('https://a.example', 'http://b.example/m.json'), 'http://b.example/m.json')
  assert.equal(joinUrl('ftp://a.example', '/x'), '')
  assert.equal(joinUrl('', '/x'), '')
})

test('normalizeBaseUrl', () => {
  assert.equal(normalizeBaseUrl('https://a.example/'), 'https://a.example')
  assert.equal(normalizeBaseUrl('a.example'), '')
  assert.equal(normalizeBaseUrl(null), '')
})

test('baseUrls: first, then second, no empty and no duplicate', () => {
  assert.deepEqual(baseUrls({ haUrl: 'http://a:8123', haUrl2: 'https://b' }), ['http://a:8123', 'https://b'])
  assert.deepEqual(baseUrls({ haUrl: '', haUrl2: 'https://b' }), ['https://b'])
  assert.deepEqual(baseUrls({ haUrl: 'https://b/', haUrl2: 'https://b' }), ['https://b'])
  assert.deepEqual(baseUrls({ haUrl: 'https://a', haUrl2: 'https://b/lovelace/0' }), ['https://a'], 'a bad address is not used')
  assert.deepEqual(baseUrls({ haUrl: 'a.example', haUrl2: 'https://b' }), ['https://b'])
})

test('isValidAddress: http(s)://host[:port] with an optional / at the end', () => {
  for (const ok of [
    'https://homeassistant.local:8123',
    'http://192.168.1.10:8123/',
    'https://ha.example',
    'HTTPS://HA.EXAMPLE',
    'http://[fe80::1]:8123',
    'http://localhost'
  ]) {
    assert.equal(isValidAddress(ok), true, ok)
  }
  for (const bad of [
    '',
    'homeassistant.local:8123',
    'ftp://ha.example',
    'https://ha.example/path',
    'https://ha.example:0',
    'https://ha.example:99999',
    'https://ha example',
    'https://-ha.example',
    'https://ha.example?x=1',
    'https://user@ha.example'
  ]) {
    assert.equal(isValidAddress(bad), false, bad)
  }
})
