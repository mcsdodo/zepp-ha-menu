# The Zepp store form of HA Menu

This folder has the texts and the answers for the release form in the Zepp Console (<https://console.zepp.com>). The rules come from the Zepp page "How to submit an App" (<https://docs.zepp.com/docs/distribute/>).

[../tools/store_kit.py](../tools/store_kit.py) makes the files of the form and checks them. The files stay outside the repository.

## The form

| Field of the form | What to give | The Zepp rule |
|---|---|---|
| Country | The maintainer decides. | None. |
| Category | The closest of Tools, Utilities or Efficiency. The Zepp page has no list: look in the Console. | None. |
| Application package | The `.zab` of `zeus build`. | "The appId in the package must be the same as the appId specified in the application release." |
| Supported devices | Filled in from the package. Check that the list has only the 13 models of [../../docs/02-requirements.md](../../docs/02-requirements.md). | "the name of the supported devices will be automatically recognized and filled in" |
| Version | Filled in from the package. | None. |
| Languages | en-US ([en-US.md](./en-US.md)) and sk-SK ([sk-SK.md](./sk-SK.md)). Each language has a name, a profile, the details and the preview images. | "Select the languages supported by your app" |
| New Version Introduction | `whats-new.txt` of each language, from the part "New in X.Y.Z" of the language file. | None. |
| Review notes | `review-notes.txt`, made from [review-notes.md](./review-notes.md). The reviewer has no Home Assistant, so the text names the demo. | None. |
| Application icon | `icon-240.png` | "Icon size: 240 * 240px, image format: PNG", a circle with a transparent background and no margin. |
| Profile preview images | `screenshots/`, in the order of the names. The same images for both languages. | 360 x 360 px PNG, a circle with a transparent background and no margin. "3 or more screenshots are recommended." |
| Privacy statement | `privacy.txt`, made from [../../docs/privacy.md](../../docs/privacy.md). | "The privacy policy must fully describe how your application collects, uses and shares user data." |
| Calling permissions | `data:os.device.info`, `device:os.local_storage` | "Check the data permissions that the application needs to call" |
| SDK | None. If the form asks for libraries: the package contains zml of Zepp Health, for the messages between the watch and the phone. | "If the SDK is included, please describe the name of the SDK and the purpose of use." |

The form in the Console has these limits, in characters: the app name 30, the profile (Short Description) 100, the details (Full Description) 1500, New Version Introduction 200, the privacy statement 2000. The form cuts a longer text and shows no error. The tool refuses a text over its limit: shorten the file in this folder, not only the form.

## The rules for the texts

- Write "Home Assistant" in full. "HA" is only a part of the app name. The rule is on <https://contributors.home-assistant.io/brand/name-and-logo/>.
- The name and the logo of Home Assistant are trademarks. Use the name only to say what the app works with. Never use the logo in an image of the form.
- Keep the last sentence: HA Menu is an independent project.
- Do not use "Zepp" in the name of the app. The rule is on <https://docs.zepp.com/docs/guides/brands-assets/>.
- Do not write a version of the app in a text. The form has its own field for it. Only the heading "New in X.Y.Z" has the version.
- For each new app version, change the heading "New in X.Y.Z" and its text in both languages. The tool refuses the text of another version.
- Change both languages together. The tool refuses texts with a different number of lines.

## Prepare the files

The workflow "Store package" ([../../.github/workflows/store.yaml](../../.github/workflows/store.yaml)) does these steps in a clean checkout of each release tag. It attaches `HA_Menu-X.Y.Z.zab` and `HA_Menu-store-X.Y.Z.zip` to the GitHub release. Download both, unpack the zip, and open its `index.html`: it has each text with a Copy button, in the order of the form, and the images. Look at each image. The Zepp store has no upload API, so the submission stays a step of the maintainer.

To make the files on your own machine:

1. Build the package in a clean clone, in [../app/](../app/). The package also contains the files of that folder (`.ip-package`), so a private file there goes to Zepp.

   ```sh
   (cd watch-app/app && npm ci && npx zeus build)
   ```

2. Make the files, and check the package. From the repository root, with the Python of the venv:

   ```sh
   "$HA_MENU_DEV/venv/bin/python" -I watch-app/tools/store_kit.py --package watch-app/app/dist/FILE.zab
   ```

   The files go to `$HA_MENU_DEV/store/`. The tool removes the old PNG files of its folder `screenshots/`. If the version or the watches of the package are not those of [../app/app.json](../app/app.json), the tool stops with the reason.

3. Look at each image.

## The page of all releases

This page has a tab for each release, with a Copy button for each text. Update it with each release of the watch app. `--page` adds the release of [../app/app.json](../app/app.json) and keeps the older ones:

```sh
"$HA_MENU_DEV/venv/bin/python" -I watch-app/tools/store_kit.py --page "$HA_MENU_DEV/store-page"
```

Each folder `X.Y.Z` there is the unpacked store zip of a release. If an older folder is missing, unpack the zip of that release into it, then run the command again. The Download buttons of the images work only when the page is a claude.ai artefact.

To publish, when `HA_MENU_STORE_ARTIFACT` is set (not set or empty: the page stays local):

1. Call `get_artifact` with the slug in `$HA_MENU_STORE_ARTIFACT`. It gives `base_version`.
2. If `publish_files` refuses the files of `$HA_MENU_DEV`, copy the folder `store-page` to a folder that the session can read.
3. Call `publish_files` with the slug, `base_version`, `mode: "patch"`, and one entry for `index.html` and for each PNG file of the new `X.Y.Z/`. `as` is the path in `store-page`. The files of the older releases stay.

## Submit (only the maintainer)

1. Log in to the Console. Check that your nickname has no private data: the store shows it.
2. Open the app with the appId of [../app/app.json](../app/app.json), and start a release.
3. Select the countries and the category.
4. Upload the package. Check the version and the list of the supported devices.
5. Add the languages en-US and sk-SK. Paste the 4 texts of each one, and upload the screenshots.
6. Upload the icon, and paste the privacy statement.
7. Select the 2 permissions. Answer the SDK field. Paste the review notes.
8. Submit. The Zepp page says: "the review time is generally 1~5 working days".
9. If the review refuses the app, read the reason in the Console. Correct this folder first, then select Edit in the Console.

After the approval:

1. Install HA Menu from the store on a phone that never had it. Open its settings in the Zepp App: the page must show the address and the token field.
2. Change the text "is not in the Zepp store" in [../../README.md](../../README.md), [../../docs/02-requirements.md](../../docs/02-requirements.md) and [../../docs/03-install.md](../../docs/03-install.md).

A later version goes through "Version Upgrade" in the Console. The form keeps the values of the last version, but New Version Introduction is empty. Compare the full description and the privacy statement with the files: the form does not get a change of this folder. Set `version.code` and `version.name` in [../app/app.json](../app/app.json) first, and write the part "New in X.Y.Z" of both languages.
