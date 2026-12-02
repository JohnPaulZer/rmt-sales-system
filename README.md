# Ricky's Meat Shop — Inventory & Sales

A Windows-focused inventory and sales application for Ricky's Meat Shop. It runs a local Node.js server, stores shop records in MongoDB, and opens in a browser. Staff can launch it from a desktop shortcut without opening VS Code or entering commands each day.

For everyday use and desktop setup, see [Desktop and offline usage guide](README-DESKTOP-OFFLINE.md).

**Offline status:** the server, login, database, and Excel processing run locally. The current page still loads Tailwind from `https://cdn.tailwindcss.com`, so a fully styled interface is not guaranteed without internet. The desktop launcher does not remove this dependency.

## Features

- **Inventory and stock:** track products, categories, boxes, weight, prices, stock value, and low-stock levels. Receive additional stock or edit existing balances.
- **Sales:** select products, calculate sales by weight, and produce receipts.
- **History:** review sales and stock logs, with undo actions for supported records.
- **Excel:** import workbooks, inspect sheets, update stock balances, add deliveries, and export inventory and logs. Original workbook files are retained for later download.
- **Login:** a single configured account, with no registration page. Successful login shows a short pause followed by a 0.8-second upward swipe. Logout asks for confirmation.
- **Appearance:** light and dark themes with an animated circular reveal. The browser remembers the selected theme.
- **Settings:** change the username/password after verifying the current password, set a default low-stock threshold for new manual products, check database/save status, and export backups.
- **Modal notifications:** success messages, errors, validation warnings, and confirmations use an accessible dialog with explicit acknowledgement. Messages queue rather than overlapping or disappearing automatically.
- **Guided walkthrough:** a skippable 28-step tour covers every section, inventory table columns/actions, and the full Add weight → Add to Sale → Current Sale workflow. An isolated practice cart demonstrates weight-based pricing. Replay it from Settings, with Back/Next and section jumps.
- **Desktop launch:** start MongoDB when needed, start the web server in the background, and open the default browser. Repeated launches reuse an already-running app.

## How it works

```text
Desktop shortcut / Start Sales.cmd
                |
          start-local.ps1
                |
        Local MongoDB + Node.js
                |
     Browser: http://localhost:3000
                |
         Login -> Inventory & Sales
```

The frontend uses HTML, CSS, and plain JavaScript. Express serves the page and API. MongoDB stores inventory, logs, and workbook archives together in one state document. Revision checks prevent an older browser tab from silently overwriting newer records.

The theme toggle adapts the Magic UI circular-reveal behavior to plain JavaScript. This project does not use React, Next.js, or a shadcn component build.

## Requirements

- Windows with PowerShell for the included desktop launcher.
- Node.js and npm. The installed MongoDB driver requires **Node.js 20.19.0 or newer**.
- MongoDB Community Server. The launcher searches `C:\Program Files\MongoDB\Server\*\bin\mongod.exe` when no local database is already listening.
- A modern browser. Automated browser checks use Microsoft Edge.
- Internet for initial dependency installation and the current Tailwind CDN stylesheet generation.

## First-time setup

Open PowerShell in the project folder. Run these commands one at a time:

```powershell
npm ci
powershell -NoProfile -ExecutionPolicy Bypass -File configure-login.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File install-shortcut.ps1
```

`configure-login.ps1` prompts for a username and password. Skip it when keeping an existing configured account: running it replaces that account. Passwords must contain 8–256 characters. Only a salted password hash is stored in `.local/auth.json`.

The shortcut installer creates **Ricky's Meat Shop** on the Windows desktop. Double-click it to start using the app. You can also double-click [Start Sales.cmd](Start%20Sales.cmd).

For development with server output visible:

```powershell
npm run start:local
```

Then visit `http://localhost:3000`. `npm start` starts only the web server and requires an available MongoDB connection. Opening `sales.html` directly does not start the server or provide database access.

## Main files

| File or folder | Purpose |
| --- | --- |
| `sales.html` | Login screen, inventory, sales, logs, import panels, and dialogs |
| `server.js` | Local HTTP server and database API |
| `auth.js` | Password hashing, login sessions, and access checks |
| `settings.js`, `js/settings.js` | Protected shop preferences API and Settings panel |
| `js/app.js` | Inventory and sales behavior |
| `js/database.js` | Loading state and queueing saves |
| `js/excel-core.js`, `js/excel-ui.js` | Workbook processing and import/export controls |
| `js/auth.js` | Login transition and logout confirmation |
| `js/dialogs.js`, `css/dialogs.css` | Shared notification/confirmation modal, message queue, and form validation feedback |
| `js/walkthrough.js`, `css/walkthrough.css` | First-login introduction, highlighted tour steps, and isolated cart practice |
| `js/theme.js`, `css/theme.css` | Theme preference, circular reveal, and theme colors |
| `css/styles.css`, `css/login.css` | General layout and login styling |
| `assets/` | Shop logo |
| `start-local.ps1`, `Start Sales.cmd` | Startup and database readiness checks |
| `install-shortcut.ps1` | Desktop shortcut creation or repair |
| `configure-login.ps1` | Configure or replace the single login account |
| `.local/` | Local account configuration, database files when launcher-managed, and runtime logs |
| `tests/` | Excel, authentication, theme, and browser checks |

## Data and authentication

The default MongoDB connection is `mongodb://127.0.0.1:27017`. Application state is stored in database `sales`, collection `app_state`, document `main`.

Shop preferences are stored separately in `app_settings`, document `main`, with revision checks. Workbook exports contain shop records, but do not include the global preferences or login account.

When the launcher starts MongoDB itself, it uses `.local/mongodb`. If MongoDB is already running on port `27017`, the launcher reuses that instance; its records may be stored elsewhere, such as a Windows service's data directory. Keep track of which database instance contains the shop's records.

Browser storage holds a backup of application state and the theme preference. It is not a substitute for exported backups or MongoDB. An empty database can import browser state from the same browser origin.

Login sessions use an HttpOnly, SameSite cookie and expire after up to eight hours. Logging out or restarting the web server invalidates the relevant sessions. The password is not embedded in frontend code. The server binds to `127.0.0.1` and is intended for use on the same computer, rather than public internet hosting.

Use **Settings → Login account** to change the username or password without restarting the server. Supply the current password and confirm a new password if changing it. Saving rotates the current session and revokes other browser sessions; the account file is replaced atomically. `configure-login.ps1` remains available for local administrator recovery and requires a server restart.

`.local/` and `node_modules/` are excluded by `.gitignore`; copying source files alone does not transfer the configured account, dependencies, or database.

## Configuration

These environment variables are read when the server starts:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | Web server port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017` | Database connection |
| `MONGODB_DB` | `sales` | Database name |
| `RMT_AUTH_FILE` | `.local/auth.json` in the project | Login account file |

When `MONGODB_URI` is explicitly set, the launcher expects that connection to be available and does not start its default local MongoDB process. A remote database connection would require network access.

## Checks

```powershell
npm test
npm run test:auth
node tests/integration.cjs
npm run test:theme
npm run test:settings
npm run test:dialogs
npm run test:walkthrough
node tests/browser-smoke.cjs
```

- `npm test` checks Excel processing without launching a browser.
- Authentication and integration checks require MongoDB on port `27017` and Edge. They start temporary web servers, use temporary databases/accounts, and clean those up afterward.
- Theme checks require the app on port `3000` and Edge; application data is replaced with browser test fixtures.
- The browser smoke check verifies the live login screen and unauthenticated access restrictions.
- Settings checks use a temporary database/account and port `3039` to verify credential changes, session revocation, persistent preferences, and the Settings UI.
- Dialog checks use browser fixtures against the running app on port `3000` to verify notifications, validation, queued messages, keyboard interaction, and failed-save alerts.
- Walkthrough checks use browser fixtures to verify all steps, replay/skip, table explanations, the practice cart, mobile layout, and that the tour does not change app data or preferences. Tour completion is remembered per browser in `rmt_walkthrough_v1`; reloading an existing session does not replay it.

## Current limits and maintenance

- **Fully offline styling is not packaged yet.** A developer must replace the Tailwind CDN runtime with a locally generated stylesheet that includes classes in both HTML and JavaScript. Offline use should then be verified with external requests blocked and an empty browser cache.
- The state API accepts request bodies up to 8 MB. Retained workbook bytes contribute to that limit.
- Excel imports use saved formula results; calculate and save formulas in Excel before importing.
- View database save status under **Settings → Data & backups**. If logout reports unsaved changes or a browser leave warning appears, export a backup before reloading.
- Changing backend code or using the command-line account configuration requires a web-server restart. Changes made through Settings take effect immediately. Frontend changes normally require a browser refresh.

See [LOCAL-SETUP.txt](LOCAL-SETUP.txt) for additional Excel behavior and [the desktop guide](README-DESKTOP-OFFLINE.md) for startup, backups, and troubleshooting.
