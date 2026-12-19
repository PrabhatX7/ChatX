import { Router } from 'express';
import ChatSetting, { pairOf } from '../models/ChatSetting.js';
import { requireAuth, noGuests, wrap } from '../middleware/auth.js';
import { mayChat } from '../services/pairs.js';

const OID = /^[a-f0-9]{24}$/;
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

// Disappearing messages: 0 = off, -1 = gone once seen and left, otherwise milliseconds after the message is first seen.
export const TTL_CHOICES = [0, -1, MIN, 2 * MIN, 5 * MIN, 30 * MIN, HOUR, 12 * HOUR, 24 * HOUR];

export default function chatsRouter(io) {
  const r = Router();
  r.use(requireAuth, noGuests);

  // The shared settings of all my chats: { peerId: { ttl } }.
  r.get(
    '/settings',
    wrap(async (req, res) => {
      const rows = await ChatSetting.find({ $or: [{ a: req.userId }, { b: req.userId }] }, 'a b ttl').lean();
      const out = {};
      for (const s of rows) out[String(s.a) === req.userId ? String(s.b) : String(s.a)] = { ttl: s.ttl || 0 };
      res.json({ settings: out });
    })
  );

  // Turn disappearing messages on or off for one chat. Either person may change it.
  r.put(
    '/:peerId/settings',
    wrap(async (req, res) => {
      const { peerId } = req.params;
      if (!OID.test(peerId) || peerId === req.userId) return res.status(400).json({ error: 'Bad id' });
      const ttl = req.body?.ttl;
      if (!TTL_CHOICES.includes(ttl)) return res.status(400).json({ error: 'Choose one of the listed times' });
      if (!(await mayChat(req.userId, peerId))) return res.status(403).json({ error: 'You cannot change this chat' });

      const [a, b] = pairOf(req.userId, peerId);
      await ChatSetting.updateOne({ a, b }, { $set: { ttl, by: req.userId } }, { upsert: true });
      // Both people (every open tab) learn the new setting.
      io.to(`user:${req.userId}`).to(`user:${peerId}`).emit('chat:settings', { a, b, ttl, by: req.userId });
      res.json({ ok: true, ttl });
    })
  );

  return r;
}
