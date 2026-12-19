process.env.JWT_SECRET ||= 'x'.repeat(64);
process.env.ADMIN_EMAIL ||= 'a@b.co';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';

// A tiny fake S3 (path style) so the B2 driver is exercised with real signed HTTP requests.
function fakeS3() {
  const objs = new Map(); // key -> { body, at }
  const srv = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const key = decodeURIComponent(url.pathname.split('/').slice(2).join('/'));
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      if (req.method === 'PUT') {
        objs.set(key, { body, at: new Date() });
        res.writeHead(200, { ETag: '"x"' });
        return res.end();
      }
      if (req.method === 'POST' && url.searchParams.has('delete')) {
        const keys = [...body.toString().matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
        keys.forEach((k) => objs.delete(k));
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        return res.end('<DeleteResult></DeleteResult>');
      }
      if (req.method === 'GET' && url.searchParams.get('list-type') === '2') {
        const prefix = url.searchParams.get('prefix') || '';
        const items = [...objs].filter(([k]) => k.startsWith(prefix));
        const xml = `<ListBucketResult><IsTruncated>false</IsTruncated>${items
          .map(([k, o]) => `<Contents><Key>${k}</Key><Size>${o.body.length}</Size><LastModified>${o.at.toISOString()}</LastModified></Contents>`)
          .join('')}</ListBucketResult>`;
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        return res.end(xml);
      }
      const o = objs.get(key);
      if (!o) {
        res.writeHead(404, { 'Content-Type': 'application/xml' });
        return res.end('<Error><Code>NoSuchKey</Code></Error>');
      }
      if (req.method === 'HEAD') {
        res.writeHead(200, { 'Content-Length': o.body.length });
        return res.end();
      }
      const m = /bytes=(\d+)-(\d+)/.exec(req.headers.range || '');
      const part = m ? o.body.subarray(Number(m[1]), Number(m[2]) + 1) : o.body;
      res.writeHead(m ? 206 : 200, { 'Content-Length': part.length });
      res.end(part);
    });
  });
  return new Promise((resolve) => srv.listen(0, '127.0.0.1', () => resolve({ srv, port: srv.address().port, objs })));
}

const drain = async (s) => Buffer.concat(await Readable.from(s).toArray());

test('b2 driver: put, size, ranged read, list, remove', async () => {
  const { srv, port, objs } = await fakeS3();
  process.env.STORAGE = 'b2';
  process.env.B2_ENDPOINT = `http://127.0.0.1:${port}`;
  process.env.B2_KEY_ID = 'k';
  process.env.B2_APP_KEY = 's';
  process.env.B2_BUCKET = 'bkt';
  const { b2, putPart, putManifest, getManifest, fileExists, removeFile, listOldFiles } = await import('../src/services/storage.js');
  const id = 'a'.repeat(32);
  await b2.init();
  await putPart(id, 0, Buffer.from('hello world'));
  await putPart(id, 1, Buffer.from('second'));
  assert.equal(await fileExists(id), false); // no manifest yet = unfinished upload
  await putManifest(id, { v: 1, n: 2, sizes: [11, 6], total: 17 });
  assert.equal(await fileExists(id), true);
  assert.deepEqual((await getManifest(id)).sizes, [11, 6]);
  assert.equal(await b2.size(`${id}.0`), 11);
  assert.equal((await drain(b2.read(`${id}.0`, 6, 10))).toString(), 'world');
  assert.equal(await b2.size(`${'b'.repeat(32)}.0`), null);
  assert.deepEqual(await listOldFiles(60_000), []);
  assert.deepEqual(await listOldFiles(-1), [id]);
  await removeFile(id);
  assert.equal(objs.size, 0);
  assert.equal(await fileExists(id), false);
  srv.close();
});

test('disk driver: parts and prefix removal', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-'));
  const { disk } = await import('../src/services/storage.js');
  const { config } = await import('../src/config.js');
  config.uploadDir = dir;
  const id = 'c'.repeat(32);
  await disk.init();
  await disk.put(`${id}.0`, Buffer.from('abcdef'));
  await disk.put(`${id}.m`, Buffer.from('{}'));
  assert.equal(await disk.size(`${id}.0`), 6);
  assert.equal((await drain(disk.read(`${id}.0`, 1, 3))).toString(), 'bcd');
  await assert.rejects(() => disk.put('../evil', Buffer.from('x')));
  await disk.removePrefix(id);
  assert.equal(fs.readdirSync(dir).length, 0);
});
