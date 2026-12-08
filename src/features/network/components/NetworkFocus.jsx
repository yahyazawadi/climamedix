import { useState } from 'preact/hooks';
import { useNetworkStrings } from '../networkI18n';
import { useNetworkCms, useNetworkMembership } from '../hooks/useNetworkData';
import { FOCUS_ACTIONS } from '../networkContent';
import { FOCUS_AREA_SLUGS } from '../networkSchema';
import { Arrow, Notice, PageHeader } from './NetworkUi';
import { MemberGate } from './MemberGate';

export function NetworkFocusOverview({ lang, go }) {
  const s = useNetworkStrings(lang);
  const content = useNetworkCms();
  return (
    <>
      <PageHeader title={s.focus.overviewTitle} intro={s.focus.overviewIntro} />
      <section class="cmn-section">
        <div class="cmn-container">
          <ol class="cmn-focusgrid">
            {FOCUS_AREA_SLUGS.map((slug, i) => {
              const f = content(`focus:${slug}`, lang);
              return (
                <li key={slug} class={`cmn-focuscard ${i === 0 ? 'cmn-focuscard--wide' : ''}`}>
                  <span class="cmn-focuslist__num" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                  <h2 class="cmn-h3">{f.title}</h2>
                  <p class="cmn-muted">{f.summary}</p>
                  <a
                    href={`/network/focus-areas/${slug}`}
                    class="cmn-textlink cmn-focuscard__link"
                    onClick={(e) => {
                      e.preventDefault();
                      go(`network-focus:${slug}`);
                    }}
                  >
                    {s.focus.open} <Arrow lang={lang} />
                  </a>
                </li>
              );
            })}
          </ol>
        </div>
      </section>
    </>
  );
}

export function NetworkFocusDetail({ slug, lang, go }) {
  const s = useNetworkStrings(lang);
  const content = useNetworkCms();
  const membership = useNetworkMembership();
  const f = content(`focus:${slug}`, lang);
  const actions = FOCUS_ACTIONS[slug] || [];
  const [gateOpen, setGateOpen] = useState(false);
  const [notice, setNotice] = useState(null);
  const index = FOCUS_AREA_SLUGS.indexOf(slug);

  const runAction = (action) => {
    setNotice(null);
    if (action.kind === 'nav') {
      go(action.view, action.param);
      return;
    }
    // Members-only. The UI check is a convenience; the server refuses
    // these actions for anyone whose membership is not approved.
    if (membership.isMember) {
      setNotice(s.focus.memberSoon);
    } else {
      setGateOpen(true);
    }
  };

  return (
    <>
      <PageHeader eyebrow={String(index + 1).padStart(2, '0')} title={f.title} intro={f.intro}>
        <a
          href="/network/focus-areas"
          class="cmn-backlink"
          onClick={(e) => {
            e.preventDefault();
            go('network-focus');
          }}
        >
          <Arrow lang={lang === 'ar' ? 'en' : 'ar'} /> {s.focus.back}
        </a>
      </PageHeader>

      <section class="cmn-section">
        <div class="cmn-container cmn-split">
          <h2 class="cmn-h2">{s.focus.whatWeDo}</h2>
          <ul class="cmn-checklist">
            {f.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </div>
      </section>

      <section class="cmn-section cmn-section--tint" aria-labelledby="cmn-involved">
        <div class="cmn-container">
          <h2 id="cmn-involved" class="cmn-h2">{s.focus.getInvolved}</h2>
          <ul class="cmn-actionlist">
            {actions.map((action) => (
              <li key={action.id}>
                <button type="button" class="cmn-actionlist__btn" onClick={() => runAction(action)}>
                  <span>{s.focus.actions[action.id]}</span>
                  {action.kind === 'member' && <span class="cmn-tag">{s.focus.membersOnly}</span>}
                  <Arrow lang={lang} />
                </button>
              </li>
            ))}
          </ul>
          {notice && <Notice>{notice}</Notice>}
        </div>
      </section>

      <MemberGate
        open={gateOpen}
        lang={lang}
        pending={membership.status === 'pending'}
        onClose={() => setGateOpen(false)}
        onJoin={() => {
          setGateOpen(false);
          go('network-membership', 'apply=1');
        }}
      />
    </>
  );
}
