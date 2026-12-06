# HA Menu: privacy statement

This statement is for the HA Menu watch app for the Amazfit T-Rex 3 Pro (48mm), its Side Service and its Settings App in the Zepp App.

## What the app collects

The app collects no personal data. It has no account, no analytics, no advertising and no tracking. The developer receives no data from the app.

## What the app sends, and where

- The app talks only to the Home Assistant server that you set in its settings (the HA address and the optional second address). The requests go from the Zepp App on your phone to that server.
- Each request carries the token that you set, the id of a menu item and the values of a tap (a confirm, a PIN, a value or an option), the version of the app, the watch model and a short key of the watch. The key is a short hash (8 characters) of the device id of the watch, made on the watch. It tells your watches apart on the HA page. It is not the device id itself.
- In demo mode, the app sends nothing.

## What the app stores

- On the phone, in the settings of the Zepp App: the HA addresses, the token and the options. The settings never show the token.
- On the watch: the last menu and the last states from your Home Assistant, so the app can show them at once. The watch never stores the PIN digits.
- The "Support text" in the settings has the versions, the watch model, the last error and the last test. It has no address, no token and no names. It leaves the phone only when you copy it.

## Your Home Assistant

Your Home Assistant server keeps the menu and runs the actions. The HA Menu integration on that server keeps the menu, a hash of each PIN, and a short record of each watch (the watch model, the app version, the time of the last request, the last error). You control that server and its data.

## Contact

Open an issue in the repository of HA Menu: https://github.com/mcsdodo/zepp-ha-menu/issues
