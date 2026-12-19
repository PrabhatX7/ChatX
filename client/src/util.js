// Small helpers shared by several components.

export const fmtTime = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const OID_RE = /^[a-f0-9]{24}$/;

/** One-line description of a decrypted message, used for pop-ups, quotes and the pinned bar. */
export function previewOf(m) {
  if (!m) return 'New encrypted message';
  if (m.unsent) return '🚫 This message was unsent';
  const payload = m.payload;
  if (!payload) return 'New encrypted message';
  if (payload.k === 'voice') return `🎤 Voice message${payload.dur ? ` (${fmtDuration(payload.dur)})` : ''}`;
  if (payload.k === 'call') return payload.video ? '🎥 Video call' : '📞 Voice call';
  if (payload.k === 'file') {
    if (payload.doc) return `📄 ${payload.name}`;
    const mime = String(payload.mime || '');
    if (mime.startsWith('image/')) return '📷 Photo';
    if (mime.startsWith('audio/')) return `🎵 ${payload.name}`;
    if (mime.startsWith('video/')) return `🎬 ${payload.name}`;
    return `📎 ${payload.name}`;
  }
  const text = String(payload.text || '');
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

export const EDIT_WINDOW_MS = 5 * 60 * 1000; // a sent text message can be changed for this long

export const canEditMessage = (m, myId, now = Date.now()) =>
  Boolean(m && m.from === myId && !m.unsent && !m.error && !m.fileId && m.payload?.k === 'text' && !m.status && now - new Date(m.createdAt).getTime() < EDIT_WINDOW_MS);

const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;

/** Split text into plain pieces and http(s) links. A closing bracket or punctuation after a link is not part of it. */
export function splitLinks(text) {
  const out = [];
  let last = 0;
  for (const match of String(text).matchAll(URL_RE)) {
    let url = match[0];
    let tail = '';
    while (/[).,;:!?\]}]$/.test(url)) {
      tail = url.slice(-1) + tail;
      url = url.slice(0, -1);
    }
    if (url.length < 8) continue;
    if (match.index > last) out.push({ text: text.slice(last, match.index) });
    out.push({ text: url, href: url });
    last = match.index + url.length;
    void tail;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/** The unseen-message "gone" time as a short word: 60000 -> "1 minute". */
export function ttlLabel(ttl) {
  const map = { 0: 'Off', '-1': 'After seen', 60000: '1 minute', 120000: '2 minutes', 300000: '5 minutes', 1800000: '30 minutes', 3600000: '1 hour', 43200000: '12 hours', 86400000: '24 hours' };
  return map[ttl] || 'Off';
}
