// The CSS of the panel. It uses the HA theme variables, so the page follows
// the light and the dark theme (the look of the design boards). The panel sets
// the attribute dark on its host from hass.themes.darkMode. The watch and
// card drawings use the fixed colors of the watch.

export const WATCH = {
  ok: '#3ddc84',
  bad: '#ff5a52',
  on: '#ff9933',
  muted: '#9aa0a6',
  row: '#16181b',
  circle: '#24272b',
  text: '#ffffff',
  icon: '#d6d9dc',
}

export const CSS = `
:host {
  display: block;
  min-height: 100%;
  background: var(--primary-background-color);
  color: var(--primary-text-color);
  font-family: var(--ha-font-family-body, Roboto, system-ui, sans-serif);
  font-size: 14px;
  --hm-card: var(--card-background-color, #fff);
  --hm-border: var(--divider-color, rgba(127, 127, 127, 0.3));
  --hm-muted: var(--secondary-text-color, #727272);
  --hm-accent: var(--primary-color, #03a9f4);
  --hm-field: var(--secondary-background-color, rgba(127, 127, 127, 0.08));
  --hm-ok: var(--success-color, #43a047);
  --hm-bad: var(--error-color, #db4437);
  --hm-warn: var(--warning-color, #ffa600);
  --hm-mono: var(--ha-font-family-code, 'Roboto Mono', ui-monospace, monospace);
  /* The tones ok, on and bad of a state on the page (the item list, the
     pills). The watch colors are too light on a light card, so the light
     theme uses darker colors (contrast 4.5:1 or more). The dark theme uses
     the watch colors. The watch and card drawings keep the watch colors. */
  --hm-tone-ok: #18753f;
  --hm-tone-on: #a64d00;
  --hm-tone-bad: #c62828;
  /* The text colors of a warning, a success and an error. The theme colors
     (--hm-warn, --hm-ok, --hm-bad) are too light for text on a light card,
     so the light theme uses darker colors (contrast 4.5:1 or more). The
     theme colors stay for borders. */
  --hm-warn-text: #8a5a00;
  --hm-ok-text: #18753f;
  --hm-bad-text: #c62828;
}
:host([dark]) {
  --hm-tone-ok: #3ddc84;
  --hm-tone-on: #ff9933;
  --hm-tone-bad: #ff5a52;
  --hm-warn-text: #ffa600;
  --hm-ok-text: #3ddc84;
  --hm-bad-text: #ff6b63;
}
* { box-sizing: border-box; }
h1, h2, h3 { margin: 0; font-weight: 500; }
h2 { font-size: 16px; }
h3 { font-size: 15px; }
p { margin: 0; line-height: 1.5; }
a { color: var(--hm-accent); }
input, select, textarea, button { font: inherit; color: inherit; }
input[type=text], input[type=number], input[type=password], input:not([type]), select, textarea {
  min-height: 40px; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--hm-border);
  background: var(--hm-field); color: var(--primary-text-color); width: 100%;
}
textarea { resize: vertical; field-sizing: content; max-height: 260px; }
input[type=checkbox] { width: 18px; height: 18px; accent-color: var(--hm-accent); }
.mono { font-family: var(--hm-mono); font-size: 13px; }
.muted { color: var(--hm-muted); }
.small { font-size: 13px; }
.warn-text { color: var(--hm-warn-text); }
.err-text { color: var(--hm-bad-text); white-space: pre-line; }
.ok-text { color: var(--hm-ok-text); }
.hidden { display: none !important; }

.top { position: sticky; top: 0; z-index: 3; background: var(--app-header-background-color, var(--hm-card)); color: var(--app-header-text-color, var(--primary-text-color)); border-bottom: 1px solid var(--hm-border); }
.top-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 20px; padding: 10px 24px; min-height: 56px; }
.top h1 { font-size: 20px; }
.menu-btn { display: none; border: 0; background: transparent; padding: 8px; border-radius: 50%; cursor: pointer; color: inherit; }
:host([narrow]) .menu-btn { display: inline-flex; }
:host([narrow]) .top-row { padding: 8px 12px; }
.tabs { display: flex; gap: 4px; flex-wrap: wrap; }
.tab { height: 38px; padding: 0 16px; border-radius: 19px; border: 0; background: transparent; color: inherit; font-weight: 500; cursor: pointer; }
.tab[aria-selected=true] { background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.18); color: var(--hm-accent); }
.top-actions { margin-left: auto; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.dirty-note { color: var(--hm-warn-text); font-size: 13px; }

.btn { height: 38px; padding: 0 16px; border-radius: 19px; border: 1px solid var(--hm-border); background: transparent; color: inherit; cursor: pointer; white-space: nowrap; }
.btn:hover:not([disabled]) { background: var(--hm-field); }
.btn.primary { background: var(--hm-accent); border-color: var(--hm-accent); color: var(--text-primary-color, #fff); font-weight: 500; }
.btn.danger { color: var(--hm-bad-text); border-color: var(--hm-bad); }
.btn.plain { border-color: transparent; }
.btn[disabled] { opacity: 0.5; cursor: default; }
.icon-btn { width: 32px; height: 32px; border-radius: 16px; border: 0; background: transparent; color: var(--hm-muted); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 0; }
.icon-btn:hover:not([disabled]) { background: var(--hm-field); color: var(--primary-text-color); }
.icon-btn[disabled] { opacity: 0.3; cursor: default; }

.banner { margin: 12px 24px 0; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--hm-border); background: var(--hm-card); display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
.banner > span { white-space: pre-line; }
.banner.err { border-color: var(--hm-bad); }
.banner.warn { border-color: var(--hm-warn); }
.banner.ok { border-color: var(--hm-ok); }
.banner ul { margin: 4px 0 0; padding-left: 18px; }
.simple-note { color: var(--hm-muted); font-size: 12px; padding: 0 24px; }

.page { padding: 20px 24px 40px; }
:host([narrow]) .page { padding: 12px; }
.cols { display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start; }
.col-list { flex: 1 1 300px; max-width: 380px; display: flex; flex-direction: column; gap: 20px; min-width: 0; }
.col-edit { flex: 2 1 420px; min-width: 0; }
.col-watch { flex: 1 1 300px; max-width: 360px; display: flex; flex-direction: column; gap: 12px; align-items: center; }
:host([narrow]) .col-list, :host([narrow]) .col-watch { max-width: none; }

.card { background: var(--hm-card); border: 1px solid var(--hm-border); border-radius: var(--ha-card-border-radius, 12px); padding: 16px; box-shadow: var(--ha-card-box-shadow, none); }
.card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
.stack { display: flex; flex-direction: column; gap: 12px; }
.row-wrap { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
.grid2 > .span2, .grid2 > .field.span2 { grid-column: 1 / -1; }
:host([narrow]) .grid2 { grid-template-columns: minmax(0, 1fr); }
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.field-label { color: var(--hm-muted); font-size: 13px; }
.field-help { color: var(--hm-muted); font-size: 12px; min-height: 0; }
.field-help:empty { display: none; }
.sel-field ha-selector { display: block; }
.switch-row { display: flex; align-items: center; gap: 10px; min-height: 40px; cursor: pointer; }
.switch-row.disabled { opacity: 0.5; cursor: default; }
.icon-input { display: flex; align-items: center; gap: 8px; }
.icon-prev { flex: 0 0 28px; display: flex; justify-content: center; color: var(--state-icon-color, var(--hm-muted)); }
.icon-dot { display: inline-block; border-radius: 50%; background: currentColor; opacity: 0.4; }

/* item list */
.list { display: flex; flex-direction: column; gap: 2px; }
.iwrap { display: flex; flex-direction: column; gap: 2px; }
.irow { display: flex; align-items: center; gap: 8px; min-height: 54px; padding: 4px 6px; border-radius: 12px; border: 1px solid transparent; cursor: pointer; }
.irow:hover { background: var(--hm-field); }
.irow.sel { border-color: var(--hm-accent); background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.1); }
.irow.is-hidden { opacity: 0.55; }
.irow.has-error { border-color: var(--hm-bad); }
.irow .handle { color: var(--hm-muted); cursor: grab; display: flex; }
.irow .circle { flex: 0 0 36px; height: 36px; border-radius: 18px; background: var(--hm-field); display: flex; align-items: center; justify-content: center; --mdc-icon-size: 20px; }
.irow .txt { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
.irow .name { font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.irow .sub { min-height: 1.3em; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.irow .kind { font-size: 12px; color: var(--hm-muted); border: 1px solid var(--hm-border); border-radius: 10px; padding: 1px 8px; white-space: nowrap; }
.irow .marks { display: flex; gap: 2px; color: var(--hm-accent); align-items: center; font-size: 11px; }
.irow .marks .hid { color: var(--hm-muted); }
.irow .ud { display: flex; flex-direction: column; }
.irow .ud .icon-btn { width: 22px; height: 20px; border-radius: 6px; }
.children { margin-left: 22px; padding-left: 8px; border-left: 2px solid var(--hm-border); }
.list-warn { color: var(--hm-warn-text); font-size: 12px; padding: 2px 8px; }
.list-foot { display: flex; gap: 8px; padding-top: 12px; flex-wrap: wrap; }
.list-foot > * { flex: 1 1 auto; }
.chip-ed { border: 1px solid var(--hm-border); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.chip-ed-head { display: flex; align-items: center; gap: 8px; }

/* editor */
.ed-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.ed-head .big-circle { width: 44px; height: 44px; border-radius: 22px; background: var(--hm-field); display: flex; align-items: center; justify-content: center; --mdc-icon-size: 24px; }
.ed-head h2 { font-size: 20px; }
.seg { display: inline-flex; flex-wrap: wrap; border: 1px solid var(--hm-border); border-radius: 18px; overflow: hidden; }
.seg button { height: 34px; padding: 0 12px; border: 0; background: transparent; color: var(--hm-muted); font-weight: 500; cursor: pointer; }
.seg button[aria-checked=true] { background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.18); color: var(--hm-accent); }
.seg button[disabled] { opacity: 0.4; cursor: default; }
.ed-type { margin-left: auto; }
:host([narrow]) .ed-type { margin-left: 0; }
.block { border-top: 1px solid var(--hm-border); padding-top: 16px; margin-top: 16px; display: flex; flex-direction: column; gap: 12px; }
.block-head { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.smap { border: 1px solid var(--hm-border); border-radius: 10px; overflow: hidden; }
.smap-row { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr) 32px; gap: 8px; padding: 8px 10px; align-items: center; border-top: 1px solid var(--hm-border); }
.smap-row:first-child { border-top: 0; background: var(--hm-field); color: var(--hm-muted); font-size: 12px; }
.smap-row input, .smap-row select { min-height: 34px; padding: 4px 8px; }
:host([narrow]) .smap-row { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
:host([narrow]) .smap-row > .icon-btn { grid-column: 1 / -1; justify-self: end; }
:host([narrow]) .smap-row:first-child { display: none; }
.pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 12px; background: var(--hm-field); font-weight: 500; max-width: 100%; overflow-wrap: anywhere; }
.pill.c-ok { color: var(--hm-tone-ok); background: rgba(61, 220, 132, 0.16); }
.pill.c-bad { color: var(--hm-tone-bad); background: rgba(255, 90, 82, 0.14); }
.pill.c-on { color: var(--hm-tone-on); background: rgba(255, 153, 51, 0.16); }
.pill.c-muted { color: var(--hm-muted); }
.pill.c-err { color: var(--hm-tone-bad); background: transparent; border: 1px solid var(--hm-tone-bad); }
.swatch { width: 12px; height: 12px; border-radius: 6px; display: inline-block; }
.tpl-prev { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--hm-muted); font-size: 13px; }
.undo-bar { display: flex; gap: 12px; align-items: center; padding: 8px 12px; border-radius: 10px; background: var(--hm-field); font-size: 13px; }
.ed-foot { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; border-top: 1px solid var(--hm-border); padding-top: 16px; margin-top: 16px; }
.empty { color: var(--hm-muted); padding: 24px; text-align: center; }
.field-error { color: var(--hm-bad-text); font-size: 12px; }
.err-list { margin: 0; padding-left: 18px; color: var(--hm-bad-text); font-size: 13px; }

/* watch preview */
.watch-bezel { width: 312px; height: 312px; border-radius: 50%; background: #2a2d33; padding: 12px; }
.watch-screen { width: 288px; height: 288px; border-radius: 50%; overflow: hidden; background: #000; position: relative; }
.watch-scroll { position: absolute; left: 0; top: 0; width: 480px; height: 480px; }
.watch-inner { position: absolute; left: 0; top: 0; width: 480px; height: 480px; transform: scale(0.6); transform-origin: 0 0; font-family: Inter, Roboto, system-ui, sans-serif; color: #fff; }
.w-title { position: absolute; left: 60px; right: 60px; top: 46px; text-align: center; font-size: 30px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.w-back { position: absolute; left: 100px; top: 52px; width: 22px; height: 22px; border-left: 3.5px solid #fff; border-bottom: 3.5px solid #fff; transform: rotate(45deg); }
.w-chips { position: absolute; left: 40px; right: 40px; top: 103px; height: 34px; display: flex; justify-content: center; gap: 8px; }
.w-chip { height: 34px; border-radius: 17px; background: #16181b; display: flex; align-items: center; gap: 6px; padding: 0 16px 0 12px; font-size: 18px; font-weight: 600; white-space: nowrap; --mdc-icon-size: 22px; }
.w-list { position: absolute; left: 40px; width: 400px; }
.w-row { position: absolute; left: 0; width: 400px; height: 94px; border-radius: 24px; background: #16181b; border: 2.5px solid transparent; display: flex; align-items: center; }
.w-row.focus { border-color: #ff9933; }
.w-row.dim { opacity: 0.42; }
.w-row.dim .w-name { text-decoration: line-through; }
.w-circle { position: absolute; left: 18px; top: 15px; width: 60px; height: 60px; border-radius: 30px; background: #24272b; display: flex; align-items: center; justify-content: center; --mdc-icon-size: 34px; }
.w-name { position: absolute; left: 94px; right: 70px; top: 12px; font-size: 30px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.w-sub { position: absolute; left: 94px; right: 70px; top: 52px; font-size: 23px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: flex; align-items: center; gap: 4px; }
.w-right { position: absolute; right: 16px; top: 0; bottom: 0; display: flex; align-items: center; }
.w-pill { width: 52px; height: 30px; border-radius: 15px; background: #3a3d42; position: relative; }
.w-pill::after { content: ''; position: absolute; top: 4px; left: 4px; width: 22px; height: 22px; border-radius: 11px; background: #d6d9dc; }
.w-pill.on { background: #ff9933; }
.w-pill.on::after { left: 26px; background: #000; }
.w-chev { width: 16px; height: 16px; border-right: 3.5px solid #9aa0a6; border-top: 3.5px solid #9aa0a6; transform: rotate(45deg); margin-right: 8px; }
.w-empty { position: absolute; left: 60px; right: 60px; top: 220px; text-align: center; font-size: 24px; color: #9aa0a6; }
.watch-note { text-align: center; color: var(--hm-muted); font-size: 13px; line-height: 1.5; }
.watch-warn { color: var(--hm-warn-text); font-size: 13px; text-align: center; }

/* card tab */
.card-stage { background: #000; border-radius: 20px; padding: 32px 16px; display: flex; flex-direction: column; align-items: center; gap: 14px; flex: 1 1 460px; min-width: 0; }
.wcard { width: 400px; max-width: 100%; height: 264px; border-radius: 36px; background: #16181b; padding: 0 16px; display: flex; flex-direction: column; font-family: Inter, Roboto, system-ui, sans-serif; }
.wcard-title { display: flex; justify-content: space-between; align-items: center; height: 50px; padding: 0 14px; gap: 8px; }
.wcard-title .t { color: #d6d9dc; font-weight: 700; font-size: 18px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wcard-title .age { color: #9aa0a6; font-size: 18px; white-space: nowrap; }
.wcard-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.wtile { height: 95px; border-radius: 24px; background: #24272b; border: 2px dashed transparent; padding: 10px 12px; display: flex; flex-direction: column; justify-content: space-between; min-width: 0; --mdc-icon-size: 30px; }
.wtile.drop { border-color: #03a9f4; }
.wtile.grey { opacity: 0.45; }
.wtile .tl { display: flex; align-items: center; gap: 8px; font-size: 17px; white-space: nowrap; overflow: hidden; }
.wtile .nm { color: #fff; font-weight: 700; font-size: 19px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.slot { display: grid; grid-template-columns: 70px minmax(0, 1fr); gap: 10px; align-items: center; padding: 6px; border-radius: 10px; border: 2px dashed transparent; }
.slot.drop { border-color: var(--hm-accent); }
.drag-src { display: flex; flex-direction: column; gap: 4px; max-height: 280px; overflow: auto; }
.drag-src .src { padding: 6px 10px; border-radius: 8px; background: var(--hm-field); cursor: grab; font-size: 13px; }

/* tables */
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; }
th { text-align: left; color: var(--hm-muted); font-weight: 500; font-size: 13px; padding: 10px 12px; }
td { padding: 12px; border-top: 1px solid var(--hm-border); vertical-align: middle; }

/* dialogs */
.dlg-body { display: flex; flex-direction: column; gap: 12px; }
.plain-dialog .dlg-body { min-width: min(560px, 80vw); }
.dlg-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
.plain-dialog { border: 1px solid var(--hm-border); border-radius: 16px; background: var(--hm-card); color: var(--primary-text-color); padding: 16px 20px; max-width: 92vw; }
.plain-dialog.wide { width: 760px; }
.plain-dialog::backdrop { background: rgba(0, 0, 0, 0.5); }
.dlg-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.token-box { font-family: var(--hm-mono); font-size: 12px; word-break: break-all; padding: 10px; border-radius: 8px; background: var(--hm-field); border: 1px solid var(--hm-border); user-select: all; }
.sug-group { border: 1px solid var(--hm-border); border-radius: 10px; padding: 8px 12px; }
.sug-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; min-height: 34px; padding: 2px 0; }
.sug-row .sug-name, .sug-row .sug-entity { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; }
details summary { cursor: pointer; color: var(--hm-muted); }
.diff-list { margin: 0; padding-left: 18px; font-size: 13px; }
.diff-list li { margin: 2px 0; }
.imp-mark { display: inline-block; margin-left: 6px; padding: 0 6px; border: 1px solid currentColor; border-radius: 8px; font-size: 12px; white-space: nowrap; }
.imp-warn { border: 1px solid var(--hm-warn); border-radius: 10px; padding: 10px 14px; }
.imp-warn h3, .imp-warn p { margin: 0; }
.imp-accept { font-weight: 500; }
`
