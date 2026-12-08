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
              {a.whoCanJoin.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <aside class="cmn-relationship" aria-labelledby="cmn-rel">
            <h2 id="cmn-rel" class="cmn-h3">{a.relationshipTitle}</h2>
            <p>{a.relationship}</p>
          </aside>

          <div class="cmn-actions cmn-actions--center">
            <LinkButton href="/network/membership?apply=1" onClick={() => go('network-membership', 'apply=1')}>
              {s.about.joinCta}
            </LinkButton>
            <LinkButton variant="secondary" href="/network/focus-areas" onClick={() => go('network-focus')}>
              {s.about.focusCta}
            </LinkButton>
          </div>
        </div>
      </section>
    </>
  );
}
