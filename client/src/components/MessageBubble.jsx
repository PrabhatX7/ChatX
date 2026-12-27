import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { downloadDecrypted } from '../bigfile.js';
import { canEditMessage, fmtDuration, fmtTime, OID_RE, previewOf, splitLinks } from '../util.js';
import Popover from './Popover.jsx';
import EmojiPicker from './Reactions.jsx';
import Ticks from './Ticks.jsx';
import Viewer from './Viewer.jsx';

const AUTO_LOAD_BYTES = 20 * 1024 * 1024; // photos up to 20 MB are shown by themselves (decrypted here, never saved)
const TEXT_PREVIEW_BYTES = 512 * 1024;

function fmtSize(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

function kindOf(mime) {
  if (/^image\//.test(mime)) return 'image';
  if (/^audio\//.test(mime)) return 'audio';
  if (/^video\//.test(mime)) return 'video';
  return 'file';
}

const ICON = { image: '🖼️', audio: '🎵', video: '🎬', file: '📎' };

function saveAs(url, name) {
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Download the encrypted blob and decrypt it on this device. Returns a blob: URL once ready. */
function useDecryptedBlob(m, getKey, type, auto) {
  const [pct, setPct] = useState(0);
  const p = m.payload;
  const [url, setUrl] = useState(null);
  const [state, setState] = useState(auto ? 'loading' : 'idle'); // idle | loading | ready | error
  const urlRef = useRef(null);
  const blobRef = useRef(null);
  const extraRef = useRef([]);

  // A second link to the same bytes with another type (for example a PDF that must be shown in the viewer).
  function typedUrl(mime) {
    if (!blobRef.current) return null;
    const u = URL.createObjectURL(blobRef.current.slice(0, blobRef.current.size, mime));
    extraRef.current.push(u);
    return u;
  }

  async function ensure() {
    if (urlRef.current) return urlRef.current;
    setState('loading');
    try {
      const key = await getKey();
      if (!p.chunks) throw new Error('old file');
      setPct(0);
      const blob = await downloadDecrypted(key, m.fileId, `file:${m.from}>${m.to}`, p.chunks, type, setPct);
      blobRef.current = blob;
      const objectUrl = URL.createObjectURL(blob);
      urlRef.current = objectUrl;
      setUrl(objectUrl);
      setState('ready');
      return objectUrl;
    } catch {
      setState('error');
      return null;
    }
  }

  useEffect(() => {
    if (auto) ensure();
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      extraRef.current.forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { url, state, ensure, typedUrl, blob: () => blobRef.current, pct };
}

function previewKind(p, kind) {
  const mime = String(p.mime || '').toLowerCase();
  if (kind !== 'file') return kind;
  if (mime === 'application/pdf' || /\.pdf$/i.test(p.name)) return 'pdf';
  if ((mime.startsWith('text/') || /\.(txt|md|csv|json|log)$/i.test(p.name)) && p.size <= TEXT_PREVIEW_BYTES) return 'text';
  return 'file';
}

function FileBody({ m, getKey, onLoaded, myId, onFileTaken }) {
  const p = m.payload;
  const kind = kindOf(p.mime);
  // "Sent as a document": the original file, shown as a file card (no preview), exactly like WhatsApp's Document option.
  const asDoc = p.doc === true;
  const view = asDoc ? previewKind(p, 'file') : previewKind(p, kind);
  // Only photos load by themselves. Videos, audio and documents are decrypted when you tap them, and never saved by that.
  const auto = !m.fileGone && !asDoc && kind === 'image' && p.size <= AUTO_LOAD_BYTES;
  const { url, state, ensure, typedUrl, blob, pct } = useDecryptedBlob(m, getKey, kind === 'file' || asDoc ? 'application/octet-stream' : p.mime, auto);
  const [open, setOpen] = useState(null); // { kind, url, text } while the viewer is showing

  const hint = state === 'loading' ? `downloading ${pct}%` : state === 'error' ? 'failed, tap to retry' : 'tap to open';

  async function openIt() {
    const u = await ensure();
    if (!u) return;
    if (view === 'pdf') setOpen({ kind: 'pdf', url: typedUrl('application/pdf') });
    else if (view === 'text') setOpen({ kind: 'text', text: await blob().text() });
    else if (view === 'file') setOpen({ kind: 'none' });
    else setOpen({ kind: view, url: u });
  }

  const download = async () => {
    const u = await ensure();
    if (!u) return;
    saveAs(u, p.name);
    // You have it now. When you are the one who received it, the stored copy is removed to free space.
    if (m.to === myId && !m.fileGone) setTimeout(() => onFileTaken?.(m), 2500);
  };

  if (m.fileGone && !url) {
    return (
      <div className="file-row gone">
        <div className="file-card gone">
          <span className="file-icon">🗑</span>
          <span className="file-meta">
            <span className="file-name">{p.name}</span>
            <span className="muted small-text">File removed after it was downloaded</span>
          </span>
        </div>
      </div>
    );
  }

  const viewer = open && (
    <Viewer kind={open.kind} url={open.url} text={open.text} name={p.name} sizeLabel={fmtSize(p.size)} onClose={() => setOpen(null)} onDownload={download} />
  );

  // Photos: shown in the chat; tap to open big. Never downloads by itself.
  if (kind === 'image' && !asDoc && state === 'ready') {
    return (
      <div className="media-wrap">
        <img className="media tap" src={url} alt={p.name} onLoad={onLoaded} draggable="false" onClick={() => setOpen({ kind: 'image', url })} />
        <div className="media-foot">
          <span className="muted small-text">
            {p.name} · {fmtSize(p.size)}
          </span>
          <button className="link small-text" onClick={download}>
            ⬇ Download
          </button>
        </div>
        {viewer}
      </div>
    );
  }

  const icon = asDoc ? '📄' : view === 'pdf' ? '📕' : ICON[kind];
  return (
    <>
      <div className={`file-row ${asDoc ? 'doc' : ''}`}>
        <button className={`file-card ${asDoc ? 'doc' : ''}`} onClick={openIt} disabled={state === 'loading'}>
          <span className="file-icon">{icon}</span>
          <span className="file-meta">
            <span className="file-name">{p.name}</span>
            <span className="muted small-text">
              {fmtSize(p.size)} · {hint}
              {asDoc && ' · original quality'}
            </span>
          </span>
        </button>
        <button className="file-dl" onClick={download} aria-label={`Download ${p.name}`} title="Download">
          ⬇
        </button>
      </div>
      {viewer}
    </>
  );
}

let playingAudio = null; // only one voice message plays at a time

function VoiceBody({ m, getKey }) {
  const p = m.payload;
  const type = /^audio\/[\w.+-]+(;.*)?$/i.test(p.mime) ? p.mime : 'audio/webm';
  const { url, state, ensure } = useDecryptedBlob(m, getKey, type, true);
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0); // seconds

  const dur = Number.isFinite(p.dur) && p.dur > 0 ? p.dur : 0;
  const wave = Array.isArray(p.wave) && p.wave.length ? p.wave.slice(0, 64) : Array.from({ length: 40 }, () => 35);
  const progress = dur ? Math.min(1, pos / dur) : 0;

  async function toggle() {
    const a = audioRef.current;
    if (!a) {
      if (state === 'error') ensure();
      return;
    }
    if (a.paused) {
      if (playingAudio && playingAudio !== a) playingAudio.pause();
      playingAudio = a;
      a.play().catch(() => setPlaying(false));
    } else {
      a.pause();
    }
  }

  return (
    <div className={`voice ${playing ? 'playing' : ''}`}>
      <button
        className="voice-btn"
        onClick={toggle}
        disabled={state === 'loading'}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
      >
        {state === 'loading' ? '…' : state === 'error' ? '↻' : playing ? '❚❚' : '▶'}
      </button>
      <div className="voice-wave" aria-hidden="true">
        {wave.map((v, i) => (
          <i key={i} className={i / wave.length < progress ? 'done' : ''} style={{ height: `${Math.max(12, Math.min(100, v))}%` }} />
        ))}
      </div>
      <span className="voice-time small-text">{fmtDuration(playing || pos > 0 ? pos : dur)}</span>
      {url && (
        <audio
          ref={audioRef}
          src={url}
          preload="auto"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setPos(0);
          }}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
        />
      )}
    </div>
  );
}

// New files are sent in encrypted parts (`chunks`). Files from before V2 carried a single iv (`fiv`) and can no longer be fetched.
const hasFileData = (p) => (Number.isInteger(p.chunks) && p.chunks >= 1 && p.chunks <= 2000) || typeof p.fiv === 'string';

function validFile(p) {
  return (
    typeof p.name === 'string' &&
    typeof p.mime === 'string' &&
    hasFileData(p) &&
    Number.isFinite(p.size) &&
    p.size >= 0
  );
}

function validVoice(p) {
  return typeof p.mime === 'string' && hasFileData(p) && Number.isFinite(p.size) && p.size >= 0;
}

// A call entry in the chat: who called, when it started and ended, how long. Written by the person who rang.
function CallRow({ m, mine, canCall, onCallBack }) {
  const p = m.payload;
  const video = p.video === true;
  const word = video ? 'video' : 'voice';
  const t1 = Number(p.t1) || new Date(m.createdAt).getTime();
  const t0 = Number(p.t0) || 0;
  const o = p.o === 'missed' || p.o === 'declined' ? p.o : 'ended';
  let title;
  let detail;
  if (o === 'ended') {
    title = `${mine ? 'Outgoing' : 'Incoming'} ${word} call`;
    detail = t0 && t1 >= t0 ? `Started ${fmtTime(t0)} · Ended ${fmtTime(t1)} · ${fmtDuration((t1 - t0) / 1000)}` : `Ended ${fmtTime(t1)}`;
  } else if (o === 'missed') {
    title = mine ? `${word[0].toUpperCase()}${word.slice(1)} call · no answer` : `Missed ${word} call`;
    detail = `${mine ? 'Called' : 'Called you'} at ${fmtTime(m.createdAt)}`;
  } else {
    title = mine ? `${word[0].toUpperCase()}${word.slice(1)} call declined` : `You declined a ${word} call`;
    detail = `At ${fmtTime(m.createdAt)}`;
  }
  return (
    <div className={`call-row ${o === 'ended' ? '' : 'bad'} ${m.fresh ? 'pop-in' : ''}`}>
      <span className="call-row-ico" aria-hidden="true">
        {video ? '🎥' : '📞'}
      </span>
      <span className="call-row-text">
        <span className="call-row-title">{title}</span>
        <span className="muted small-text">{detail}</span>
      </span>
      {canCall && (
        <button className="btn small" onClick={() => onCallBack(video)}>
          Call back
        </button>
      )}
    </div>
  );
}

function statusOf(m) {
  if (m.status) return m.status; // 'sending' | 'failed' (set locally)
  if (m.seenAt) return 'seen';
  if (m.deliveredAt) return 'delivered';
  return 'sent';
}

// Groups reactions into { emoji, count, mine } chips.
function groupReactions(list, myId) {
  const map = new Map();
  for (const r of list || []) {
    const g = map.get(r.emoji) || { emoji: r.emoji, count: 0, mine: false };
    g.count += 1;
    if (r.by === myId) g.mine = true;
    map.set(r.emoji, g);
  }
  return [...map.values()];
}

export default function MessageBubble({
  m,
  mine,
  myId,
  peerName,
  quoted,
  getKey,
  onLoaded,
  onReply,
  onReact,
  onPin,
  onUnsend,
  onEdit,
  onFileTaken,
  quick,
  onQuickChange,
  onJump,
  canCall = false,
  onCallBack,
}) {
  const [menu, setMenu] = useState(null); // { kind: 'react' | 'more', anchor: HTMLElement }
  const [toolsOn, setToolsOn] = useState(false); // phones: tap a message to show its tools
  const closeMenu = () => setMenu(null);
  const press = useRef({ timer: null, x: 0, y: 0, fired: false });
  const bubbleRef = useRef(null);
  const openMenu = (kind) => (e) => {
    const anchor = e.currentTarget;
    setMenu((cur) => (cur?.kind === kind ? null : { kind, anchor }));
  };

  const p = m.payload;
  const replyId = typeof p?.replyTo === 'string' && OID_RE.test(p.replyTo) ? p.replyTo : null;
  const tmp = m.status === 'sending';

  let body;
  if (m.unsent) {
    body = <span className="unsent">🚫 {mine ? 'You unsent this message' : 'This message was unsent'}</span>;
  } else if (m.error) {
    body = <span className="muted">⚠ {m.error}</span>;
  } else if (p?.k === 'text' && typeof p.text === 'string') {
    body = (
      <p className="text">
        {splitLinks(p.text).map((part, i) =>
          part.href ? (
            <a key={i} className="msg-link" href={part.href} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()}>
              {part.text}
            </a>
          ) : (
            part.text
          )
        )}
      </p>
    );
  } else if (p?.k === 'voice' && m.fileId && validVoice(p)) {
    body = <VoiceBody m={m} getKey={getKey} />;
  } else if (p?.k === 'file' && m.fileId && validFile(p)) {
    body = <FileBody m={m} getKey={getKey} onLoaded={onLoaded} myId={myId} onFileTaken={onFileTaken} />;
  } else {
    body = <span className="muted">⚠ Unsupported message</span>;
  }

  if (p?.k === 'call' && !m.unsent && !m.error) return <CallRow m={m} mine={mine} canCall={canCall} onCallBack={onCallBack} />;

  const live = !m.unsent && !m.error && !tmp;
  const chips = live ? groupReactions(m.reactions, myId) : [];
  const myReaction = m.reactions?.find((r) => r.by === myId)?.emoji;
  const editable = canEditMessage(m, myId);
  const copyable = p?.k === 'text' && typeof p.text === 'string' && live;

  // Clicking a message starts a reply to it. Buttons, players and links inside it keep their own action,
  // and selecting text with the mouse is not mistaken for a click.
  function openQuick() {
    if (!live || !bubbleRef.current) return;
    press.current.fired = true;
    setToolsOn(false);
    setMenu({ kind: 'quick', anchor: bubbleRef.current });
  }
  const pressStart = (e) => {
    if (!live) return;
    const t = e.touches?.[0];
    press.current = { ...press.current, x: t?.clientX || 0, y: t?.clientY || 0, fired: false };
    clearTimeout(press.current.timer);
    press.current.timer = setTimeout(openQuick, 450);
  };
  const pressMove = (e) => {
    const t = e.touches?.[0];
    if (t && (Math.abs(t.clientX - press.current.x) > 10 || Math.abs(t.clientY - press.current.y) > 10)) clearTimeout(press.current.timer);
  };
  const pressEnd = () => clearTimeout(press.current.timer);
  useEffect(() => () => clearTimeout(press.current.timer), []);

  function onBubbleClick(e) {
    if (press.current.fired) {
      press.current.fired = false;
      return;
    }
    if (!live) return;
    if (window.getSelection?.()?.toString()) return;
    if (e.target.closest('button, a, audio, video, input, textarea, select')) return;
    // On a phone a tap shows the message's tools (react, reply, more); with a mouse, a click replies.
    if (window.matchMedia?.('(hover: none)').matches) setToolsOn((v) => !v);
    else onReply(m);
  }

  return (
    <div className={`row ${mine ? 'mine' : ''} ${menu ? 'open' : ''} ${toolsOn ? 'tools-on' : ''}`}>
      <div className="msg-col">
        <div
          className={`bubble ${mine ? 'mine' : ''} ${m.error ? 'broken' : ''} ${m.unsent ? 'gone' : ''} ${live ? 'replyable' : ''} ${m.fresh ? 'pop-in' : ''} ${m.justGone ? 'dissolve' : ''}`}
          ref={bubbleRef}
          onClick={onBubbleClick}
          onTouchStart={pressStart}
          onTouchMove={pressMove}
          onTouchEnd={pressEnd}
          onTouchCancel={pressEnd}
          onContextMenu={(e) => {
            if (!live || e.target.closest('a')) return;
            e.preventDefault();
            openQuick();
          }}
        >
          {m.pinned && !m.unsent && <div className="pin-tag">📌 Pinned</div>}

          {replyId && !m.unsent && (
            <button className="quote" onClick={() => quoted && onJump(replyId)} disabled={!quoted}>
              <span className="quote-who">{quoted ? (quoted.from === myId ? 'You' : peerName) : 'Original message'}</span>
              <span className="quote-text">{quoted ? previewOf(quoted) : 'Earlier message'}</span>
            </button>
          )}

          {body}

          <span className="meta">
            {m.editedAt && !m.unsent && <span className="edited">edited</span>}
            {m.expireAt && !m.unsent && <span className="vanish-tag" title="This message will disappear">⏳</span>}
            <span className="time">{fmtTime(m.createdAt)}</span>
            {mine && !m.unsent && <Ticks status={statusOf(m)} />}
          </span>
        </div>

        {chips.length > 0 && (
          <div className="reactions">
            {chips.map((c) => (
              <button
                key={c.emoji}
                className={`chip ${c.mine ? 'mine' : ''}`}
                onClick={() => onReact(m, c.emoji)}
                title={c.mine ? 'Tap to remove your reaction' : 'React with the same emoji'}
              >
                {c.emoji}
                {c.count > 1 && <span className="chip-n">{c.count}</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      {live && (
        <div className="msg-tools">
          <button className="tool" onClick={openMenu('react')} aria-label="React with emoji" title="React">
            ☺
          </button>
          <button className="tool" onClick={() => onReply(m)} aria-label="Reply" title="Reply">
            ↩
          </button>
          <button className="tool" onClick={openMenu('more')} aria-label="More actions" title="More">
            ⋯
          </button>
        </div>
      )}

      {menu?.kind === 'quick' && (
        <Popover anchor={menu.anchor} onClose={closeMenu} className="quick-pop">
          <EmojiPicker
            mine={myReaction}
            quick={quick}
            onCustomize={onQuickChange}
            onPick={(emoji) => {
              closeMenu();
              onReact(m, emoji);
            }}
          />
          <div className="menu quick-actions">
            <button className="menu-item" onClick={() => { closeMenu(); onReply(m); }}>↩ Reply</button>
            {editable && (
              <button className="menu-item" onClick={() => { closeMenu(); onEdit?.(m); }}>✎ Edit</button>
            )}
            {copyable && (
              <button className="menu-item" onClick={() => { closeMenu(); navigator.clipboard?.writeText(p.text).catch(() => {}); }}>⧉ Copy text</button>
            )}
            <button className="menu-item" onClick={() => { closeMenu(); onPin(m, !m.pinned); }}>📌 {m.pinned ? 'Unpin' : 'Pin'}</button>
            {mine && (
              <button className="menu-item danger" onClick={() => { closeMenu(); onUnsend(m); }}>🗑 Unsend</button>
            )}
          </div>
        </Popover>
      )}

      {menu?.kind === 'react' && (
        <Popover anchor={menu.anchor} onClose={closeMenu}>
          <EmojiPicker
            mine={myReaction}
            quick={quick}
            onCustomize={onQuickChange}
            onPick={(emoji) => {
              closeMenu();
              onReact(m, emoji);
            }}
          />
        </Popover>
      )}

      {menu?.kind === 'more' && (
        <Popover anchor={menu.anchor} onClose={closeMenu} className="menu">
          <button
            className="menu-item"
            onClick={() => {
              closeMenu();
              onReply(m);
            }}
          >
            ↩ Reply
          </button>
          <button
            className="menu-item"
            onClick={() => {
              closeMenu();
              onPin(m, !m.pinned);
            }}
          >
            📌 {m.pinned ? 'Unpin message' : 'Pin message'}
          </button>
          {editable && (
            <button className="menu-item" onClick={() => { closeMenu(); onEdit?.(m); }}>
              ✎ Edit
            </button>
          )}
          {copyable && (
            <button
              className="menu-item"
              onClick={() => {
                closeMenu();
                navigator.clipboard?.writeText(p.text).catch(() => {});
              }}
            >
              ⧉ Copy text
            </button>
          )}
          {mine && (
            <button
              className="menu-item danger"
              onClick={() => {
                closeMenu();
                onUnsend(m);
              }}
            >
              🗑 Unsend
            </button>
          )}
        </Popover>
      )}
    </div>
  );
}
