import { useState } from 'react';

export const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const MORE = [
  '😀', '😁', '🥹', '😍', '🤩', '😎', '🤔', '😅', '🥲', '😭', '😡', '🤯',
  '👏', '🙌', '👎', '👀', '🔥', '🎉', '💯', '✅', '❌', '💜', '💔', '✨',
  '🤝', '👌', '🤞', '🫡', '😴', '🤮', '🥳', '😬', '🫶', '💀', '🍕', '☕',
];
const ALL = [...new Set([...QUICK, ...MORE])];

/**
 * Emoji row shown when you react to a message. `mine` is the emoji you already used (tap it again to remove).
 * The pencil lets you change the emoji in the row: tap a slot, then tap the emoji you want there.
 * `onCustomize(list)` saves the new row (kept on this device, per chat).
 */
export default function EmojiPicker({ mine, onPick, quick = QUICK, onCustomize }) {
  const [more, setMore] = useState(false);
  const [edit, setEdit] = useState(false);
  const [slot, setSlot] = useState(0);

  function put(emoji) {
    const next = [...quick];
    next[slot] = emoji;
    onCustomize(next);
    setSlot((slot + 1) % next.length);
  }

  if (edit) {
    return (
      <div className="emoji-picker editing">
        <div className="emoji-row">
          {quick.map((e, i) => (
            <button key={i} className={`emoji ${slot === i ? 'on' : ''}`} onClick={() => setSlot(i)} aria-label={`Change slot ${i + 1}`}>
              {e}
            </button>
          ))}
        </div>
        <div className="emoji-hint">Tap a slot, then an emoji</div>
        <div className="emoji-grid">
          {ALL.map((e) => (
            <button key={e} className="emoji" onClick={() => put(e)} aria-label={`Use ${e}`}>
              {e}
            </button>
          ))}
        </div>
        <button className="btn small primary emoji-done" onClick={() => setEdit(false)}>
          Done
        </button>
      </div>
    );
  }

  return (
    <div className="emoji-picker">
      <div className="emoji-row">
        {quick.map((e, i) => (
          <button key={`${e}${i}`} className={`emoji ${mine === e ? 'on' : ''}`} onClick={() => onPick(e)} aria-label={`React ${e}`}>
            {e}
          </button>
        ))}
        <button className={`emoji plus ${more ? 'on' : ''}`} onClick={() => setMore((v) => !v)} aria-label="More emoji">
          ＋
        </button>
        {onCustomize && (
          <button className="emoji plus" onClick={() => setEdit(true)} aria-label="Change these emoji" title="Change these emoji">
            ✎
          </button>
        )}
      </div>
      {more && (
        <div className="emoji-grid">
          {MORE.map((e) => (
            <button key={e} className={`emoji ${mine === e ? 'on' : ''}`} onClick={() => onPick(e)} aria-label={`React ${e}`}>
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
