// Per-chat looks that only live on this device: the quick emoji row and the bubble shape.
import { QUICK } from './components/Reactions.jsx';

export const BUBBLES = [
  { id: 'round', label: 'A little round' },
  { id: 'square', label: 'Square' },
  { id: 'pill', label: 'Cylindrical' },
];

const key = (userId, peerId) => `chatx:chat:${userId}:${peerId}`;

export function getChatPrefs(userId, peerId) {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(key(userId, peerId)) || '{}') || {};
  } catch {
    /* use the defaults */
  }
  const quick = Array.isArray(saved.quick) ? saved.quick.filter((e) => typeof e === 'string' && e && e.length <= 16).slice(0, 8) : [];
  return {
    quick: quick.length >= 3 ? quick : QUICK,
    bubble: BUBBLES.some((b) => b.id === saved.bubble) ? saved.bubble : 'round',
  };
}

export function setChatPrefs(userId, peerId, patch) {
  const next = { ...getChatPrefs(userId, peerId), ...patch };
  try {
    localStorage.setItem(key(userId, peerId), JSON.stringify(next));
  } catch {
    /* storage blocked: the change lasts until reload */
  }
  return next;
}
