import { createPortal } from 'react-dom';

/** The admin's notice to everyone: a neon block that shows when you open a chat, until you press OK. */
export default function NoticePopup({ notice, onClose }) {
  return createPortal(
    <div className="modal-back notice-back">
      <div className="notice-block" role="alertdialog" aria-modal="true" aria-label="Notice from the admin">
        <div className="notice-tag">📢 Notice</div>
        <p className="notice-text">{notice.text}</p>
        <button className="btn primary" onClick={onClose} autoFocus>
          OK
        </button>
      </div>
    </div>,
    document.body
  );
}
