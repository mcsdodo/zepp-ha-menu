import { BasePage } from '@zeppos/zml/base-page'

import { listPage } from '../common/list-page.js'

// Group screen: the items of one group, with a back button in the title
// (screens.json "group"). The router params carry the group id, and the
// item of a card tile: push({ url: 'page/group/index.page', params:
// '{"id":"g5h7hh","focus":"a1z9ii"}' }).
Page(BasePage(listPage({ home: false })))
