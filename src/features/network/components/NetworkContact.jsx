import { useState } from 'preact/hooks';
import { useAuth } from '../../auth/hooks/useAuth';
import { useNetworkStrings } from '../networkI18n';
import { useNetworkCms } from '../hooks/useNetworkData';
import { networkApi } from '../services/networkApi';
import { validateContact } from '../networkSchema';
import { FieldError, Notice, PageHeader } from './NetworkUi';

function initialSubject(s) {
  try {
    const topic = new URLSearchParams(window.location.search).get('topic');
    return (topic && s.contact.topics[topic]) || '';
  } catch {
    return '';
  }
}

export function NetworkContact({ lang }) {
  const s = useNetworkStrings(lang);
  const c = s.contact;
  const content = useNetworkCms();
  const info = content('contact', lang);
  const { user, userProfile } = useAuth();

  const [values, setValues] = useState(() => ({
    full_name: userProfile?.full_name || '',
    email: user?.email || '',
    subject: initialSubject(s),
    message: '',
    website: '', // honeypot
  }));
  const [errors, setErrors] = useState({});
  const [state, setState] = useState('idle'); // idle | sending | sent
  const [error, setError] = useState('');

  const set = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (state === 'sending') return;
    setError('');
    const { errors: errs } = validateContact(values);
    if (Object.keys(errs).length) {
      setErrors(errs);
      const first = ['full_name', 'email', 'subject', 'message'].find((k) => errs[k]);
      document.getElementById(`cmn-c-${first}`)?.focus();
      return;
    }
    setState('sending');
    const res = await networkApi.sendContact(values);
    if (res.ok) {
      setState('sent');
      return;
    }
    setState('idle');
    if (res.status === 422 && res.data.fields) setErrors(res.data.fields);
    else setError(res.status === 429 ? c.rateLimited : c.error);
  };

  const field = (name, { type = 'text', textarea = false, autoComplete, maxLength = 200 } = {}) => (
    <div class={`cmn-field ${errors[name] ? 'has-error' : ''}`}>
      <label for={`cmn-c-${name}`} class="cmn-field__label">{c.fields[name]}<span aria-hidden="true"> *</span></label>
      {textarea ? (
        <textarea
          id={`cmn-c-${name}`}
          class="cmn-input cmn-textarea"
          rows={6}
          maxLength={5000}
          value={values[name]}
          onInput={(e) => set(name, e.currentTarget.value)}
          required
          aria-invalid={errors[name] ? 'true' : undefined}
          aria-describedby={errors[name] ? `cmn-cerr-${name}` : undefined}
        />
      ) : (
        <input
          id={`cmn-c-${name}`}
          type={type}
          class="cmn-input"
          value={values[name]}
          onInput={(e) => set(name, e.currentTarget.value)}
          required
          maxLength={maxLength}
          autoComplete={autoComplete}
          dir={type === 'email' ? 'ltr' : undefined}
          aria-invalid={errors[name] ? 'true' : undefined}
          aria-describedby={errors[name] ? `cmn-cerr-${name}` : undefined}
        />
      )}
      <FieldError id={`cmn-cerr-${name}`} code={errors[name]} lang={lang} />
    </div>
  );

  return (
    <>
      <PageHeader title={info.title} intro={info.intro} />
      <section class="cmn-section">
        <div class="cmn-container cmn-contact">
          <div class="cmn-contact__form">
            {state === 'sent' ? (
              <Notice tone="success" title={c.successTitle}>
                <p>{c.successBody}</p>
                <button
                  type="button"
                  class="cmn-btn cmn-btn--secondary"
                  onClick={() => {
                    setValues((v) => ({ ...v, subject: '', message: '' }));
                    setState('idle');
                  }}
                >
                  {c.another}
                </button>
              </Notice>
            ) : (
              <form class="cmn-form" onSubmit={onSubmit} noValidate>
                <div class="cmn-form__grid">
                  {field('full_name', { autoComplete: 'name', maxLength: 120 })}
                  {field('email', { type: 'email', autoComplete: 'email', maxLength: 254 })}
                </div>
                {field('subject')}
                {field('message', { textarea: true })}
                <div class="cmn-hp" aria-hidden="true">
                  <label>
                    Website
                    <input type="text" tabIndex={-1} autoComplete="off" value={values.website} onInput={(e) => set('website', e.currentTarget.value)} />
                  </label>
                </div>
                {error && <Notice tone="error">{error}</Notice>}
                <div class="cmn-form__submit">
                  <button type="submit" class="cmn-btn cmn-btn--primary cmn-btn--lg" disabled={state === 'sending'} aria-busy={state === 'sending' ? 'true' : undefined}>
                    {state === 'sending' ? c.sending : c.send}
                  </button>
                </div>
              </form>
            )}
          </div>

          <aside class="cmn-contact__info" aria-labelledby="cmn-channels">
            <h2 id="cmn-channels" class="cmn-h3">{c.channels}</h2>
            <dl class="cmn-channels">
              <dt>{c.emailLabel}</dt>
              <dd><a href={`mailto:${info.email}`} dir="ltr">{info.email}</a></dd>
              {(() => {
                const safe = (u) => {
                  const s = String(u ?? '').trim();
                  try {
                    const p = new URL(s);
                    return (p.protocol === 'https:' || p.protocol === 'http:') ? s : '';
                  } catch {
                    return '';
                  }
                };
                const li = safe(info.linkedinUrl);
                const ig = safe(info.instagramUrl);
                return (
                  <>
                    {li && (
                      <>
                        <dt>LinkedIn</dt>
                        <dd><a href={li} target="_blank" rel="noopener noreferrer" dir="ltr">{li.replace(/^https?:\/\/(www\.)?/, '')}</a></dd>
                      </>
                    )}
                    {ig && (
                      <>
                        <dt>Instagram</dt>
                        <dd><a href={ig} target="_blank" rel="noopener noreferrer" dir="ltr">{ig.replace(/^https?:\/\/(www\.)?/, '')}</a></dd>
                      </>
                    )}
                  </>
                );
              })()}
            </dl>
          </aside>
        </div>
      </section>
    </>
  );
}
