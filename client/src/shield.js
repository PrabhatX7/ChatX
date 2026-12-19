// Privacy shield. A web page can NOT truly stop screenshots or screen recording (only a native app can). This makes
// them much harder and less useful: the chat is blurred whenever the window is not in front, PrintScreen blanks the
// page for a moment, printing shows nothing, and photos / text cannot be selected, dragged or saved from the menu.
let on = false;

export function startShield() {
  if (on || typeof document === 'undefined') return;
  on = true;
  const note = document.createElement('div');
  note.className = 'shield-note';
  note.textContent = '🔒 ChatX is hidden while it is not in front';
  document.body.appendChild(note);

  const hide = () => document.body.classList.add('shielded');
  const show = () => {
    if (document.visibilityState === 'visible' && document.hasFocus()) document.body.classList.remove('shielded');
  };
  window.addEventListener('blur', hide);
  window.addEventListener('focus', show);
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? hide() : show()));
  window.addEventListener('pagehide', hide);

  const flash = () => {
    hide();
    setTimeout(show, 1500);
  };
  document.addEventListener('keyup', (e) => {
    if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
      flash();
      try {
        navigator.clipboard?.writeText('');
      } catch {
        /* the clipboard is not always writable */
      }
    }
  });
  document.addEventListener('keydown', (e) => {
    const k = (e.key || '').toLowerCase();
    // Windows snipping (Win+Shift+S), Mac screenshots (Cmd+Shift+3/4/5), print and save shortcuts
    if ((e.metaKey && e.shiftKey && ['3', '4', '5', 's'].includes(k)) || ((e.ctrlKey || e.metaKey) && ['p', 's'].includes(k))) {
      e.preventDefault();
      flash();
    }
  });
  window.addEventListener('beforeprint', hide);
  window.addEventListener('afterprint', show);

  // No "save image as", no dragging a photo out, no text selection in messages (the composer still works).
  document.addEventListener('contextmenu', (e) => {
    const t = e.target;
    if (t?.closest?.('textarea, input, a')) return;
    e.preventDefault();
  });
  document.addEventListener('dragstart', (e) => e.target?.closest?.('img, video') && e.preventDefault());
  document.addEventListener('copy', (e) => {
    const t = document.activeElement;
    if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')) return;
    // Copying from messages is done with the "Copy text" action, not by selection.
    if (window.getSelection()?.toString()) return;
    e.preventDefault();
  });
  if (!document.hasFocus()) hide();
}
