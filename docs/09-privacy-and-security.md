# 9. Privacy and security

## What goes where

- **The watch** sends only the id of an item, and the values of a tap: the confirm, the PIN digits, a level value, an option or a cover button. It never sends the name of an HA action or a template. It keeps the last menu and states in its storage. It never stores or logs the PIN digits.
- **The phone** (the Side Service in the Zepp App) sends the requests to your HA, with the token. It keeps the HA addresses, the token and the options in the settings of the Zepp App. It keeps no copy of the menu. It calls only your HA addresses. In demo mode it sends nothing.
- **Home Assistant** keeps the menu, the PIN hashes and the Watches records. It takes the action of an item from the stored menu, and checks the confirm rule and the PIN before it runs the action.

Each request of the phone also carries the API version and the version of the app, the watch model and a short key of the watch (a hash of its device id). HA Menu uses them for the Watches tab. It does not record the IP address, the HA address, the token, item names or PIN digits there.

## The token

- The phone uses the long-lived token of a normal HA user, for example "Watch". It does not need an administrator.
- **The token can still call other HA actions directly**, not only the menu items. The HA user rights do not limit it to the menu. Keep the phone locked.
- A new token from "Make a watch token" replaces the old one. The old phone stops at once.
- To stop all phones, delete the user in HA, Settings, People, Users.
- HA Menu answers only the users in "Users that may use HA Menu". An empty list means: no phone gets access.
- The token is never in the app source, the menu, the export file or the diagnostics.

## The PIN

- In the mode "HA Menu checks the PIN", HA Menu keeps only a salted hash of the PIN in the HA storage. The PIN is never in the menu, the export file, the diagnostics or a log.
- In the mode "The code goes to the action", HA Menu does not store the code. The device (for example an alarm panel) checks it, not HA Menu. Some locks do not check a code at all: then any digits unlock them. The page shows a warning for such a lock. For a lock, use "HA Menu checks the PIN".
- After 5 wrong PINs in a row, HA locks the item for 5 min. In the mode "The code goes to the action", only a code that the device refuses counts.

## The templates

The integration renders the templates of the menu with the rights of HA, not with the rights of the phone user. With the default HA user rights, the states on the watch are the states that the user can read anyway. With custom rights, a template can show a state that the user cannot read. You write the templates, so you decide.

## The HA page

Only HA administrators see the page "HA Menu" and can change the menu, the users and the token.

## The diagnostics file and the support text

- The diagnostics file (Watches tab) has versions, options, counts and error codes. It has no addresses, tokens, user names, item names, entity ids, templates, action data or PIN data. The menu is not in it.
- The support text (Settings App on the phone) has the versions, the watch model, the last error and the last test. It has no address, no token and no names.

The privacy statement of the watch app: [privacy.md](./privacy.md).
