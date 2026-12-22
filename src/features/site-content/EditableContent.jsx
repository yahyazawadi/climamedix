import { useState, useEffect, useRef } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Pencil, Camera } from 'lucide-preact';
import { useAuth } from '../auth/hooks/useAuth';
import { uploadFileToR2 } from '../../utils/s3Client';
import { useSiteContentItem, saveSiteContent, resetSiteContent } from './siteContentStore';

const isSafeUrl = (value) => {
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

function SiteContentModal({ title, isAr, onClose, onSave, onReset, hasOverride, saving, error, children }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 6000,
        background: 'rgba(11, 40, 73, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
    >
      <div
        style={{
          background: '#fff',
          color: '#0b2849',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '520px',
          padding: '22px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
          fontFamily: isAr ? 'Tajawal, sans-serif' : 'Outfit, sans-serif',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800 }}>{title}</h3>
          <button type="button" onClick={onClose} style={secondaryBtnStyle}>
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>

        {error && (
          <div role="alert" style={{ background: '#fee2e2', color: '#991b1b', padding: '8px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '13px' }}>
            {error}
          </div>
        )}

        {children}

        <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', flexWrap: 'wrap' }}>
          <div>
            {hasOverride && (
              <button type="button" disabled={saving} onClick={onReset} style={{ ...secondaryBtnStyle, color: '#b91c1c', borderColor: '#fecaca' }}>
                {isAr ? 'استعادة النص/الصورة الافتراضية' : 'Reset to Default'}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" onClick={onClose} style={secondaryBtnStyle}>
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button type="button" disabled={saving} onClick={onSave} style={primaryBtnStyle}>
              {saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'حفظ' : 'Save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}

export function EditableText({
  contentKey,
  lang = 'ar',
  fallback = '',
  fallbackAr,
  fallbackEn,
  multiline = true,
  label,
}) {
  const isAr = lang === 'ar';
  const { hasPermission } = useAuth();
  const canEdit = typeof hasPermission === 'function' && hasPermission('edit:site_content');
  const item = useSiteContentItem(contentKey);

  const defaultAr = fallbackAr ?? (isAr ? fallback : '');
  const defaultEn = fallbackEn ?? (!isAr ? fallback : '');
  const displayValue = isAr
    ? (item?.value_ar ?? fallback ?? fallbackAr ?? '')
    : (item?.value_en ?? fallback ?? fallbackEn ?? '');

  const [hovered, setHovered] = useState(false);
  const [open, setOpen] = useState(false);
  const [valAr, setValAr] = useState('');
  const [valEn, setValEn] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  if (!canEdit) return <>{displayValue}</>;

  const openEditor = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setValAr(item?.value_ar ?? defaultAr);
    setValEn(item?.value_en ?? defaultEn);
    setErr('');
    setOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setErr('');
    try {
      await saveSiteContent({ key: contentKey, value_ar: valAr, value_en: valEn });
      setOpen(false);
    } catch (error) {
      setErr(error?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setErr('');
    try {
      await resetSiteContent(contentKey);
      setOpen(false);
    } catch (error) {
      setErr(error?.message || 'Reset failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <span
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{
          position: 'relative',
          display: 'inline',
          outline: hovered ? '2px dashed #15b47a' : 'none',
          outlineOffset: '4px',
          borderRadius: '6px',
          transition: 'outline 0.15s ease',
        }}
      >
        {displayValue}
        {hovered && (
          <button
            type="button"
            onClick={openEditor}
            title={isAr ? 'تعديل النص' : 'Edit text'}
            aria-label={isAr ? `تعديل ${label || contentKey}` : `Edit ${label || contentKey}`}
            style={{
              position: 'absolute',
              top: '-14px',
              insetInlineEnd: '-10px',
              zIndex: 40,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              padding: '3px 8px',
              borderRadius: '999px',
              border: 'none',
              background: '#0b2849',
              color: '#fff',
              fontSize: '11px',
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
            }}
          >
            <Pencil size={12} />
            <span>{isAr ? 'تعديل' : 'Edit'}</span>
          </button>
        )}
      </span>

      {open && (
        <SiteContentModal
          title={label || (isAr ? 'تعديل النص' : 'Edit Text')}
          isAr={isAr}
          onClose={() => setOpen(false)}
          onSave={handleSave}
          onReset={handleReset}
          hasOverride={Boolean(item)}
          saving={saving}
          error={err}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <label style={labelStyle}>
              <span>{isAr ? 'النص (عربي)' : 'Text (Arabic)'}</span>
              {multiline ? (
                <textarea dir="rtl" rows="4" value={valAr} onInput={(e) => setValAr(e.target.value)} style={inputStyle} />
              ) : (
                <input dir="rtl" value={valAr} onInput={(e) => setValAr(e.target.value)} style={inputStyle} />
              )}
            </label>
            <label style={labelStyle}>
              <span>{isAr ? 'النص (إنجليزي)' : 'Text (English)'}</span>
              {multiline ? (
                <textarea dir="ltr" rows="4" value={valEn} onInput={(e) => setValEn(e.target.value)} style={inputStyle} />
              ) : (
                <input dir="ltr" value={valEn} onInput={(e) => setValEn(e.target.value)} style={inputStyle} />
              )}
            </label>
          </div>
        </SiteContentModal>
      )}
    </>
  );
}

export function EditableImage({
  contentKey,
  lang = 'ar',
  fallbackSrc,
  className = '',
  alt = '',
  style,
  label,
}) {
  const isAr = lang === 'ar';
  const { hasPermission } = useAuth();
  const canEdit = typeof hasPermission === 'function' && hasPermission('edit:site_content');
  const item = useSiteContentItem(contentKey);
  const src = item?.media_url && isSafeUrl(item.media_url) ? item.media_url : fallbackSrc;

  const [hovered, setHovered] = useState(false);
  const [open, setOpen] = useState(false);
  const [urlVal, setUrlVal] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);

  if (!canEdit) {
    return <img src={src} className={className} alt={alt} style={style} />;
  }

  const openEditor = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setUrlVal(item?.media_url || '');
    setErr('');
    setOpen(true);
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
    if (!allowed.includes(String(file.type || '').toLowerCase())) {
      setErr(isAr ? 'الرجاء اختيار صورة (JPG, PNG, WebP, GIF, AVIF)' : 'Please choose a JPG, PNG, WebP, GIF, or AVIF image');
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErr(isAr ? 'حجم الصورة يجب أن يكون أقل من 10 ميجابايت' : 'Image size must be under 10 MB');
      if (fileRef.current) fileRef.current.value = '';
      return;
    }
    setUploading(true);
    setErr('');
    try {
      const publicUrl = await uploadFileToR2(file, 'site-content');
      if (publicUrl) setUrlVal(publicUrl);
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل رفع الصورة' : 'Upload failed'));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSave = async () => {
    const trimmed = urlVal.trim();
    if (trimmed && !isSafeUrl(trimmed)) {
      setErr(isAr ? 'رابط الصورة غير صالح' : 'Invalid image URL');
      return;
    }
    setSaving(true);
    setErr('');
    try {
      await saveSiteContent({ key: contentKey, media_url: trimmed || null });
      setOpen(false);
    } catch (error) {
      setErr(error?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setErr('');
    try {
      await resetSiteContent(contentKey);
      setOpen(false);
    } catch (error) {
      setErr(error?.message || 'Reset failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={{ position: 'relative', display: 'inline-block', width: '100%', height: '100%' }}
      >
        <img
          src={src}
          className={className}
          alt={alt}
          style={{
            ...(style || {}),
            outline: hovered ? '3px dashed #15b47a' : 'none',
            outlineOffset: '-3px',
          }}
        />
        {hovered && (
          <button
            type="button"
            onClick={openEditor}
            title={isAr ? 'تغيير الصورة' : 'Change image'}
            aria-label={isAr ? `تغيير ${label || contentKey}` : `Change ${label || contentKey}`}
            style={{
              position: 'absolute',
              inset: '50% auto auto 50%',
              transform: 'translate(-50%, -50%)',
              zIndex: 40,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '10px 16px',
              borderRadius: '999px',
              border: '2px solid rgba(255,255,255,0.6)',
              background: 'rgba(11, 40, 73, 0.9)',
              color: '#fff',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
              whiteSpace: 'nowrap',
            }}
          >
            <Camera size={16} />
            <span>{isAr ? 'تغيير الصورة' : 'Change Photo'}</span>
          </button>
        )}
      </div>

      {open && (
        <SiteContentModal
          title={label || (isAr ? 'تغيير الصورة' : 'Change Image')}
          isAr={isAr}
          onClose={() => setOpen(false)}
          onSave={handleSave}
          onReset={handleReset}
          hasOverride={Boolean(item)}
          saving={saving || uploading}
          error={err}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {isSafeUrl(urlVal || fallbackSrc) && (
              <div style={{ textAlign: 'center' }}>
                <img
                  src={isSafeUrl(urlVal) ? urlVal : fallbackSrc}
                  alt=""
                  style={{ width: '110px', height: '110px', borderRadius: '50%', objectFit: 'cover', border: '2px solid #0b2849' }}
                />
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} style={{ display: 'none' }} />
            <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} style={{ ...primaryBtnStyle, alignSelf: 'center', background: '#0c8774' }}>
              {uploading ? (isAr ? 'جاري رفع الصورة...' : 'Uploading...') : (isAr ? 'رفع صورة من الجهاز' : 'Upload from Device')}
            </button>
            <label style={labelStyle}>
              <span>{isAr ? 'أو الصق رابط صورة (https://...)' : 'Or paste an image URL (https://...)'}</span>
              <input dir="ltr" value={urlVal} onInput={(e) => setUrlVal(e.target.value)} placeholder="https://..." style={inputStyle} />
            </label>
          </div>
        </SiteContentModal>
      )}
    </>
  );
}

const labelStyle = { display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px', fontWeight: 700, color: '#0b2849' };
const inputStyle = { width: '100%', padding: '9px 11px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '14px', boxSizing: 'border-box', color: '#0b2849', background: '#fff' };
const primaryBtnStyle = { padding: '8px 16px', borderRadius: '8px', border: 'none', background: '#0b2849', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' };
const secondaryBtnStyle = { padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', color: '#0b2849', fontWeight: 600, fontSize: '13px', cursor: 'pointer' };

