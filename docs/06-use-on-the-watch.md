# 6. Use it on the watch

The watch screen is round. A list shows about 3 rows at a time. The look follows the watch face: a black background, and the accent color (orange) for "on" and for the focus ring.

## The home screen

![The home screen in demo mode: the title "Demo home", the line "Demo: nothing is sent", the chips "2 on" and "armed_away", and the rows Garage "closed" with ">", Front door "locked" with an on/off pill, and Goodnight "tap 2x".](./images/watch-demo.png)

- The title of the menu, and up to 3 chips under it.
- One row for each item: an icon, the name and the state line. A toggle row has an on/off pill. A row that opens a screen has `>`.
- The colors: green for good (for example "locked", "closed"), red for bad (for example "open", "unlocked"), orange for "on", grey for the rest.
- When the app opens, it shows the last screen at once, with its age under the title, for example "12 min ago". The age goes away after the refresh.

The first start, with no cache, shows "Loading..." with a spinner.

## Keys and gestures

| Input | What it does |
|---|---|
| Tap a row | The action of the row. |
| Swipe up or down | Scroll the list. |
| UP or DOWN | Move the focus ring to the row before or after, and scroll to it. The first press puts the ring on the first row. Hold the key to move fast. With touch only, no ring shows. |
| SELECT | The same as a tap on the row with the ring. With no ring: nothing. |
| SELECT held | Read the states now (on the home screen and a group screen). |
| Swipe right, or BACK | Go back one screen. On the home screen: close the app. |

On the item screens, UP and DOWN move the ring over the buttons and keys. On the level screen they change the value.

## Taps and results

- **Action**: one tap runs the action. The row shows the hint "tap", or "tap 2x" with a confirm.
- **Toggle**: one tap turns the entity on or off.
- **Confirm**: the first tap shows the question in the row, for example "Unlock?". A second tap runs the action. The second tap counts only 0.6 s or more after the first, so a fast double tap does not open a door. After 3 s with no second tap, the row goes back.
- **PIN**: after the tap (and after the confirm, if there is one), the PIN pad opens.

The row then shows the result:

| Text | What it means |
|---|---|
| sending... | The call is on its way. |
| done | HA ran the action. The row shows the new state. |
| unchanged | The toggle state did not change. The text goes away when the state changes later. |
| sent | HA runs the action, but it did not end in the time of the call. Or a lock, a cover or a valve did not change its state yet. The watch reads the states at once, and the row then shows the state. |
| still running | A call of this item still runs in HA. |
| No answer | No answer in 8 s. HA can still run the call. The row sends nothing for 10 s, so a tap does nothing. |
| Action failed | HA could not run the action. |
| Menu changed | The action of the item changed in HA. The watch reads the new menu. |
| Bad item, Bad value | The item or the value is not right. |
| Set the PIN in HA | The item has a PIN rule, but no PIN is set in HA. |
| Error: HTTP code | Another HTTP error. |

More texts and their fixes: [Troubleshooting](./08-troubleshooting.md).

## Item screens

- **Group**: the list of the items of the group, with the title of the group.

  ![The group screen Kitchen in demo mode: the rows Ceiling "on" and Coffee maker "off", each with an on/off pill, and the action row Close the window "tap".](./images/watch-group.png)

- **Cover**: the state in large type, the position when the cover has one, and the buttons Open, Stop, Close. The screen stays open and shows the new state.

  ![The cover screen Garage in demo mode: the garage icon, the state "closed" in green, and the round buttons Open, Stop (red) and Close.](./images/watch-cover.png)

- **Level**: the value in large type with its unit, and a bar from the minimum to the maximum. UP and DOWN (or - and + on the screen) change the value by one step. For a fan, one step is one speed: a fan with 3 speeds has 33.4 %, 66.8 % and 100.0 %. SELECT or OK sends the value. BACK goes back with no call. An unknown value shows "--".

  ![The level screen Lamp in demo mode: the value "60 %", an orange bar from 0 to 100, and the buttons -, OK and +.](./images/watch-level.png)

- **Select**: the options of the entity, with a check on the current option. A tap or SELECT sends the option.

  ![The select screen Fan speed in demo mode: the options low, medium and high, with an orange check on medium.](./images/watch-select.png)

- **PIN pad**: 12 keys: 1 to 9, delete, 0, OK. A PIN has 4 to 8 digits. A wrong PIN shows "Wrong PIN, N left", and the digits clear. After 5 wrong PINs, HA locks the item for 5 min: "Locked for N min". The row then shows "locked". The watch never stores or logs the digits.
- **History**: an info item with history. The value now in large type, 24 bars of 15 min for the last 6 h, the minimum and the maximum. With no history in HA: "No history".

  ![The history screen Outside in demo mode: the value "15.6 °C", 24 grey bars with the last bar in orange, "min 8.4 °C", "max 15.6 °C" and "last 6 h".](./images/watch-history.png)

- **App row**: a tap opens the app of the watch, for example the music player. If the watch does not have it: "not available on this watch".

The item screens do not refresh by themselves.

## Refresh

While the home screen or a group screen shows, the watch reads the states 8 s after the last answer. A saved change of the menu reaches the watch in this way. Hold SELECT to read at once.

The timed refresh stops after a setup error, such as "Check the token" or "User not allowed", and when Bluetooth is lost. So HA does not block the phone after failed logins. It starts again after SELECT held, a new screen, a good read, or when Bluetooth is back.

## The shortcut card

The card of HA Menu is in the card list of the watch. It shows 4 tiles: the 3 tiles from HA, and the tile "More", which opens the app.

![The shortcut card in demo mode, in the card list of the watch: the title "Alarm arm..." with the mark "Demo" and "just now", and the tiles Garage "closed", Front door "locked", Goodnight and More.](./images/watch-card-demo.png)

- **Title**: the card title from HA, for example "Alarm disarmed", or "HA Menu". The age of the states is always in the title line.
- **States**: the card shows the states from the last time the app read them. The card cannot use Bluetooth. At 10 min or more, the tiles are grey.
- **Tap a tile**: the tap opens the action screen of the app. An action or a toggle needs one tap more than in the app: 2 taps, 3 with a confirm. The action screen shows "Tap 1x more" (or "Tap 2x more") and a ring that counts down 3 s. Each tap counts down by one and starts the 3 s again. The last tap sends the call. At the end of the 3 s, the screen goes back to the card with no call.

  ![The action screen of the tile Front door in demo mode: the door icon in an orange circle, a ring that counts down, "Tap 2x more", the question "Unlock?" and "1 s".](./images/watch-card-confirm.png)

- **Other tiles**: a group opens its list. A cover, level, select, app or history item opens its screen. An item with a PIN opens the PIN pad.
- **Result**: "sending...", then "done" with the new state for 1.5 s, then back to the card. An error shows its text for 3 s.
- **Retry**: after "No answer", "HA unreachable", "Phone unreachable" or "still running", the button "Retry" shows for 5 s. It sends the same call again. If HA already ran the first call, it does not run it again.
- **SELECT on the card**: when the card has the focus, SELECT does what the HA page sets: open the app (the default), or the tap of an item. UP, DOWN and BACK keep their normal actions.
- **"Restart the watch"** in red: the app changed after the card started. Restart the watch.
- **"No data yet"**: the app did not read the menu yet. Tap to open HA Menu.

## Options on the phone

- **Buzz on the result**: a short buzz for "done", a longer buzz for an error.
- **Screen stays on**: while the app is open, the screen stays on until 5 min after the last key or tap.

## Language

The watch texts are in English or Slovak. The language of the watch decides. Other languages get English. The names, the state texts of templates and the chip texts come from HA as you wrote them. The watch translates the plain HA states, for example `locked`. Other states, for example `armed_away`, show the word of HA in the language of the HA system.

## The shortcut button

The watch setting Settings, Preferences, Shortcut Buttons can open an app. A third-party app is possibly not in that list.
