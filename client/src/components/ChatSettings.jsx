import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BUBBLES } from '../prefs.js';
import { ttlLabel } from '../util.js';

const TTLS = [0, -1, 60000, 120000, 300000, 1800000, 3600000, 43200000, 86400000];
const PALETTE = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉', '💯', '✅', '😍', '😎', '🤔', '👏', '🙌', '👀', '💜', '✨', '🥳', '😭', '😡', '👎', '🤝', '🫡'];

/** Settings for one chat: quick emoji, bubble shape (these two stay on this device) and disappearing messages (shared). */
export default function ChatSettings({ peerName, prefs, ttl, canTtl, onPrefs, onTtl, onClose }) {
  const [slot, setSlot] = useState(0); // which quick emoji is being replaced
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const pickEmoji = (e) => {
    const quick = [...prefs.quick];
    quick[slot] = e;
    onPrefs({ quick });
    setSlot((slot + 1) % quick.length);
  };

  async function chooseTtl(v) {
    setBusy(true);
    setErr('');
    try {
      await onTtl(v);
    } catch (e) {
      setErr(e.message || 'Could not change it');
    }
    setBusy(false);
  }

  return createPortal(
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal chat-settings" role="dialog" aria-modal="true" aria-label="Chat settings">
        <h3>Chat settings · {peerName}</h3>

        <section className="cs-sec">
          <h4>Quick emoji</h4>
          <p className="muted small-text">Shown when you press and hold a message. Tap a slot, then tap an emoji.</p>
          <div className="cs-slots">
            {prefs.quick.map((e, i) => (
              <button key={i} className={`emoji ${slot === i ? 'on' : ''}`} onClick={() => setSlot(i)} aria-label={`Slot ${i + 1}: ${e}`}>
                {e}
              </button>
            ))}
          </div>
          <div className="cs-palette">
            {PALETTE.map((e) => (
              <button key={e} className="emoji" onClick={() => pickEmoji(e)}>
                {e}
              </button>
            ))}
          </div>
        </section>

        <section className="cs-sec">
          <h4>Message shape</h4>
          <div className="cs-bubbles">
            {BUBBLES.map((b) => (
              <button key={b.id} className={`cs-bubble ${prefs.bubble === b.id ? 'on' : ''}`} onClick={() => onPrefs({ bubble: b.id })}>
                <span className={`cs-sample bubbles-${b.id}`}>
                  <i className="bubble mine">Hello</i>
                </span>
                <span className="small-text">{b.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="cs-sec">
          <h4>Disappearing messages</h4>
          <p className="muted small-text">
            {canTtl
              ? `New messages in this chat are deleted for both of you, and from the database, after the time you pick. It starts when the message is seen. "After seen" means: gone once it was seen and ${peerName === 'you' ? 'you' : 'the reader'} left the chat.`
              : 'Not available in this chat.'}
          </p>
          <div className="cs-ttls" role="radiogroup" aria-label="Disappearing messages">
            {TTLS.map((v) => (
              <button
                key={v}
                role="radio"
                aria-checked={ttl === v}
                disabled={!canTtl || busy}
                className={`cs-ttl ${ttl === v ? 'on' : ''}`}
                onClick={() => ttl !== v && chooseTtl(v)}
              >
                {v === -1 ? 'After seen and left' : ttlLabel(v)}
              </button>
            ))}
          </div>
          {err && <p className="error">{err}</p>}
        </section>

        <div className="modal-actions">
          <button className="btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
