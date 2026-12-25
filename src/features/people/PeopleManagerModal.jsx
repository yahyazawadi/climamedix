import { useState, useEffect, useRef } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { createPerson, updatePerson, deletePerson, fetchPeople } from './peopleService';
import { uploadFileToR2 } from '../../utils/s3Client';

const EMPTY_FORM = (kind) => ({
  id: null,
  kind,
  cohort: kind === 'fellow' ? '2026' : '',
  name_ar: '',
  name_en: '',
  role_ar: '',
  role_en: '',
  bio_ar: '',
  bio_en: '',
  photo_url: '',
  sort_order: 0,
  is_visible: true,
});

const isSafePhotoUrl = (value) => {
  if (!value) return false;
  const trimmed = String(value).trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
};

export function PeopleManagerModal({ kind, lang, onClose, onSaved }) {
  const isAr = lang === 'ar';
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [form, setForm] = useState(() => EMPTY_FORM(kind));
  const fileInputRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
    if (!ALLOWED_IMAGE_TYPES.includes(String(file.type || '').toLowerCase())) {
      setError(isAr ? 'الرجاء اختيار ملف صورة فقط (JPG, PNG, WebP, GIF, AVIF — SVG غير مسموح)' : 'Please select a JPG, PNG, WebP, GIF, or AVIF image (SVG is not allowed)');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError(isAr ? 'حجم الصورة يجب أن يكون أقل من 10 ميجابايت' : 'Image size must be under 10 MB');
      e.target.value = '';
      return;
    }
    setUploading(true);
    setError('');
    try {
      const publicUrl = await uploadFileToR2(file, 'people');
      if (publicUrl) {
        setForm((prev) => ({ ...prev, photo_url: publicUrl }));
      }
    } catch (err) {
      setError(err?.message || (isAr ? 'فشل رفع الصورة' : 'Photo upload failed'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const loadReqIdRef = useRef(0);

  const loadAll = async ({ silent = false } = {}) => {
    const reqId = ++loadReqIdRef.current;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const list = await fetchPeople({ kind, includeHidden: true });
      if (loadReqIdRef.current !== reqId) return;
      setItems(Array.isArray(list) ? list : []);
    } catch (e) {
      if (loadReqIdRef.current !== reqId) return;
      if (!silent) {
        setError(e?.message || 'Error loading list');
        setItems([]);
      }
    } finally {
      if (!silent && loadReqIdRef.current === reqId) setLoading(false);
    }
  };

  useEffect(() => {
    setForm(EMPTY_FORM(kind));
    loadAll();
  }, [kind]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!String(form.name_ar ?? '').trim() && !String(form.name_en ?? '').trim()) {
      setError(isAr ? 'الاسم بالعربية أو الإنجليزية مطلوب' : 'Name (Arabic or English) is required');
      return;
    }
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      const isEdit = Boolean(form.id);
      const saved = isEdit ? await updatePerson(form) : await createPerson(form);
      if (saved && saved.id) {
        setItems((prev) => (isEdit
          ? prev.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...prev.filter((item) => item.id !== saved.id)]));
      }
      setForm(EMPTY_FORM(kind));
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSuccessMsg(
        isEdit
          ? (isAr ? 'تم حفظ التعديلات بنجاح.' : 'Changes saved successfully.')
          : (isAr ? 'تمت الإضافة بنجاح وتظهر الآن في القائمة.' : 'Added successfully and now visible in the list.')
      );
      if (onSaved) onSaved();
      loadAll({ silent: true }).catch(() => {});
    } catch (err) {
      setError(err?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVisible = async (item) => {
    if (busyId) return;
    setBusyId(item.id);
    setError('');
    setSuccessMsg('');
    try {
      const updated = await updatePerson({ id: item.id, is_visible: !item.is_visible });
      if (updated && updated.id) {
        setItems((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      }
      if (onSaved) onSaved();
      loadAll({ silent: true }).catch(() => {});
    } catch (err) {
      setError(err?.message || 'Update failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id) => {
    if (busyId) return;
    if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
      const ok = window.confirm(isAr ? 'هل أنت متأكد من الحذف؟' : 'Are you sure you want to delete this item?');
      if (!ok) return;
    }
    setBusyId(id);
    setError('');
    setSuccessMsg('');
    try {
      await deletePerson(id);
      setItems((prev) => prev.filter((x) => x.id !== id));
      if (form.id === id) setForm(EMPTY_FORM(kind));
      if (onSaved) onSaved();
      loadAll({ silent: true }).catch(() => {});
    } catch (err) {
      setError(err?.message || 'Delete failed');
    } finally {
      setBusyId(null);
    }
  };

  const title = kind === 'team'
    ? (isAr ? 'إدارة فريق العمل' : 'Manage Our Team')
    : (isAr ? 'إدارة الزملاء والخريجين' : 'Manage Fellows & Alumni');

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      dir={isAr ? 'rtl' : 'ltr'}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 5000,
        background: 'rgba(13, 27, 22, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: '18px',
          width: '100%',
          maxWidth: '760px',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '24px',
          boxShadow: '0 24px 64px rgba(0,0,0,0.25)',
          color: '#0b2849',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
          <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 800, color: '#0b2849' }}>{title}</h3>
          <button
            type="button"
            onClick={onClose}
            style={{
              border: '1px solid #d5e2dc',
              background: '#f7f8f7',
              borderRadius: '8px',
              padding: '6px 12px',
              cursor: 'pointer',
              fontWeight: 700,
            }}
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>

        {successMsg && (
          <div role="status" style={{ background: '#dcfce7', color: '#166534', padding: '10px 14px', borderRadius: '10px', marginBottom: '14px', fontSize: '14px', fontWeight: 600 }}>
            {successMsg}
          </div>
        )}

        {error && (
          <div style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: '10px', marginBottom: '14px', fontSize: '14px' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '12px', marginBottom: '22px', padding: '16px', background: '#f2f6f9', borderRadius: '12px', border: '1px solid rgba(11, 40, 73, 0.12)' }}>
          <div>
            <label style={labelStyle}>{isAr ? 'الاسم (عربي)' : 'Name (Arabic)'}</label>
            <input style={inputStyle} value={form.name_ar} onInput={(e) => setForm((prev) => ({ ...prev, name_ar: e.target.value }))} placeholder="د. ..." />
          </div>
          <div>
            <label style={labelStyle}>{isAr ? 'الاسم (إنجليزي)' : 'Name (English)'}</label>
            <input style={inputStyle} value={form.name_en} onInput={(e) => setForm((prev) => ({ ...prev, name_en: e.target.value }))} placeholder="Dr. ..." />
          </div>
          <div>
            <label style={labelStyle}>{isAr ? 'الدور / التخصص (عربي)' : 'Role / Discipline (Arabic)'}</label>
            <input style={inputStyle} value={form.role_ar} onInput={(e) => setForm((prev) => ({ ...prev, role_ar: e.target.value }))} />
          </div>
          <div>
            <label style={labelStyle}>{isAr ? 'الدور / التخصص (إنجليزي)' : 'Role / Discipline (English)'}</label>
            <input style={inputStyle} value={form.role_en} onInput={(e) => setForm((prev) => ({ ...prev, role_en: e.target.value }))} />
          </div>
          {kind === 'fellow' && (
            <div>
              <label style={labelStyle}>{isAr ? 'الدفعة / السنة' : 'Cohort / Year'}</label>
              <input style={inputStyle} value={form.cohort} onInput={(e) => setForm((prev) => ({ ...prev, cohort: e.target.value }))} placeholder="2026" />
            </div>
          )}
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>{isAr ? 'الصورة الشخصية' : 'Photo'}</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              {isSafePhotoUrl(form.photo_url) ? (
                <img
                  src={form.photo_url}
                  alt=""
                  style={{ width: '56px', height: '56px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #0b2849', flexShrink: 0 }}
                />
              ) : (
                <div style={{ width: '56px', height: '56px', borderRadius: '50%', background: '#e2e8f0', color: '#475569', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px', fontWeight: 700, flexShrink: 0 }}>
                  {isAr ? 'بدون' : 'None'}
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  background: '#016c7f',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '8px 14px',
                  fontSize: '13px',
                  fontWeight: 700,
                  cursor: uploading ? 'wait' : 'pointer',
                }}
              >
                {uploading ? (isAr ? 'جاري رفع الصورة...' : 'Uploading...') : (isAr ? 'رفع صورة من الجهاز' : 'Upload Photo')}
              </button>
              {form.photo_url && (
                <button
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, photo_url: '' }))}
                  style={{ ...smallBtnStyle, color: '#b91c1c', borderColor: '#fecaca' }}
                >
                  {isAr ? 'إزالة الصورة' : 'Remove'}
                </button>
              )}
            </div>
            <input
              style={{ ...inputStyle, marginTop: '8px', fontSize: '12px' }}
              value={form.photo_url}
              onInput={(e) => setForm((prev) => ({ ...prev, photo_url: e.target.value }))}
              placeholder={isAr ? 'أو الصق رابط صورة (اختياري): https://...' : 'Or paste an image URL (optional): https://...'}
            />
          </div>
          <div>
            <label style={labelStyle}>{isAr ? 'الترتيب' : 'Order'}</label>
            <input type="number" style={inputStyle} value={form.sort_order} onInput={(e) => setForm((prev) => ({ ...prev, sort_order: Number(e.target.value) || 0 }))} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>{isAr ? 'نبذة قصيرة (عربي)' : 'Short Bio (Arabic)'}</label>
            <textarea rows="2" style={inputStyle} value={form.bio_ar} onInput={(e) => setForm((prev) => ({ ...prev, bio_ar: e.target.value }))} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>{isAr ? 'نبذة قصيرة (إنجليزي)' : 'Short Bio (English)'}</label>
            <textarea rows="2" style={inputStyle} value={form.bio_en} onInput={(e) => setForm((prev) => ({ ...prev, bio_en: e.target.value }))} />
          </div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="submit"
              disabled={saving || uploading}
              style={{
                background: '#0b2849',
                color: '#fff',
                border: 'none',
                borderRadius: '10px',
                padding: '10px 18px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (form.id ? (isAr ? 'حفظ التعديل' : 'Save Changes') : (isAr ? 'إضافة' : 'Add'))}
            </button>
            {form.id && (
              <button
                type="button"
                onClick={() => setForm(EMPTY_FORM(kind))}
                style={{ background: '#e5e7eb', border: 'none', borderRadius: '10px', padding: '10px 14px', cursor: 'pointer', fontWeight: 600 }}
              >
                {isAr ? 'إلغاء التعديل' : 'Cancel Edit'}
              </button>
            )}
          </div>
        </form>

        <div>
          <h4 style={{ margin: '0 0 10px', fontSize: '15px', color: '#0b2849' }}>
            {isAr ? `القائمة الحالية (${items.length})` : `Current List (${items.length})`}
          </h4>
          {loading ? (
            <p style={{ color: '#6b7280' }}>{isAr ? 'جاري التحميل...' : 'Loading...'}</p>
          ) : items.length === 0 ? (
            <p style={{ color: '#6b7280' }}>{isAr ? 'لا يوجد عناصر مضافة بعد.' : 'No entries added yet.'}</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {items.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid #e5e7eb',
                    background: item.is_visible ? '#fff' : '#f9fafb',
                    opacity: item.is_visible ? 1 : 0.7,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    {item.photo_url ? (
                      <img src={item.photo_url} alt="" style={{ width: '40px', height: '40px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: '#e8f6f0', color: '#0b2849', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, flexShrink: 0 }}>
                        {(item.name_en || item.name_ar || '?').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: '14px' }}>
                        {isAr ? (item.name_ar || item.name_en) : (item.name_en || item.name_ar)}
                        {item.cohort ? <span style={{ marginInlineStart: '8px', fontSize: '12px', color: '#167568' }}>({item.cohort})</span> : null}
                      </div>
                      <div style={{ fontSize: '12px', color: '#6b7280' }}>
                        {isAr ? (item.role_ar || item.role_en) : (item.role_en || item.role_ar)}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                    <button type="button" onClick={() => setForm({ ...item })} style={smallBtnStyle}>
                      {isAr ? 'تعديل' : 'Edit'}
                    </button>
                    <button type="button" disabled={busyId === item.id} onClick={() => handleToggleVisible(item)} style={smallBtnStyle}>
                      {item.is_visible ? (isAr ? 'إخفاء' : 'Hide') : (isAr ? 'إظهار' : 'Show')}
                    </button>
                    <button type="button" disabled={busyId === item.id} onClick={() => handleDelete(item.id)} style={{ ...smallBtnStyle, color: '#b91c1c', borderColor: '#fecaca' }}>
                      {isAr ? 'حذف' : 'Delete'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}

const labelStyle = { display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px', color: '#0b2849' };
const inputStyle = { width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', boxSizing: 'border-box', background: '#ffffff', color: '#0b2849' };
const smallBtnStyle = { padding: '5px 10px', borderRadius: '7px', border: '1px solid #d1d5db', background: '#fff', cursor: 'pointer', fontSize: '12px', fontWeight: 600 };

