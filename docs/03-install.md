# 3. Install

Install the integration first, then the watch app.

## The integration

### From the Marketplace (HACS)

From Home Assistant 2026.11, HACS is part of HA as the Marketplace (Settings, Marketplace).

HA Menu is not in the catalog of the Marketplace yet. Add its repository yourself, as a custom repository. The Marketplace then installs and updates HA Menu like any other repository.

1. In HA, open Settings, Marketplace.
2. In the upper-right corner, select **Add from link**.
3. Under **GitHub link**, enter `https://github.com/mcsdodo/zepp-ha-menu` (or `mcsdodo/zepp-ha-menu`), then select **Add**. If you did not connect GitHub yet, the Marketplace asks you to do it first.
4. If the Marketplace asks for the type, select "Integration", then select **Add** again.
5. Open HA Menu in the list, and install it.
6. Restart Home Assistant.

To remove the custom repository later: select **Add from link**, then the remove button next to HA Menu under **Added from links**.

#### Update

A new release of HA Menu comes as an update in the Marketplace. To look for it now:

1. In HA, open Settings, Marketplace, HA Menu.
2. In the menu at the top right, select **Refresh**.
3. Install the update.
4. Restart Home Assistant.

#### When HA Menu is in the catalog

Then you can find HA Menu by search in the Marketplace, or open it with this button:

[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=mcsdodo&repository=zepp-ha-menu&category=integration)

A custom repository that the catalog lists later becomes a normal catalog repository in the Marketplace. You do not have to add HA Menu again.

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

The watch app is not in the Zepp store. Install it as a developer with the Zeus CLI:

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
