import { useEffect, useState, useCallback } from 'preact/hooks';
import '../../network.css';
import { networkApi } from '../../services/networkApi';
import { invalidateNetworkCms } from '../../hooks/useNetworkData';
import { NETWORK_DEFAULTS } from '../../networkContent';
import { CMS_SECTION_KEYS } from '../../networkSchema';
import { NETWORK_I18N, countryName } from '../../networkI18n';

const T = {
  ar: {
    title: 'إدارة شبكة المهنيين',
    tabs: { overview: 'نظرة عامة', applications: 'طلبات العضوية', members: 'الأعضاء', content: 'محتوى الموقع', messages: 'الرسائل' },
    statuses: { pending: 'قيد المراجعة', needs_info: 'بانتظار معلومات', approved: 'مقبول', rejected: 'مرفوض', inactive: 'غير نشط', not_member: 'غير عضو', all: 'الكل' },
    total: 'إجمالي الطلبات', unread: 'رسائل غير مقروءة', byCountry: 'الأعضاء حسب الدولة', byCategory: 'الأعضاء حسب الفئة',
    search: 'بحث بالاسم أو البريد أو المؤسسة', empty: 'لا توجد نتائج.', loading: 'جاري التحميل...', error: 'تعذّر تحميل البيانات.',
    retry: 'إعادة المحاولة', details: 'التفاصيل', hide: 'إخفاء',
    accept: 'قبول', reject: 'رفض', needsInfo: 'طلب معلومات إضافية', deactivate: 'إيقاف العضوية', reactivate: 'إعادة التفعيل',
    messageToApplicant: 'رسالة إلى المتقدّم (تُرسل بالبريد)', messageRequired: 'اكتب ما المعلومات المطلوبة.',
    notes: 'ملاحظات داخلية (لا يراها المتقدّم)', confirm: 'تأكيد', cancel: 'إلغاء',
    done: 'تم تحديث الطلب.', emailSkipped: 'تم الحفظ، لكن البريد لم يُرسل (مفتاح Resend غير مضبوط).', actionError: 'تعذّر تنفيذ الإجراء.',
    conflict: 'تغيّرت حالة الطلب. حدّث الصفحة.',
    fields: { email: 'البريد', country: 'الدولة', city: 'المدينة', category: 'الفئة', specialty: 'التخصص', institution: 'المؤسسة', position: 'المنصب', linkedin: 'LinkedIn', interests: 'الاهتمامات', why: 'سبب الانضمام', cv: 'السيرة الذاتية', consent: 'موافقة على الظهور في الدليل', submitted: 'تاريخ التقديم', reviewed: 'آخر مراجعة', infoRequest: 'المعلومات المطلوبة' },
    yes: 'نعم', no: 'لا', open: 'فتح',
    section: 'القسم', arabic: 'العربية', english: 'English', save: 'حفظ', saving: 'جاري الحفظ...', saved: 'تم الحفظ.', reset: 'استعادة النص الافتراضي',
    listHint: 'عنصر واحد في كل سطر.', saveError: 'تعذّر الحفظ.',
    sections: { home: 'الصفحة الرئيسية', about: 'عن الشبكة', contact: 'تواصل', 'focus:research': 'مجال: البحث', 'focus:education': 'مجال: التعليم', 'focus:sustainability': 'مجال: الاستدامة', 'focus:advocacy': 'مجال: المناصرة', 'focus:opportunities': 'مجال: الفرص' },
    msg: { unread: 'غير مقروءة', read: 'مقروءة', replied: 'تم الرد', markRead: 'تعليم كمقروءة', markReplied: 'تعليم كمردود عليها', reply: 'رد بالبريد' },
  },
  en: {
    title: 'Professionals Network Admin',
    tabs: { overview: 'Overview', applications: 'Applications', members: 'Members', content: 'Website Content', messages: 'Messages' },
    statuses: { pending: 'Pending', needs_info: 'Needs info', approved: 'Approved', rejected: 'Rejected', inactive: 'Inactive', not_member: 'Not a member', all: 'All' },
    total: 'Total applications', unread: 'Unread messages', byCountry: 'Members by country', byCategory: 'Members by category',
    search: 'Search name, email or institution', empty: 'Nothing here.', loading: 'Loading...', error: 'Could not load data.',
    retry: 'Try again', details: 'Details', hide: 'Hide',
    accept: 'Accept', reject: 'Reject', needsInfo: 'Request more info', deactivate: 'Deactivate', reactivate: 'Reactivate',
    messageToApplicant: 'Message to the applicant (sent by email)', messageRequired: 'Say what information is needed.',
    notes: 'Internal notes (not shown to the applicant)', confirm: 'Confirm', cancel: 'Cancel',
    done: 'Application updated.', emailSkipped: 'Saved, but no email was sent (Resend key not configured).', actionError: 'The action failed.',
    conflict: 'This application changed in the meantime. Refresh the list.',
    fields: { email: 'Email', country: 'Country', city: 'City', category: 'Category', specialty: 'Specialty', institution: 'Institution', position: 'Position', linkedin: 'LinkedIn', interests: 'Interests', why: 'Why join', cv: 'CV', consent: 'Directory consent', submitted: 'Submitted', reviewed: 'Last reviewed', infoRequest: 'Information requested' },
    yes: 'Yes', no: 'No', open: 'Open',
    section: 'Section', arabic: 'العربية', english: 'English', save: 'Save', saving: 'Saving...', saved: 'Saved.', reset: 'Restore default text',
    listHint: 'One item per line.', saveError: 'Could not save.',
    sections: { home: 'Home page', about: 'About the Network', contact: 'Contact', 'focus:research': 'Focus: Research', 'focus:education': 'Focus: Education', 'focus:sustainability': 'Focus: Sustainability', 'focus:advocacy': 'Focus: Advocacy', 'focus:opportunities': 'Focus: Opportunities' },
    msg: { unread: 'Unread', read: 'Read', replied: 'Replied', markRead: 'Mark read', markReplied: 'Mark replied', reply: 'Reply by email' },
  },
};

const TABS = ['overview', 'applications', 'members', 'content', 'messages'];

function fmtDate(iso, lang) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function useLoader(fn, deps) {
  const [state, setState] = useState({ loading: true, error: false, data: null });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: false }));
    const res = await fn();
    setState(res.ok ? { loading: false, error: false, data: res.data } : { loading: false, error: true, data: null });
  }, deps);
  useEffect(() => {
    load();
  }, [load]);
  return [state, load];
}

function LoadState({ state, t, onRetry }) {
  if (state.loading) return <p class="cmn-muted" role="status">{t.loading}</p>;
  if (state.error) {
    return (
      <div class="cmn-notice cmn-notice--error" role="alert">
        <p class="cmn-notice__title">{t.error}</p>
        <button type="button" class="cmn-btn cmn-btn--secondary" onClick={onRetry}>{t.retry}</button>
      </div>
    );
  }
  return null;
}

function safeHref(url) {
  const s = String(url ?? '').trim();
  if (!s) return '';
  try {
    const parsed = new URL(s);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return s;
  } catch {}
  return '';
}

/* ---------------- Overview ---------------- */
function Overview({ lang, t }) {
  const [state, reload] = useLoader(() => networkApi.admin.stats(), []);
  if (state.loading || state.error) return <LoadState state={state} t={t} onRetry={reload} />;
  const st = state.data?.stats || {};
  const byStatus = st.byStatus || {};
  const byCountry = st.byCountry || {};
  const byCategory = st.byCategory || {};
  const cat = NETWORK_I18N[lang].membership.categoryOptions;
  const countries = Object.entries(byCountry).sort((a, b) => b[1] - a[1]);
  return (
    <div class="cmn-admin__overview">
      <dl class="cmn-stats cmn-stats--admin">
        {['pending', 'needs_info', 'approved', 'rejected', 'inactive'].map((k) => (
          <div key={k} class={`cmn-stat cmn-stat--${k}`}>
            <dt class="cmn-stat__label">{t.statuses[k]}</dt>
            <dd class="cmn-stat__value">{byStatus[k] || 0}</dd>
          </div>
        ))}
        <div class="cmn-stat">
          <dt class="cmn-stat__label">{t.unread}</dt>
          <dd class="cmn-stat__value">{st.unreadMessages || 0}</dd>
        </div>
      </dl>
      <div class="cmn-admin__cols">
        <section>
          <h3 class="cmn-h3">{t.byCountry}</h3>
          {countries.length === 0 ? <p class="cmn-muted">{t.empty}</p> : (
            <table class="cmn-table">
              <tbody>
                {countries.map(([code, n]) => (
                  <tr key={code}><td>{countryName(code, lang) || code}</td><td class="cmn-num">{n}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        <section>
          <h3 class="cmn-h3">{t.byCategory}</h3>
          <table class="cmn-table">
            <tbody>
              {Object.keys(cat).map((k) => (
                <tr key={k}><td>{cat[k]}</td><td class="cmn-num">{byCategory[k] || 0}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

/* ---------------- Applications / Members ---------------- */
function ApplicationRow({ app, lang, t, onChanged }) {
  const strings = NETWORK_I18N[lang].membership;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(null); // action awaiting confirmation
  const [message, setMessage] = useState('');
  const [notes, setNotes] = useState(app.admin_notes || '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const actionsFor = {
    pending: ['accept', 'needs_info', 'reject'],
    needs_info: ['accept', 'reject'],
    rejected: ['accept'],
    approved: ['deactivate'],
    inactive: ['reactivate'],
  }[app.status] || [];
  const label = { accept: t.accept, reject: t.reject, needs_info: t.needsInfo, deactivate: t.deactivate, reactivate: t.reactivate };

  const run = async () => {
    if (pending === 'needs_info' && !message.trim()) {
      setFeedback({ tone: 'error', text: t.messageRequired });
      return;
    }
    setBusy(true);
    setFeedback(null);
    const res = await networkApi.admin.review(app.id, pending, message.trim(), notes);
    setBusy(false);
    if (res.ok) {
      setPending(null);
      setMessage('');
      setFeedback({ tone: 'success', text: res.data.email?.skipped ? t.emailSkipped : t.done });
      onChanged();
    } else {
      setFeedback({ tone: 'error', text: res.status === 409 ? t.conflict : t.actionError });
    }
  };

  const f = t.fields;
  return (
    <li class={`cmn-app ${open ? 'is-open' : ''}`}>
      <div class="cmn-app__head">
        <div class="cmn-app__who">
          <strong>{app.full_name}</strong>
          <span class="cmn-muted" dir="ltr">{app.email}</span>
        </div>
        <span class="cmn-muted">{countryName(app.country, lang) || app.country}</span>
        <span class="cmn-muted">{strings.categoryOptions[app.professional_category]}</span>
        <span class={`cmn-pill cmn-pill--${app.status}`}>{t.statuses[app.status]}</span>
        <button type="button" class="cmn-btn cmn-btn--ghost" aria-expanded={open ? 'true' : 'false'} onClick={() => setOpen(!open)}>
          {open ? t.hide : t.details}
        </button>
      </div>
      {open && (
        <div class="cmn-app__body">
          <dl class="cmn-deflist">
            <dt>{f.city}</dt><dd>{app.city}</dd>
            <dt>{f.specialty}</dt><dd>{app.healthcare_specialty}</dd>
            <dt>{f.institution}</dt><dd>{app.institution}</dd>
            <dt>{f.position}</dt><dd>{app.current_position}</dd>
            <dt>{f.interests}</dt><dd>{(app.areas_of_interest || []).map((k) => strings.interests[k] || k).join('، ')}</dd>
            <dt>{f.linkedin}</dt><dd>{safeHref(app.linkedin_url) ? <a href={safeHref(app.linkedin_url)} target="_blank" rel="noopener noreferrer" dir="ltr">{t.open}</a> : '—'}</dd>
            <dt>{f.cv}</dt><dd>{safeHref(app.cv_url) ? <a href={safeHref(app.cv_url)} target="_blank" rel="noopener noreferrer">{t.open}</a> : '—'}</dd>
            <dt>{f.consent}</dt><dd>{app.consent_public_profile ? t.yes : t.no}</dd>
            <dt>{f.submitted}</dt><dd>{fmtDate(app.submitted_at, lang)}</dd>
            {app.reviewed_at && (<><dt>{f.reviewed}</dt><dd>{fmtDate(app.reviewed_at, lang)}</dd></>)}
            {app.info_request_message && (<><dt>{f.infoRequest}</dt><dd>{app.info_request_message}</dd></>)}
          </dl>
          <div class="cmn-app__why">
            <h4 class="cmn-field__label">{f.why}</h4>
            <p class="cmn-body">{app.why_join}</p>
          </div>

          <div class="cmn-field">
            <label class="cmn-field__label" for={`notes-${app.id}`}>{t.notes}</label>
            <textarea id={`notes-${app.id}`} class="cmn-input cmn-textarea" rows={2} value={notes} onInput={(e) => setNotes(e.currentTarget.value)} />
          </div>

          {pending ? (
            <div class="cmn-app__confirm">
              {pending !== 'deactivate' && (
                <div class="cmn-field">
                  <label class="cmn-field__label" for={`msg-${app.id}`}>{t.messageToApplicant}{pending === 'needs_info' ? ' *' : ''}</label>
                  <textarea id={`msg-${app.id}`} class="cmn-input cmn-textarea" rows={3} value={message} onInput={(e) => setMessage(e.currentTarget.value)} />
                </div>
              )}
              <div class="cmn-actions">
                <button type="button" class={`cmn-btn ${pending === 'reject' || pending === 'deactivate' ? 'cmn-btn--danger' : 'cmn-btn--primary'}`} disabled={busy} onClick={run}>
                  {t.confirm}: {label[pending]}
                </button>
                <button type="button" class="cmn-btn cmn-btn--secondary" disabled={busy} onClick={() => setPending(null)}>{t.cancel}</button>
              </div>
            </div>
          ) : (
            <div class="cmn-actions">
              {actionsFor.map((a) => (
                <button
                  key={a}
                  type="button"
                  class={`cmn-btn ${a === 'accept' || a === 'reactivate' ? 'cmn-btn--primary' : a === 'reject' || a === 'deactivate' ? 'cmn-btn--danger-outline' : 'cmn-btn--secondary'}`}
                  onClick={() => {
                    setFeedback(null);
                    setPending(a);
                  }}
                >
                  {label[a]}
                </button>
              ))}
            </div>
          )}
          {feedback && <p class={`cmn-feedback cmn-feedback--${feedback.tone}`} role="status">{feedback.text}</p>}
        </div>
      )}
    </li>
  );
}

function Applications({ lang, t, statuses, defaultStatus }) {
  const [status, setStatus] = useState(defaultStatus);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(id);
  }, [query]);
  const [state, reload] = useLoader(() => networkApi.admin.applications(status, debounced), [status, debounced]);
  const list = state.data?.applications || [];

  return (
    <div>
      <div class="cmn-toolbar">
        <div class="cmn-segmented" role="group">
          {statuses.map((s) => (
            <button key={s} type="button" class={`cmn-segmented__btn ${status === s ? 'is-active' : ''}`} aria-pressed={status === s ? 'true' : 'false'} onClick={() => setStatus(s)}>
              {t.statuses[s]}
            </button>
          ))}
        </div>
        <input type="search" class="cmn-input cmn-toolbar__search" placeholder={t.search} aria-label={t.search} value={query} onInput={(e) => setQuery(e.currentTarget.value)} />
      </div>
      {state.loading || state.error ? (
        <LoadState state={state} t={t} onRetry={reload} />
      ) : list.length === 0 ? (
        <p class="cmn-empty">{t.empty}</p>
      ) : (
        <ul class="cmn-applist">
          {list.map((app) => (
            <ApplicationRow key={`${app.id}-${app.status}-${app.updated_at}`} app={app} lang={lang} t={t} onChanged={reload} />
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------------- Website content (CMS) ---------------- */
function CmsEditor({ lang, t }) {
  const [state, reload] = useLoader(() => networkApi.admin.cms(), []);
  const [key, setKey] = useState(CMS_SECTION_KEYS[0]);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const rows = Object.fromEntries((state.data?.sections || []).map((r) => [r.section_key, r]));

  // Build an editable draft: defaults overlaid with saved values.
  useEffect(() => {
    if (state.loading) return;
    const defaults = NETWORK_DEFAULTS[key];
    const row = rows[key];
    const build = (l) => {
      const base = defaults[l];
      const saved = (l === 'ar' ? row?.content_ar : row?.content_en) || {};
      return Object.fromEntries(Object.keys(base).map((k) => {
        const v = saved[k] !== undefined ? saved[k] : base[k];
        return [k, Array.isArray(base[k]) ? (Array.isArray(v) ? v : base[k]).join('\n') : String(v ?? '')];
      }));
    };
    setDraft({ ar: build('ar'), en: build('en') });
    setFeedback(null);
  }, [key, state.loading, state.data]);

  if (state.loading || state.error) return <LoadState state={state} t={t} onRetry={reload} />;
  if (!draft) return null;

  const defaults = NETWORK_DEFAULTS[key];
  const fields = Object.keys(defaults.en);

  const toPayload = (l) => Object.fromEntries(fields.map((k) => [
    k,
    Array.isArray(defaults[l][k]) ? draft[l][k].split('\n').map((x) => x.trim()).filter(Boolean) : draft[l][k],
  ]));

  const save = async () => {
    setSaving(true);
    setFeedback(null);
    const res = await networkApi.admin.saveCms({ section_key: key, content_ar: toPayload('ar'), content_en: toPayload('en') });
    setSaving(false);
    if (res.ok) {
      invalidateNetworkCms();
      setFeedback({ tone: 'success', text: t.saved });
      reload();
    } else {
      setFeedback({ tone: 'error', text: t.saveError });
    }
  };

  const restoreDefaults = () => {
    const build = (l) => Object.fromEntries(fields.map((k) => [k, Array.isArray(defaults[l][k]) ? defaults[l][k].join('\n') : defaults[l][k]]));
    setDraft({ ar: build('ar'), en: build('en') });
  };

  const isLong = (k, l) => Array.isArray(defaults[l][k]) || String(defaults[l][k]).length > 80;

  return (
    <div>
      <div class="cmn-toolbar">
        <label class="cmn-field__label" for="cms-section">{t.section}</label>
        <select id="cms-section" class="cmn-input cmn-toolbar__select" value={key} onChange={(e) => setKey(e.currentTarget.value)}>
          {CMS_SECTION_KEYS.map((k) => <option key={k} value={k}>{t.sections[k] || k}</option>)}
        </select>
        {rows[key]?.updated_at && <span class="cmn-muted">{fmtDate(rows[key].updated_at, lang)}</span>}
      </div>
      <div class="cmn-cms">
        {fields.map((k) => (
          <div key={k} class="cmn-cms__row">
            <p class="cmn-cms__key"><code>{k}</code>{Array.isArray(defaults.en[k]) && <span class="cmn-muted"> · {t.listHint}</span>}</p>
            {['ar', 'en'].map((l) => (
              <div key={l} class="cmn-field">
                <label class="cmn-field__label" for={`cms-${k}-${l}`}>{l === 'ar' ? t.arabic : t.english}</label>
                {isLong(k, l) ? (
                  <textarea id={`cms-${k}-${l}`} class="cmn-input cmn-textarea" dir={l === 'ar' ? 'rtl' : 'ltr'} rows={Array.isArray(defaults[l][k]) ? 4 : 3}
                    value={draft[l][k]} onInput={(e) => setDraft((d) => ({ ...d, [l]: { ...d[l], [k]: e.currentTarget.value } }))} />
                ) : (
                  <input id={`cms-${k}-${l}`} class="cmn-input" dir={l === 'ar' && !k.endsWith('Url') && k !== 'email' ? 'rtl' : 'ltr'}
                    value={draft[l][k]} onInput={(e) => setDraft((d) => ({ ...d, [l]: { ...d[l], [k]: e.currentTarget.value } }))} />
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      <div class="cmn-actions">
        <button type="button" class="cmn-btn cmn-btn--primary" disabled={saving} onClick={save}>{saving ? t.saving : t.save}</button>
        <button type="button" class="cmn-btn cmn-btn--secondary" disabled={saving} onClick={restoreDefaults}>{t.reset}</button>
      </div>
      {feedback && <p class={`cmn-feedback cmn-feedback--${feedback.tone}`} role="status">{feedback.text}</p>}
    </div>
  );
}

/* ---------------- Messages ---------------- */
function Messages({ lang, t }) {
  const [status, setStatus] = useState('unread');
  const [state, reload] = useLoader(() => networkApi.admin.messages(status), [status]);
  const [actionError, setActionError] = useState('');
  const list = state.data?.messages || [];

  const setMsgStatus = async (id, next) => {
    setActionError('');
    const res = await networkApi.admin.setMessageStatus(id, next);
    if (res.ok) {
      reload();
    } else {
      setActionError(t.loadError || (lang === 'ar' ? 'تعذر تحديث حالة الرسالة.' : 'Failed to update message status.'));
    }
  };

  return (
    <div>
      {actionError && (
        <p class="cmn-feedback cmn-feedback--error" role="alert">{actionError}</p>
      )}
      <div class="cmn-toolbar">
        <div class="cmn-segmented" role="group">
          {['unread', 'read', 'replied', 'all'].map((s) => (
            <button key={s} type="button" class={`cmn-segmented__btn ${status === s ? 'is-active' : ''}`} aria-pressed={status === s ? 'true' : 'false'} onClick={() => setStatus(s)}>
              {s === 'all' ? t.statuses.all : t.msg[s]}
            </button>
          ))}
        </div>
      </div>
      {state.loading || state.error ? (
        <LoadState state={state} t={t} onRetry={reload} />
      ) : list.length === 0 ? (
        <p class="cmn-empty">{t.empty}</p>
      ) : (
        <ul class="cmn-applist">
          {list.map((m) => (
            <li key={m.id} class="cmn-app is-open">
              <div class="cmn-app__head">
                <div class="cmn-app__who">
                  <strong>{m.subject}</strong>
                  <span class="cmn-muted">{m.full_name} · <span dir="ltr">{m.email}</span></span>
                </div>
                <span class="cmn-muted">{fmtDate(m.created_at, lang)}</span>
                <span class={`cmn-pill cmn-pill--msg-${m.status}`}>{t.msg[m.status]}</span>
              </div>
              <div class="cmn-app__body">
                <p class="cmn-body cmn-prewrap">{m.message}</p>
                <div class="cmn-actions">
                  <a class="cmn-btn cmn-btn--primary" href={`mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(`Re: ${m.subject}`)}`}>{t.msg.reply}</a>
                  {m.status === 'unread' && <button type="button" class="cmn-btn cmn-btn--secondary" onClick={() => setMsgStatus(m.id, 'read')}>{t.msg.markRead}</button>}
                  {m.status !== 'replied' && <button type="button" class="cmn-btn cmn-btn--secondary" onClick={() => setMsgStatus(m.id, 'replied')}>{t.msg.markReplied}</button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function NetworkAdminDashboard({ lang }) {
  const t = T[lang] || T.ar;
  const [tab, setTab] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('tab');
      return TABS.includes(q) ? q : 'overview';
    } catch {
      return 'overview';
    }
  });

  const selectTab = (next) => {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', next);
      window.history.replaceState(window.history.state, '', url.pathname + url.search);
    } catch {
      /* ignore */
    }
  };

  const onTabKey = (e) => {
    const i = TABS.indexOf(tab);
    const forward = lang === 'ar' ? 'ArrowLeft' : 'ArrowRight';
    const back = lang === 'ar' ? 'ArrowRight' : 'ArrowLeft';
    let next = null;
    if (e.key === forward) next = TABS[(i + 1) % TABS.length];
    if (e.key === back) next = TABS[(i - 1 + TABS.length) % TABS.length];
    if (next) {
      e.preventDefault();
      selectTab(next);
      document.getElementById(`cmn-tab-${next}`)?.focus();
    }
  };

  return (
    <div class="cmn-root cmn-admin" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
      <div class="cmn-container cmn-container--wide">
        <h1 class="cmn-pagehead__title">{t.title}</h1>
        <div class="cmn-tabs" role="tablist" aria-label={t.title} onKeyDown={onTabKey}>
          {TABS.map((k) => (
            <button
              key={k}
              id={`cmn-tab-${k}`}
              type="button"
              role="tab"
              aria-selected={tab === k ? 'true' : 'false'}
              aria-controls={`cmn-panel-${k}`}
              tabIndex={tab === k ? 0 : -1}
              class={`cmn-tabs__btn ${tab === k ? 'is-active' : ''}`}
              onClick={() => selectTab(k)}
            >
              {t.tabs[k]}
            </button>
          ))}
        </div>
        <div id={`cmn-panel-${tab}`} role="tabpanel" aria-labelledby={`cmn-tab-${tab}`} class="cmn-admin__panel">
          {tab === 'overview' && <Overview lang={lang} t={t} />}
          {tab === 'applications' && <Applications lang={lang} t={t} statuses={['pending', 'needs_info', 'rejected', 'all']} defaultStatus="pending" />}
          {tab === 'members' && <Applications lang={lang} t={t} statuses={['approved', 'inactive']} defaultStatus="approved" />}
          {tab === 'content' && <CmsEditor lang={lang} t={t} />}
          {tab === 'messages' && <Messages lang={lang} t={t} />}
        </div>
      </div>
    </div>
  );
}

