# Ricky's Meat Shop — Inventory & Sales

A local inventory and sales system with stock management, sales by weight, receipts, transaction logs, Excel import/export, account settings, animated light/dark themes, modal notifications, and a replayable 28-step walkthrough.

**The Windows installer works offline and includes its runtime and SQLite database.** Users need Windows 10/11 x64 (Intel/AMD). The system opens in its own Electron desktop window; no separate browser is required. They do not need MongoDB, Node.js, npm, VS Code, or coding tools. Styles, images, and Excel processing are bundled locally.

Read [README-DESKTOP-OFFLINE.md](README-DESKTOP-OFFLINE.md) for installation, daily use, transfers, backups, and troubleshooting.

## Install on another computer

Copy `dist/RickysMeatShop-Setup-2.2.1-x64.exe` to the other computer and run it. Leave the desktop shortcut selected. First launch opens a window to configure the single login account, then opens the desktop app window. Subsequent launches only require the shortcut. Installation is per Windows user and requires no internet downloads on the receiving computer.

The installer contains no private shop records or credentials. To transfer existing MongoDB records, export a backup from the old system and use **Import Excel Files → Replace Current Inventory → Import All Sheets** on the new empty installation. Set the login and global preferences separately. Full instructions are in the desktop guide.

## Architecture and existing data

Version 2.2 adds **Sales by item** to **Daily Sales** in Ricky's Meatshop. Select a product to see its receipts for the chosen day. The report groups recorded item totals by product name and uses the prices saved at checkout. When a discount or extra charge changes the receipt total, the report shows both gross and net sales. It splits the adjustment in proportion to each item's value and distributes leftover centavos by largest remainder. Receipts without enough item details, including plain Excel log imports, contribute to the daily total and are listed separately from product totals.

Version 2.1 adds **Daily Sales** to Ricky's Meatshop. The calendar groups completed sales by date in Asia/Manila and shows transaction counts. Select a day to review net sales, weight sold and the individual transactions, or choose **Today**. The report reads existing logs and works offline. Undoing a sale removes it from the report. Stock adjustments are excluded. Imported SALE rows use the recorded amount and weight, with a notice for missing values or unrecognized dates. The tab is unavailable in Trading. Run `npm run test:daily-sales` to check date handling, daily totals, sales and undo, and business visibility.

Version 2.0 adds a **Business** selector for **Ricky's Meatshop** and **Ricky Meatshop Trading**. Each has independent stock, sales, logs, totals, original workbooks, and Excel backups. Existing records remain with Ricky's Meatshop; Trading starts empty. Both businesses share the login, appearance, app updates, and default low-stock preference. No internet connection is needed to switch or use either business.

The original shop retains the `app_state` document with ID `main`. Trading uses the `trading` document in the same database, with its own revision counter. The existing `/api/state` endpoint defaults to the original shop for compatibility. Trading uses `/api/business-state?business=trading`, a separate endpoint that older servers do not support, and verifies the business ID in the response. Invalid business IDs and mismatched request business IDs are rejected. The frontend also uses separate browser backup keys. Switching waits for queued saves and settings requests, blocks unfinished carts, and reloads the selected business to clear forms and previews after confirmation.

Exports include business metadata and a business-specific filename. A backup can be restored only in its matching business; backups made before version 2.0 belong to the original shop. Ordinary stock spreadsheets can be imported into either selected business. A full desktop data-folder backup preserves both businesses together. Run `npm run test:businesses` for isolation, legacy records, backup restores, switch guards, restart persistence and mobile layout checks using temporary data and blocked external requests.

```text
Desktop shortcut -> RickysMeatShop.exe (Electron window)
                 -> bundled Node.js + Express at 127.0.0.1:3210
                 -> embedded SQLite database
```

The frontend uses HTML, CSS and plain JavaScript. Tailwind is compiled at build time; SheetJS processes workbooks locally. `storage.js` supports SQLite and MongoDB with the same atomic revision checks, preventing stale browser tabs from overwriting newer records.

**The existing source launcher continues to use MongoDB.** This change does not replace or modify the original MongoDB database. The installed desktop launcher uses SQLite and port 3210, separately from the source app at port 3000. Each desktop has independent records; installations do not synchronize automatically.

Passwords are salted and hashed. Login sessions use HttpOnly, SameSite cookies. The server binds to 127.0.0.1 for local use. Browser storage provides a fallback backup and remembers appearance/tour preferences; the local database remains primary.

## Build the Windows installer (maintainer only)

The build computer needs Windows, PowerShell, Node.js 22.12+ / npm, internet access and the Inno Setup compiler. Ordinary users do not need these tools. This release uses **Inno Setup 6.4.3** and bundles **Node.js 24.23.0 for Windows x64** and **Electron 45.6.1**. `npm ci` downloads Electron using its verified distribution; all required runtimes are then included in the installer. Review the applicable compiler license when choosing another version.

```powershell
npm ci
npm run build:css
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-desktop.ps1 -IsccPath "C:\Path\To\Inno Setup\ISCC.exe"
```

On the original workspace, `npm run build:desktop` uses `.local/build-tools/inno/ISCC.exe`. Pass `-NodeVersion v24.x.y` with a real published Node 24 release to change the runtime.

The builder verifies the Node archive against official SHA-256 checksums, builds local CSS, stages an explicit allowlist of app files, installs production dependencies, includes licenses and compiles the installer. It never packages `.local`, real credentials or shop databases. Staging is kept under `.local` for inspection; `build-info.json` records the runtime version/checksum.

Outputs are `dist/RickysMeatShop-Setup-2.2.1-x64.exe` and its `.sha256` checksum file. `dist/` is ignored by Git. The installer is unsigned. Sign distribution releases where a trusted publisher is required.

### Publish desktop updates

Settings shows the installed version from the app manifest (the browser uses the protected `/api/app-info` endpoint). Installed Windows x64 builds check the public GitHub repository `JohnPaulZer/rmt-sales-system` at startup and hourly while open, retry after connection failures, and check again when connectivity returns. A notification links to Settings, where the user downloads the update and chooses **Restart and install**. Offline inventory and sales do not depend on GitHub.

For each release, increment `package.json` and the root versions in `package-lock.json`, build the installer, then publish a **stable GitHub Release** tagged `vX.Y.Z` and mark it as the latest release. Attach both build outputs with their original names: `RickysMeatShop-Setup-X.Y.Z-x64.exe` and `RickysMeatShop-Setup-X.Y.Z-x64.exe.sha256`. Upload both assets before publishing the release. Drafts, prereleases, tags without releases, and releases without both assets are not installed. The repository must remain publicly readable; no GitHub token is bundled. This workflow uses GitHub's [latest release API](https://docs.github.com/en/rest/releases/releases#get-the-latest-release).

The updater compares numeric versions, restricts downloads to this repository and GitHub asset hosts, verifies size and SHA-256 before installation, and removes failed partial downloads. It keeps the renderer sandboxed using a limited [preload bridge](https://www.electronjs.org/docs/latest/api/context-bridge). Downloads require internet access; installation rechecks the latest release and the downloaded file. GitHub outages and rate limits leave the installed version usable. Restart waits for pending saves, refuses an unfinished sale or failed save, stops the owned database, then runs the existing installer in the same program folder using Inno Setup's [silent installation options](https://jrsoftware.org/ishelp/topic_setupcmdline.htm). The helper reopens the app after success and reports installation failures. Records and login details remain in the separate data folder. Update downloads and the installer log are under `data/updates`.

If an older version closes without installing an update, run the v2.2.1 installer manually once over the existing installation. Version 2.2.1 waits for a separate Windows update worker to signal readiness before closing. The worker waits for the shop to exit, verifies the installer again, runs Setup and reopens the app. If the worker fails to start, Settings displays a retry message and the shop stays open.

`npm run test:updates` checks release selection, offline retries, integrity and network failures. After building, `npm run test:updates-ui` checks the packaged bridge, Settings, notifications, cart and save guards and browser fallback. `npm run test:update-helper` checks the Windows helper with temporary executables. `npm run test:update-restart` tests a failed startup followed by a successful retry from Settings, installation and a visible relaunch. It uses a temporary copy of the packaged app and an isolated Inno Setup fixture that changes only that copy's version files and creates no shortcuts or uninstall registration.

Run `npm run test:desktop` after building to check the packaged Electron app using temporary credentials and a temporary SQLite database. This covers login, stock/sales, Excel import/export, window reuse, close guards and persistence after restart. `npm run test:offline` covers the underlying offline API and workbook restore workflow. These tests do not use shop records.

Build references: [Node SQLite](https://nodejs.org/docs/latest-v24.x/api/sqlite.html), [Tailwind CLI](https://v3.tailwindcss.com/docs/installation), [Inno Setup](https://jrsoftware.org/).

## Stylesheet maintenance

`tailwind.config.js` scans `sales.html` and `js/*.js`, including dynamically rendered UI. Run `npm run build:css` whenever utilities or theme tokens change, and commit `css/tailwind.css`. Keep complete utility class strings in source instead of constructing names from fragments. The desktop build automatically regenerates CSS. There is no runtime CDN dependency.

## Run the existing MongoDB source project

Source development needs Node.js 22.12+ and MongoDB Community Server. This setup is separate from the installer:

```powershell
npm ci
npm run build:css
# Only for a new checkout; this replaces the configured account:
powershell -NoProfile -ExecutionPolicy Bypass -File configure-login.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File install-shortcut.ps1
npm run start:desktop
```

Skip account configuration if keeping `.local/auth.json`. The source shortcut and `npm run start:desktop` open Electron using the existing Node/MongoDB account and database at port 3000. The source server and MongoDB remain running when that window closes; the installed SQLite app owns and stops its own server. `npm run start:local` retains browser access for development. `npm start` starts only the server. Do not open `sales.html` directly. The launcher reuses MongoDB on port 27017 or starts the installed server using `.local/mongodb`.

From 2.0.1, the source launcher checks the background server's version and business support before reusing it. After an update, it replaces an outdated Node server only when that process owns the app port and runs this workspace's `server.js`. Other applications are left alone. This prevents an old background process from serving new interface files without the Trading API. Close and reopen the source app after updating; your saved MongoDB records remain intact. `npm run test:source-launcher` exercises replacement, reuse and process ownership with isolated fixture servers.

For SQLite development, use Node 24, set `RMT_STORAGE=sqlite`, and point `RMT_DATA_DIR` and `RMT_AUTH_FILE` to isolated data/account paths before `npm start`. Never point tests at real records.

## Main files

| Files | Purpose |
| --- | --- |
| `sales.html`, `js/app.js` | Interface, stock, cart, sales and logs |
| `server.js`, `storage.js`, `settings.js` | Protected API, storage adapters and preferences |
| `auth.js`, `js/auth.js` | Password hashing, sessions, login animation and logout |
| `js/loading.js`, `css/loading.css`, `assets/loading/` | Branded startup screen, local background/font, and replayable preview |
| `js/database.js` | Save queue, status and conflict handling |
| `js/excel-core.js`, `js/excel-ui.js` | Workbook processing and originals |
| `js/dialogs.js`, `css/dialogs.css` | Modal notifications and confirmations |
| `js/walkthrough.js`, `css/walkthrough.css` | Tour and safe practice examples |
| `js/theme.js`, `css/theme.css` | Animated theme switching |
| `tailwind.config.js`, `css/tailwind.input.css`, `css/tailwind.css` | Local stylesheet inputs/output |
| `desktop/` | Electron window, secure session, first-run account setup, server lifecycle and stop utility |
| `scripts/build-desktop.ps1`, `scripts/desktop.iss` | Packaging and installer definition |
| `start-local.ps1`, `install-shortcut.ps1` | Existing MongoDB source launcher/shortcut |
| `tests/` | Excel, API, browser and offline checks |

## Data and configuration

The startup screen uses the shop's existing logo over a warm butcher-shop background, with a cutting-board progress animation. It plays only on the first opening in a new app tab/window; reloads, logout, and return navigation in the same tab skip it. It stays visible for at least eight seconds, then completes and fades out over about one second. Estimated progress advances evenly and stays below 100% until the session check and, for signed-in users, app initialization finish. Reduced-motion preferences remove movement while keeping the eight-second reading time. Connection errors release the screen immediately to the existing login error state; startup requests time out after 15 seconds. All assets work offline.

Open `/assets/loading/` on the running local app to inspect the standalone animation with Pause/Resume and Replay controls. Run `node scripts/prepare-loading-preview.cjs` to prepare a static, data-free preview under `.local/loading-site/dist`.

Installed program files live in `%LOCALAPPDATA%\Programs\RickysMeatShop`. Persistent data lives separately in `%LOCALAPPDATA%\RickysMeatShop\data`: `shop.sqlite` stores records/preferences; `auth.json` stores the login. Updates and uninstalls preserve that folder. Stop the system before copying a full backup and keep any SQLite WAL/SHM files with the database.

| Server variable | Default / purpose |
| --- | --- |
| `PORT` | Source 3000; installed launcher 3210 |
| `RMT_STORAGE` | Unset: MongoDB; `sqlite`: embedded database |
| `RMT_DATA_DIR` | SQLite data directory; source fallback `.local` |
| `RMT_AUTH_FILE` | Account file; source fallback `.local/auth.json` |
| `MONGODB_URI` | Source default `mongodb://127.0.0.1:27017` |
| `MONGODB_DB` | Source default `sales` |
| `RMT_INSTANCE` | Launcher identity to avoid opening a different installation |

For isolated launcher tests, `RMT_DESKTOP_DATA_DIR` and `RMT_DESKTOP_PORT` override the installed data folder/port. Users should keep defaults. The launcher sets SQLite and its own account/data paths; no system-wide PATH or database service is installed.

## Validation

The Excel-related checks use private local workbooks at `tests/fixtures/inventory.xlsx` and `tests/fixtures/rmt.xlsx`. These contain shop records and are excluded from Git, so a fresh clone needs those files supplied locally before running the Excel, integration, or offline checks. Keep real workbooks, database backups, and credentials out of commits. The loading-screen checks use isolated in-memory data and need no private workbooks.

```powershell
npm test
npm run test:offline
npm run test:loading
npm run test:auth
npm run test:settings
node tests/integration.cjs
npm run test:theme
npm run test:dialogs
npm run test:walkthrough
powershell -NoProfile -ExecutionPolicy Bypass -File tests/desktop.ps1
```

Offline tests use temporary SQLite data, fresh browser storage, and blocked external requests. MongoDB authentication/settings/integration checks use temporary databases and need MongoDB plus Edge. Theme/dialog/walkthrough checks use fixtures against the source app on port 3000.

The desktop installer test installs to an isolated folder, restricts PATH to Windows tools, checks startup/repeat launch, update blocking, reinstall persistence and uninstall preservation, then removes the test installation. Run it only in a Windows account without an existing installed desktop app. For the offline browser test against a staged package, set `RMT_TEST_APP_DIR` to its absolute folder path first.

## Limits and maintenance

- Windows 10/11 x64 and an installed modern browser are required. This is not a macOS/Linux/32-bit/native ARM package.
- The state request limit is 8 MB including retained workbook bytes.
- Excel formula imports use saved results; calculate and save in Excel first.
- Workbook exports exclude login and global settings. Full desktop data backups preserve both.
- Reinstallation preserves credentials. Settings account changes take effect immediately; backend changes require restart.
- Export a backup before reloading after failed saves. Keep backups on another drive to protect against disk failure.
