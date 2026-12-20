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
    fetchPublicStats().then((r) => alive && setStats(r ?? null)).catch(() => alive && setStats(null));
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
            <p class="cmn-muted" style={{ marginBottom: '14px' }}>
              {lang === 'ar'
                ? 'تعرّف على زملاء كلايما ميدكس وفرقنا البحثية والمجتمعية، أو قدّم طلب الانضمام.'
                : 'Explore ClimaMedix Fellows and our collaborative teams, or apply to join.'}
            </p>
          )}
          <div class="cmn-actions">
            <LinkButton href="/fellows" onClick={() => go('fellows')}>
              {lang === 'ar' ? 'استعراض الزملاء والخريجين' : 'Explore Fellows & Alumni'}
            </LinkButton>
            <LinkButton variant="secondary" href="/network/membership?apply=1" onClick={() => go('network-membership', 'apply=1')}>
              {s.nav.join}
            </LinkButton>
          </div>
        </div>
      </section>

      <section class="cmn-section cmn-section--tint" aria-labelledby="cmn-groups">
        <div class="cmn-container">
          <h2 id="cmn-groups" class="cmn-h2">{c.groupsTitle}</h2>
          <ul class="cmn-groups">
            {GROUPS.map((g) => {
              const target = g === 'research' ? 'research' : g === 'education' ? 'courses' : g === 'climate_health' ? 'news' : 'fellows';
              const href = target === 'research' ? '/research' : target === 'courses' ? '/courses' : target === 'news' ? '/news' : '/fellows';
              return (
                <li key={g} class="cmn-group">
                  <h3 class="cmn-h3">{c.groups[g].title}</h3>
                  <p class="cmn-muted">{c.groups[g].body}</p>
                  <a
                    href={href}
                    class="cmn-textlink"
                    style={{ marginTop: '8px', display: 'inline-flex' }}
                    onClick={(e) => {
                      e.preventDefault();
                      go(target);
                    }}
                  >
                    {lang === 'ar' ? 'انتقل للقسم' : 'Open section'}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section class="cmn-section" aria-labelledby="cmn-nabd">
        <div class="cmn-container cmn-split">
          <h2 id="cmn-nabd" class="cmn-h2">
            {lang === 'ar' ? 'نبض أخضر والمحتوى العلمي' : 'Nabd Akhdar & Public Education'}
          </h2>
          <div>
            <p class="cmn-body">
              {lang === 'ar'
                ? 'يعمل أعضاء المجتمع على ترجمة الأبحاث والأدلة العلمية إلى مقالات ومواد تثقيفية مبسطة للجمهور.'
                : 'Community members translate scientific evidence into accessible public health education and articles.'}
            </p>
            <div class="cmn-actions">
              <LinkButton variant="secondary" href="/news" onClick={() => go('news')}>
                {lang === 'ar' ? 'تصفح المقالات والأخبار' : 'Browse Articles & News'}
              </LinkButton>
              <LinkButton variant="secondary" href="/research" onClick={() => go('research')}>
                {lang === 'ar' ? 'استكشف الأبحاث' : 'Explore Research Hub'}
              </LinkButton>
            </div>
          </div>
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
