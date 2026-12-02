import { BasePage } from '@zeppos/zml/base-page'

import { listPage } from '../common/list-page.js'

// Home screen: the items of menu.json with their states (screens.json "home").
// The list, the keys and the requests are in ../common/.
Page(BasePage(listPage({ home: true })))
