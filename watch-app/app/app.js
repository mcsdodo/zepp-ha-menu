import { BaseApp } from '@zeppos/zml/base-app'

// BaseApp is required: the zml page plugin takes the messaging object
// from getApp()._options.globalData.
App(
  BaseApp({
    globalData: {},
    onCreate() {},
    onDestroy() {}
  })
)
