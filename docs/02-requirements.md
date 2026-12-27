# 2. Requirements

## Home Assistant

- Home Assistant 2026.11.0 or newer.
- An HA administrator for the install and the set-up. Only administrators see the page "HA Menu".
- The `recorder` integration, if an info item shows its 6 h history. HA has it by default.

The phone does not use an administrator token. The page makes a normal HA user "Watch" and its token ([Set up](./04-set-up.md)).

## Watch

- An Amazfit watch with a round 480 x 480 screen:
  - Tested: the T-Rex 3 Pro (48mm).
  - Not tested yet: T-Rex 3, T-Rex Ultra 2, Cheetah Pro, Cheetah Pro Kelvin Kiptum, Cheetah 2 Ultra, Balance, Balance 2, Balance 2 XT, Balance 3, Balance 3 Ti, Balance Ultra and Active Max. The app installs on them and has the same screens. If you own one of them, please report in a [GitHub issue](https://github.com/mcsdodo/zepp-ha-menu/issues) if it works.
  - Not supported: other screen sizes and shapes, for example the T-Rex 3 Pro (44mm), the GTR 4 and the square watches.
- On a watch with 2 keys (Balance, Balance 2, Cheetah Pro, Active Max), use touch. The focus ring of the UP and DOWN keys is not there.
- The watch is paired with the Zepp App on the phone.

## Phone

- The Zepp App, with the watch paired.
- The phone must reach the HA address. On the home network, a local address works. For use away from home, the phone needs an address that it can reach there, for example a public address of HA or a VPN on the phone. Put that address in "Second address" ([Set up](./04-set-up.md)).

## For an install as a developer

The normal install is from the Zepp store ([Install](./03-install.md#the-watch-app)). To install your own build of the watch app, you need:

- Node.js with npm.
- A Zepp developer account for the Zeus CLI (`zeus login`).
- The Developer Mode of the Zepp App.

The steps are in [Install](./03-install.md#as-a-developer).
