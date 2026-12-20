import { useNetworkStrings } from '../networkI18n';
import { useNetworkCms } from '../hooks/useNetworkData';
import { LinkButton, PageHeader } from './NetworkUi';

export function NetworkAbout({ lang, go }) {
  const s = useNetworkStrings(lang);
  const content = useNetworkCms();
  const a = content('about', lang);

  return (
    <>
      <PageHeader title={a.title} intro={a.whoBody} />

      <section class="cmn-section">
        <div class="cmn-container cmn-about">
          <div class="cmn-about__pair">
            <article class="cmn-panel">
              <h2 class="cmn-h3 cmn-kicker">{a.visionTitle}</h2>
              <p class="cmn-lead">{a.vision}</p>
            </article>
            <article class="cmn-panel">
              <h2 class="cmn-h3 cmn-kicker">{a.missionTitle}</h2>
              <p class="cmn-lead">{a.mission}</p>
            </article>
          </div>

          <div class="cmn-split cmn-split--rule">
            <h2 class="cmn-h2">{a.whyTitle}</h2>
            <p class="cmn-body">{a.why}</p>
          </div>

          <div class="cmn-split cmn-split--rule">
            <h2 class="cmn-h2">{a.whoCanJoinTitle}</h2>
            <ul class="cmn-checklist">
              {(Array.isArray(a.whoCanJoin) ? a.whoCanJoin : []).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <aside class="cmn-relationship" aria-labelledby="cmn-rel">
            <h2 id="cmn-rel" class="cmn-h3">{a.relationshipTitle}</h2>
            <p>{a.relationship}</p>
          </aside>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', margin: '20px 0' }}>
            {[
              { step: '01', ar: 'التقديم أو التخرج من زمالة', en: 'Apply or Graduate', descAr: 'أرسل طلبك أو أتمم إحدى زمالات كلايما ميدكس', descEn: 'Submit your application or complete a fellowship' },
              { step: '02', ar: 'المراجعة والالتزام', en: 'Review & Commitment', descAr: 'تقييم الأهلية والمشاركة الفاعلة', descEn: 'Eligibility review and active commitment' },
              { step: '03', ar: 'عضوية ومشاريع', en: 'Active Collaboration', descAr: 'مشاريع بحثية وتثقيف صحي وفرص دولية', descEn: 'Research projects, health content & opportunities' },
            ].map((item) => (
              <div key={item.step} class="cmn-panel">
                <span class="cmn-focuslist__num" style={{ display: 'inline-block', marginBottom: '6px' }}>{item.step}</span>
                <h3 class="cmn-h3" style={{ marginBottom: '4px' }}>{lang === 'ar' ? item.ar : item.en}</h3>
                <p class="cmn-muted" style={{ margin: 0 }}>{lang === 'ar' ? item.descAr : item.descEn}</p>
              </div>
            ))}
          </div>

          <div class="cmn-actions cmn-actions--center">
            <LinkButton href="/network/membership?apply=1" onClick={() => go('network-membership', 'apply=1')}>
              {s.about.joinCta}
            </LinkButton>
            <LinkButton variant="secondary" href="/fellows" onClick={() => go('fellows')}>
              {lang === 'ar' ? 'الزملاء والخريجون' : 'Fellows & Alumni'}
            </LinkButton>
            <LinkButton variant="secondary" href="/about" onClick={() => go('about')}>
              {lang === 'ar' ? 'فريقنا' : 'Our Team'}
            </LinkButton>
          </div>
        </div>
      </section>
    </>
  );
}
