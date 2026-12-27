# ChatX 2.1.0

Only the `client` folder changes in 2.1.0. The `server` folder stays as it is in 2.0.

## Removed
- **"ChatX is hidden while it is not in front".** The screen no longer blurs or hides when you switch apps, so you can read chats while using another app. The rest of the privacy shield (blocking right-click, copy and PrintScreen tricks) is removed too. A website cannot block screenshots anyway.

## Look and layout
- **Cylindrical bubbles:** the text now stays inside the box, including long, multi-line messages.
- **Admin:** the admin screen is titled "Groups & codes".
- **Login page:** one clear "Send message request" button, with no extra text.
- **Message request screen:** just "Message request to admin" and the form.
- **Chat settings:** the disappearing-messages description and the quick-emoji section are gone. What remains is the message shape and the disappearing timer.
- **Reaction emoji:** press and hold a message (or tap ☺), then tap ✎ to change the emoji in the row. Tap a slot, then tap the emoji you want. Saved on your device, per chat.
- **Message box:** a gallery button 🖼 on the left for photos and videos, then 📎 for documents only, then 🎤 for voice messages. Send appears on the right when there is something to send.
- **Home page:** the empty home screen ("Pick someone to start…") shows the same faint ChatX logo as the chats.

## Behaviour
- **Private chat button (admin):** a "🔒 Private chat" button makes a one-to-one code with no name needed. The checkbox is gone. Someone who joins with it opens straight into the private chat with you.
- **Calls fill the whole screen** on phones and computers. The picture is shown whole, not cropped, and a blurred ChatX logo fills any empty space. The controls sit on top of the video.
- **Notice from the admin** shows as soon as someone opens the app, not only when they open a chat.
- **No automatic keyboard on phones.** The keyboard opens only when you tap the message box. Computers still put the cursor in the box.

## How to update
1. Replace the `client` folder with the one in this release (keep your lock file if you have one).
2. Set `"version": "2.1.0"` in the root and `server` `package.json` if you want the numbers to match.
3. `git add .`, `git commit -m "ChatX 2.1.0"`, `git push origin main`.
4. After the deploy, close and reopen ChatX twice on each device.
