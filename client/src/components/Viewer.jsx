import { useEffect } from 'react';
import { createPortal } from 'react-dom';

/**
 * Full-screen viewer for a photo, video, audio file, PDF or text file. Opening something never downloads it:
 * the download button is the only thing that does.
 */
export default function Viewer({ kind, url, text, name, sizeLabel, onClose, onDownload }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  let content;
  if (kind === 'image') content = <img className="viewer-media" src={url} alt={name} draggable="false" />;
  else if (kind === 'video') content = <video className="viewer-media" src={url} controls autoPlay playsInline controlsList="nodownload" />;
  else if (kind === 'audio') content = <audio className="viewer-audio" src={url} controls autoPlay controlsList="nodownload" />;
  else if (kind === 'pdf') content = <iframe className="viewer-frame" src={url} title={name} />;
  else if (kind === 'text') content = <pre className="viewer-text">{text}</pre>;
  else
    content = (
      <div className="viewer-nopreview">
        <div className="viewer-big">📄</div>
        <p>No preview for this kind of file.</p>
        <p className="muted small-text">Use Download to save it.</p>
      </div>
    );

  return createPortal(
    <div className="viewer" role="dialog" aria-modal="true" aria-label={name} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="viewer-bar">
        <button className="viewer-btn" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <div className="viewer-title">
          <span className="viewer-name">{name}</span>
          {sizeLabel && <span className="muted small-text">{sizeLabel}</span>}
        </div>
        <button className="viewer-btn dl" onClick={onDownload} aria-label="Download">
          ⬇ <span>Download</span>
        </button>
      </div>
      <div className="viewer-body" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {content}
      </div>
    </div>,
    document.body
  );
}
