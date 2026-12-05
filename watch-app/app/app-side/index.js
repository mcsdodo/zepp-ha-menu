import { BaseSideService, settingsLib } from '@zeppos/zml/base-side'

import { createRequestHandler } from '../shared/side-handler.js'
import { toPlainError } from '../shared/errors.js'
import { createTestRunner } from '../shared/settings-test.js'

// Side Service: all HTTP calls to the HA Menu integration. The logic is in
// shared/side-handler.js, so Node tests can run it with a mock fetch.
// Do not log settings values: the token is one of them.

AppSideService(
  BaseSideService({
    onInit() {
      const getItem = (key) => settingsLib.getItem(key)
      const setItem = (key, value) => settingsLib.setItem(key, value)
      this.handler = createRequestHandler({
        getItem: getItem,
        setItem: setItem,
        fetch: (opts) => this.fetch(opts)
      })
      this.tester = createTestRunner({
        getItem: getItem,
        setItem: setItem,
        run: () => this.handler.test()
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
    // a settings change, so it must exist. Its argument is not used: the
    // runner compares the ids of the test request and the test result
    // (shared/settings-test.js), so its own write of the result does nothing.
    onSettingsChange() {
      this.checkTest()
    },

    onRun() {
      this.checkTest()
    },

    checkTest() {
      if (!this.tester) return
      this.tester.check().catch(() => {
        // the runner writes its errors into the result
      })
    },

    onDestroy() {}
  })
)
