import { useEffect, useState } from 'react';
import { api } from '../api.js';

/** Admin: send a notice to everyone, and see how full the storage is. */
export default function AdminExtras() {
  const [current, setCurrent] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [storage, setStorage] = useState(null);

  useEffect(() => {
    let ok = true;
    api.adminNotice().then((r) => ok && setCurrent(r.notice)).catch(() => {});
    api.adminStorage().then((r) => ok && setStorage(r)).catch(() => {});
    return () => {
      ok = false;
    };
  }, []);

  async function send(e) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setMsg('');
    try {
      const { notice } = await api.sendNotice(text.trim());
      setCurrent(notice);
      setText('');
      setMsg('Sent. Everyone sees it as a pop-up when they open a chat.');
    } catch (err) {
      setMsg(err.message || 'Could not send');
    }
    setBusy(false);
  }

  async function clear() {
    setBusy(true);
    try {
      await api.clearNotice();
      setCurrent(null);
      setMsg('Notice removed.');
    } catch (err) {
      setMsg(err.message || 'Could not remove');
    }
    setBusy(false);
  }

  const pct = storage?.limitMB && storage.usedMB != null ? Math.min(100, Math.round((storage.usedMB / storage.limitMB) * 100)) : null;

  return (
    <>
      <article className="group-card">
        <div className="group-head">
          <h3 className="group-name">📢 Notice to everyone</h3>
        </div>
        {current && (
          <p className="notice-current">
            Showing now: <em>{current.text}</em>{' '}
            <button className="link small-text" onClick={clear} disabled={busy}>
              Remove
            </button>
          </p>
        )}
        <form onSubmit={send} className="notice-form">
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={600} rows={3} placeholder="Write the notice…" aria-label="Notice text" />
          <div className="notice-row">
            <span className="muted small-text">{text.length}/600 · replaces the current notice</span>
            <button className="btn small primary" type="submit" disabled={busy || !text.trim()}>
              Send to everyone
            </button>
          </div>
        </form>
        {msg && <p className="hint">{msg}</p>}
      </article>

      {storage && (
        <article className="group-card">
          <div className="group-head">
            <h3 className="group-name">💾 Storage</h3>
            <span className="status-chip private">{storage.driver === 'b2' ? 'Backblaze B2' : storage.driver === 'gridfs' ? 'In the database' : 'On the server disk'}</span>
          </div>
          <p className="hint">
            {storage.fileCount} file{storage.fileCount === 1 ? '' : 's'}, {storage.filesMB} MB
            {storage.usedMB != null && storage.limitMB ? ` · ${storage.driver === 'b2' ? 'bucket' : 'database'} ${storage.usedMB} of ${storage.limitMB} MB (${pct}%)` : ''}. Largest upload: {storage.maxFileMB} MB.
          </p>
          {pct != null && (
            <div className="meter" aria-label="Storage used">
              <div className={`meter-fill ${pct > 85 ? 'hot' : ''}`} style={{ width: `${pct}%` }} />
            </div>
          )}
          {storage.driver === 'disk' && <p className="hint">Files on Render's free disk are erased on every restart. Use the default database storage to keep them.</p>}
          <p className={`hint ${storage.relay ? '' : 'warn'}`}>
            {storage.relay ? '📞 Calls have a relay server (works on strict networks).' : '⚠ No relay server set for calls. Video calls can get stuck on "Connecting…". Add METERED_DOMAIN and METERED_API_KEY on Render.'}
          </p>
        </article>
      )}
    </>
  );
}
