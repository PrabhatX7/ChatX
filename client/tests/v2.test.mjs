import test from 'node:test';
import assert from 'node:assert/strict';
import { splitLinks, canEditMessage, ttlLabel, EDIT_WINDOW_MS } from '../src/util.js';

test('links are found and trailing punctuation is left out', () => {
  const parts = splitLinks('see (https://a.com/x?y=1). and http://b.io, ok');
  assert.deepEqual(parts.filter((p) => p.href).map((p) => p.href), ['https://a.com/x?y=1', 'http://b.io']);
  assert.equal(parts.map((p) => p.text).join(''), 'see (https://a.com/x?y=1). and http://b.io, ok');
});
test('javascript: and other schemes are never links', () => {
  assert.equal(splitLinks('javascript:alert(1) data:text/html,x').some((p) => p.href), false);
});
test('edit window is five minutes, own text messages only', () => {
  const now = Date.now();
  const m = { from: 'me', payload: { k: 'text' }, createdAt: new Date(now - 60000).toISOString() };
  assert.equal(canEditMessage(m, 'me', now), true);
  assert.equal(canEditMessage(m, 'other', now), false);
  assert.equal(canEditMessage({ ...m, createdAt: new Date(now - EDIT_WINDOW_MS - 1000).toISOString() }, 'me', now), false);
  assert.equal(canEditMessage({ ...m, fileId: 'x' }, 'me', now), false);
  assert.equal(canEditMessage({ ...m, unsent: true }, 'me', now), false);
});
test('ttl labels', () => {
  assert.equal(ttlLabel(300000), '5 minutes');
  assert.equal(ttlLabel(-1), 'After seen');
  assert.equal(ttlLabel(0), 'Off');
});
