// The ctx of each watch request, the watch key and the request id
// (ha-integration/DESIGN.md 2, 8.2, 8.5). No @zos imports here: the page
// gives the device info (getDeviceInfo() of @zos/device).

// The version of the app. tests/app-json.test.mjs checks that app.json has
// the same values. The cache keeps APP_BUILD, and the card compares it with
// its own (card-model.js, "Restart the watch").
export const APP_VERSION = '1.0.0'
export const APP_BUILD = 2

// The watch key: FNV-1a 32 bit of the uuid of the watch, 8 hex characters.
// It separates 2 watches of one user. It is not the uuid.
export function watchKey(uuid) {
  const s = uuid === undefined || uuid === null ? '' : String(uuid)
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i) & 0xff
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return ('00000000' + (h >>> 0).toString(16)).slice(-8)
}

// params.ctx of a request. info: the result of getDeviceInfo(), or null.
// A watch with no uuid gets the key of '' (all such watches share it). An
// unknown deviceSource is null: the Side Service then sends no
// X-HA-Menu-Device header, and HA stores the model as unknown.
export function makeCtx(info) {
  const i = info && typeof info === 'object' ? info : {}
  const src = typeof i.deviceSource === 'number' && isFinite(i.deviceSource) && i.deviceSource > 0 ? i.deviceSource : null
  return { src: src, wid: watchKey(i.uuid), app: APP_VERSION, build: APP_BUILD }
}

// The request id of one user action: <wid>-<now base 36>-<6 random
// characters base 36>. A retry sends the same id; a new tap makes a new
// one. rand(): Math.random (the tests give a fake). No getRandomValues: it
// needs API 5.0.
export function makeRequestId(wid, now, rand) {
  const r = typeof rand === 'function' ? rand : Math.random
  let tail = ''
  while (tail.length < 6) tail += Math.floor(r() * 36).toString(36)
  const key = /^[0-9a-f]{8}$/.test(String(wid)) ? String(wid) : '00000000'
  return key + '-' + Math.floor(now).toString(36) + '-' + tail.slice(0, 6)
}
