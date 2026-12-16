# 8. Troubleshooting

## First: the Test on the phone

Zepp App, your watch, HA Menu, Settings, **Test**. It checks each address and shows one line for each, then "OK, N items" or the error. The texts and their fixes are below.

## Setup errors on the watch

A setup error shows as a red strip on the watch. With no cache, "Not set up" shows as a screen.

| The watch shows | Cause | Fix |
|---|---|---|
| Not set up | No HA address or no token on the phone. | Set them in the Settings App ([Set up](./04-set-up.md)). Or tap **Try the demo**. |
| Wrong address | No address is `http(s)://host[:port]`. | Correct the address with the red line in the Settings App. Remove a path such as `/lovelace/0`. |
| Check the token | The token is not complete or has a wrong character, or HA refused it (HTTP 401). | Copy the token again. Make a new one on the Settings tab of the HA page if necessary. A new token stops the old one. |
| HA unreachable | The phone cannot reach HA, or HA did not answer. | Check that the phone is on a network that reaches HA. For use away from home, set a second address. |
| Phone unreachable | The watch has no Bluetooth connection to the phone. | Check the phone and the Zepp App. The rows stay visible, dimmed. |
| Install HA Menu in HA | HA answered 404: the integration is not installed, or its entry is not added. | [Install](./03-install.md) the integration and add it. |
| User not allowed | The user of the token is not in "Users that may use HA Menu" (HTTP 403). | Add the user on the Settings tab of the HA page. The Test line says "User Watch is not allowed in HA Menu". |
| Update the app | The integration needs a newer watch app. | Install the new watch app. |
| Update HA Menu in HA | The watch app needs a newer integration. | Update the integration. |

After "Check the token", "User not allowed", "Install HA Menu in HA" or an update text, the watch stops the timed refresh. Fix the cause, then hold SELECT.

## Errors in a row

| The row shows | Cause | Fix |
|---|---|---|
| Action failed | HA could not run the action. | Check the action on the HA page with **Test now...**. An entity action (for example `lock.unlock`, `button.press`) needs the entity in the target of the item. The entity field alone gives only the state line. |
| No answer | No answer in 8 s. HA can still run the call. | Wait. The row sends nothing for 10 s (Settings tab, "Wait after No answer"). The watch reads the states at once. |
| still running | A call of this item still runs. | Wait for the result. |
| Menu changed | The action of the item changed since the watch read the menu. | Nothing. The watch reads the new menu. Tap again. |
| Bad item, Bad value | The item or the value is not right, for example a level value outside the limits. | Check the item on the HA page. |
| Set the PIN in HA | The item has the PIN mode "HA Menu checks the PIN", but no PIN is set. This happens after an import. | Set the PIN in the Safety block of the item. |
| Locked for N min | 5 wrong PINs in a row. | Wait 5 min. In the PIN mode "HA Menu checks the PIN", **Unlock** in the Safety block of the item ends the lock. |
| template error | A template of the item fails, or the template failed the time check of the save (a slow template). | Check the template in the editor: the live preview shows the error. For a slow template: make it faster, then save again. |
| not supported | The watch app does not know the item type. | Update the watch app. |

## The card

| The card shows | Fix |
|---|---|
| Restart the watch (red) | The app changed after the card started. Restart the watch. |
| Grey tiles | The states are 10 min old or more: open the app to read them. One grey tile: its row is not shown now ("Show only when..."). |
| No data yet | Open the app once. |

## A change does not reach the watch

- Select **Save** on the HA page. Nothing goes to the watch before the save.
- The watch reads the states every 8 s while a list shows. Hold SELECT to read at once.
- The Watches tab shows each watch, the menu version that it has ("current" or "old"), its last call and its last error.

![The Watches tab: the user Watch, the watch T-Rex 3 Pro 48mm, the app version, the menu version "current", the last call and the last error.](./images/panel-watches-tab.png)

## The watch shows an empty menu, and the page says "The stored menu has errors"

After an update of Home Assistant, or after you install an older version of HA Menu, the stored menu can fail its check. One template that HA cannot read is enough. HA Menu then keeps the stored menu and its PINs, and gives the watch an empty menu.

1. Open the HA page. It shows the stored menu and a list of its errors.
2. Select an error to open its item. Correct the item. For an unknown field, select **Remove the field**.
3. When the page says "No errors are left", select **Save**.

If the page cannot open the stored menu, select **Export file**, correct the file in a text editor, then import it.

## Away from home

An HA address that only works on the home network does not work on mobile data. Put an address that the phone can reach away from home in **Second address**. The phone tries it when the first address fails.

The phone sends each tap to one address only, so one tap cannot run an action twice. The phone can still use the home address when you leave home. Then the first tap shows "No answer" or "HA unreachable". Select **Retry** on the card, or wait for the new states and tap the row again: the phone looks for the address that answers.

## A report

To report a problem, open an issue on GitHub and attach:

- The diagnostics file: HA page, tab **Watches**, **Download diagnostics**. The file has no address, no token and no names.
- The **Support text** of the Settings App on the phone. It has no address, no token and no names.
