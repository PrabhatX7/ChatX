import { Router } from 'express';
import Notice from '../models/Notice.js';
import User from '../models/User.js';
import { requireAuth, noGuests, wrap } from '../middleware/auth.js';

export const noticeWire = (n) => (n ? { id: String(n._id), text: n.text, createdAt: n.createdAt } : null);

// What everybody sees: the admin's current notice, and whether you already closed it.
export default function noticeRouter() {
  const r = Router();
  r.use(requireAuth, noGuests);

  r.get(
    '/',
    wrap(async (req, res) => {
      const [n, me] = await Promise.all([Notice.findOne().sort({ createdAt: -1 }).lean(), User.findById(req.userId, 'noticeSeen').lean()]);
      res.json({ notice: noticeWire(n), seen: Boolean(n && me?.noticeSeen === String(n._id)) });
    })
  );

  // "OK": do not show this notice to me again.
  r.post(
    '/seen',
    wrap(async (req, res) => {
      const id = req.body?.id;
      if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) return res.status(400).json({ error: 'Bad id' });
      await User.updateOne({ _id: req.userId }, { $set: { noticeSeen: id } });
      res.json({ ok: true });
    })
  );

  return r;
}
