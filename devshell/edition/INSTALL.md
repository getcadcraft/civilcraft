# Install {{name}} {{version}} (browser edition)

{{name}} runs in your web browser. This folder is the whole app: plain files, nothing to build and nothing to install
on the computer that serves it. You need a web server, any web server, because browsers only run apps like this
one when it comes from `http://` or `https://`.

{{privacy}} The app opens and saves files on the machine running the browser.

## 1. Get it

Pick one:

- **Download the zip** `{{zip}}` from the releases page: {{releases}}
  Check it if you like: the SHA-256 checksum is listed next to the download.
- **Or build it from the source** (Node.js 20.19 or newer and PHP 8.1 or newer; the libraries are downloaded by exact
  version and checked):

  ```sh
  git clone --branch {{slug}}-v{{semver}} {{repo}}.git
  cd {{slug}}
  node devshell/edition.mjs --version {{version}}     # → dist/{{folder}}/
  ```

## 2. Put it on a web server

Unzip it, then copy the folder `{{folder}}` anywhere your web server serves files from. Its own folder, a subfolder, or
the top of a site: all work, for example `https://example.com/tools/{{slug}}/`.

No web server yet? Any of these serves the folder you are in on your own computer. Run one inside the unzipped folder:

| You have | Run this, then open the address it prints |
|---|---|
| Python 3 | `python3 -m http.server 8000` → http://localhost:8000/ |
| PHP | `php -S localhost:8000` → http://localhost:8000/ |
| Node.js | `npx serve .` → http://localhost:3000/ |

For a server that stays up, use the one you already run:

**Apache.** Copy the folder into the document root. The `.htaccess` file in the folder sets the file types; if your
server ignores `.htaccess` files, add the same lines to the site's configuration:

```apache
AddType application/wasm .wasm
AddType text/javascript .js
AddType font/woff2 .woff2
```

**nginx.**

```nginx
location /{{slug}}/ {
    alias /var/www/{{slug}}/;          # the unzipped folder
    types { application/wasm wasm; text/javascript js; application/json json; font/woff2 woff2; text/css css; text/html html; image/svg+xml svg; image/png png; image/x-icon ico; }
}
```

**Caddy.**

```caddy
example.com {
    handle_path /{{slug}}/* {
        root * /var/www/{{slug}}
        file_server
    }
}
```

**IIS.** Copy the folder into the site. The `web.config` file in the folder adds the file types IIS does not know
(`.wasm`, `.woff2`, `.json`).

## 3. Open it

Open the folder's address in Chrome, Edge, Firefox or Safari, for example `http://localhost:8000/` or
`https://example.com/tools/{{slug}}/`. That's it. Press F1 in the app for help.

To use it with no connection, click **Save for offline** in the app's top bar once. The browser keeps a copy and opens
it from that copy when the network is gone.

{{threads}}

## Setting up this copy for a class or a team: `host.json` (ModelCraft and PartCraft)

ModelCraft and PartCraft read an optional file named `host.json` in this folder, beside `index.html`. It has one section
for each app, named `modelcraft` or `partcraft`; write it with any text editor. Nothing is repacked: people get it the next
time they load the app. A sample is in `host.sample.json`, which the app does not read until you rename it to `host.json`.

**This is not a lock.** It is a setting of this copy of the app. Someone who can change what their browser loads, or who
uses another copy of the app, is not held by it. The desktop Studio does not read it.

1. **The class style** (ModelCraft): every window opens in the Beginner style, with no news, start offers or links out of
   the app, whatever the address says.

   ```json
   { "modelcraft": { "class": "beginner" } }
   ```

2. **A profile**: the settings people start with. Set the app up the way you want it, export the settings
   (ModelCraft: Settings › ModelCraft › Menus, keys and mouse › Export settings; PartCraft: Settings › PartCraft › Profiles,
   save a profile and Export), and put the file beside `host.json`. Use a plain file name: letters, digits, spaces, `.`,
   `-` or `_`, ending in `.json`.

   ```json
   { "partcraft": { "profile": "school.partcraft-settings.json" } }
   ```

   The profile fills what a person has not stored in this copy. The apps store their options together once any one is
   changed, so someone who has used the copy before keeps their own values; add `"profileWins": true` to apply the
   profile at every start.

3. **A profile with fixed options**: the names listed in `fixed` cannot be changed in this copy. They are the names used
   inside the profile file (`scroll`, `menuStyle`, `layout`, `planes`, `snap`, …). A fixed option takes the profile's value,
   or the app's own default when the profile does not hold it. A name the app does not know is reported in Problems.

   ```json
   { "partcraft": { "profile": "school.partcraft-settings.json", "fixed": ["scroll", "menuStyle", "layout"] } }
   ```

4. **Hide tools**: the ids listed in `hide` leave the toolbars, ribbons, toolboxes and menus of this copy. A menu or group
   with nothing left is not shown, and Settings says how many tools are hidden and lists them.

   ```json
   { "modelcraft": { "hide": ["draw.circle", "file.import-sketch"] } }
   ```

   The ids are command ids such as `draw.line` or `export.stl`. To see them, open the app, press F12 and type
   `ccInput.commands.map(c => c.id)` in the console. An id that no tool has is reported in Problems and the rest holds.
   A hidden tool's key and typed name still run it. To refuse those too, also put `hide:<id>` in `fixed`:
   `"fixed": ["hide:draw.circle"]`.

5. **A setup for each page or class**: `setups` holds named variants of the section. A name is up to 40 lower-case
   letters, digits and `-`. A setup may give `class`, `profile`, `profileWins`, `fixed` and `hide`; each one it gives
   replaces the section's value, and the rest come from the section.

   ```json
   { "partcraft": { "hide": ["view.section"],
                    "setups": { "short": { "hide": ["view.section", "view.measure"] }, "full": { "hide": [] } } } }
   ```

   Link to `index.html?host=short` for one page or class and `index.html?host=full` for another. An address without
   `?host=` uses the section's own values, and so does a name the file does not list (Problems says so). Each setup keeps
   its own record in the browser.

6. **A setup for each person**: the app has no accounts of its own here. Let your own server answer `host.json`
   according to who is signed in to it (a script or a rewrite rule at that address, sent with `Cache-Control: no-store`).
   The app asks the network first, so a change arrives on the next load. Offline, the saved copy uses the last
   `host.json` it received on that browser, so on a shared computer it may be the previous person's.

What a person had stored before is kept: while `host.json` holds values, the copy writes to a second record in the
browser, and when you remove the file their earlier settings are back.

The app waits at most 3 seconds for `host.json`. If your server is slower than that, the app starts as if there were no
file and says so in Problems, so a class copy would then show the full app until it is reloaded.

"Save for offline" keeps the last `host.json` and profile it saw.

## Why double-clicking index.html does not work

Opening `index.html` from your file manager loads it from a `file://` address. Browsers refuse to run JavaScript
modules, workers and WebAssembly from `file://` addresses, for your safety, so the page stays empty. Serve the folder
with any web server from step 2 instead; the one-line Python, PHP or Node commands are enough.

## Troubleshooting

- **The page is blank or the app never appears.** Open the browser's developer console (F12). If it says a module was
  blocked because of its MIME type, your server sends `.js` files with the wrong type: add the lines from step 2.
- **"Incorrect response MIME type. Expected 'application/wasm'".** Harmless: the app falls back to a slower way of
  loading WebAssembly. Add the `.wasm` line from step 2 to make it quiet and quicker.
- **Some files are missing (404 in the console).** Copy the whole folder, including `assets/`, and keep its layout.
- **Save for offline is not offered.** Browsers allow it only on `https://` addresses and on `localhost`.
- **It worked, then shows an old version.** Your browser kept a saved copy: click **Offline ready** in the top bar and
  choose to save again, or remove the copy.

## Updating to a new version

Each version is its own folder (`v0.4`, `v0.5`, …). Download the new one, put it beside the old one or in its place,
and open its address. Settings and your saved-for-offline copy belong to the folder's address: if the address stays
the same, the app keeps your settings; click **Save for offline** again to refresh the offline copy. Your drawings
are your own files and are never touched by an update.

## Removing it

Delete the folder from the web server. To remove the browser's offline copy and settings too, open the app once more
and remove the offline copy from the top bar, or clear the site's data in your browser's settings.

## License

{{name}} is licensed under the Apache License 2.0 (`LICENSE`). The libraries it includes and their licenses are listed in
`THIRD_PARTY.md`; each one's own license sits beside it under `assets/vendor/`. "{{name}}" and "CadCraft" are trademarks:
a fork must use another name (`TRADEMARKS.md`).
