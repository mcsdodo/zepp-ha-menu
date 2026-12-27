# 3. Install

Install the integration first, then the watch app.

## The integration

### From the Marketplace (HACS)

From Home Assistant 2026.11, HACS is part of HA as the Marketplace (Settings, Marketplace).

HA Menu is in the catalog of the Marketplace.

1. In HA, open Settings, Marketplace.
2. Search for "HA Menu", and open it. Or open it with this button:

   [![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=mcsdodo&repository=zepp-ha-menu&category=integration)

3. Install HA Menu.
4. Restart Home Assistant.

If you added HA Menu earlier as a custom repository (**Add from link**), it is now a normal catalog repository. You do not have to add it again.

#### Update

A new release of HA Menu comes as an update in the Marketplace. To look for it now:

1. In HA, open Settings, Marketplace, HA Menu.
2. In the menu at the top right, select **Refresh**.
3. Install the update.
4. Restart Home Assistant.

### By hand

1. Copy the folder `custom_components/ha_menu/` of this repository to `/config/custom_components/ha_menu/` on the HA host.
2. Restart Home Assistant.

For an update by hand, delete the old folder first, so that no removed file stays.

### Add the integration

1. In HA, open Settings, Devices and services, Add integration.
2. Search for "HA Menu" and select it.
3. If HA asks "Do you want to set up HA Menu?", select OK.
4. The dialog "HA Menu" shows the text "Add HA Menu. Then open HA Menu in the sidebar.". Select Submit.

![The HA dialog "HA Menu" with the text "Add HA Menu. Then open HA Menu in the sidebar." and the button Submit.](./images/ha-add-integration.png)

HA Menu has one entry only. A second try shows "HA Menu is already added. Open HA Menu in the sidebar.".

The page "HA Menu" is now in the sidebar. The cog of the HA Menu entry (Settings, Devices and services, HA Menu) also opens it.

A new entry has an empty menu. Continue with [Set up](./04-set-up.md).

## The watch app

The watch app is in the Zepp store.

1. In the Zepp App, open the app store of your watch.
2. Search for "HA Menu" and install it.

Continue with [Set up](./04-set-up.md).

### As a developer

To run your own build, install the watch app with the Zeus CLI ([what you need](./02-requirements.md#for-an-install-as-a-developer)):

1. Turn on the Developer Mode of the Zepp App.
2. Get the code of this repository.
3. Install the packages and log in:

   ```sh
   cd watch-app/app
   npm install
   npx zeus login
   ```

4. Make a QR code of the app:

   ```sh
   npx zeus preview -t "Amazfit T-Rex 3 Pro (48mm)"
   ```

   For another watch, use its name in the Zeus CLI, for example `"Amazfit Balance 2"` or `"Amazfit T-Rex Ultra 2"`. Without `-t`, the CLI asks for the watch.

5. In the Zepp App: Profile, your watch, Developer Mode, scan. Scan the QR code. A phone camera app does not work. A QR code is valid for 7 days.

The Zepp App then installs HA Menu on the watch. `zeus build` and `zeus preview` need network access.

Developers can also use the Developer Bridge of the Zeus CLI. [watch-app/app/README.md](../watch-app/app/README.md) has the build steps.
