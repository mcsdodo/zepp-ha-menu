# 4. Set up

The set-up has 3 steps: a token for the watch in HA, the phone settings, and the menu.

## 1. Make the watch token in HA

![The Settings tab of the HA Menu page: Phone access with the button "Make a watch token", the users that may use HA Menu, the call times, the import and the integration version.](./images/panel-settings-tab.png)

1. Open the page "HA Menu" in the HA sidebar, tab **Settings**.
2. Select **Make a watch token**, then **Make the token**.
3. Select **Copy**. The token shows only once. HA Menu does not keep it.

![The dialog "Make a watch token" with the new token (masked in this picture), the button Copy and the steps for the Zepp App.](./images/panel-token-dialog.png)

What the button does:

- It makes the HA user "Watch" if it is not there. This user has no administrator rights and no password for the HA login.
- It makes a new long-lived token for this user. A new token replaces the old token of HA Menu. A phone with the old token stops at once.
- It adds the user "Watch" to the list "Users that may use HA Menu".

You can also use the token of another HA user. Then add that user to "Users that may use HA Menu" with **Add user**. HA Menu answers only users in this list. An empty list means: no phone gets access. The page shows a warning next to an administrator in the list.

## 2. Set up the phone

In the Zepp App: your watch, HA Menu, Settings.

| Field | What to put in |
|---|---|
| HA address | The address of HA, `http(s)://host[:port]`, for example `https://homeassistant.local:8123`. A new address turns the demo mode off. |
| Token | Paste the token. The field never shows the token. If the token is not complete or has a wrong character, a red line says "The token is not complete or has a wrong character. Copy it again.". |
| Second address | Optional. An address for use away from home. The phone tries it when the first address fails. The first tap after you leave home can show "No answer" or "HA unreachable": see [Troubleshooting](./08-troubleshooting.md#away-from-home). |
| Demo mode | Off. See [Demo mode](./07-demo-mode.md). |
| Buzz on the result | Optional. A short buzz for a good result, a longer buzz for an error. No buzz for a tap. |
| Screen stays on | Optional. While the app is open, the screen stays on until 5 min after the last key or tap. |

Then select **Test**. The line at the top of the page shows the result, for example "Test OK, 9 items". After you change an address, the token or the demo mode, it shows "Not tested": select **Test** again. Under the button, the result has one line for each address, and a last line:

```
Address 1: OK, HA Menu 1.0.0, user Watch
Address 2: HA unreachable
OK, 9 items
```

If a red line under an address says "This address is not used. Write it as http(s)://host[:port], with no path.", correct that address. Until then, the phone uses only the other address.

If a line of the Test shows an error, the fix is under it. If no address works, there is no last line. For more, see [Troubleshooting](./08-troubleshooting.md).

Other parts of the Settings App:

- **Reset cache**: the watch clears its cache at its next read, then reads the menu again. The page shows the time of your last press for 24 h.
- **Remove token**: the phone forgets the token, after a second tap on **Yes, remove**. The token stays valid in HA. An empty token field does not remove the token.
- **Support text**: the app and integration versions, the watch model, the last error and the last test. It has no address, no token and no names. Copy it by hand into a report.

The texts of the Settings App follow the language of the phone.

## 3. Make the menu

A new entry has an empty menu. Make the menu on the tab **Menu** of the HA page, then select **Save**. See [Build the menu in the panel](./05-build-the-menu.md). If you have an export file `ha-menu.json`, you can import it ([Export and import](./05-build-the-menu.md#export-and-import)).

The watch reads the saved menu at its next refresh: every 8 s while a list shows, or at once when you hold SELECT.

## Options

The tab **Settings**, part **Calls**, has 3 options:

| Option | Default | What it does |
|---|---|---|
| Wait after "No answer" | 10 s | After "No answer", the watch sends no new call of that item for this time. |
| Wait for a toggle | 2 s | HA waits for the new state of a toggle before it answers. A lock, a cover or a valve that needs more time shows "sent", then its state. |
| Template time limit | 1 s | A slower template gets a warning on save. HA Menu saves it, but does not render it on the watch. |
