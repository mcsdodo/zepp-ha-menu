# Third-party notices

The code of HA Menu is under the MIT licence ([LICENSE](./LICENSE)). These parts come from other projects and keep their own licences.

## Material Design Icons (MDI)

- Project: Material Design Icons 7.4.47 (`@mdi/font`, `@mdi/svg`), by Pictogrammers, <https://pictogrammers.com/>.
- Licence: Apache License 2.0 for the icons and the fonts. Full text: [LICENSES/Apache-2.0.txt](./LICENSES/Apache-2.0.txt). The Pictogrammers licence text of the package: [watch-app/tools/MDI-LICENSE.txt](./watch-app/tools/MDI-LICENSE.txt).
- Files in this repository:
  - [watch-app/app/assets/default.r/fonts/mdi.ttf](./watch-app/app/assets/default.r/fonts/mdi.ttf): a changed file. It is a subset of the MDI font, with the code points moved to U+E000 and up. [watch-app/tools/make_icon_font.py](./watch-app/tools/make_icon_font.py) makes it from the MDI packages.
  - [watch-app/app/shared/mdi-glyphs.js](./watch-app/app/shared/mdi-glyphs.js) and [custom_components/ha_menu/frontend/icons.json](./custom_components/ha_menu/frontend/icons.json): the MDI icon names and their code points in the subset font.
  - [watch-app/app/assets/default.r/icon.png](./watch-app/app/assets/default.r/icon.png): the app icon, made from the MDI glyph `home-assistant` by [watch-app/tools/make_app_icon.py](./watch-app/tools/make_app_icon.py).

Pictogrammers states that icons in the "Brand / Logos" category are not covered by its licence. The subset font has no glyph of this category: `make_icon_font.py` leaves out each icon with the MDI tag "Brand / Logo".

## @zeppos/zml

- Project: `@zeppos/zml` 0.0.38, by Zepp Health, <https://github.com/zepp-health/zml>.
- Licence: Apache License 2.0. Full text: [LICENSES/Apache-2.0.txt](./LICENSES/Apache-2.0.txt).
- The repository does not contain it. npm installs it in `watch-app/app/node_modules/`, and `zeus build` puts it into the built app (`.zab`).
- Its NOTICE file:

```text
Copyright (c) 2023-present Zepp Health. All Rights Reserved.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
```

## Trademarks

HA Menu is not an official Home Assistant project.
