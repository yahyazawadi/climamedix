import { useEffect, useRef, useState } from 'preact/hooks';
import { useAuth } from '../../auth/hooks/useAuth';
import { useNetworkStrings } from '../networkI18n';
import { useNetworkMembership } from '../hooks/useNetworkData';
import { LinkButton, Notice, PageHeader } from './NetworkUi';
import { MembershipForm } from './MembershipForm';

const CATEGORY_KEYS = ['students', 'professionals', 'researchers'];

function formatDate(iso, lang) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-GB', { dateStyle: 'long' }).format(new Date(iso));
  } catch {
    return typeof iso === 'string' ? iso.slice(0, 10) : '';
  }
}

export function NetworkMembership({ lang, go }) {
  const s = useNetworkStrings(lang);
  const m = s.membership;
  const { user, userProfile } = useAuth();
  const membership = useNetworkMembership();
  const applyRef = useRef(null);
  const [justSubmitted, setJustSubmitted] = useState(false);

  // /network/membership?apply=1 (the "Join the Network" buttons) scrolls to the form.
  useEffect(() => {
    let wantsForm = false;
    try {
      wantsForm = new URLSearchParams(window.location.search).get('apply') === '1';
    } catch {
      wantsForm = false;
    }
    if (!wantsForm) return undefined;
    const t = setTimeout(() => {
      const el = applyRef.current;
      if (!el) return;
      if (window.__lenis) window.__lenis.scrollTo(el, { offset: -170 });
      else if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 250);
    return () => clearTimeout(t);
  }, []);

  const signIn = () => {
    try {
      sessionStorage.setItem('cm_auth_redirect', '/network/membership?apply=1');
    } catch {
      /* storage unavailable */
    }
    go('auth');
  };

  const renderApplyArea = () => {
    if (justSubmitted) {
      return (
        <Notice tone="success" title={m.successTitle}>
          <p>{m.successBody}</p>
        </Notice>
      );
    }
    if (membership.state === 'anonymous') {
      return (
        <div class="cmn-signin">
          <h3 class="cmn-h3">{m.signInTitle}</h3>
          <p class="cmn-body">{m.signInBody}</p>
          <button type="button" class="cmn-btn cmn-btn--primary" onClick={signIn}>{m.signIn}</button>
        </div>
      );
    }
    if (membership.state === 'loading') {
      return <p class="cmn-muted" role="status">{m.loading}</p>;
    }
    if (membership.state === 'error') {
      return (
        <Notice tone="error" title={m.loadError}>
          <button type="button" class="cmn-btn cmn-btn--secondary" onClick={membership.reload}>{m.retry}</button>
        </Notice>
      );
    }

    const { status, membership: record } = membership;
    const statusCopy = m.status[status];

    if (status === 'pending' || status === 'approved' || status === 'inactive') {
      return (
        <div class={`cmn-status cmn-status--${status}`}>
          <h3 class="cmn-h3">{statusCopy.title}</h3>
          <p class="cmn-body">{statusCopy.body}</p>
          {record?.submitted_at && (
            <p class="cmn-muted">{m.submittedOn}: {formatDate(record.submitted_at, lang)}</p>
          )}
          <div class="cmn-actions">
            {status === 'inactive' ? (
              <LinkButton variant="secondary" href="/network/contact" onClick={() => go('network-contact')}>{m.contactTeam}</LinkButton>
            ) : (
              <LinkButton variant="secondary" href="/network" onClick={() => go('network')}>{m.exploreNetwork}</LinkButton>
            )}
          </div>
        </div>
      );
    }

    // not_member, needs_info, rejected -> show the form (prefilled when resubmitting)
    return (
      <>
        {(status === 'needs_info' || status === 'rejected') && (
          <Notice tone={status === 'needs_info' ? 'warning' : 'info'} title={statusCopy.title}>
            <p>{statusCopy.body}</p>
            {status === 'needs_info' && record?.info_request_message && (
              <p class="cmn-notice__quote">
                <strong>{m.teamMessage}:</strong> {record.info_request_message}
              </p>
            )}
          </Notice>
        )}
        <MembershipForm
          lang={lang}
          accountEmail={user?.email || ''}
          initial={record || { full_name: userProfile?.full_name || '' }}
          resubmit={Boolean(record)}
          onSubmitted={(saved) => {
            membership.setMembership(saved);
            setJustSubmitted(true);
            const el = applyRef.current;
            if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
      </>
    );
  };

  return (
    <>
      <PageHeader title={m.title} intro={m.intro} />

      <section class="cmn-section cmn-section--tight" aria-labelledby="cmn-eligible">
        <div class="cmn-container">
          <h2 id="cmn-eligible" class="cmn-h2">{m.categoriesTitle}</h2>
          <ul class="cmn-eligible">
            {CATEGORY_KEYS.map((k, i) => (
              <li key={k} class="cmn-eligible__item">
                <span class="cmn-focuslist__num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                <h3 class="cmn-h3">{m.categories[k].title}</h3>
                <p class="cmn-muted">{m.categories[k].body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section class="cmn-section cmn-section--tint" id="apply" ref={applyRef} aria-labelledby="cmn-apply-title">
        <div class="cmn-container cmn-container--narrow">
          <h2 id="cmn-apply-title" class="cmn-h2">{m.formTitle}</h2>
          {renderApplyArea()}
        </div>
      </section>
    </>
  );
}
