# Desktop launch and offline usage guide

This guide explains how staff can open Ricky's Meat Shop from the Windows desktop and how an administrator prepares the computer.

For the project structure and developer commands, see [README.md](README.md).

## What works automatically

Once setup is complete, **double-click the Ricky's Meat Shop desktop shortcut**. It starts the required local services and opens the browser. Staff do not need to open VS Code, run npm commands, or open MongoDB Compass each day.

**Offline limitation:** the application and database run on your computer, but the current interface still downloads Tailwind styling from the internet. Without that download, the layout and utility-based visibility of panels/dialogs may not work correctly. A previously cached copy is not a reliable offline installation. Full offline operation needs the styling packaged locally first.

## Daily startup

1. Turn on the computer and sign in to Windows.
2. Double-click **Ricky's Meat Shop** on the desktop.
3. Wait for the browser to open `http://localhost:3000`.
4. Enter your configured username and password, then click **Log in**.
5. After the brief success message, the login screen swipes upward in **0.8 seconds**, revealing the sales system.

An existing valid login session opens the sales system directly, without showing the login screen or replaying the swipe on reload. There is no signup or registration page.

If the shortcut is unavailable, open the project folder and double-click **Start Sales.cmd**. Keep the project in its installed location so the desktop shortcut can find it.

`localhost` means this computer. The browser address is local; it is not a public website. Do not open `sales.html` directly.

## What the launcher does

1. Checks whether the sales app is already running and connected to its database.
2. Reuses a running MongoDB instance, or starts the installed MongoDB server when needed.
3. Starts the sales server in the background.
4. Waits until the app and database are ready.
5. Opens the app in your default browser.

Opening the shortcut again reopens the running app. It does not reset inventory or create a fresh database on every launch.

## Using the sales system

After your first successful login in a browser, a skippable walkthrough introduces the app. Click **Let’s start**, then use **Next**, **Back**, or **Jump to a section**. **Skip tour** or Escape returns you to your work. The tour does not replay on a normal reload.

To repeat it, open **Settings → Learn how to use the system → Start walkthrough**. The tour highlights the actual controls, explains all inventory table columns and row actions, and demonstrates adding a product to the sales cart. Its practice weight/cart example is separate from your real records. Finishing or skipping returns you to your previous section and preserves unfinished form entries.

| Area | What to do |
| --- | --- |
| **Inventory & Stocks** | Review balances, search products, add products, receive deliveries, or edit stock. When receiving stock, enter the new amount received rather than the combined total. |
| **Compute Sales** | Select products, enter quantities, review the calculated sale, and complete the transaction. |
| **Sales & Stock Logs** | Review recorded activity and use available undo actions when needed. |
| **Import Excel Files** | Choose a workbook, review its sheets, and select the appropriate import mode. |
| **Export .xlsx** | Download a workbook backup of the current application data. |
| **Sun/moon button** | Switch between light and dark mode. The browser remembers your choice. |
| **Settings** | Change login details, set the default low-stock alert, check database status, or export a backup. |

For Excel imports:

- **Update Stock Balances** uses the latest recorded balances rather than adding historical snapshots together.
- **Add New Delivery to Remaining Stock** adds incoming stock to existing balances. For RMT restock sheets, the import uses the new `ADD KILO` amount rather than adding the combined `TOTAL KILO` again.
- **Replace Current Inventory** replaces stock after confirmation. Export a backup before using it.

Use **Import Selected Sheet** for a specific sheet or **Import All Sheets** for the workbook. Original workbooks can be selected and downloaded from the saved-workbook controls. **Clear All Data** also clears retained workbooks; it is not a routine startup or troubleshooting step.

## Changing settings

Open the **Settings** tab after logging in.

- **Login account:** edit the username and enter your current password. To change the password, enter the new password twice; otherwise leave both new-password fields blank. Click **Save login details**. Changes apply immediately. This browser stays signed in, and other browser sessions must log in again with the updated details.
- **Inventory preferences:** choose a default low-stock alert in kilograms and click **Save preferences**. The default applies to new products entered manually. Existing products and Excel imports keep their own thresholds. Use **Reload settings** if another tab changed the preferences.
- **Appearance:** use the sun/moon button to change the theme for this browser.
- **Data & backups:** view save status, check the database connection, export a backup, or open Excel import. A successful connection check confirms availability; save status separately reports whether changes were saved.

Login details and global shop preferences are not included in workbook exports. Keep a copy of the account configuration and a proper MongoDB backup for a full transfer.

## Logging out and closing

Success notifications, errors, form validation warnings, and confirmations appear in modal dialogs. Click **OK** to acknowledge a notice. Confirmation dialogs offer **Cancel** and an action button; pressing **Escape** cancels the action or dismisses a notice. Multiple notifications appear one at a time. Routine progress such as “Saving” remains inline. Browser-controlled leave-page warnings still use the browser's own dialog.

1. Click **Log out** in the header.
2. Choose **Cancel** to keep working, or **Log out** to confirm.
3. The app waits for queued saves before ending the session.

If the app reports unsaved changes, use **Export .xlsx** to preserve a backup before reloading or closing. Closing the browser alone does not stop the background server or guarantee logout. Use the logout button on a shared computer.

Windows shutdown stops the background processes. Saved MongoDB records remain on disk. Use the shortcut again after restarting Windows.

## First-time setup — administrator

These steps are needed once per computer, not every day. Use internet access during setup.

1. Install Node.js with npm. The current dependencies require Node.js **20.19.0 or newer**.
2. Install MongoDB Community Server in its normal Windows installation location.
3. Copy the complete application folder to a permanent location.
4. Open PowerShell in that folder and install the dependencies:

   ```powershell
   npm ci
   ```

5. If `.local/auth.json` is missing, configure the login account:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File configure-login.ps1
   ```

   Enter the desired username and password when prompted. Running this again replaces the existing account; it does not add another user. Keep passwords separate from shared documentation.

6. Create the desktop shortcut:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File install-shortcut.ps1
   ```

7. Double-click the shortcut and verify login, inventory access, and export.

If the project is moved, rerun the shortcut installer from its new folder. After changing the account, restart the web server. On a dedicated shop computer, restarting Windows and opening the shortcut is a straightforward way to apply that change.

## Optional: open automatically when Windows starts

The current launcher starts services automatically **when opened**. It is not already configured to launch at Windows sign-in.

To enable that behavior for the current Windows user:

1. Finish setup and verify that the desktop shortcut works.
2. Press **Windows + R**.
3. Enter `shell:startup` and press Enter.
4. Copy the **Ricky's Meat Shop** desktop shortcut into that Startup folder.

On the next Windows sign-in, the shortcut will start the app and open the browser. The normal application login is still required when no valid session exists. To disable automatic startup, remove only the copied shortcut from the Startup folder.

These instructions do not change the computer's startup settings by themselves.

## Preparing for genuinely offline use

Before relying on the system without internet, a developer needs to replace the Tailwind CDN script in `sales.html` with a local, generated CSS file. The generated styles must include classes created dynamically by the JavaScript files. This preparation has **not** been performed by writing this guide.

After that change, verify the complete workflow with internet disconnected and no cached external assets:

1. Start from the desktop shortcut.
2. Log in and check that tabs, dialogs, and both themes display correctly.
3. Confirm existing inventory loads.
4. Test stock updates, sales, and Excel import/export using test data.
5. Log out, reopen the app, and confirm test changes persisted.

The computer must already have Node.js, MongoDB, application dependencies, and a configured account. The app must use a local MongoDB connection; a remote database would still need network access.

## Backups and moving to another computer

- Regularly click **Export .xlsx** and keep a dated copy outside the project folder, such as on a backup drive.
- An application export includes current inventory, logs, source sheets, and a hidden backup of original workbooks and metadata. Use **Import All Sheets** to restore an app export; confirm the intended import mode before proceeding.
- Keep `.local/auth.json` if preserving the login account. Workbook exports do not contain the login account or installed application files.
- When the launcher manages MongoDB, database files are in `.local/mongodb`. If MongoDB was already running as a Windows service, it may use another data directory. Copying the project alone may therefore not copy the database.
- For a complete database transfer, have the administrator make a proper MongoDB backup. Do not copy live database files while MongoDB is writing to them.
- Browser backups and theme settings belong to that browser profile. Do not rely on them to move records to another computer.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Shortcut no longer works | The project may have moved. Recreate the shortcut using `install-shortcut.ps1`. |
| Node.js or dependencies missing | Complete the one-time installation steps. |
| MongoDB cannot start | Confirm MongoDB is installed and inspect `.local/mongodb.log`. |
| Port 3000 is in use | Another process may be using the app's port. Have the administrator identify it; do not end unrelated programs. |
| Browser cannot connect | Open the desktop shortcut first and wait for startup. Then use `http://localhost:3000`. |
| Layout looks incomplete without internet | The Tailwind CDN dependency is still present. See the offline preparation section. |
| Incorrect password | Check the configured credentials. After repeated failed attempts, wait one minute before retrying. |
| Login account missing or invalid | The administrator should restore `.local/auth.json` or run `configure-login.ps1`, then restart the server. |
| Records seem missing | Confirm the same MongoDB instance and database are being used. Do not clear data or import sample records as a fix. |
| Unsaved changes or a leave-page warning | Export a backup before reloading; check the database connection and consult the administrator. |

Startup errors appear in a dialog and may also be written to `.local/launcher-error.log`. Background server output is in `.local/server.log` and `.local/server-error.log`.
