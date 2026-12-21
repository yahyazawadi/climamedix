import { useState, useEffect } from 'preact/hooks';
import { submitFellowshipApplication } from './fellowshipsService';

const DEFAULT_FIELDS = [
  {
    key: 'motivation',
    label_ar: 'لماذا ترغب في الانضمام إلى هذه الزمالة؟',
    label_en: 'Why would you like to join this fellowship?',
    type: 'textarea',
    required: true,
  },
  {
    key: 'experience',
    label_ar: 'الخبرة ذات الصلة (أكاديمية أو مهنية أو تطوعية)',
    label_en: 'Relevant experience (academic, clinical, or volunteer)',
    type: 'textarea',
    required: false,
  },
  {
    key: 'portfolio_url',
    label_ar: 'رابط السيرة الذاتية أو الأعمال (اختياري)',
    label_en: 'CV / Portfolio URL (optional)',
    type: 'url',
    required: false,
  },
];

export function ApplicationFormModal({
  fellowship,
  cohort,
  disciplines = [],
  existingApplication = null,
  lang = 'en',
  onClose,
  onSaved,
}) {
  const isAr = lang === 'ar';
  const fields = Array.isArray(cohort?.application_schema) && cohort.application_schema.length > 0
    ? cohort.application_schema
    : DEFAULT_FIELDS;

  const [disciplineId, setDisciplineId] = useState(existingApplication?.discipline_id || '');
  const [responses, setResponses] = useState(existingApplication?.responses || {});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setDisciplineId(existingApplication?.discipline_id || '');
    setResponses(existingApplication?.responses || {});
    setError('');
  }, [cohort?.id, existingApplication?.id]);

  if (!cohort) return null;

  const handleFieldChange = (key, value) => {
    setResponses((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (status) => {
    setError('');
    if (status === 'submitted') {
      for (const f of fields) {
        if (f.required && !String(responses[f.key] ?? '').trim()) {
          const label = isAr ? (f.label_ar || f.label_en || f.key) : (f.label_en || f.label_ar || f.key);
          setError(isAr ? `الحقل مطلوب: ${label}` : `Required field: ${label}`);
          return;
        }
      }
    }

    setSaving(true);
    try {
      const saved = await submitFellowshipApplication({
        cohort_id: cohort.id,
        discipline_id: disciplineId || null,
        responses,
        status,
      });
      onSaved?.(saved);
    } catch (err) {
      setError(err?.message || (isAr ? 'تعذر حفظ الطلب.' : 'Failed to save application.'));
    } finally {
      setSaving(false);
    }
  };

  const fellowshipTitle = isAr
    ? (fellowship?.name_ar || fellowship?.name_en || '')
    : (fellowship?.name_en || fellowship?.name_ar || '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(11, 40, 73, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '640px',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#fff',
          borderRadius: '18px',
          padding: '24px',
          boxShadow: '0 24px 60px rgba(11, 40, 73, 0.25)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '12px' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '20px', color: '#0b2849', fontWeight: 800 }}>
              {isAr ? `التقديم — ${fellowshipTitle}` : `Apply — ${fellowshipTitle}`}
            </h2>
            <div style={{ fontSize: '13px', color: '#475569', marginTop: '4px' }}>
              {isAr ? `دفعة ${cohort.cohort_label}` : `${cohort.cohort_label} Cohort`}
            </div>
          </div>
          <button
            type="button"
            aria-label={isAr ? 'إغلاق' : 'Close'}
            onClick={onClose}
            style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', color: '#475569' }}
          >
            ✕
          </button>
        </div>

        <div style={{
          padding: '10px 12px',
          borderRadius: '10px',
          background: '#e1f0e8',
          color: '#164b40',
          fontSize: '12.5px',
          marginBottom: '16px',
          lineHeight: 1.5,
        }}>
          {isAr
            ? 'القبول في الزمالة مستقل إدارياً عن شراء مساقات الأكاديمية وعن عضوية المجتمع.'
            : 'Fellowship acceptance is independent from Academy course purchases and Community membership.'}
        </div>

        {error && (
          <div role="alert" style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', color: '#991b1b', fontSize: '13px', fontWeight: 600, marginBottom: '14px' }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {disciplines.length > 0 && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13.5px', fontWeight: 600, color: '#0b2849' }}>
              {isAr ? 'التخصص الصحي' : 'Healthcare Discipline'}
              <select
                value={disciplineId}
                onChange={(e) => setDisciplineId(e.target.value)}
                style={inputStyle}
              >
                <option value="">{isAr ? 'اختر تخصصك...' : 'Select your discipline...'}</option>
                {disciplines.map((d) => (
                  <option key={d.id} value={d.id}>
                    {isAr ? (d.name_ar || d.name_en) : (d.name_en || d.name_ar)}
                  </option>
                ))}
              </select>
            </label>
          )}

          {fields.map((f) => {
            const label = isAr ? (f.label_ar || f.label_en || f.key) : (f.label_en || f.label_ar || f.key);
            const val = responses[f.key] ?? '';
            return (
              <label key={f.key} style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13.5px', fontWeight: 600, color: '#0b2849' }}>
                <span>
                  {label}
                  {f.required && <span style={{ color: '#dc2626', marginInlineStart: '4px' }}>*</span>}
                </span>
                {f.type === 'textarea' ? (
                  <textarea
                    rows={3}
                    value={val}
                    onInput={(e) => handleFieldChange(f.key, e.target.value)}
                    style={inputStyle}
                  />
                ) : f.type === 'select' && Array.isArray(f.options) ? (
                  <select
                    value={val}
                    onChange={(e) => handleFieldChange(f.key, e.target.value)}
                    style={inputStyle}
                  >
                    <option value="">{isAr ? 'اختر...' : 'Select...'}</option>
                    {f.options.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={f.type === 'url' ? 'url' : 'text'}
                    value={val}
                    onInput={(e) => handleFieldChange(f.key, e.target.value)}
                    style={inputStyle}
                  />
                )}
              </label>
            );
          })}
        </div>

        <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '20px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            style={{ padding: '10px 16px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#fff', color: '#334155', fontWeight: 600, cursor: 'pointer' }}
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('draft')}
            style={{ padding: '10px 16px', borderRadius: '10px', border: '1px solid #167568', background: '#e1f0e8', color: '#164b40', fontWeight: 700, cursor: 'pointer' }}
          >
            {isAr ? 'حفظ كمسودة' : 'Save Draft'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => handleSubmit('submitted')}
            style={{ padding: '10px 20px', borderRadius: '10px', border: 'none', background: '#167568', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
          >
            {saving
              ? (isAr ? 'جاري الإرسال...' : 'Submitting...')
              : (isAr ? 'إرسال الطلب' : 'Submit Application')}
          </button>
        </div>
      </div>
    </div>
  );
}

const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '10px 12px',
  borderRadius: '10px',
  border: '1px solid #cbd5e1',
  fontSize: '14px',
  fontFamily: 'inherit',
  background: '#fff',
};

