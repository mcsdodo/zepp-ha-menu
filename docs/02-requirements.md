# 2. Requirements

## Home Assistant

- Home Assistant 2026.11.0 or newer.
- An HA administrator for the install and the set-up. Only administrators see the page "HA Menu".
- The `recorder` integration, if an info item shows its 6 h history. HA has it by default.

The phone does not use an administrator token. The page makes a normal HA user "Watch" and its token ([Set up](./04-set-up.md)).

## Watch

- An Amazfit T-Rex 3 Pro (48mm). The app is for this watch only.
- The watch is paired with the Zepp App on the phone.

## Phone

- The Zepp App, with the watch paired.
- The phone must reach the HA address. On the home network, a local address works. For use away from home, the phone needs an address that it can reach there, for example a public address of HA or a VPN on the phone. Put that address in "Second address" ([Set up](./04-set-up.md)).

## For an install as a developer

The watch app is not in the Zepp store. To install it, you need:

- Node.js with npm.
- A Zepp developer account for the Zeus CLI (`zeus login`).
- The Developer Mode of the Zepp App.

The steps are in [Install](./03-install.md).
