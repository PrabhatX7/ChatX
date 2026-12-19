/* ChatX service worker: shows notifications when ChatX is closed (messages and incoming calls).
   A push never contains message text (the server cannot read it). It only says who wrote, or who is calling. */
const ICON = '/icon-192.png';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const clean = (s) => String(s || '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 60);

// A notification the open app already showed a moment ago (it knows the real text) is not replaced by a plain one.
async function shownByPage(tag) {
  const list = await self.registration.getNotifications({ tag });
  return list.some((n) => n.data?.src === 'page' && Date.now() - (n.data.at || 0) < 20000);
}

function show(title, options) {
  return self.registration.showNotification(title, { icon: ICON, badge: ICON, renotify: true, ...options });
}

async function onPush(event) {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    /* a push we cannot read still gets a plain notification below */
  }
  const name = clean(d.name) || 'Someone';

  if (d.t === 'call') {
    const tag = `call-${d.callId}`;
    if (await shownByPage(tag)) return;
    return show(`${name} is calling`, {
      body: d.video ? 'Incoming video call' : 'Incoming audio call',
      tag,
      requireInteraction: true,
      vibrate: [300, 150, 300, 150, 300, 150, 300],
      data: { src: 'push', kind: 'call', from: d.from, callId: d.callId },
      actions: [{ action: 'open', title: 'Answer' }],
    });
  }

  if (d.t === 'cancel') {
    // The caller hung up before anyone answered: the ringing notification becomes "missed call".
    const ringing = await self.registration.getNotifications({ tag: `call-${d.callId}` });
    ringing.forEach((n) => n.close());
    return show(`Missed ${d.video ? 'video' : 'audio'} call`, {
      body: `from ${name}`,
      tag: `missed-${d.callId}`,
      data: { src: 'push', kind: 'chat', from: d.from },
    });
  }

  if (d.t === 'admin') {
    const signup = d.what === 'signup';
    return show(signup ? 'New sign-up request' : 'New message request', {
      body: signup ? `${name} is waiting for your approval` : `${name} wants to message you`,
      tag: signup ? 'signup' : 'request',
      data: { src: 'push', kind: 'admin' },
    });
  }

  if (d.t === 'notice') {
    return show('Notice from the admin', { body: 'Open ChatX to read it.', tag: 'notice', data: { src: 'push', kind: 'chat' } });
  }

  if (d.t === 'test') {
    return show('ChatX', { body: 'Notifications are working on this device.', tag: 'test', data: { src: 'push', kind: 'chat' } });
  }

  // A message: the tag is the sender, so several messages from one person stay in one place.
  const tag = d.from ? String(d.from) : 'message';
  if (await shownByPage(tag)) return;
  return show(name, {
    body: d.att ? 'Sent you an attachment' : 'Sent you a message',
    tag,
    vibrate: [120, 60, 120],
    data: { src: 'push', kind: 'chat', from: d.from },
  });
}

self.addEventListener('push', (event) => event.waitUntil(onPush(event)));

// Tapping a notification opens ChatX (or comes back to it) on the right chat.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const win = windows.find((c) => 'focus' in c);
      if (win) {
        await win.focus().catch(() => {});
        win.postMessage({ type: 'open', kind: data.kind, from: data.from });
        return;
      }
      const url = data.kind === 'chat' && data.from ? `/?chat=${encodeURIComponent(data.from)}` : data.kind === 'admin' ? '/?admin=1' : '/';
      await self.clients.openWindow(url);
    })()
  );
});

// The browser can replace a subscription (for example after a long time). The app re-subscribes when it next opens.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => all.forEach((c) => c.postMessage({ type: 'resubscribe' })))
  );
});
