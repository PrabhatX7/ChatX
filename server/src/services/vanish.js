// Disappearing messages: messages whose time is up are deleted from the database (and their files from storage),
// and both people's screens are told. TTL indexes cannot do this (they would leave the files behind), so a small
// job runs every few seconds.
import User from '../models/User.js';
import { removeFilesIfOrphaned, sweepOrphanFiles } from './blobs.js';

export const SWEEP_MS = 10_000;

/** Delete everything that expired at or before `now`. Returns how many messages went. */
export async function sweepExpired(io, now = new Date()) {
  const rows = await User.aggregate([
    { $match: { 'messages.expireAt': { $lte: now } } },
    {
      $project: {
        messages: {
          $filter: { input: '$messages', as: 'm', cond: { $and: [{ $ne: [{ $ifNull: ['$$m.expireAt', null] }, null] }, { $lte: ['$$m.expireAt', now] }] } },
        },
      },
    },
  ]);

  const gone = new Map(); // message id -> { from, to, fileId } (each message exists in both people's documents)
  for (const row of rows) {
    for (const m of row.messages) {
      if (!gone.has(String(m._id))) gone.set(String(m._id), { from: String(m.from), to: String(m.to), fileId: m.fileId || null });
    }
  }
  if (gone.size === 0) return 0;

  await User.updateMany({ 'messages.expireAt': { $lte: now } }, { $pull: { messages: { expireAt: { $lte: now } } } });

  const perUser = new Map();
  for (const [id, m] of gone) {
    for (const u of new Set([m.from, m.to])) {
      if (!perUser.has(u)) perUser.set(u, []);
      perUser.get(u).push(id);
    }
  }
  for (const [u, ids] of perUser) io.to(`user:${u}`).emit('message:gone', { ids });

  await removeFilesIfOrphaned([...gone.values()].map((m) => m.fileId));
  return gone.size;
}

export function startVanishJobs(io) {
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await sweepExpired(io);
    } catch (err) {
      console.error('Disappearing-messages sweep failed:', err.message);
    } finally {
      busy = false;
    }
  }, SWEEP_MS).unref();

  const orphans = () => sweepOrphanFiles().catch((err) => console.error('File clean-up failed:', err.message));
  setTimeout(orphans, 2 * 60 * 1000).unref();
  setInterval(orphans, 60 * 60 * 1000).unref();
}
