import { useEffect, useRef } from 'preact/hooks';
import { useNetworkStrings } from '../networkI18n';
import { useNetworkMembership } from '../hooks/useNetworkData';
import { useAuth } from '../../auth/hooks/useAuth';

const PUBLIC_ITEMS = [
  ['network-membership', 'membership'],
  ['network', 'home'],
  ['network-about', 'about'],
  ['network-focus', 'focus'],
  ['network-contact', 'contact'],
];

const MEMBER_ITEMS = [
  ['network-opportunities', 'opportunities'],
  ['network-activities', 'activities'],
  ['network-community', 'community'],
];

const isActive = (view, target) =>
  view === target || (target === 'network-focus' && typeof view === 'string' && view.startsWith('network-focus'));

export function NetworkSubNav({ view, lang, go }) {
  const s = useNetworkStrings(lang);
  const { hasPermission } = useAuth();
  const membership = useNetworkMembership();
  const canSeeMembersArea = Boolean(membership?.isMember) || (typeof hasPermission === 'function' && hasPermission('manage:network'));
  const items = canSeeMembersArea
    ? [...PUBLIC_ITEMS.slice(0, 4), ...MEMBER_ITEMS, PUBLIC_ITEMS[4]]
    : PUBLIC_ITEMS;
  const listRef = useRef(null);

  // Keep the active item visible when the bar scrolls horizontally on phones.
  useEffect(() => {
    const el = listRef.current?.querySelector('[aria-current="page"]');
    if (el && typeof el.scrollIntoView === 'function') {
      try {
        el.scrollIntoView({ block: 'nearest', inline: 'center' });
      } catch {
        /* older browsers */
      }
    }
  }, [view]);

  const pathFor = (v) =>
    ({
      network: '/network',
      'network-about': '/network/about',
      'network-focus': '/network/focus-areas',
      'network-membership': '/network/membership',
      'network-opportunities': '/network/opportunities',
      'network-activities': '/network/activities',
      'network-community': '/network/community',
      'network-contact': '/network/contact',
    })[v];

  return (
    <nav class="cmn-subnav" aria-label={s.nav.label}>
      <div class="cmn-subnav__inner">
        <a
          href="/network"
          class="cmn-subnav__brand"
          onClick={(e) => {
            e.preventDefault();
            go('network');
          }}
        >
          <span class="cmn-subnav__brand-text">
            <strong>{s.nav.brand}</strong>
          </span>
        </a>
        <ul class="cmn-subnav__list" ref={listRef}>
          {items.map(([v, key]) => (
            <li key={v}>
              <a
                href={pathFor(v)}
                class={`cmn-subnav__link ${isActive(view, v) ? 'is-active' : ''}`}
                aria-current={isActive(view, v) ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  go(v);
                }}
              >
                {s.nav[key]}
              </a>
            </li>
          ))}
        </ul>
        <a
          href="/network/membership?apply=1"
          class="cmn-btn cmn-btn--primary cmn-subnav__cta"
          onClick={(e) => {
            e.preventDefault();
            go('network-membership', 'apply=1');
          }}
        >
          {s.nav.join}
        </a>
      </div>
    </nav>
  );
}
