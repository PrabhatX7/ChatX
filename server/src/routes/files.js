import crypto from 'node:crypto';
import { Router, raw } from 'express';
import { pipeline } from 'node:stream';
import { modelForCaller } from '../services/accounts.js';
import { config } from '../config.js';
import { requireAuth, wrap } from '../middleware/auth.js';
import { FILE_ID, PART_MAX_BYTES, PART_PLAIN_BYTES, getManifest, partSize, putManifest, putPart, readPart, removeFile, roomFor } from '../services/storage.js';

// Files arrive already encrypted by the sender's browser, in parts of about 4 MB. The server stores opaque bytes
// under a random id (no name, no type). Only a part is ever held in memory, so an 800 MB file is fine on a small server.

// People who used "Send message request" only send short voice notes and pictures, so their uploads are capped lower.
const GUEST_MAX_MB = 10;
const OVERHEAD = 28; // 12-byte iv + 16-byte tag per part

export const maxPartsFor = (mb) => Math.ceil((mb * 1024 * 1024) / PART_PLAIN_BYTES) + 1;

const sessions = new Map(); // fileId -> { user, of, next, total, sizes, at }
const SESSION_MS = 6 * 60 * 60 * 1000;
function dropOld() {
  const now = Date.now();
  for (const [id, s] of sessions) if (now - s.at > SESSION_MS) sessions.delete(id);
}

const r = Router();
r.use(requireAuth);

// Upload part n of `of` (raw bytes). Part 0 starts the upload and returns the file id; the last part finishes it.
// ?id=<fileId>&n=<index>&of=<parts>&size=<plain bytes, first part only>
r.post(
  '/part',
  raw({ type: () => true, limit: PART_MAX_BYTES }),
  wrap(async (req, res) => {
    dropOld();
    const n = Number(req.query.n);
    const of = Number(req.query.of);
    const body = req.body;
    if (!Number.isInteger(n) || !Number.isInteger(of) || n < 0 || of < 1 || n >= of) return res.status(400).json({ error: 'Bad part' });
    if (!Buffer.isBuffer(body) || body.length < OVERHEAD + 1) return res.status(400).json({ error: 'Empty part' });

    const maxMB = req.isGuest ? GUEST_MAX_MB : config.maxFileMB;
    if (of > maxPartsFor(maxMB)) return res.status(413).json({ error: `File too large (max ${maxMB} MB)` });

    let id = typeof req.query.id === 'string' ? req.query.id : '';
    let s;
    if (n === 0 && !id) {
      const size = Number(req.query.size) || of * PART_PLAIN_BYTES;
      if (size > maxMB * 1024 * 1024) return res.status(413).json({ error: `File too large (max ${maxMB} MB)` });
      if (!(await roomFor(size))) {
        return res.status(507).json({ error: 'Storage is full. Ask the admin to free up space.' });
      }
      id = crypto.randomBytes(16).toString('hex');
      s = { user: req.userId, of, next: 0, total: 0, sizes: [], at: Date.now() };
      sessions.set(id, s);
    } else {
      s = FILE_ID.test(id) ? sessions.get(id) : null;
      if (!s || s.user !== req.userId) return res.status(410).json({ error: 'This upload was interrupted. Send the file again.' });
      if (s.of !== of) return res.status(400).json({ error: 'Bad part' });
    }

    // Sending the same part again (a retry after a network error) is fine; skipping ahead is not.
    if (n > s.next) return res.status(409).json({ error: 'Parts out of order' });
    if (n < s.next && n !== s.next - 1) return res.status(409).json({ error: 'Parts out of order' });
    if (n < s.next) {
      s.total -= s.sizes[n];
    } else {
      s.next += 1;
    }
    s.sizes[n] = body.length;
    s.total += body.length;
    s.at = Date.now();
    if (s.total > maxMB * 1024 * 1024 + of * OVERHEAD) {
      sessions.delete(id);
      await removeFile(id);
      return res.status(413).json({ error: `File too large (max ${maxMB} MB)` });
    }

    await putPart(id, n, body);
    if (n === of - 1) {
      await putManifest(id, { v: 1, n: of, sizes: s.sizes, total: s.total });
      sessions.delete(id);
      return res.status(201).json({ fileId: id, done: true });
    }
    res.status(201).json({ fileId: id, done: false });
  })
);

// Only a participant of a message that references the file may download it.
async function allowed(req, id) {
  return FILE_ID.test(id) && modelForCaller(req).exists({ _id: req.userId, 'messages.fileId': id });
}

// How many parts there are (the browser then fetches them one by one).
r.get(
  '/:id',
  wrap(async (req, res) => {
    const { id } = req.params;
    if (!(await allowed(req, id))) return res.status(404).json({ error: 'Not found' });
    const m = await getManifest(id);
    if (!m) return res.status(404).json({ error: 'This file is no longer stored' });
    res.set('Cache-Control', 'private, no-store');
    res.json({ n: m.n, total: m.total });
  })
);

r.get(
  '/:id/:n',
  wrap(async (req, res) => {
    const { id } = req.params;
    const n = Number(req.params.n);
    if (!Number.isInteger(n) || n < 0 || n > 100000) return res.status(400).json({ error: 'Bad part' });
    if (!(await allowed(req, id))) return res.status(404).json({ error: 'Not found' });
    const size = await partSize(id, n);
    if (size == null) return res.status(404).json({ error: 'This file is no longer stored' });
    res.set({
      'Content-Type': 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Length': String(size),
    });
    pipeline(readPart(id, n), res, () => {});
  })
);

export default r;
