import { useMemo, useRef, useState } from 'preact/hooks';
import { useNetworkStrings, countryName } from '../networkI18n';
import { networkApi } from '../services/networkApi';
import {
  ARAB_COUNTRIES, OTHER_COUNTRY, PROFESSIONAL_CATEGORIES, AREAS_OF_INTEREST, validateApplication,
} from '../networkSchema';
import { FieldError, Notice } from './NetworkUi';

const CV_MAX_BYTES = 5 * 1024 * 1024;
const CV_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const FIELD_ORDER = [
  'full_name', 'country', 'city', 'professional_category', 'healthcare_specialty', 'institution',
  'current_position', 'linkedin_url', 'areas_of_interest', 'why_join', 'cv_url',
];

function TextField({ name, label, value, onInput, error, lang, required, type = 'text', hint, autoComplete, readOnly, maxLength = 120 }) {
  const errId = `cmn-err-${name}`;
  const hintId = hint ? `cmn-hint-${name}` : undefined;
  return (
    <div class={`cmn-field ${error ? 'has-error' : ''}`}>
      <label for={`cmn-f-${name}`} class="cmn-field__label">
        {label}{required && <span aria-hidden="true"> *</span>}
      </label>
      <input
        id={`cmn-f-${name}`}
        name={name}
        type={type}
        value={value}
        onInput={(e) => onInput(name, e.currentTarget.value)}
        required={required}
        readOnly={readOnly}
        maxLength={maxLength}
        autoComplete={autoComplete}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={[error ? errId : null, hintId].filter(Boolean).join(' ') || undefined}
        class="cmn-input"
        dir={type === 'url' || type === 'email' ? 'ltr' : undefined}
      />
      {hint && <p id={hintId} class="cmn-field__hint">{hint}</p>}
      <FieldError id={errId} code={error} lang={lang} />
    </div>
  );
}

export function MembershipForm({ lang, accountEmail, initial, resubmit, onSubmitted }) {
  const s = useNetworkStrings(lang);
  const m = s.membership;
  const f = m.fields;
  const formRef = useRef(null);

  const [values, setValues] = useState(() => ({
    full_name: initial?.full_name || '',
    country: initial?.country || '',
    city: initial?.city || '',
    professional_category: initial?.professional_category || '',
    healthcare_specialty: initial?.healthcare_specialty || '',
    institution: initial?.institution || '',
    current_position: initial?.current_position || '',
    linkedin_url: initial?.linkedin_url || '',
    areas_of_interest: Array.isArray(initial?.areas_of_interest) ? initial.areas_of_interest : [],
    why_join: initial?.why_join || '',
    cv_url: initial?.cv_url || '',
    consent_public_profile: Boolean(initial?.consent_public_profile),
  }));
  const [cvFile, setCvFile] = useState(null);
  const [cvError, setCvError] = useState('');
  const [errors, setErrors] = useState({});
  const [phase, setPhase] = useState('idle'); // idle | uploading | submitting
  const [submitError, setSubmitError] = useState('');

  const countries = useMemo(() => {
    const list = ARAB_COUNTRIES.map((code) => ({ code, name: countryName(code, lang) }));
    list.sort((a, b) => a.name.localeCompare(b.name, lang));
    return list;
  }, [lang]);

  const set = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const toggleInterest = (key) => {
    setValues((v) => {
      const has = v.areas_of_interest.includes(key);
      return { ...v, areas_of_interest: has ? v.areas_of_interest.filter((k) => k !== key) : [...v.areas_of_interest, key] };
    });
    if (errors.areas_of_interest) setErrors((e) => ({ ...e, areas_of_interest: undefined }));
  };

  const onPickCv = (e) => {
    const file = e.currentTarget.files?.[0];
    setCvError('');
    if (!file) return;
    if (!CV_TYPES.includes(file.type)) {
      setCvError(m.cvType);
      setCvFile(null);
      e.currentTarget.value = '';
      return;
    }
    if (file.size > CV_MAX_BYTES) {
      setCvError(m.cvTooLarge);
      setCvFile(null);
      e.currentTarget.value = '';
      return;
    }
    setCvFile(file);
  };

  const focusFirstError = (errs) => {
    const first = FIELD_ORDER.find((k) => errs[k]);
    if (!first || !formRef.current) return;
    const el = first === 'areas_of_interest'
      ? formRef.current.querySelector('input[name="areas_of_interest"]')
      : formRef.current.querySelector(`#cmn-f-${first}`);
    if (el && typeof el.focus === 'function') el.focus();
  };

  const submittingRef = useRef(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    if (submittingRef.current || phase !== 'idle') return;
    setSubmitError('');

    const { errors: clientErrors } = validateApplication({ ...values, email: accountEmail, cv_url: values.cv_url || null });
    if (Object.keys(clientErrors).length) {
      setErrors(clientErrors);
      focusFirstError(clientErrors);
      return;
    }

    submittingRef.current = true;
    try {
      let cvUrl = values.cv_url || null;
      if (cvFile) {
        setPhase('uploading');
        try {
          const { uploadFileToR2 } = await import('../../../utils/s3Client');
          cvUrl = await uploadFileToR2(cvFile, 'network-cvs');
        } catch {
          setCvError(m.cvUploadError);
          return;
        }
      }

      setPhase('submitting');
      const res = await networkApi.submitApplication({ ...values, cv_url: cvUrl });

      if (res?.ok) {
        onSubmitted(res.data?.membership);
        return;
      }
      if (res?.status === 422 && res.data?.fields) {
        setErrors(res.data.fields);
        focusFirstError(res.data.fields);
        setSubmitError(m.errorSummary);
        return;
      }
      setSubmitError(m.submitError);
    } catch {
      setSubmitError(m.submitError);
    } finally {
      submittingRef.current = false;
      setPhase('idle');
    }
  };

  const hasErrors = Object.values(errors).some(Boolean);
  const busy = phase !== 'idle';

  return (
    <form class="cmn-form" ref={formRef} onSubmit={onSubmit} noValidate>
      <p class="cmn-muted">{m.formIntro}</p>
      {hasErrors && <Notice tone="error">{m.errorSummary}</Notice>}

      <div class="cmn-form__grid">
        <TextField name="full_name" label={f.full_name} value={values.full_name} onInput={set} error={errors.full_name} lang={lang} required autoComplete="name" />

        <div class="cmn-field">
          <label for="cmn-f-email" class="cmn-field__label">{f.email}</label>
          <input id="cmn-f-email" type="email" value={accountEmail} readOnly class="cmn-input cmn-input--readonly" dir="ltr" aria-describedby="cmn-hint-email" />
          <p id="cmn-hint-email" class="cmn-field__hint">{f.emailHint}</p>
        </div>

        <div class={`cmn-field ${errors.country ? 'has-error' : ''}`}>
          <label for="cmn-f-country" class="cmn-field__label">{f.country}<span aria-hidden="true"> *</span></label>
          <select
            id="cmn-f-country"
            class="cmn-input"
            value={values.country}
            onChange={(e) => set('country', e.currentTarget.value)}
            required
            aria-invalid={errors.country ? 'true' : undefined}
            aria-describedby={errors.country ? 'cmn-err-country' : undefined}
            autoComplete="country"
          >
            <option value="">{f.countryPlaceholder}</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
            <option value={OTHER_COUNTRY}>{f.otherCountry}</option>
          </select>
          <FieldError id="cmn-err-country" code={errors.country} lang={lang} />
        </div>

        <TextField name="city" label={f.city} value={values.city} onInput={set} error={errors.city} lang={lang} required autoComplete="address-level2" />

        <div class={`cmn-field ${errors.professional_category ? 'has-error' : ''}`}>
          <label for="cmn-f-professional_category" class="cmn-field__label">{f.professional_category}<span aria-hidden="true"> *</span></label>
          <select
            id="cmn-f-professional_category"
            class="cmn-input"
            value={values.professional_category}
            onChange={(e) => set('professional_category', e.currentTarget.value)}
            required
            aria-invalid={errors.professional_category ? 'true' : undefined}
            aria-describedby={errors.professional_category ? 'cmn-err-professional_category' : undefined}
          >
            <option value="">{f.categoryPlaceholder}</option>
            {PROFESSIONAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>{m.categoryOptions[c]}</option>
            ))}
          </select>
          <FieldError id="cmn-err-professional_category" code={errors.professional_category} lang={lang} />
        </div>

        <TextField name="healthcare_specialty" label={f.healthcare_specialty} value={values.healthcare_specialty} onInput={set} error={errors.healthcare_specialty} lang={lang} required />
        <TextField name="institution" label={f.institution} value={values.institution} onInput={set} error={errors.institution} lang={lang} required autoComplete="organization" />
        <TextField name="current_position" label={f.current_position} value={values.current_position} onInput={set} error={errors.current_position} lang={lang} required autoComplete="organization-title" />
        <TextField
          name="linkedin_url"
          label={`${f.linkedin_url} (${f.optional})`}
          value={values.linkedin_url}
          onInput={set}
          error={errors.linkedin_url}
          lang={lang}
          type="url"
          maxLength={500}
        />
      </div>

      <fieldset class={`cmn-field cmn-fieldset ${errors.areas_of_interest ? 'has-error' : ''}`} aria-describedby={errors.areas_of_interest ? 'cmn-err-areas' : undefined}>
        <legend class="cmn-field__label">{f.areas_of_interest}<span aria-hidden="true"> *</span></legend>
        <div class="cmn-chips">
          {AREAS_OF_INTEREST.map((key) => {
            const checked = values.areas_of_interest.includes(key);
            return (
              <label key={key} class={`cmn-chip ${checked ? 'is-checked' : ''}`}>
                <input type="checkbox" name="areas_of_interest" value={key} checked={checked} onChange={() => toggleInterest(key)} />
                <span>{m.interests[key]}</span>
              </label>
            );
          })}
        </div>
        <FieldError id="cmn-err-areas" code={errors.areas_of_interest} lang={lang} />
      </fieldset>

      <div class={`cmn-field ${errors.why_join ? 'has-error' : ''}`}>
        <label for="cmn-f-why_join" class="cmn-field__label">{f.why_join}<span aria-hidden="true"> *</span></label>
        <textarea
          id="cmn-f-why_join"
          class="cmn-input cmn-textarea"
          rows={5}
          maxLength={3000}
          value={values.why_join}
          onInput={(e) => set('why_join', e.currentTarget.value)}
          required
          aria-invalid={errors.why_join ? 'true' : undefined}
          aria-describedby={errors.why_join ? 'cmn-err-why_join' : undefined}
        />
        <FieldError id="cmn-err-why_join" code={errors.why_join} lang={lang} />
      </div>

      <div class={`cmn-field ${cvError || errors.cv_url ? 'has-error' : ''}`}>
        <span class="cmn-field__label" id="cmn-cv-label">{f.cv} ({f.optional})</span>
        <div class="cmn-file">
          <label class="cmn-btn cmn-btn--secondary cmn-file__btn">
            {f.cvChoose}
            <input
              type="file"
              accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={onPickCv}
              aria-labelledby="cmn-cv-label"
              aria-describedby="cmn-hint-cv"
              class="cmn-file__input"
            />
          </label>
          {(cvFile || values.cv_url) && (
            <span class="cmn-file__name" dir="ltr">
              {cvFile ? cvFile.name : String(values.cv_url || '').split(/[?#]/)[0].split('/').pop()}
              <button
                type="button"
                class="cmn-file__remove"
                onClick={() => {
                  setCvFile(null);
                  set('cv_url', '');
                }}
              >
                {f.cvRemove}
              </button>
            </span>
          )}
        </div>
        <p id="cmn-hint-cv" class="cmn-field__hint">{f.cvHint}</p>
        {cvError && <p class="cmn-field__error" role="alert">{cvError}</p>}
        <FieldError id="cmn-err-cv_url" code={errors.cv_url} lang={lang} />
      </div>

      <label class="cmn-consent">
        <input
          type="checkbox"
          checked={values.consent_public_profile}
          onChange={(e) => set('consent_public_profile', e.currentTarget.checked)}
        />
        <span>{f.consent}</span>
      </label>

      {submitError && !hasErrors && <Notice tone="error">{submitError}</Notice>}

      <div class="cmn-form__submit">
        <button type="submit" class="cmn-btn cmn-btn--primary cmn-btn--lg" disabled={busy} aria-busy={busy ? 'true' : undefined}>
          {phase === 'uploading' ? m.uploading : phase === 'submitting' ? m.submitting : resubmit ? m.resubmit : m.submit}
        </button>
      </div>
    </form>
  );
}
