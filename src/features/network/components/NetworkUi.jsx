// Small building blocks shared by the Network pages.
import { useNetworkStrings } from '../networkI18n';
import { PageBanner } from '../../shared/components/PageBanner';

export function PageHeader({ eyebrow, title, intro, children }) {
  return (
    <PageBanner
      className="cmn-pagehead"
      maxWidth="1200px"
      style={{ padding: '56px 20px 52px' }}
    >
      <div class="cmn-container" style={{ width: '100%' }}>
        {eyebrow && <p class="cmn-eyebrow">{eyebrow}</p>}
        <h1 class="cmn-pagehead__title">{title}</h1>
        {intro && <p class="cmn-pagehead__intro">{intro}</p>}
        {children}
      </div>
    </PageBanner>
  );
}

function safeLinkHref(rawHref) {
  if (!rawHref) return undefined;
  const s = String(rawHref).trim();
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  if (s.startsWith('#')) return s;
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:' || u.protocol === 'mailto:') return s;
  } catch {}
  return undefined;
}

export function LinkButton({ variant = 'primary', href, onClick, children, ...rest }) {
  const safeHref = safeLinkHref(href);
  return (
    <a
      href={safeHref}
      class={`cmn-btn cmn-btn--${variant}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
        e.preventDefault();
        if (typeof onClick === 'function') onClick(e);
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
