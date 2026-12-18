# Zepp store text, English (en-US)

[../tools/store_kit.py](../tools/store_kit.py) makes one plain text file from each part below. The rules for a change are in [README.md](./README.md).

## App name

HA Menu

## Profile

Your Home Assistant menu on the watch. Edit it in Home Assistant, tap it on your wrist.

## Details

HA Menu puts a menu of your Home Assistant home on your Amazfit watch.

Try it first with no setup: open the app and tap "Try the demo". The demo shows a sample home and sends nothing.

On the watch:
- A home screen with up to 3 status chips and your items.
- 8 item types: action, toggle, info with a 6 h history, group, cover (open, stop, close), level, select and app.
- A shortcut card with 3 tiles.
- Confirms and PINs for doors, locks and alarms. Home Assistant checks them, not the watch.
- Texts in English and Slovak.

You need:
- Home Assistant 2026.11 or newer, with the free integration "HA Menu" from the Marketplace of Home Assistant (HACS).
- A phone with the Zepp App that can reach your Home Assistant address.

Setup:
1. In Home Assistant, open Settings, Marketplace. Search for "HA Menu", install it and restart Home Assistant.
2. Open Settings, Devices and services, Add integration. Select "HA Menu".
3. On the page "HA Menu" in Home Assistant, tab Settings, select "Make a watch token".
4. In the Zepp App, open the settings of HA Menu. Enter your Home Assistant address and the token.
5. Make your menu on the page "HA Menu". The watch shows it at its next refresh.

The menu stays in your Home Assistant. The app talks only to your own server. It has no account, no analytics and no ads.

Tested on the T-Rex 3 Pro (48mm). It also installs on other Amazfit watches with the same round screen.

User manual and support: https://github.com/mcsdodo/zepp-ha-menu

HA Menu is an independent project. It is not made by, approved by or affiliated with Home Assistant, the Open Home Foundation or Nabu Casa.

## New in 1.1.0

First version in the Zepp store.
- Your Home Assistant menu on the watch: actions, toggles, covers, levels, selects, info and groups.
- A shortcut card with 3 tiles.
- Confirms and PINs for doors, locks and alarms.
- A demo that needs no setup.
