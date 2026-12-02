import { BasePage } from '@zeppos/zml/base-page'

import { listPage } from '../common/list-page.js'

// Group screen: the items of one group, with a back button in the title
// (screens.json "group"). The router params carry the group path:
// push({ url: 'page/group/index.page', params: '{"path":"4"}' }).
Page(BasePage(listPage({ home: false })))
