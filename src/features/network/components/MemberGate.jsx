import { useEffect, useRef } from 'preact/hooks';
import { useNetworkStrings } from '../networkI18n';

/**
 * "Be Part of the Community" dialog shown when a non-member tries a
 * members-only action. This only explains and redirects: the actions
 * themselves are refused server-side for non-members.
 */
export function MemberGate({ open, lang, pending, onClose, onJoin, title, body }) {
  const s = useNetworkStrings(lang);
  const dialogRef = useRef(null);
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll('button, a[href]');
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div class="cmn-modal" onClick={onClose}>
      <div
        class="cmn-modal__sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cmn-gate-title"
        ref={dialogRef}
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        <span class="cmn-modal__badge">{s.focus.membersOnly}</span>
        <h2 id="cmn-gate-title" class="cmn-h2">{title || s.gate.title}</h2>
        <p class="cmn-body">{pending ? s.gate.pendingBody : (body || s.gate.body)}</p>
        <div class="cmn-actions">
          {!pending && (
            <button type="button" class="cmn-btn cmn-btn--primary" onClick={onJoin}>
              {s.gate.join}
            </button>
          )}
          <button type="button" class="cmn-btn cmn-btn--secondary" onClick={onClose} ref={closeRef}>
            {s.gate.close}
          </button>
        </div>
      </div>
    </div>
  );
}
