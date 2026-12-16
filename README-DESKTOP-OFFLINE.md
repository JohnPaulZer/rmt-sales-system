# Desktop installation and offline user guide

The installer includes the desktop application, Electron, Node.js runtime, dependencies, styles, images, Excel processing and an embedded SQLite database. The receiving computer needs **Windows 10/11 x64 (Intel/AMD)**. It does not need a separate browser, MongoDB, npm, VS Code or coding tools. Internet is not needed to install the completed package or use the system.

## Install once on another desktop

1. Copy the installer `dist/RickysMeatShop-Setup-2.2.1-x64.exe` to a USB drive and then to the other computer.
2. Run the installer under the Windows account that will use the shop system. Follow the wizard and leave **Create a desktop shortcut** selected. This is a per-user installation; administrator access normally is not needed.
3. Choose **Open Ricky's Meat Shop** at the end, or double-click the desktop shortcut.
4. On first launch, choose a username and password in the setup window and confirm the password (8–256 characters). Closing setup without saving lets you finish next time. This configures the one shop account; the app itself has login only, no signup page.
5. The app opens in its own window, without browser tabs or an address bar. Log in using the credentials you chose.
6. A new installation has no shop records. Add stock or transfer records using the instructions below.

The package does not contain this developer computer's password or live database. It is currently unsigned, so Windows may show an unknown-publisher warning. Use only an installer you built or obtained from a trusted source. A companion `.sha256` checksum file is generated for verifying copies.

## Daily offline use

1. Sign in to the same Windows account used during installation.
2. Double-click **Ricky's Meat Shop**. A startup window appears immediately while the local database starts, then displays the login screen.
3. Log in and work. No terminal commands or internet connection are needed.
4. Check **Settings → Data & backups** for **Saved to local database** after changes.
5. Export a backup regularly. Log out and confirm when finished.

On the login screen, **Remember me** is optional and initially unchecked. A successful login with it checked remembers only the username on this computer for 15 days from that login, including after logout or closing the app. It does not save the password or keep you signed in. Unchecking clears the remembered username; after expiry the username field is empty again.

Repeated shortcut clicks bring the existing app window forward. Closing the installed app waits for pending saves, warns about an unfinished cart or failed save, logs out, and stops its database server. The next launch reads the saved records. Excel exports use a Windows Save dialog. The desktop window has its own theme/tour preferences; these may differ from your previous browser.

Startup at Windows sign-in is optional: press **Windows + R**, enter `shell:startup`, and copy the installed shortcut there. Remove that copy to disable it. The installer does not enable this automatically.

## Using the system

Use the **Business** selector in the header to choose **Ricky's Meatshop** or **Ricky Meatshop Trading**. The first option keeps all your existing records. Trading starts empty, ready for its own stock. The selected business name appears in the header, receipts, and Excel exports.

Inventory, sales, stock logs, totals, and saved original workbooks are separate. When switching, finish or clear the current sale, then confirm the switch. Pending saves finish first; a failed save keeps you in the current business. Unfinished form entries and an Excel preview are cleared when switching. Reopening the desktop app starts with Ricky's Meatshop; reloading a page keeps its selected business.

Export a backup for **each business**. Filenames begin with `RICKYS_MEATSHOP_` or `RICKY_MEATSHOP_TRADING_`. Restore an app backup in the same business it came from. Older app backups belong to Ricky's Meatshop. For ordinary Excel stock files, select the intended business before importing. A full copy of the desktop data folder backs up both businesses together.

Both options use the same login, appearance, app version, and default low-stock preference. Changing these settings applies to both. Both businesses work offline.

| Section | What to do |
| --- | --- |
| Inventory & Stocks | Review stock, prices and alerts. Add a new product or select an existing product and enter only newly received boxes/kg. Row actions add, deduct, edit or delete that product. |
| Compute Sales | Click a product's **Add weight**, enter kilograms, review the price, and click **Add to Sale**. Repeat as needed. Review the cart, discount and extra charge, then **Complete Sale** to deduct stock and record the transaction. |
| Daily Sales (Ricky's Meatshop only) | Select a calendar date or enter a date to see that day's transactions, net sales and weight sold in Philippine time. The numbers below dates count completed sales. Use the arrows to change months and **Today** to return to the current day. |
| Sales by item | In **Daily Sales**, select a product to see the receipts behind its weight and sales total. Net sales include a proportional share of each receipt's discounts and extra charges. Sales without complete item details count toward the day’s total and are shown separately. |
| Sales & Stock Logs | Review/filter activity. Check the selected record and confirmation carefully before using Undo. |
| Import Excel Files | Load a workbook, inspect sheets/mappings, select the correct mode, then import. Saved original workbooks can be downloaded again. |
| Settings | Manage login details, default low-stock alert, appearance, save status, backups and the walkthrough. |

The first login offers a skippable 28-step walkthrough. Replay it using **Settings → Start walkthrough**. Back, Next and the section selector let you move at your own pace. The practice cart does not change real records. Modal notifications require acknowledgement; Cancel leaves confirmation actions unapplied.

Change your login in **Settings → Login account**, supplying the current password. Leave both new-password fields blank to keep your password. Saving retains your session and requires other browser sessions to sign in again.

For ordinary Excel imports: **Update Stock Balances** uses the latest dated balances; **Add New Delivery to Remaining Stock** adds received quantities; **Replace Current Inventory** replaces stock after confirmation. For a delivery, select its sheet and use **Import Selected Sheet**. Calculate and save formulas in Excel first; imports use saved results.

## Transfer records from the original MongoDB system

1. On the old computer, wait for saves to finish. Choose **Settings → Export backup** or **Export .xlsx**.
2. Keep the exported workbook intact and copy it to the new computer.
3. Install/open the desktop app and configure its login.
4. Open **Import Excel Files**, select the exported workbook, choose **Replace Current Inventory** on the new empty installation, and click **Import All Sheets**. Review and confirm replacement.
5. Check inventory, weights, prices, transaction logs and saved original workbooks. Wait for **Saved to local database**, then reload to verify persistence.
6. Set the default low-stock preference again. Use the login chosen during setup. Workbook exports do not contain login details or global shop preferences.

The old MongoDB database is unchanged and is not automatically migrated. Copying MongoDB database files into the desktop folder will not convert them to SQLite. Keep the old system and backup until you have checked the transfer. Each computer has independent records; different desktops do not automatically share or synchronize data.

## Data location and full desktop backup

Program files normally live in `%LOCALAPPDATA%\Programs\RickysMeatShop`. Your records are stored separately in **`%LOCALAPPDATA%\RickysMeatShop\data`**:

- `shop.sqlite`: inventory, sales/logs, retained workbooks and preferences.
- `shop.sqlite-wal` and `shop.sqlite-shm`: database sidecar files when present.
- `auth.json`: username and salted password hash.
- `desktop.log`, `launcher.log`, `server.log`, `server-error.log`: startup diagnostics.
- `desktop-profile/`: desktop window preferences and local fallback storage.
- `server-process.json`: legacy browser launcher process tracking, when present; not shop records.

Open the folder using **Start menu → Ricky's Meat Shop → Shop data folder** or paste the path in File Explorer. `%LOCALAPPDATA%` belongs to the current Windows user.

To preserve everything, including credentials and preferences, when moving between installed desktop versions:

1. Close the app after changes are saved. When upgrading from a browser version, also run **Start menu → Ricky's Meat Shop → Stop Ricky's Meat Shop** to stop its background server.
2. Copy the entire `data` folder to a separate backup drive. Do not copy a live database. Keep any SQLite sidecar files together with their database.
3. Install the app on the destination and keep it stopped. Back up any existing destination records first.
4. Restore `shop.sqlite`, any matching `shop.sqlite-wal`/`shop.sqlite-shm`, and `auth.json` into the destination data folder. Restore a coherent backup, not a mixture of different backups. Do not copy `server-process.json`. If replacing an existing database, move its database and sidecars together to a backup folder first, so old sidecars are not mixed with the restored file.
5. Open the shortcut, use the restored login and check records/preferences.

Keep backups containing login details private. The database is local but this application does not encrypt it. Regular workbook exports to another drive remain useful for recovery.

## Updates, reinstalling and uninstalling

**Settings → App version & updates** shows your current version. While the installed desktop app is open and connected to the internet, it checks GitHub for a new release automatically. You can also select **Check for updates**. A notification appears when a new version is available; select **View update**, then **Download update**. Keep the internet connection on until the update finishes.

When the download is ready, finish or clear the current sale, then select **Restart and install** and confirm. The app saves pending changes, closes, installs the verified update and reopens. Failed saves or an unfinished cart prevent installation. Your inventory, sales, login and preferences are preserved. You can choose **Later** on the notification and keep working. Without internet, update actions are unavailable and the shop continues to work offline; checks resume when connected. A GitHub/network error can be retried without reinstalling the app.

**If an older version closes and never reopens**, run `RickysMeatShop-Setup-2.2.1-x64.exe` manually once with the app closed. Use the same Windows account and installation folder. Leave the existing app and its data in place. Check **Settings** for v2.2.1 after reopening. Future updates can run from Settings. If the installer fails, the update logs are in `%LOCALAPPDATA%\RickysMeatShop\data\updates`.

Computers running versions before 1.3.0 need the new installer copied and installed manually once to enable these notifications. Browser/source sessions show their version but updates are installed through the packaged Windows desktop app.

For a manual update, export a backup and close the app. For older browser versions, also use **Stop Ricky's Meat Shop** from the Start menu. Run the new installer under the same Windows account in the same installation folder. Setup refuses to update a running instance. Records and credentials are outside the program folder and remain intact.

Uninstall using Windows **Installed apps** after stopping the system. Uninstall intentionally preserves the data folder. Reinstalling under the same Windows account reuses the saved account and records. Manually deleting the data folder resets both; do that only intentionally after making a backup.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Copied shortcut does not work elsewhere | Install the complete EXE on that computer. Shortcuts only point to installed files. |
| App cannot start | Read the startup error shown in the app window and check `desktop.log`, `launcher.log`, and `server-error.log` in the data folder. Stop any older browser version before reopening the app. |
| Old version runs in the background with no window | Install version 1.2.3. If the old window never appeared, end only this shop's Electron/app process in Task Manager before updating. Keep the shop data folder intact. |
| Port is in use | Port 3210 must be available. Stop the conflicting app; this launcher does not open a different installation's database. |
| Installer says the system is running | Log out and use the Start menu Stop entry. For an older browser version, closing only the browser is insufficient. |
| First-run setup appears again | Setup was cancelled or you are using a different Windows account/data folder. |
| Records seem missing | Check the Windows account and address. The old MongoDB source app at port 3000 is separate from the desktop app at port 3210. |
| Save fails / unsaved warning | Export a backup before reloading; check free disk space and database status. |
| Password forgotten | Restore a known account backup while stopped or ask the administrator for account recovery. Reinstalling does not reset the password. |
| Installer cannot run | This build targets Windows 10/11 x64, not macOS, Linux, 32-bit Windows or native ARM. |

For source development and rebuilding the installer, see [README.md](README.md).
