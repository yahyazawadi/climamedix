import { lazy, Suspense } from 'preact/compat';
import '../network.css';
import { NetworkSubNav } from './NetworkSubNav';
import { NetworkHome } from './NetworkHome';
import { NetworkAbout } from './NetworkAbout';
import { NetworkFocusOverview, NetworkFocusDetail } from './NetworkFocus';
import { NetworkMembership } from './NetworkMembership';
import { NetworkContact } from './NetworkContact';
import { NetworkCommunity } from './NetworkCommunity';
import { useNetworkStrings } from '../networkI18n';
import { useNetworkMembership } from '../hooks/useNetworkData';
import { useAuth } from '../../auth/hooks/useAuth';

// Existing ClimaMedix pages shown inside the Network section until their
// Network-specific upgrades land in Phase 2.
const OpportunitiesPage = lazy(() =>
  import('../../opportunities/components/OpportunitiesPage').then((m) => ({ default: m.OpportunitiesPage })));
const EventsPage = lazy(() => import('../../events/EventsPage').then((m) => ({ default: m.EventsPage })));

const Spinner = () => (
  <div class="cmn-loading" role="status" aria-live="polite">
    <span class="cmn-spinner" />
  </div>
);

function MembersOnlyPanel({ lang, go, pending }) {
  const s = useNetworkStrings(lang);
  return (
    <section class="cmn-section">
      <div class="cmn-container" style={{ maxWidth: '640px', textAlign: 'center', padding: '48px 20px' }}>
        <span class="cmn-modal__badge">{s.focus.membersOnly}</span>
        <h2 class="cmn-h2" style={{ marginTop: '12px' }}>{s.gate.title}</h2>
        <p class="cmn-body" style={{ marginTop: '12px' }}>{pending ? s.gate.pendingBody : s.gate.body}</p>
        <div class="cmn-actions" style={{ justifyContent: 'center', marginTop: '24px' }}>
          {!pending && (
            <button
              type="button"
              class="cmn-btn cmn-btn--primary"
              onClick={() => go('network-membership', 'apply=1')}
            >
              {s.home.join}
            </button>
          )}
          <button
            type="button"
            class="cmn-btn cmn-btn--secondary"
            onClick={() => go('network-about')}
          >
            {s.home.discover}
          </button>
        </div>
      </div>
    </section>
  );
}

/**
 * Renders every /network/* view. `navigate` is the app router's
 * navigate(view, sectionId, extraParam).
 */
export function NetworkSection({ view, lang, navigate }) {
  const s = useNetworkStrings(lang);
  const { hasPermission } = useAuth();
  const membership = useNetworkMembership();
  const canAccessMembersArea =
    Boolean(membership?.isMember) ||
    (typeof hasPermission === 'function' && hasPermission('manage:network'));
  const isPending = membership?.status === 'pending' || membership?.status === 'needs_info';
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const go = (v, param) => (param ? navigate(v, null, param) : navigate(v));

  let page;
  let embedded = false;
  if (view === 'network') page = <NetworkHome lang={lang} go={go} />;
  else if (view === 'network-about') page = <NetworkAbout lang={lang} go={go} />;
  else if (view === 'network-focus') page = <NetworkFocusOverview lang={lang} go={go} />;
  else if (typeof view === 'string' && view.startsWith('network-focus:')) {
    page = <NetworkFocusDetail key={view} slug={view.slice('network-focus:'.length)} lang={lang} go={go} />;
  } else if (view === 'network-membership') page = <NetworkMembership lang={lang} go={go} />;
  else if (view === 'network-contact') page = <NetworkContact lang={lang} go={go} />;
  else if (view === 'network-community') {
    page = canAccessMembersArea
      ? <NetworkCommunity lang={lang} go={go} />
      : <MembersOnlyPanel lang={lang} go={go} pending={isPending} />;
  } else if (view === 'network-opportunities') {
    if (canAccessMembersArea) {
      embedded = true;
      page = <OpportunitiesPage lang={lang} onNavigate={(v) => navigate(v)} />;
    } else {
      page = <MembersOnlyPanel lang={lang} go={go} pending={isPending} />;
    }
  } else if (view === 'network-activities') {
    if (canAccessMembersArea) {
      embedded = true;
      page = <EventsPage lang={lang} onNavigate={(v) => navigate(v)} />;
    } else {
      page = <MembersOnlyPanel lang={lang} go={go} pending={isPending} />;
    }
  } else page = <NetworkHome lang={lang} go={go} />;

  return (
    <div class={`cmn-root ${embedded ? 'cmn-root--embedded' : ''}`} dir={dir} lang={lang}>
      <NetworkSubNav view={view} lang={lang} go={go} />
      {embedded ? (
        <Suspense fallback={<Spinner />}>{page}</Suspense>
      ) : (
        <main class="cmn-main" id="network-main" aria-label={s.nav.brand}>
          {page}
        </main>
      )}
    </div>
  );
}
