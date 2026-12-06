# 7. Demo mode

The demo mode shows HA Menu with a sample home and no Home Assistant. No request leaves the phone.

## Start the demo

Use one of these:

- On the watch: with no HA address or no token, and no cache, the app shows "Not set up" with the hint "Zepp app: your watch, HA Menu, Settings. Add the HA address and the token." and one row **Try the demo**. Tap it.
- On the phone: Zepp App, your watch, HA Menu, Settings, **Demo mode** on.

The demo never starts by itself.

## The sample home

- Garage (cover), Front door (toggle, a lock, with the confirm "Unlock?" while it is locked), Goodnight (action with a confirm), Outside (info with history), Lamp (level), Fan speed (select), Disarm alarm (action with a PIN), Kitchen (group: Ceiling, Coffee maker, Close the window) and Music (app).
- 2 chips: the lights that are on, and the alarm state.
- The card tiles Garage, Front door and Goodnight, and the card title "Alarm" with the alarm state.
- The PIN of Disarm alarm is **1234**.

An action changes the demo state and answers after 0.6 s. Each screen shows the line "Demo: nothing is sent". The card shows "Demo".

![The home screen in demo mode: the title "Demo home", the line "Demo: nothing is sent", the chips "2 on" and "armed_away", and the rows Garage, Front door and Goodnight.](./images/watch-demo.png)

![The shortcut card in demo mode: the mark "Demo" in the title line, and the tiles Garage, Front door, Goodnight and More.](./images/watch-card-demo.png)

## End the demo

- Turn **Demo mode** off in the Settings App, or
- Put a new HA address in the Settings App. This turns the demo off.

When the demo starts or ends, the watch clears its cache and reads the menu again. So the demo items do not stay on the screen or on the card after the demo.
