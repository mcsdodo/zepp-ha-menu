import {
  onKey,
  KEY_UP,
  KEY_DOWN,
  KEY_SELECT,
  KEY_BACK,
  KEY_EVENT_CLICK,
  KEY_EVENT_LONG_PRESS,
  KEY_EVENT_PRESS,
  KEY_EVENT_RELEASE,
  KEY_EVENT_DOUBLE_CLICK
} from '@zos/interaction'

// Maps the @zos/interaction constants to the names of shared/key-nav.js.
// The numeric values of the constants are in no source, so compare with the
// imported constants only.
function keyName(key) {
  if (key === KEY_UP) return 'up'
  if (key === KEY_DOWN) return 'down'
  if (key === KEY_SELECT) return 'select'
  if (key === KEY_BACK) return 'back'
  return 'other'
}

function eventName(ev) {
  if (ev === KEY_EVENT_CLICK) return 'click'
  if (ev === KEY_EVENT_LONG_PRESS) return 'long'
  if (ev === KEY_EVENT_PRESS) return 'press'
  if (ev === KEY_EVENT_RELEASE) return 'release'
  if (ev === KEY_EVENT_DOUBLE_CLICK) return 'double'
  return 'other'
}

// Registers the key callback of a page. onKey has one registration: the
// last one wins, so each page calls this in build (the router builds a page
// again after back). The page does not call offKey in onDestroy: the next
// page registers its own callback, and isDead() makes the old callback keep
// the system default.
//
// nav: from createKeyNav() (shared/key-nav.js). onError(e): show the error.
export function bindKeys(nav, isDead, onError) {
  onKey({
    callback: (key, ev) => {
      if (isDead()) return false
      try {
        return nav.handle(keyName(key), eventName(ev))
      } catch (e) {
        onError(e)
        // BACK and the other defaults must still work after an error.
        return false
      }
    }
  })
}
