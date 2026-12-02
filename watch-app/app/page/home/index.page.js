import * as hmUI from '@zos/ui'
import { log as Logger } from '@zos/utils'
import { BasePage } from '@zeppos/zml/base-page'

import {
  TITLE_TEXT_STYLE,
  STATUS_TEXT_STYLE,
  SCROLL_LIST
} from 'zosLoader:./index.page.[pf].layout.js'
import { buildScreen, scrollListData } from '../../shared/list-model.js'
import { METHODS, MENU_TIMEOUT_MS } from '../../shared/messages.js'
import { TEXTS, errorText } from '../../shared/texts.js'

const logger = Logger.getLogger('ha-menu-home')

// Home screen: the menu title and the item names in a scrolling list.
// M1 has no states, no actions, no cache and no error strips. A failed
// request shows one line of text in place of the list.
Page(
  BasePage({
    state: {
      destroyed: false,
      built: false,
      screen: null, // { title, rows } from shared/list-model.js
      status: TEXTS.loading,
      titleText: null,
      statusText: null,
      scrollList: null
    },

    onInit() {
      // Guard: router back() runs onInit and build of this page again. If the
      // runtime keeps the same state object (not verified), old values such as
      // destroyed: true must not stop the render, so reset them here.
      Object.assign(this.state, {
        destroyed: false,
        built: false,
        screen: null,
        status: TEXTS.loading,
        titleText: null,
        statusText: null,
        scrollList: null
      })
      this.loadMenu()
    },

    build() {
      this.state.titleText = hmUI.createWidget(hmUI.widget.TEXT, TITLE_TEXT_STYLE)
      this.state.statusText = hmUI.createWidget(hmUI.widget.TEXT, STATUS_TEXT_STYLE)
      this.state.built = true
      this.render()
    },

    onDestroy() {
      this.state.destroyed = true
    },

    loadMenu() {
      this.request({ method: METHODS.MENU }, { timeout: MENU_TIMEOUT_MS })
        .then((menu) => {
          const screen = buildScreen(menu, '')
          this.state.screen = screen
          this.state.status = screen && screen.rows.length ? '' : TEXTS.emptyMenu
          this.render()
        })
        .catch((err) => {
          logger.log('MENU failed: ' + (err && err.code))
          this.state.status = errorText(err)
          this.render()
        })
    },

    onRowClick(index) {
      // M2 opens the group screen, M3 runs the action. M1 does nothing.
      const row = this.state.screen && this.state.screen.rows[index]
      logger.log('row click ' + (row ? row.path : index))
    },

    render() {
      if (this.state.destroyed || !this.state.built) return
      const { screen, status } = this.state

      this.state.titleText.setProperty(hmUI.prop.TEXT, screen ? screen.title : '')
      this.state.statusText.setProperty(hmUI.prop.TEXT, status)
      this.state.statusText.setProperty(hmUI.prop.VISIBLE, !!status)

      const rows = screen ? screen.rows : []
      if (!rows.length) {
        if (this.state.scrollList) this.state.scrollList.setProperty(hmUI.prop.VISIBLE, false)
        return
      }
      const data = scrollListData(rows)
      if (this.state.scrollList) {
        this.state.scrollList.setProperty(hmUI.prop.UPDATE_DATA, { ...data, on_page: 1 })
        this.state.scrollList.setProperty(hmUI.prop.VISIBLE, true)
      } else {
        this.state.scrollList = hmUI.createWidget(hmUI.widget.SCROLL_LIST, {
          ...SCROLL_LIST,
          ...data,
          on_page: 1,
          item_click_func: (list, index) => this.onRowClick(index)
        })
      }
    }
  })
)
