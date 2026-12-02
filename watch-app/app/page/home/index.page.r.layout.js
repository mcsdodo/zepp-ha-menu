import * as hmUI from '@zos/ui'
import { getDeviceInfo } from '@zos/device'
import { px } from '@zos/utils'

import { ROW_KINDS } from '../../shared/list-model.js'

export const { width: DEVICE_WIDTH, height: DEVICE_HEIGHT } = getDeviceInfo()

// Round 480 x 480 screen. Black background, orange accent (SITREP Edit face).
export const COLORS = {
  text: 0xffffff,
  sub: 0x9a9a9a,
  grey: 0x6a6a6a,
  accent: 0xff7a00,
  rowBg: 0x1c1c1c
}

const LIST_X = px(50)
const LIST_W = DEVICE_WIDTH - px(50) * 2
const ROW_H = px(96)

export const TITLE_TEXT_STYLE = {
  x: px(80),
  y: px(36),
  w: DEVICE_WIDTH - px(80) * 2,
  h: px(56),
  color: COLORS.accent,
  text_size: px(36),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  text_style: hmUI.text_style.ELLIPSIS,
  text: ''
}

export const STATUS_TEXT_STYLE = {
  x: px(60),
  y: px(180),
  w: DEVICE_WIDTH - px(60) * 2,
  h: px(120),
  color: COLORS.sub,
  text_size: px(32),
  align_h: hmUI.align.CENTER_H,
  align_v: hmUI.align.CENTER_V,
  text_style: hmUI.text_style.WRAP,
  text: ''
}

function nameView(color, h) {
  return {
    x: px(24),
    y: 0,
    w: LIST_W - px(24) - px(56),
    h: h,
    key: 'name',
    color: color,
    text_size: px(32),
    align_h: hmUI.align.LEFT,
    align_v: hmUI.align.CENTER_V
  }
}

// One item_config type for each row kind of shared/list-model.js.
export const SCROLL_LIST = {
  x: LIST_X,
  y: px(100),
  w: LIST_W,
  h: DEVICE_HEIGHT - px(100),
  item_space: px(10),
  item_config: [
    {
      type_id: ROW_KINDS.item,
      item_height: ROW_H,
      item_bg_color: COLORS.rowBg,
      item_bg_radius: px(24),
      text_view: [nameView(COLORS.text, ROW_H)],
      text_view_count: 1
    },
    {
      type_id: ROW_KINDS.group,
      item_height: ROW_H,
      item_bg_color: COLORS.rowBg,
      item_bg_radius: px(24),
      text_view: [
        nameView(COLORS.text, ROW_H),
        {
          x: LIST_W - px(56),
          y: 0,
          w: px(40),
          h: ROW_H,
          key: 'more',
          color: COLORS.accent,
          text_size: px(36),
          align_h: hmUI.align.CENTER_H,
          align_v: hmUI.align.CENTER_V
        }
      ],
      text_view_count: 2
    },
    {
      type_id: ROW_KINDS.unsupported,
      item_height: ROW_H,
      item_bg_color: COLORS.rowBg,
      item_bg_radius: px(24),
      text_view: [
        nameView(COLORS.grey, px(56)),
        {
          x: px(24),
          y: px(50),
          w: LIST_W - px(48),
          h: px(36),
          key: 'sub',
          color: COLORS.grey,
          text_size: px(24),
          align_h: hmUI.align.LEFT,
          align_v: hmUI.align.CENTER_V
        }
      ],
      text_view_count: 2
    }
  ],
  item_config_count: 3
}
