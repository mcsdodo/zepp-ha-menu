import { BasePage } from '@zeppos/zml/base-page'

import { listPage } from '../common/list-page.js'

// Home screen: the top-level items of the menu with their records, and the
// home chips (screens.json "home", "chips"). The router params can carry
// the item of a card tile: push({ url: 'page/home/index.page', params:
// '{"focus":"k3f9aa"}' }). The list, the keys and the requests are in
// ../common/.
Page(BasePage(listPage({ home: true })))
