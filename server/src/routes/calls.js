import { Router } from 'express';
import { requireAuth, noGuests, wrap } from '../middleware/auth.js';
import { iceServers } from '../services/ice.js';

const r = Router();

// The servers the browser uses to connect a call. Only for signed-in people.
r.get(
  '/ice',
  requireAuth,
  noGuests,
  wrap(async (req, res) => {
    res.json({ iceServers: await iceServers() });
  })
);

export default r;
