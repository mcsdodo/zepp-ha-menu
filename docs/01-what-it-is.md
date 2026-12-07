# 1. What HA Menu is

HA Menu is a Home Assistant (HA) menu on your watch. One menu is kept in HA. You edit it on an HA page. The watch shows the items with their states, and a tap runs an action in HA. A saved change reaches the watch at its next refresh. You do not install the app again.

![The parts of HA Menu: the watch app, the Zepp App on the phone, and the integration in Home Assistant.](./images/parts.svg)

## The parts

HA Menu has 3 parts:

- **The integration** `ha_menu`, a custom integration in Home Assistant. It keeps the menu, renders the state of each item, checks each call and runs the action. It adds the page "HA Menu" to the HA sidebar. Only HA administrators see this page.
- **The watch app** "HA Menu" for 13 Amazfit watches with a round 480 x 480 screen ([Requirements](./02-requirements.md)). It shows the menu, the item screens and a shortcut card. It keeps the last menu and states, so the home screen shows at once. It never talks to HA directly.
- **The phone part**, in the Zepp App. The Side Service does all HTTP calls to HA. The Settings App holds the HA address, a second address, the token and the options. The token stays on the phone.

The watch talks to the phone over Bluetooth. The phone talks to HA over HTTP or HTTPS, with the token of an HA user.

## The HA page

![The HA Menu page: the item list on the left, the editor of the item Front door in the middle, and the live watch preview on the right.](./images/panel-menu-tab.png)

The page "HA Menu" is the only editor of the menu. It has 4 tabs:

- **Menu**: the items, the editor and a live preview of the watch.
- **Shortcut card**: the 3 tiles of the card, its title, and the action of the SELECT key on the card.
- **Watches**: each watch that called HA Menu, and the diagnostics file.
- **Settings**: the watch token, the users that may use HA Menu, the call times, the import.

## What the watch does

- It shows items of 8 types: action, toggle, info, group, cover, level, select and app.
- It shows the state of each item with its age. It never shows an old state as new.
- It shows up to 3 chips on the home screen, for example the number of lights that are on.
- It asks for a second tap or a PIN before an action, when the item has that rule. HA checks the rule.
- It has a shortcut card in the card list of the watch, with 3 tiles.
- It shows its texts in English or Slovak. The language of the watch decides.
- It has a demo mode with a sample home and no HA.

## What goes from the watch to HA

The watch sends only the id of an item, never the name of an HA action. HA takes the action and its data from the stored menu. So an old or broken watch cache cannot call a wrong action. More: [Privacy and security](./09-privacy-and-security.md).
