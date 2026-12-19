import mongoose from 'mongoose';
import { modelOf } from './accounts.js';

const { ObjectId } = mongoose.Types;

// A message that was never seen is kept this long when the chat has disappearing messages on (so nothing lingers forever).
export const UNSEEN_CAP_MS = 7 * 24 * 60 * 60 * 1000;
// "Gone once seen and left": if the person never closes the chat properly, it still goes after this.
export const VIEW_CAP_MS = 24 * 60 * 60 * 1000;
// After the chat is closed, "seen and left" messages go within a few seconds (the sweeper runs every 10 s).
const LEFT_GRACE_MS = 2000;

/** When does a message expire if it is seen at `seenAt`? ttl > 0: that long after; ttl < 0: the safety cap. */
export const expiryAfterSeen = (ttl, seenAt) => new Date(seenAt.getTime() + (ttl > 0 ? ttl : VIEW_CAP_MS));

// Each person keeps their own copy of a chat. The two copies may live in different collections (a normal user and an
// approved visitor), so every update goes to whichever collection holds that person.
export async function updateEach(ids, update, options) {
  await Promise.all(
    ids.map(async (id) => {
      const Model = await modelOf(id);
      if (Model) await Model.updateOne({ _id: new ObjectId(String(id)) }, update, options);
    })
  );
}

// Set `fields` on the given message in BOTH participants' documents.
export function updateMessageEverywhere(userIds, messageId, fields) {
  const set = Object.fromEntries(Object.entries(fields).map(([k, v]) => [`messages.$[m].${k}`, v]));
  return updateEach(userIds, { $set: set }, { arrayFilters: [{ 'm._id': new ObjectId(String(messageId)) }] });
}

async function stamp(me, sender, ids, fields) {
  if (ids.length === 0) return;
  const set = Object.fromEntries(Object.entries(fields).map(([k, v]) => [`messages.$[m].${k}`, v]));
  await updateEach([me, sender], { $set: set }, { arrayFilters: [{ 'm._id': { $in: ids } }] });
}

/**
 * Messages sent TO `userId` that have not been marked delivered yet (they were sent while the user was offline).
 * Called when the user connects. Tells each sender, in realtime, that their messages arrived.
 */
export async function markDelivered(io, userId) {
  const me = new ObjectId(userId);
  const Mine = await modelOf(userId);
  if (!Mine) return;
  const [doc] = await Mine.aggregate([
    { $match: { _id: me } },
    {
      $project: {
        pending: {
          $map: {
            input: {
              $filter: {
                input: '$messages',
                as: 'm',
                cond: { $and: [{ $eq: ['$$m.to', me] }, { $eq: [{ $ifNull: ['$$m.deliveredAt', null] }, null] }] },
              },
            },
            as: 'm',
            in: { id: '$$m._id', from: '$$m.from' },
          },
        },
      },
    },
  ]);

  const bySender = new Map();
  for (const p of doc?.pending || []) {
    const key = String(p.from);
    if (!bySender.has(key)) bySender.set(key, []);
    bySender.get(key).push(p.id);
  }

  const now = new Date();
  for (const [senderId, ids] of bySender) {
    await stamp(me, new ObjectId(senderId), ids, { deliveredAt: now });
    io.to(`user:${senderId}`).emit('status', { ids: ids.map(String), deliveredAt: now });
  }
}

/**
 * `userId` is looking at the chat with `peerId`: everything the friend sent is now seen.
 * Returns the ids that changed so the caller can update its own screen too.
 */
export async function markSeen(io, userId, peerId) {
  const me = new ObjectId(userId);
  const peer = new ObjectId(peerId);
  const Mine = await modelOf(userId);
  if (!Mine) return { ids: [], seenAt: null };
  const [doc] = await Mine.aggregate([
    { $match: { _id: me } },
    {
      $project: {
        ids: {
          $map: {
            input: {
              $filter: {
                input: '$messages',
                as: 'm',
                cond: {
                  $and: [
                    { $eq: ['$$m.peer', peer] },
                    { $eq: ['$$m.from', peer] },
                    { $eq: [{ $ifNull: ['$$m.seenAt', null] }, null] },
                  ],
                },
              },
            },
            as: 'm',
            in: { id: '$$m._id', ttl: { $ifNull: ['$$m.ttl', 0] } },
          },
        },
      },
    },
  ]);

  const items = doc?.ids || [];
  const ids = items.map((x) => x.id);
  if (ids.length === 0) return { ids: [], seenAt: null };

  const now = new Date();
  // Seen implies delivered; fill it in for the rare message that was never marked.
  await stamp(me, peer, ids, { seenAt: now });
  await updateEach([me, peer], { $set: { 'messages.$[m].deliveredAt': now } }, {
    arrayFilters: [{ 'm._id': { $in: ids }, 'm.deliveredAt': null }],
  });

  // Disappearing messages: the clock starts now, when the message was first seen.
  const expireAt = {};
  const byTtl = new Map();
  for (const x of items) {
    if (!x.ttl) continue;
    if (!byTtl.has(x.ttl)) byTtl.set(x.ttl, []);
    byTtl.get(x.ttl).push(x.id);
  }
  for (const [ttl, list] of byTtl) {
    const at = expiryAfterSeen(ttl, now);
    await updateEach([me, peer], { $set: { 'messages.$[m].expireAt': at } }, { arrayFilters: [{ 'm._id': { $in: list } }] });
    for (const id of list) expireAt[String(id)] = at;
  }

  io.to(`user:${peerId}`).emit('status', { ids: ids.map(String), deliveredAt: now, seenAt: now, expireAt });
  return { ids: ids.map(String), seenAt: now, expireAt };
}

/**
 * `userId` closed the chat with `peerId`. Messages with "gone once seen and left" that they have seen now go.
 * (Only the person who received a message closing the chat makes it vanish.)
 */
export async function markLeft(userId, peerId) {
  const me = new ObjectId(userId);
  const peer = new ObjectId(peerId);
  const Mine = await modelOf(userId);
  if (!Mine) return 0;
  const [doc] = await Mine.aggregate([
    { $match: { _id: me } },
    {
      $project: {
        ids: {
          $map: {
            input: {
              $filter: {
                input: '$messages',
                as: 'm',
                cond: {
                  $and: [
                    { $eq: ['$$m.peer', peer] },
                    { $eq: ['$$m.to', me] },
                    { $lt: [{ $ifNull: ['$$m.ttl', 0] }, 0] },
                    { $ne: [{ $ifNull: ['$$m.seenAt', null] }, null] },
                  ],
                },
              },
            },
            as: 'm',
            in: '$$m._id',
          },
        },
      },
    },
  ]);
  const ids = doc?.ids || [];
  if (ids.length === 0) return 0;
  const at = new Date(Date.now() + LEFT_GRACE_MS);
  await updateEach([me, peer], { $set: { 'messages.$[m].expireAt': at } }, { arrayFilters: [{ 'm._id': { $in: ids } }] });
  return ids.length;
}
