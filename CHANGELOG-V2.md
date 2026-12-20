# ChatX V2.0: what's new

V2.0 keeps the same URL, the same accounts and the same old text messages. Only the `client` and `server` folders change.

## New features

### Messages
- **Edit a sent message.** Long-press (or right-click) your own text message, then **Edit**. Possible for 5 minutes after sending. The new text is encrypted in your browser like the first one. Edited messages show "edited".
- **Paste and attach are no longer instant.** Pasted or picked photos, videos and documents wait in a tray above the box. Press **Send** to send them, ✕ to remove one, or **Cancel**.
- **Links are red** and open in your browser when tapped.
- **Long-press a message** to get a quick emoji row plus Reply, Edit, Copy text, Pin and Unsend.

### Chat settings (⋮ menu → Chat settings)
- **Quick emoji:** choose which emoji appear in the long-press row. Saved on this device, per chat.
- **Message shape:** square, a little round, or cylindrical. Saved on this device, per chat.
- **Disappearing messages** (shared by both people in the chat): off, after seen and left, 1 min, 2 min, 5 min, 30 min, 1 hour, 12 hours, 24 hours. The timer starts when the message is seen. Expired messages are deleted from the database (a job runs every 10 seconds), and their files are deleted from storage. A ⏳ mark shows on messages that will disappear.

### Files and media
- **Photos, videos, audio and files open in a viewer** when tapped. Nothing downloads by itself. Each file has a separate **Download** button.
- **Files up to 800 MB** (with Backblaze B2). Files are encrypted in your browser in 4 MB parts and uploaded part by part, so a phone or the small free server never holds the whole file in memory. Without B2 the limit is 25 MB.
- **Backblaze B2 storage.** Files are stored encrypted in a private bucket, not on Render's disk and not in the 512 MB Atlas database. Files used to disappear because Render's free disk is erased on every restart.
- **Delete after download.** When the person who received a file presses **Download**, the file is removed from storage and the message shows "File removed after it was downloaded". Opening or playing a file does not delete it. Set `DELETE_AFTER_DOWNLOAD=false` to keep files.
- **Unsend deletes from B2.** Unsending a photo, video, voice note or document, deleting a chat, or a disappearing message expiring also removes the file from B2.

### Admin
- **Notice to everyone.** Admin panel → Notice to everyone. The notice shows as a neon pop-up when users open a chat, until they press OK. People who are not in the app get a push notification.
- **Storage card.** Shows where files are stored, how many files, how full the storage is (with a meter), the largest upload, and whether calls have a relay server.

### Notifications
- A **Turn on notifications** banner stays until notifications are on for the device.
- **Settings → Check notifications** shows exactly what is missing: permission, background worker, subscription, server status.
- The server now treats a locked or frozen phone as "not looking" and sends the push.
- Unread count shows in the tab title and on the app icon where supported.
- Notices and test pushes are supported.

### Calls
- **Relay (TURN) servers** through Metered, so calls work on mobile data and strict networks.
- A call that cannot connect now says so after **30 seconds** instead of staying on "Connecting…".
- Calls try to **recover from a network drop** (for example Wi-Fi to mobile data).
- The camera **recovers** if the phone took it while the app was in the background.
- Fixed: the **black local video preview** after minimising the call or switching the camera off and on.

### Screen and layout
- **Hide / show the chat list** with the button at the top of a chat on big screens.
- **Login page:** "Send a message request" is now a clear, bordered button.
- **Privacy shield (best effort).** The chat is blurred when the window is not in front, blanked on PrintScreen and printing, and photos cannot be dragged, selected or saved from the menu. **A website cannot truly block screenshots or screen recording.** A phone's own screen recorder or a second camera can still capture the screen. Real blocking needs a native Android app.
- **New logo and icons** (tab icon, app icon, notification icon, login logo).

## Settings on Render (Environment)

| Name | Value | Needed for |
|---|---|---|
| `METERED_DOMAIN` | `yourname.metered.live` (no `https://`) | Calls |
| `METERED_API_KEY` | key from Metered → TURN Server → Credentials | Calls |
| `STORAGE` | `b2` | Files in Backblaze |
| `B2_ENDPOINT` | `https://s3.<region>.backblazeb2.com` | Files |
| `B2_KEY_ID` | keyID of the application key | Files |
| `B2_APP_KEY` | the applicationKey (shown once) | Files |
| `B2_BUCKET` | bucket name | Files |
| `MAX_FILE_MB` | optional, default 800 with B2, 25 otherwise | Limit |
| `B2_LIMIT_MB` | optional, default 9500 | Storage meter |
| `DELETE_AFTER_DOWNLOAD` | optional, default `true` | Delete after download |
| `STORAGE_LIMIT_MB` | optional, default 512 (database storage only) | Storage meter |

Keep all existing settings (`MONGO_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_SETUP_CODE`, `NODE_ENV`, `NODE_VERSION`, `TRUST_PROXY`) exactly as they are.

In the Render logs after a deploy, look for `File storage: b2`. `File storage could not start` means the keys, bucket name or endpoint are wrong.

## Limits to know about
- Backblaze free tier: 10 GB stored and about 1 GB of downloads per day. A file larger than 1 GB can never be downloaded on the free tier.
- Downloading very large files in a phone browser is memory-heavy. Desktop is safer for files near 800 MB.
- If a download is blocked or lost by the browser after pressing Download, the stored copy is already deleted, and the sender must send it again.
- Files uploaded before V2 can no longer be opened (the upload format changed, and most were already lost when Render wiped its disk).
- Messages that say "could not be decrypted" came from older ChatX or veil-chat versions stored in the same database. They cannot be recovered.
- Text messages stay in Atlas (about 1 to 2 KB each), which is enough for years of normal use. Disappearing messages free space automatically.

## Changed and new files

**Server (`server/`)**
- New: `src/services/storage.js` (disk, GridFS and B2 drivers), `ice.js`, `vanish.js`, `blobs.js`, `src/routes/chats.js`, `notice.js`, `src/models/ChatSetting.js`, `Notice.js`
- Rewritten: `src/routes/files.js` (part uploads), `src/services/receipts.js`
- Changed: `config.js`, `index.js`, `socket.js`, `routes/messages.js`, `admin.js`, `push.js`, `calls.js`, `models/User.js`, `services/push.js`, `package.json` (adds `@aws-sdk/client-s3`)

**Client (`client/`)**
- New: `src/bigfile.js`, `prefs.js`, `shield.js`, `components/Viewer.jsx`, `ChatSettings.jsx`, `NoticePopup.jsx`, `AdminExtras.jsx`
- Changed: `App.jsx`, `api.js`, `crypto.js`, `util.js`, `call.js`, `push.js`, `index.css`, `components/MessageBubble.jsx`, `Composer.jsx`, `ChatWindow.jsx`, `CallOverlay.jsx`, `Sidebar.jsx`, `SettingsDialog.jsx`, `AdminPanel.jsx`, `AuthScreen.jsx`, `Reactions.jsx`, `public/sw.js`, and the icon files in `public/`

## API changes (for reference)
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/files/part?n&of&id&size` | Upload one encrypted part; the last part finishes the file |
| GET | `/api/files/:id` and `/api/files/:id/:n` | Part count, then each part |
| PUT | `/api/messages/:peer/:msg/edit` | Edit a text message (sender, within 5 minutes) |
| POST | `/api/messages/:peer/:msg/file-taken` | Receiver downloaded: remove the stored file |
| POST | `/api/messages/:peer/left` | You left a chat (for "after seen and left") |
| GET, PUT | `/api/chats/settings`, `/api/chats/:peer/settings` | Disappearing-message setting |
| GET, POST | `/api/notice`, `/api/notice/seen` | The admin's notice |
| GET, POST, DELETE | `/api/admin/notice` | Admin: manage the notice |
| GET | `/api/admin/storage` | Admin: storage and relay status |
| GET | `/api/push/status` | Notification check |

## Upgrading from V1
1. Replace the `client` and `server` folders (including their `package.json` files) with the V2 ones.
2. Create the Metered credential and the Backblaze bucket and key.
3. Add the variables above on Render → your service → Environment.
4. Push to GitHub. Render redeploys the same service on the same URL.
5. After the deploy, open Settings → Check notifications on every device, and open Admin → Storage.
