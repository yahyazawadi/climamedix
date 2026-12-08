import { useState } from 'preact/hooks';
import '../network.css';
import { useNetworkStrings } from '../networkI18n';
import { useNetworkMembership } from '../hooks/useNetworkData';
import { MemberGate } from './MemberGate';
import { Notice } from './NetworkUi';

const ACTIONS = ['submit_project', 'join_group', 'propose_collab', 'submit_paper'];

/**
 * Members-only research actions shown on the Research Hub.
 * Non-members get the "Be Part of the Research Community" gate.
 * The UI check is a convenience; the research endpoints (Phase 2)
 * refuse anyone whose Network membership is not approved.
 */
export function ResearchMembersBar({ lang, onNavigate }) {
  const s = useNetworkStrings(lang);
  const r = s.research;
  const membership = useNetworkMembership();
  const [gateOpen, setGateOpen] = useState(false);
  const [notice, setNotice] = useState('');

  const onAction = () => {
    setNotice('');
    if (membership.isMember) setNotice(s.focus.memberSoon);
    else setGateOpen(true);
  };

  return (
    <section class="cmn-root cmn-membersbar" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang} aria-labelledby="cmn-rbar-title">
      <div class="cmn-membersbar__inner">
        <div class="cmn-membersbar__text">
          <span class="cmn-tag">{s.focus.membersOnly}</span>
          <h2 id="cmn-rbar-title" class="cmn-h3">{r.barTitle}</h2>
          <p class="cmn-muted">{r.barBody}</p>
        </div>
        <ul class="cmn-membersbar__actions">
          {ACTIONS.map((a) => (
            <li key={a}>
              <button type="button" class="cmn-btn cmn-btn--secondary" onClick={onAction}>
                {r.actions[a]}
              </button>
            </li>
          ))}
        </ul>
        {notice && <Notice>{notice}</Notice>}
      </div>
      <MemberGate
        open={gateOpen}
        lang={lang}
        pending={membership.status === 'pending'}
        title={r.gateTitle}
        body={r.gateBody}
        onClose={() => setGateOpen(false)}
        onJoin={() => {
          setGateOpen(false);
          onNavigate?.('network-membership');
        }}
      />
    </section>
  );
}
