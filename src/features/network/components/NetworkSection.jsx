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

/**
 * Renders every /network/* view. `navigate` is the app router's
 * navigate(view, sectionId, extraParam).
 */
export function NetworkSection({ view, lang, navigate }) {
  const s = useNetworkStrings(lang);
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const go = (v, param) => (param ? navigate(v, null, param) : navigate(v));

  let page;
  let embedded = false;
  if (view === 'network') page = <NetworkHome lang={lang} go={go} />;
  else if (view === 'network-about') page = <NetworkAbout lang={lang} go={go} />;
  else if (view === 'network-focus') page = <NetworkFocusOverview lang={lang} go={go} />;
  else if (view.startsWith('network-focus:')) {
    page = <NetworkFocusDetail key={view} slug={view.slice('network-focus:'.length)} lang={lang} go={go} />;
  } else if (view === 'network-membership') page = <NetworkMembership lang={lang} go={go} />;
  else if (view === 'network-contact') page = <NetworkContact lang={lang} go={go} />;
  else if (view === 'network-community') page = <NetworkCommunity lang={lang} go={go} />;
  else if (view === 'network-opportunities') {
    embedded = true;
    page = <OpportunitiesPage lang={lang} onNavigate={(v) => navigate(v)} />;
  } else if (view === 'network-activities') {
    embedded = true;
    page = <EventsPage lang={lang} onNavigate={(v) => navigate(v)} />;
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
