# 5. Build the menu in the panel

Open the page "HA Menu" in the HA sidebar, tab **Menu**. The tab has 3 columns:

- **Left**: the item list, then the home screen title and the chips.
- **Middle**: the editor of the item that you select.
- **Right**: a live preview of the watch, rendered by HA. The ring shows the item in the editor. The preview runs again 1 s after the last edit, and every 10 s.

![The Menu tab with the item Front door in the editor.](./images/panel-menu-tab.png)

## Save, discard and the other window

- **Save** and **Discard** show in the header when your changes differ from the saved menu. Nothing goes to the watch before **Save**.
- On save, HA checks the menu. An error stops the save. A warning does not stop it, for example a slow template or an emoji ("The watch cannot draw emoji"). HA Menu saves a slow template, but it does not render it: the row shows a template error. Make the template faster, then save again.
- If somebody saves the menu in another window, the page shows a banner. **Load again** reads the saved menu. Your changes in this window are then lost.

![The banner "The menu was saved in another window. Load it again?" with the buttons Load again and Close.](./images/panel-conflict.png)

## The item list

- Each row shows the icon, the name, the live state line and the type. A pin mark with a number shows a card tile. An eye-off mark shows a hidden item.
- Drag a row, or use its up and down buttons, to sort the list. A row can move into a group and out of it.
- A group opens its items in place. A group can hold groups: the home list, a group and a group in it make the 3 list levels.
- **Add item** makes ready rows from entities that you pick. See [Add item](#add-item).
- **Add from an area** makes a group from the devices of an HA area. See [Add from an area](#add-from-an-area).

## Item types

| Type | The row on the watch | A tap or SELECT | Needs |
|---|---|---|---|
| Action | name, state line or the hint "tap" ("tap 2x" with a confirm) | runs the HA action of the item | an action |
| Toggle | name, state, on/off pill | turns the entity on or off | an entity of a toggle domain |
| Info | name, state line | nothing; with history: opens the history screen | |
| Group | name, "N of M on" for its toggles, `>` | opens the list of its items | items |
| Cover | name, state, `>` | opens the cover screen: Open, Stop, Close | a `cover` entity |
| Level | name, value and unit, `>` | opens the level screen | an entity of a level domain |
| Select | name, current option, `>` | opens the option list | an entity of a select domain |
| App | name, `>` | opens an app of the watch | the app |

Toggle domains: `light`, `switch`, `fan`, `input_boolean`, `automation`, `siren`, `humidifier`, `remote`, `script`, `media_player`, `lock` (lock and unlock), `cover` and `valve` (open and close).

Level domains:

| Domain | The value | Default min, max, step |
|---|---|---|
| `light` | brightness in % (0 turns it off) | 0, 100, 10 |
| `fan` | speed in % | 0, 100, one speed of the fan or 10 |
| `cover`, `valve` | position in % | 0, 100, 10 |
| `climate` | target temperature | the limits and the step of the entity |
| `input_number`, `number` | the value | the limits and the step of the entity |
| `media_player` | volume in % | 0, 100, 5 |
| `humidifier` | target humidity in % | the limits and the step of the entity, or a step of 5 |
| `water_heater` | target temperature | the limits and the step of the entity, or a step of 1 |

A water heater with the minimum 43.3 and a step of 1 starts at 44 on the watch.

Select domains:

| Domain | What the watch can choose |
|---|---|
| `select`, `input_select` | an option |
| `climate` | the mode (off, heat, cool), the preset, or the fan mode. One item has one of them. For two of them, add two items. |
| `fan` | the preset |
| `humidifier`, `water_heater` | the mode |

The options show on the watch as HA has them, for example `fan_only`. A select has no confirm: a tap on `off` turns the thermostat off at once. An entity that does not support presets or modes has no options, and the list on the watch is empty.

Apps of the watch: music, find phone, countdown, alarm, calendar, to-do.

## The editor

The editor has a head and 5 blocks. The head shows the icon, the name and the type. A type change keeps the fields that the new type allows. **Undo** brings the old type back.

Pictures of the editor of each type: [Action](./images/panel-item-action.png), [Toggle](./images/panel-item-toggle.png), [Info](./images/panel-item-info.png), [Group](./images/panel-item-group.png), [Cover](./images/panel-item-cover.png), [Level](./images/panel-item-level.png), [Select](./images/panel-item-select.png), [App](./images/panel-item-app.png).

### Basics

- **Name on the watch**: 1 to 32 characters.
- **Icon (names in the watch font)**: an icon name, for example `mdi:door`, or a template that gives one. Empty: automatic (see [Icons](#icons)).
- **Entity**: the entity of the item. The type decides which domains the picker offers. For an action or an info item, the entity is optional: it gives the state line.
- A group has **Title of the group screen**. Empty: the name.

### State line

![The block "State line", "From the state": a table of HA states with the text on the watch, the color and the mark, and the live preview.](./images/panel-state-table.png)

The state line is the second line of a row. Choose one:

- **From the state**: the state of the entity. A table can change the text, the color and the mark of each HA state. Add a row for each state, and "any other" for all other states. With no rows, the watch shows the state. An info item shows the number of a sensor with the decimals that HA shows. To change them, open the entity in HA, Settings, "Display precision". The watch translates the plain HA states, for example `locked`. Other states show the word of HA, for example "Armed away", in the language of the HA system. The table always uses the state of HA, for example `armed_away`.
- **Template**: an HA template, for example `{{ states('sensor.outside_temperature') | round(1) }} °C`. The live preview shows the result, or the error in red. The table then applies to the result of the template.

![The block "State line", "Template", with the template of Outside and the live result 15.6 °C.](./images/panel-template.png)

**Color (template)**: a template that gives `ok` (green), `bad` (red), `on` (the accent color, orange) or `muted` (grey). It wins over the table. Empty: the color of the table, else the default.

Defaults with no table and no color template:

- A lock: `locked` is green with a lock mark. `unlocked`, `open` and `jammed` are red with an open lock mark.
- A cover: `closed` is green, `open` is red, `opening` and `closing` are orange.
- A toggle that is on is orange. A group with a toggle that is on is orange.
- All other states are grey.

Marks: a lock, an open lock, a pause, or none.

Rules for the text:

- The watch cannot draw emoji. Use plain text in names, state texts, chips and the card title. The save warns about an emoji.
- A template that fails gives "template error" in grey in its row. One bad template breaks only its own row.
- HA cuts a state text to 64 characters.

### Tap

What the tap does depends on the type:

- **Action**: the HA action, its target and its data. Each text value of the target and the data can be a template. HA renders it at the time of the call.
- **Toggle**: the line "Turns `<entity>` on or off", with the 2 actions of the domain.
- **Info**: **Show 6 h history**. It needs a numeric entity (`sensor`, `input_number`, `number`) and the recorder.
- **Cover**: the buttons of the cover screen: Open, Stop, Close.
- **Level**: Min, Max, Step and Unit. Empty fields use the default of the domain.
- **Select**: for a thermostat, **What to choose**: the mode, the preset or the fan mode. Then the options of the entity, read only. The watch gets up to 20 options.
- **App**: the app of the watch.
- **Group**: the list of its items.

**An action item sends only its target.** The entity of an action item gives only the state line. An entity action, for example `lock.unlock` or `button.press`, needs the entity in the target too. With no target, HA refuses the action, and the watch shows "Action failed".

**Test now...** runs the action of the item in HA at once, as you. It asks no confirm.

![The dialog "Test" of the item Fan speed, after a test: "Done in 0 ms".](./images/panel-test-dialog.png)

### Safety

Action, toggle and cover items have a safety rule:

- **None**: one tap runs the action.
- **Confirm with 2 taps**: the row asks a question, and a second tap runs the action. **Question on the watch**: empty gives "`<name>?`".
- **Confirm only when...**: the same, but only while a template is true. Example: ask "Unlock?" only while the door is locked. A template that fails counts as true: the watch asks.
- **PIN**: the watch shows a PIN pad before the call.

![The block "Safety", "Confirm only when...", with the question "Unlock?" and the template that is true now.](./images/panel-safety-when.png)

A result counts as false when it is `false`, `0`, `no`, `off`, `none` or empty. All other results count as true.

The PIN has 2 modes:

- **HA Menu checks the PIN.** Set the PIN on the page (4 to 8 digits). HA Menu keeps only a hash of it. The PIN is never in the menu, the export file or the diagnostics. After an import, set the PIN again.
- **The code goes to the action as "code"**, for an alarm panel or a lock. HA Menu does not store the code. It puts the digits in the data of the action, for example `alarm_control_panel.alarm_disarm` with the code. This mode is for an action item, or a toggle of a lock. The device checks the code, not HA Menu. Some locks do not check a code at all: then any digits unlock them, and the 5-try lock does not start. The page shows a warning for such a lock. For a lock, use "HA Menu checks the PIN".

![The block "Safety" with PIN on: "The code goes to the action as code", data field "code".](./images/panel-safety-pin.png)

After 5 wrong PINs in a row, HA locks the item for 5 min. In the mode "The code goes to the action", only a code that the device refuses counts. Only a wrong PIN or a wrong code counts. In the mode "HA Menu checks the PIN", the Safety block shows the state of the PIN (set, not set, locked), and **Unlock** ends a lock. The Settings tab lists the items with such a PIN.

### More

![The block "More": Show only when..., Hidden, Go to the watch face after, Card tile, List, Copy item and Delete item.](./images/panel-more.png)

- **Show only when...**: a template. While it is false, the watch does not draw the row. The row keeps its place and comes back when the template is true.
- **Hidden**: the item does not leave HA. The watch does not get it. The page still shows it, grey.
- **Go to the watch face after**: after a good result, the row shows "done" for 1 s, then the watch shows the watch face. Not for info, group and app items.
- **Card tile**: none, 1, 2 or 3. The item is then a tile of the shortcut card.
- **List**: the list of the item, to move it into a group.
- **Copy item**: a copy of the item, directly under it. A copied group holds copies of its items. A copy is not a card tile. If the item has a PIN that HA checks, set a PIN for the copy too: until then, the tap of the copy fails.
- **Delete item**.

## Icons

Each row has an icon from Material Design Icons (MDI), the icon set of HA. The watch has a font with 657 of these icons: the MDI icons of home automation, and `car` and `circle-small`. The font has no brand or logo icons. The page offers only the names of the font.

The first source that gives an icon of the font wins:

1. The icon of the item, or the result of its icon template.
2. The `icon` attribute of the entity, for example `mdi:garage`.
3. The icon of the domain, for example a lock gives `lock`, a light gives `lightbulb`.
4. The icon of the type, for example an action gives `play`, a group gives `folder-home`.

A group with no icon and no entity uses the icon of its first item that does not have a type icon.

## The home screen: title and chips

![The home screen part of the Menu tab: the title "Home" and 2 chips with their templates and live results.](./images/panel-chips.png)

- **Title of the home screen**: up to 24 characters.
- **Chips**: up to 3, above the list of the home screen. Each chip has an icon, a text template and a color template. Example: the number of lights that are on. The watch shows up to 12 characters of a chip text. A chip has no tap. A chip whose template fails is not drawn. The watch draws the chips in order and stops at the first chip that does not fit. The preview shows the same cut.

## Add item

1. Select a group or an item, if the new rows must not go to the home list. The new rows go to the end of the open list.
2. Select **Add item**.
3. Pick one or more entities. The dialog shows the name and the type of each new row.
4. Select **Add to the menu**. The editor opens the first new row. Nothing goes to the watch before **Save**.

HA Menu sets the type from the domain: a light gives a toggle, a thermostat a level, a script or a button an action with its target. A lock gets a confirm before it unlocks. An entity of another domain, for example an alarm panel, gives an info row. Change the type or the name in the editor.

**Empty item** adds a row with no entity. Use it for a row with a template, a group, or an app of the watch.

## Add from an area

![The dialog "Add from an area" with the area Living room and its light as a toggle row.](./images/panel-area-dialog.png)

1. Select **Add from an area**.
2. Choose an HA area. The dialog proposes rows for the entities of the area, grouped by domain. Config and diagnostic entities are under a fold.
3. Clear the rows that you do not want, and change the name of the group.
4. Select **Add group**. The group goes to the end of the open list.

## The shortcut card

Tab **Shortcut card**:

![The Shortcut card tab: a drawing of the card with the title "Alarm disarmed" and the tiles Garage, Front door, Goodnight and More, the tile selects, the card title template and "SELECT on the card".](./images/panel-card-tab.png)

- **Tiles**: Tile 1 to Tile 3, each an item of any list level, not hidden. With no tiles, the card shows the first 3 items of the home list. Tile 4 is fixed: "More" opens the app.
- **Card title**: a template, for example `Alarm {{ states('alarm_control_panel.security') }}`. Empty, or a template that fails: "HA Menu".
- **SELECT on the card**: what the SELECT key does when the card has the focus. "Open the app" (the default), or an item. An item acts as a tap on its tile: 2 presses, 3 with a confirm. The item does not have to be a tile.

How the card works on the watch: [Use it on the watch](./06-use-on-the-watch.md#the-shortcut-card).

## Export and import

- **Export file** (header) saves the menu as `ha-menu.json`. The file has no PIN. If the stored menu has errors, the file has that menu with its errors.
- **Import file** (header), or **Choose ha-menu.json...** on the Settings tab, reads an export file.
- **Import from a URL** (Settings tab): your browser reads the URL, not HA. A server can block it (CORS).
- The import shows the changes before the save: the format, "Added: N, changed: N, removed: N", one line for each added or changed item with what a tap does, the safety changes (for example "PIN removed"), and notes. **Review and save**, then **Replace the menu**, replaces the whole menu. A menu file can call any HA action: import only a file that you trust. **Cancel** changes nothing.
- The import shows a warning for a slow template before the save. To save a slow template, tick "I checked the templates. Save them anyway."
- An item keeps its id when the same id is in the saved menu. So the card and the watch keep it.
- HA Menu imports only its own export file. It does not import a menu of another app.

![The import dialog: "Format: HA Menu export file. Added: 0, changed: 1, removed: 0", the line "A menu file can call any Home Assistant action", the changed item "Garage door (Cover)" with the services of its buttons, and the buttons Cancel and "Review and save".](./images/panel-import-dialog.png)

## Limits

| Limit | Value |
|---|---|
| Items in one list | 40 (a warning at 30) |
| Items in the menu | 200 |
| List levels | 3 (home, group, group) |
| Chips | 3 |
| Card tiles | 3 |
| Name | 32 characters |
| Home screen title | 24 characters |
| One template | 2000 characters |
| Rows of a state table | 12 |
| Options of a select sent to the watch | 20 |

## On a phone

The page also works in the HA app on a phone. The columns are then one under the other.

![The HA Menu page at the width of a phone.](./images/panel-narrow.png)
