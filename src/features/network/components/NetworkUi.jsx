// Small building blocks shared by the Network pages.
import { useNetworkStrings } from '../networkI18n';

export function PageHeader({ eyebrow, title, intro, children }) {
  return (
    <header class="cmn-pagehead">
      <div class="cmn-container">
        {eyebrow && <p class="cmn-eyebrow">{eyebrow}</p>}
        <h1 class="cmn-pagehead__title">{title}</h1>
        {intro && <p class="cmn-pagehead__intro">{intro}</p>}
        {children}
      </div>
    </header>
  );
}

export function LinkButton({ variant = 'primary', href, onClick, children, ...rest }) {
  return (
    <a
      href={href}
      class={`cmn-btn cmn-btn--${variant}`}
      onClick={(e) => {
        e.preventDefault();
        onClick();
      }}
      {...rest}
    >
      {children}
    </a>
  );
}

export function Arrow({ lang }) {
  // Points "forward" in the reading direction.
  return (
    <svg class="cmn-arrow" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"
      style={{ transform: lang === 'ar' ? 'scaleX(-1)' : 'none' }}>
      <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
  );
}

export function FieldError({ id, code, lang }) {
  const s = useNetworkStrings(lang);
  if (!code) return null;
  return (
    <p id={id} class="cmn-field__error" role="alert">
      {s.errors[code] || s.errors.invalid}
    </p>
  );
}

export function Notice({ tone = 'info', title, children }) {
  return (
    <div class={`cmn-notice cmn-notice--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {title && <p class="cmn-notice__title">{title}</p>}
      {children && <div class="cmn-notice__body">{children}</div>}
    </div>
  );
}
