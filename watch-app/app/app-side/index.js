import { BaseSideService, settingsLib } from '@zeppos/zml/base-side'

import { createRequestHandler } from '../shared/side-handler.js'
import { toPlainError } from '../shared/errors.js'

// Side Service: all HTTP calls to Home Assistant. The logic is in
// shared/side-handler.js, so Node tests can run it with a mock fetch.
// Do not log settings values: the token is one of them.

AppSideService(
  BaseSideService({
    onInit() {
      this.handler = createRequestHandler({
        getItem: (key) => settingsLib.getItem(key),
        fetch: (opts) => this.fetch(opts)
      })
    },

    onRequest(req, res) {
      let done = false
      const answer = (err, data) => {
        if (done) return
        done = true
        if (err) res(toPlainError(err))
        else res(null, data)
      }
      try {
        this.handler.handle(req).then(
          (data) => answer(null, data),
          (err) => answer(err)
        )
      } catch (err) {
        answer(err)
      }
    },

    // zml calls this with no check when the Side Service starts because of
    // a settings change, so it must exist. M1 has nothing to do here.
    // Later: run the Test button request (SETTINGS_KEYS.testRequest).
    onSettingsChange() {},

    onRun() {},

    onDestroy() {}
  })
)
