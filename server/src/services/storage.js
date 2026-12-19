// Where the (already encrypted) files live. A file is a list of encrypted parts, stored as small objects:
//   <id>.0, <id>.1, ...   the encrypted parts (each about 4 MB)
//   <id>.m                a tiny manifest { n, sizes, total } written when the last part has arrived
// Three places can hold these objects:
//   b2:     a private Backblaze B2 bucket (STORAGE=b2). Free 10 GB, not touched by Render restarts.
//   gridfs: inside MongoDB (the default). Survives restarts, but the free Atlas database is only 512 MB.
//   disk:   a folder on the server (STORAGE=disk). On free hosting it is wiped on every restart.
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';
import { config } from '../config.js';

export const FILE_ID = /^[a-f0-9]{32}$/;
export const KEY_RE = /^[a-f0-9]{32}\.(m|\d{1,5})$/;
export const PART_PLAIN_BYTES = 4 * 1024 * 1024; // the browser encrypts 4 MB at a time
export const PART_MAX_BYTES = PART_PLAIN_BYTES + 28 + 64; // + 12 iv + 16 tag (+ a little slack)

const bad = (key) => {
  if (!KEY_RE.test(key)) throw new Error('bad storage key');
};
const idOf = (key) => key.slice(0, 32);

/* ---------- disk ---------- */

export const disk = {
  name: 'disk',
  async init() {
    await fs.promises.mkdir(config.uploadDir, { recursive: true });
  },
  async put(key, buf) {
    bad(key);
    await fs.promises.writeFile(path.join(config.uploadDir, key), buf);
  },
  async size(key) {
    bad(key);
    const st = await fs.promises.stat(path.join(config.uploadDir, key)).catch(() => null);
    return st ? st.size : null;
  },
  read(key, start, end) {
    bad(key);
    const p = path.join(config.uploadDir, key);
    return fs.createReadStream(p, start == null ? {} : { start, end });
  },
  async removePrefix(id) {
    for (const name of await fs.promises.readdir(config.uploadDir).catch(() => [])) {
      if (KEY_RE.test(name) && idOf(name) === id) await fs.promises.rm(path.join(config.uploadDir, name), { force: true });
    }
  },
  async list() {
    const out = [];
    for (const name of await fs.promises.readdir(config.uploadDir).catch(() => [])) {
      if (!KEY_RE.test(name)) continue;
      const st = await fs.promises.stat(path.join(config.uploadDir, name)).catch(() => null);
      if (st?.isFile()) out.push({ key: name, size: st.size, at: st.mtimeMs });
    }
    return out;
  },
};

/* ---------- gridfs ---------- */

const BUCKET = 'blobs';
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: BUCKET });
const filesColl = () => mongoose.connection.db.collection(`${BUCKET}.files`);

export const grid = {
  name: 'gridfs',
  async init() {
    await filesColl().createIndex({ filename: 1 }).catch(() => {});
  },
  async put(key, buf) {
    bad(key);
    await new Promise((resolve, reject) => {
      const up = bucket().openUploadStream(key);
      up.on('error', reject);
      up.on('finish', resolve);
      up.end(buf);
    });
  },
  async size(key) {
    bad(key);
    const f = await filesColl().findOne({ filename: key }, { projection: { length: 1 } });
    return f ? f.length : null;
  },
  read(key, start, end) {
    bad(key);
    return bucket().openDownloadStreamByName(key, start == null ? {} : { start, end: end + 1 });
  },
  async removePrefix(id) {
    const docs = await filesColl().find({ filename: { $regex: `^${id}\\.` } }, { projection: { _id: 1 } }).toArray();
    for (const d of docs) await bucket().delete(d._id).catch(() => {});
  },
  async list() {
    const docs = await filesColl().find({}, { projection: { filename: 1, length: 1, uploadDate: 1 } }).toArray();
    return docs.filter((d) => KEY_RE.test(d.filename)).map((d) => ({ key: d.filename, size: d.length, at: new Date(d.uploadDate).getTime() }));
  },
};

/* ---------- Backblaze B2 (through its S3-compatible API) ---------- */

export const b2Configured = () => Boolean(config.b2.endpoint && config.b2.keyId && config.b2.appKey && config.b2.bucket);

let s3Mod = null;
let s3 = null;
async function client() {
  if (s3) return s3;
  s3Mod ||= await import('@aws-sdk/client-s3');
  const region = (/s3\.([a-z0-9-]+)\./i.exec(config.b2.endpoint) || [])[1] || 'us-west-004';
  s3 = new s3Mod.S3Client({
    endpoint: config.b2.endpoint,
    region,
    forcePathStyle: true,
    credentials: { accessKeyId: config.b2.keyId, secretAccessKey: config.b2.appKey },
    // B2 does not need the extra checksums newer SDK versions add by default.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    maxAttempts: 4,
  });
  return s3;
}

export const b2 = {
  name: 'b2',
  async init() {
    // A cheap call that fails loudly (in the logs) when the keys, the bucket name or the endpoint are wrong.
    const c = await client();
    await c.send(new s3Mod.ListObjectsV2Command({ Bucket: config.b2.bucket, MaxKeys: 1 }));
  },
  async put(key, buf) {
    bad(key);
    const c = await client();
    await c.send(new s3Mod.PutObjectCommand({ Bucket: config.b2.bucket, Key: key, Body: buf, ContentLength: buf.length, ContentType: 'application/octet-stream' }));
  },
  async size(key) {
    bad(key);
    const c = await client();
    try {
      const h = await c.send(new s3Mod.HeadObjectCommand({ Bucket: config.b2.bucket, Key: key }));
      return h.ContentLength;
    } catch (e) {
      if (e?.$metadata?.httpStatusCode === 404 || e?.name === 'NotFound') return null;
      throw e;
    }
  },
  read(key, start, end) {
    bad(key);
    // A stream that opens the object when first read, so errors reach the response handler.
    const params = { Bucket: config.b2.bucket, Key: key, ...(start == null ? {} : { Range: `bytes=${start}-${end}` }) };
    return Readable.from(
      (async function* () {
        const c = await client();
        const out = await c.send(new s3Mod.GetObjectCommand(params));
        yield* out.Body;
      })()
    );
  },
  async removePrefix(id) {
    const c = await client();
    const keys = (await this.list(`${id}.`)).map((o) => o.key);
    for (let i = 0; i < keys.length; i += 500) {
      await c.send(
        new s3Mod.DeleteObjectsCommand({ Bucket: config.b2.bucket, Delete: { Objects: keys.slice(i, i + 500).map((Key) => ({ Key })), Quiet: true } })
      );
    }
  },
  async list(prefix = '') {
    const c = await client();
    const out = [];
    let token;
    do {
      const r = await c.send(new s3Mod.ListObjectsV2Command({ Bucket: config.b2.bucket, Prefix: prefix, ContinuationToken: token }));
      for (const o of r.Contents || []) if (KEY_RE.test(o.Key)) out.push({ key: o.Key, size: o.Size, at: new Date(o.LastModified).getTime() });
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token);
    return out;
  },
};

/* ---------- which one is used ---------- */

function pick() {
  if (config.storage === 'b2') {
    if (b2Configured()) return b2;
    console.warn('STORAGE=b2 but B2_ENDPOINT / B2_KEY_ID / B2_APP_KEY / B2_BUCKET are not all set. Using the database instead (25 MB files).');
    config.maxFileMB = Math.min(config.maxFileMB, 25);
    return grid;
  }
  return config.storage === 'disk' ? disk : grid;
}
export const driver = pick();

/* ---------- files made of parts ---------- */

const manifestKey = (id) => `${id}.m`;

export async function putPart(id, n, buf) {
  await driver.put(`${id}.${n}`, buf);
}

export async function putManifest(id, manifest) {
  await driver.put(manifestKey(id), Buffer.from(JSON.stringify(manifest)));
}

async function readAll(stream) {
  const chunks = [];
  for await (const c of stream) chunks.push(c);
  return Buffer.concat(chunks);
}

/** { n, sizes, total } of a finished upload, or null. */
export async function getManifest(id) {
  if (!FILE_ID.test(id) || (await driver.size(manifestKey(id))) == null) return null;
  try {
    const m = JSON.parse((await readAll(driver.read(manifestKey(id)))).toString('utf8'));
    return Number.isInteger(m.n) && m.n > 0 ? m : null;
  } catch {
    return null;
  }
}

export const fileExists = async (id) => FILE_ID.test(id) && (await driver.size(manifestKey(id))) != null;
export const partSize = (id, n) => driver.size(`${id}.${n}`);
export const readPart = (id, n) => driver.read(`${id}.${n}`);
export const removeFile = (id) => (FILE_ID.test(id) ? driver.removePrefix(id) : undefined);

/** Ids of stored files (finished or not) whose newest object is older than `ms`. */
export async function listOldFiles(ms) {
  const newest = new Map();
  for (const o of await driver.list()) newest.set(idOf(o.key), Math.max(newest.get(idOf(o.key)) || 0, o.at));
  return [...newest].filter(([, at]) => Date.now() - at > ms).map(([id]) => id);
}

let usageCache = { at: 0, v: { files: 0, bytes: 0 } };
export async function usage() {
  if (Date.now() - usageCache.at < 60_000) return usageCache.v;
  const all = await driver.list();
  usageCache = { at: Date.now(), v: { files: all.filter((o) => o.key.endsWith('.m')).length, bytes: all.reduce((s, o) => s + o.size, 0) } };
  return usageCache.v;
}

export const storage = { name: driver.name, usage, exists: fileExists, remove: removeFile };
export const initStorage = () => driver.init();

/* ---------- how full is it? ---------- */

let cached = { at: 0, usedMB: 0 };
/** Size of the whole database in MB (data + indexes), cached for a minute. Null if the server will not say. */
export async function databaseUsedMB() {
  if (Date.now() - cached.at < 60_000) return cached.usedMB;
  try {
    const s = await mongoose.connection.db.command({ dbStats: 1, scale: 1024 * 1024 });
    cached = { at: Date.now(), usedMB: (s.dataSize || 0) + (s.indexSize || 0) };
    return cached.usedMB;
  } catch {
    return null;
  }
}

/** The size limit (MB) of the place files go to, or null when there is none worth guarding (a disk). */
export const storageLimitMB = () => (driver.name === 'b2' ? config.b2.limitMB : driver.name === 'gridfs' ? config.storageLimitMB : null);

/** Would storing `bytes` more fit? Stops a little before the free space runs out. */
export async function roomFor(bytes) {
  if (driver.name === 'disk') return true;
  const limit = storageLimitMB();
  const usedMB = driver.name === 'b2' ? (await usage()).bytes / 1048576 : await databaseUsedMB();
  if (usedMB == null) return true;
  return usedMB + bytes / 1048576 < limit * 0.95;
}

/** For the admin screen: how much of the limit is used. */
export async function usedMB() {
  return driver.name === 'b2' ? (await usage()).bytes / 1048576 : driver.name === 'gridfs' ? databaseUsedMB() : null;
}
