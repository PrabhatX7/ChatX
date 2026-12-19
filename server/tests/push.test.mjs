import test from 'node:test';
import assert from 'node:assert/strict';
import { okEndpoint, cleanSubscription, sendPush, setPushSender, setPushStore } from '../src/services/push.js';
import { RingBook, RING_MS } from '../src/services/ringing.js';

const P256 = 'B'.repeat(87);
const AUTH = 'a'.repeat(22);

test('only real push services are accepted as endpoints', () => {
  assert.equal(okEndpoint('https://fcm.googleapis.com/fcm/send/abc'), true);
  assert.equal(okEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc'), true);
  assert.equal(okEndpoint('https://wns2-par02p.notify.windows.com/w/?token=x'), true);
  assert.equal(okEndpoint('https://web.push.apple.com/abc'), true);
  assert.equal(okEndpoint('http://fcm.googleapis.com/x'), false); // not https
  assert.equal(okEndpoint('https://evil.example.com/x'), false);
  assert.equal(okEndpoint('https://googleapis.com.evil.com/x'), false);
  assert.equal(okEndpoint('https://127.0.0.1/x'), false);
  assert.equal(okEndpoint('https://user:pw@fcm.googleapis.com/x'), false);
  assert.equal(okEndpoint('not a url'), false);
  assert.equal(okEndpoint(null), false);
});

test('a subscription is checked and cleaned', () => {
  const good = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: P256, auth: AUTH }, extra: 1 };
  assert.deepEqual(cleanSubscription(good), { endpoint: good.endpoint, p256dh: P256, auth: AUTH });
  assert.equal(cleanSubscription({ ...good, keys: { p256dh: 'short', auth: AUTH } }), null);
  assert.equal(cleanSubscription({ ...good, keys: { p256dh: P256 } }), null);
  assert.equal(cleanSubscription({ endpoint: 'https://evil.com/x', keys: good.keys }), null);
  assert.equal(cleanSubscription(null), null);
});

test('sendPush reaches every device and forgets devices that are gone', async () => {
  const subs = [
    { endpoint: 'https://fcm.googleapis.com/fcm/send/1', p256dh: P256, auth: AUTH },
    { endpoint: 'https://fcm.googleapis.com/fcm/send/2', p256dh: P256, auth: AUTH },
    { endpoint: 'https://fcm.googleapis.com/fcm/send/3', p256dh: P256, auth: AUTH },
  ];
  const sent = [];
  const pulled = [];
  setPushStore({ subsOf: async () => subs, drop: async (_u, endpoint) => pulled.push(endpoint), has: async () => true });
  setPushSender(async (sub, body, opts) => {
    if (sub.endpoint.endsWith('/2')) throw Object.assign(new Error('gone'), { statusCode: 410 });
    if (sub.endpoint.endsWith('/3')) throw Object.assign(new Error('busy'), { statusCode: 500 });
    sent.push({ sub, body: JSON.parse(body), opts });
  });
  try {
    const n = await sendPush('u1', { t: 'msg', name: 'Ann' }, { ttl: 60, urgency: 'high' });
    assert.equal(n, 1);
    assert.equal(sent[0].sub.keys.auth, AUTH);
    assert.deepEqual(sent[0].body, { t: 'msg', name: 'Ann' });
    assert.deepEqual(sent[0].opts, { TTL: 60, urgency: 'high' });
    assert.deepEqual(pulled, ['https://fcm.googleapis.com/fcm/send/2']); // only the gone one is removed
  } finally {
    setPushStore(null);
    setPushSender(null, '');
  }
});

test('sendPush does nothing when push is not set up', async () => {
  setPushSender(null, '');
  assert.equal(await sendPush('u1', { t: 'test' }), 0);
});

test('ringing: an invite waits for someone whose app is closed, once', () => {
  let t = 1000;
  const book = new RingBook(() => t);
  book.add('bob', 'ann', 'c1', true, false);
  const first = book.takeUndelivered('bob');
  assert.equal(first.length, 1);
  assert.deepEqual([first[0].from, first[0].callId, first[0].video], ['ann', 'c1', true]);
  assert.equal(book.takeUndelivered('bob').length, 0); // not handed over twice
});

test('ringing: an invite already seen by an open app is not repeated', () => {
  const book = new RingBook(() => 0);
  book.add('bob', 'ann', 'c1', false, true);
  assert.equal(book.takeUndelivered('bob').length, 0);
});

test('ringing: answering or cancelling ends it; late opens do not ring', () => {
  let t = 0;
  const book = new RingBook(() => t);
  book.add('bob', 'ann', 'c1', false, false);
  assert.ok(book.end('bob', 'c1')); // cancelled while still ringing
  assert.equal(book.end('bob', 'c1'), undefined); // already over: no "missed call" twice
  assert.equal(book.takeUndelivered('bob').length, 0);
  book.add('bob', 'ann', 'c2', false, false);
  t += RING_MS + 1; // opened too late
  assert.equal(book.takeUndelivered('bob').length, 0);
});

test('ringing: only the person who is being rung gets it', () => {
  const book = new RingBook(() => 0);
  book.add('bob', 'ann', 'c1', false, false);
  assert.equal(book.takeUndelivered('eve').length, 0);
});
