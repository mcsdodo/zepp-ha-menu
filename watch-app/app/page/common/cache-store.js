import { LocalStorage } from '@zos/storage'
import { connectStatus } from '@zos/ble'

import { loadCache, saveCache, clearCache } from '../../shared/cache.js'

// The localStorage of the app (API_LEVEL 3.0 class, LocalStorage doc;
// permission device:os.local_storage in app.json). One instance for the app
// session. An error of the storage gives no cache, and the page goes on.
let storage = null

function getStorage() {
  if (!storage) storage = new LocalStorage()
  return storage
}

export function readCache() {
  try {
    return loadCache(getStorage())
  } catch (e) {
    return null
  }
}

export function writeCache(menu, at) {
  try {
    return saveCache(getStorage(), menu, at)
  } catch (e) {
    return false
  }
}

export function dropCache() {
  try {
    return clearCache(getStorage())
  } catch (e) {
    return false
  }
}

// The cache of shared/session.js: { write(menu, at), clear() }.
export const CACHE_IO = { write: writeCache, clear: dropCache }

// connectStatus() of @zos/ble (API_LEVEL 2.0): true when the phone is
// connected. If the call fails, the page assumes a connection, so that a
// request is sent and its error tells the reason.
export function phoneConnected() {
  try {
    return connectStatus() !== false
  } catch (e) {
    return true
  }
}
