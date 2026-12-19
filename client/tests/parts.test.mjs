import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptPart, decryptPart, partCount, PART_BYTES } from '../src/crypto.js';

const key = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

test('part count', () => {
  assert.equal(partCount(0), 1);
  assert.equal(partCount(PART_BYTES), 1);
  assert.equal(partCount(PART_BYTES + 1), 2);
  assert.equal(partCount(800 * 1024 * 1024), 200);
});

test('a part round-trips and is 28 bytes bigger', async () => {
  const k = await key();
  const data = crypto.getRandomValues(new Uint8Array(5000));
  const enc = await encryptPart(k, data, 'file:a>b', 2, 5);
  assert.equal(enc.length, 5000 + 28);
  assert.deepEqual(await decryptPart(k, enc, 'file:a>b', 2, 5), data);
});

test('parts cannot be reordered, cut short or moved to another chat', async () => {
  const k = await key();
  const data = new Uint8Array(100).fill(7);
  const enc = await encryptPart(k, data, 'file:a>b', 1, 3);
  await assert.rejects(() => decryptPart(k, enc, 'file:a>b', 0, 3));
  await assert.rejects(() => decryptPart(k, enc, 'file:a>b', 1, 2));
  await assert.rejects(() => decryptPart(k, enc, 'file:a>c', 1, 3));
  const bad = enc.slice();
  bad[40] ^= 1;
  await assert.rejects(() => decryptPart(k, bad, 'file:a>b', 1, 3));
});
