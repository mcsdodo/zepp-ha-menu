# Review notes

[../tools/store_kit.py](../tools/store_kit.py) makes `review-notes.txt` from the part below. The reviewer of Zepp reads it. Never write an address or a token of a real Home Assistant here.

## Text

HA Menu shows a menu of the user's own Home Assistant server on the watch.

You can test the app with no server and no account:
1. Open HA Menu on the watch.
2. Tap "Try the demo". You can also turn on "Demo mode" in the settings of HA Menu in the Zepp App.
3. The app shows a sample home. You can open each item and tap it. The demo sends no request to any server.

For normal use, the user enters the address and the access token of their own Home Assistant server in the settings of HA Menu in the Zepp App. The server needs the free integration "HA Menu". Without an address and a token, the app shows no menu. This is correct behavior.

Permissions:
- data:os.device.info: the watch model, and a short hash that tells the watches of one user apart.
- device:os.local_storage: the last menu and the settings on the watch.

The app has no account, no analytics and no ads. It sends data only to the server of the user.

Tested on the Amazfit T-Rex 3 Pro (48mm).

User manual and source code: https://github.com/mcsdodo/zepp-ha-menu
