# 10. Remove HA Menu

## The integration

Export the menu first if you want to keep it: HA page "HA Menu", **Export file**.

Then delete the HA Menu entry in HA, Settings, Devices and services, HA Menu.

- The "HA Menu" token of the watch user stops. The phone gets HTTP 401.
- HA Menu deletes its stored data: the menu, the PINs and the Watches records.
- The watch user (default name "Watch") stays. If it has no other use, delete it in HA, Settings, People, Users.

To remove the files too:

- From the Marketplace: remove HA Menu there, then restart HA.
- By hand: delete the folder `/config/custom_components/ha_menu/`, then restart HA.

## The watch app

Remove HA Menu from the watch in the Zepp App, in the list of the apps of your watch.
