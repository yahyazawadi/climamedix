import { useEffect, useState } from 'preact/hooks';
import { useNetworkStrings } from '../networkI18n';
import { fetchPublicStats } from '../services/networkApi';
import { LinkButton, PageHeader } from './NetworkUi';

const GROUPS = ['research', 'climate_health', 'sustainable_healthcare', 'education'];

export function NetworkCommunity({ lang, go }) {
  const s = useNetworkStrings(lang);
  const c = s.community;
  const [stats, setStats] = useState(undefined);

  useEffect(() => {
    let alive = true;
    fetchPublicStats().then((r) => alive && setStats(r)).catch(() => alive && setStats(null));
    return () => {
      alive = false;
    };
  }, []);

  const nf = new Intl.NumberFormat(lang === 'ar' ? 'ar' : 'en');
  const showStats = stats && Number(stats.members) > 0;

  return (
    <>
      <PageHeader title={c.title} intro={c.intro} />

      <section class="cmn-section cmn-section--tight" aria-label={c.title}>
        <div class="cmn-container">
          {stats === undefined ? (
            <div class="cmn-stats" aria-hidden="true"><div class="cmn-skeleton" /><div class="cmn-skeleton" /><div class="cmn-skeleton" /></div>
          ) : showStats ? (
            <dl class="cmn-stats">
              {['members', 'countries', 'specialties'].map((k) => (
                <div key={k} class="cmn-stat">
                  <dt class="cmn-stat__label">{c.stats[k]}</dt>
                  <dd class="cmn-stat__value">{nf.format(Number(stats[k]) || 0)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p class="cmn-empty">{c.statsUnavailable}</p>
          )}
          <div class="cmn-actions">
            <button type="button" class="cmn-btn cmn-btn--secondary" disabled aria-describedby="cmn-soon-members">
              {c.meetMembers}
            </button>
            <span id="cmn-soon-members" class="cmn-tag">{c.soon}</span>
          </div>
        </div>
      </section>

      <section class="cmn-section cmn-section--tint" aria-labelledby="cmn-groups">
        <div class="cmn-container">
          <h2 id="cmn-groups" class="cmn-h2">{c.groupsTitle}</h2>
          <ul class="cmn-groups">
            {GROUPS.map((g) => (
              <li key={g} class="cmn-group">
                <h3 class="cmn-h3">{c.groups[g].title}</h3>
                <p class="cmn-muted">{c.groups[g].body}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section class="cmn-section" aria-labelledby="cmn-reps">
        <div class="cmn-container cmn-split">
          <h2 id="cmn-reps" class="cmn-h2">{c.representativesTitle}</h2>
          <div>
            <p class="cmn-body">{c.representativesBody}</p>
            <div class="cmn-actions">
              <LinkButton variant="secondary" href="/network/contact?topic=representative" onClick={() => go('network-contact', 'topic=representative')}>
                {c.becomeRep}
              </LinkButton>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
