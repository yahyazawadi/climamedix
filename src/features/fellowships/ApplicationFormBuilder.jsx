import { useState, useEffect, useRef } from 'preact/hooks';
import { fellowshipAction } from './fellowshipsService';

const FIELD_TYPES = ['text', 'textarea', 'select', 'url'];

function normalizeKey(value, fallbackIdx) {
  const cleaned = String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || `field_${fallbackIdx + 1}`;
}

export function ApplicationFormBuilder({ cohort, lang = 'en', onSaved }) {
  const isAr = lang === 'ar';
  const [fields, setFields] = useState([]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const uidRef = useRef(0);
  const nextUid = () => `uid_${++uidRef.current}`;

  useEffect(() => {
    const initial = Array.isArray(cohort?.application_schema) ? cohort.application_schema : [];
    setFields(initial.map((f) => ({
      _uid: nextUid(),
      key: f.key || '',
      label_ar: f.label_ar || '',
      label_en: f.label_en || '',
      type: FIELD_TYPES.includes(f.type) ? f.type : 'text',
      required: Boolean(f.required),
      optionsText: Array.isArray(f.options) ? f.options.join(', ') : '',
    })));
    setMsg('');
    setErr('');
  }, [cohort?.id]);

  if (!cohort) return null;

  const addField = () => {
    setFields((prev) => {
      const existingKeys = new Set(prev.map((x) => x.key));
      let n = prev.length + 1;
      while (existingKeys.has(`field_${n}`)) n += 1;
      return [
        ...prev,
        { _uid: nextUid(), key: `field_${n}`, label_ar: '', label_en: '', type: 'text', required: false, optionsText: '' },
      ];
    });
  };

  const updateField = (idx, patch) => {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  };

  const removeField = (idx) => {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveField = (idx, delta) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= fields.length) return;
    setFields((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setMsg('');
    setErr('');
    try {
      const seenKeys = new Set();
      const schema = fields.map((f, idx) => {
        let key = normalizeKey(f.key || f.label_en || f.label_ar, idx);
        while (seenKeys.has(key)) key = `${key}_${idx + 1}`;
        seenKeys.add(key);
        const item = {
          key,
          label_ar: String(f.label_ar || '').trim(),
          label_en: String(f.label_en || '').trim(),
          type: FIELD_TYPES.includes(f.type) ? f.type : 'text',
          required: Boolean(f.required),
        };
        if (item.type === 'select') {
          item.options = String(f.optionsText || '')
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
        }
        return item;
      });

      const res = await fellowshipAction('PATCH', {
        action: 'update_cohort',
        id: cohort.id,
        application_schema: schema,
      });
      setMsg(isAr ? 'تم حفظ نموذج التقديم بنجاح.' : 'Application form saved.');
      onSaved?.(res.cohort);
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل حفظ النموذج.' : 'Failed to save form.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <h3 style={{ margin: 0, color: '#0b2849', fontSize: '16px', fontWeight: 800 }}>
          {isAr ? `نموذج التقديم — دفعة ${cohort.cohort_label}` : `Application Form — ${cohort.cohort_label} Cohort`}
        </h3>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" onClick={addField} style={secBtnStyle}>
            {isAr ? '+ إضافة حقل' : '+ Add Field'}
          </button>
          <button type="button" onClick={handleSave} disabled={saving} style={priBtnStyle}>
            {saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'حفظ النموذج' : 'Save Form')}
          </button>
        </div>
      </div>

      {msg && <div style={{ padding: '8px 12px', borderRadius: '8px', background: '#dcfce7', color: '#166534', fontSize: '13px', fontWeight: 600 }}>{msg}</div>}
      {err && <div role="alert" style={{ padding: '8px 12px', borderRadius: '8px', background: '#fee2e2', color: '#991b1b', fontSize: '13px', fontWeight: 600 }}>{err}</div>}

      {fields.length === 0 ? (
        <div style={{ padding: '18px', borderRadius: '12px', background: '#f8fafc', border: '1px dashed #cbd5e1', color: '#475569', fontSize: '13.5px' }}>
          {isAr
            ? 'لا توجد حقول مخصصة بعد. سيتم استخدام الأسئلة الافتراضية حتى تضيف حقولاً.'
            : 'No custom fields yet. Default questions will be used until you add fields.'}
        </div>
      ) : (
        fields.map((f, idx) => (
          <div key={f._uid || idx} style={{ padding: '14px', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#fff', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', alignItems: 'end' }}>
            <input
              aria-label={`Field key ${idx + 1}`}
              placeholder="key (e.g. motivation)"
              value={f.key}
              onInput={(e) => updateField(idx, { key: e.target.value })}
              style={inpStyle}
            />
            <input
              aria-label={`Label AR ${idx + 1}`}
              placeholder={isAr ? 'السؤال (عربي)' : 'Label (AR)'}
              value={f.label_ar}
              onInput={(e) => updateField(idx, { label_ar: e.target.value })}
              style={inpStyle}
            />
            <input
              aria-label={`Label EN ${idx + 1}`}
              placeholder={isAr ? 'السؤال (إنجليزي)' : 'Label (EN)'}
              value={f.label_en}
              onInput={(e) => updateField(idx, { label_en: e.target.value })}
              style={inpStyle}
            />
            <select
              aria-label={`Field type ${idx + 1}`}
              value={f.type}
              onChange={(e) => updateField(idx, { type: e.target.value })}
              style={inpStyle}
            >
              <option value="text">Text</option>
              <option value="textarea">Textarea</option>
              <option value="select">Select</option>
              <option value="url">URL</option>
            </select>
            {f.type === 'select' && (
              <input
                aria-label={`Options ${idx + 1}`}
                placeholder={isAr ? 'خيارات مفصولة بفاصلة' : 'Comma-separated options'}
                value={f.optionsText}
                onInput={(e) => updateField(idx, { optionsText: e.target.value })}
                style={{ ...inpStyle, gridColumn: '1 / -1' }}
              />
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '12.5px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={f.required}
                  onChange={(e) => updateField(idx, { required: e.target.checked })}
                />
                {isAr ? 'مطلوب' : 'Required'}
              </label>
              <button type="button" onClick={() => moveField(idx, -1)} disabled={idx === 0} style={iconBtnStyle}>↑</button>
              <button type="button" onClick={() => moveField(idx, 1)} disabled={idx === fields.length - 1} style={iconBtnStyle}>↓</button>
              <button type="button" onClick={() => removeField(idx)} style={{ ...iconBtnStyle, color: '#dc2626' }}>✕</button>
            </div>
          </div>
        ))
      )}
    </div>
  );
}

const inpStyle = { padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' };
const priBtnStyle = { padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#167568', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' };
const secBtnStyle = { padding: '8px 14px', borderRadius: '8px', border: '1px solid #167568', background: '#e1f0e8', color: '#164b40', fontWeight: 700, fontSize: '13px', cursor: 'pointer' };
const iconBtnStyle = { padding: '4px 8px', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', fontSize: '12px' };

