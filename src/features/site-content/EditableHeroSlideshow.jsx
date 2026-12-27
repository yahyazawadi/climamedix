import { useState, useEffect, useRef } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { useAuth } from '../auth/hooks/useAuth';
import { uploadFileToR2 } from '../../utils/s3Client';
import { useSiteContentItem, saveSiteContent, resetSiteContent } from './siteContentStore';

const SLIDESHOW_KEY = 'home.hero.doctor_images';
const LEGACY_KEY = 'home.hero.doctor_image';
const INTERVAL_MS = 4500;

function isSafeUrl(value) {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function parseUrlList(raw) {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((u) => typeof u === 'string' && isSafeUrl(u));
    }
  } catch {
    // ignore malformed JSON
  }
  return [];
}

export function EditableHeroSlideshow({
  lang = 'ar',
  fallbackSrc,
  className = '',
  alt = '',
}) {
  const isAr = lang === 'ar';
  const { hasPermission } = useAuth();
  const canEdit = typeof hasPermission === 'function' && hasPermission('edit:site_content');

  const listItem = useSiteContentItem(SLIDESHOW_KEY);
  const legacyItem = useSiteContentItem(LEGACY_KEY);

  const savedUrls = parseUrlList(listItem?.value_ar || listItem?.value_en);
  const legacyUrl = legacyItem?.media_url && isSafeUrl(legacyItem.media_url) ? legacyItem.media_url : null;
  const images = savedUrls.length > 0 ? savedUrls : [legacyUrl || fallbackSrc];

  const [activeIdx, setActiveIdx] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [open, setOpen] = useState(false);
  const [draftUrls, setDraftUrls] = useState([]);
  const [pasteUrl, setPasteUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);

  const safeIdx = activeIdx % images.length;

  useEffect(() => {
    if (images.length <= 1 || open) return undefined;
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % images.length);
    }, INTERVAL_MS);
    return () => clearInterval(timer);
  }, [images.length, open]);

  const openEditor = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDraftUrls(savedUrls.length > 0 ? [...savedUrls] : (legacyUrl ? [legacyUrl] : []));
    setPasteUrl('');
    setErr('');
    setOpen(true);
  };

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
    setUploading(true);
    setErr('');
    try {
      const added = [];
      for (const file of files) {
        if (!allowed.includes(String(file.type || '').toLowerCase())) {
          setErr(isAr ? 'الرجاء اختيار صور فقط (JPG, PNG, WebP, GIF, AVIF)' : 'Please select image files only (JPG, PNG, WebP, GIF, AVIF)');
          continue;
        }
        if (file.size > 10 * 1024 * 1024) {
          setErr(isAr ? 'حجم كل صورة يجب أن يكون أقل من 10 ميجابايت' : 'Each image must be under 10 MB');
          continue;
        }
        const url = await uploadFileToR2(file, 'site-content');
        if (url && isSafeUrl(url)) added.push(url);
      }
      if (added.length) setDraftUrls((prev) => [...prev, ...added]);
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل رفع الصورة' : 'Upload failed'));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleAddPaste = () => {
    const trimmed = pasteUrl.trim();
    if (!trimmed) return;
    if (!isSafeUrl(trimmed)) {
      setErr(isAr ? 'رابط الصورة غير صالح' : 'Invalid image URL');
      return;
    }
    setDraftUrls((prev) => [...prev, trimmed]);
    setPasteUrl('');
    setErr('');
  };

  const move = (idx, dir) => {
    setDraftUrls((prev) => {
      const next = [...prev];
      const target = idx + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return next;
    });
  };

  const handleSave = async () => {
    setSaving(true);
    setErr('');
    try {
      const serialized = JSON.stringify(draftUrls);
      if (draftUrls.length === 0) {
        await resetSiteContent(SLIDESHOW_KEY);
      } else {
        await saveSiteContent({
          key: SLIDESHOW_KEY,
          value_ar: serialized,
          value_en: serialized,
        });
      }
      setActiveIdx(0);
      setOpen(false);
    } catch (error) {
      setErr(error?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ position: 'relative', width: '100%', height: '100%' }}
    >
      <div style={{ position: 'relative', width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden' }}>
        {images.map((src, i) => (
          <img
            key={`${src}-${i}`}
            src={src}
            alt={i === safeIdx ? alt : ''}
            className={className}
            aria-hidden={i !== safeIdx}
            style={{
              position: i === 0 ? 'relative' : 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: i === safeIdx ? 1 : 0,
              transition: 'opacity 0.9s ease-in-out',
              pointerEvents: 'none',
            }}
          />
        ))}
      </div>

      {images.length > 1 && (
        <div
          aria-label={isAr ? 'صور الواجهة' : 'Hero slides'}
          style={{
            position: 'absolute',
            bottom: '12px',
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'flex',
            gap: '6px',
            zIndex: 4,
            background: 'rgba(11, 40, 73, 0.45)',
            padding: '4px 8px',
            borderRadius: '999px',
          }}
        >
          {images.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setActiveIdx(i)}
              aria-label={`${isAr ? 'صورة' : 'Slide'} ${i + 1}`}
              style={{
                width: i === safeIdx ? '18px' : '8px',
                height: '8px',
                borderRadius: '999px',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
                background: i === safeIdx ? '#fff' : 'rgba(255,255,255,0.55)',
                transition: 'all 0.25s ease',
              }}
            />
          ))}
        </div>
      )}

      {canEdit && hovered && (
        <button
          type="button"
          onClick={openEditor}
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 6,
            background: 'rgba(11, 40, 73, 0.88)',
            color: '#fff',
            border: '1px solid rgba(255,255,255,0.3)',
            borderRadius: '999px',
            padding: '8px 16px',
            fontSize: '13px',
            fontWeight: 700,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            boxShadow: '0 8px 20px rgba(0,0,0,0.3)',
          }}
        >
          {isAr ? 'تعديل صور الواجهة' : 'Edit Hero Slideshow'}
        </button>
      )}

      {open && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          dir={isAr ? 'rtl' : 'ltr'}
          onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 6000,
            background: 'rgba(11, 27, 34, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div style={{ background: '#fff', borderRadius: '18px', width: '100%', maxWidth: '620px', maxHeight: '90vh', overflowY: 'auto', padding: '24px', color: '#0b2849', boxShadow: '0 24px 64px rgba(0,0,0,0.28)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, fontSize: '19px', fontWeight: 800 }}>
                {isAr ? 'صور الواجهة الرئيسية المتحركة' : 'Homepage Hero Slideshow'}
              </h3>
              <button type="button" onClick={() => setOpen(false)} style={smallBtn}>
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            </div>

            {err && (
              <div style={{ background: '#fee2e2', color: '#991b1b', padding: '8px 12px', borderRadius: '8px', marginBottom: '12px', fontSize: '13px' }}>
                {err}
              </div>
            )}

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              <input ref={fileRef} type="file" accept="image/*" multiple onChange={handleUpload} style={{ display: 'none' }} />
              <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} style={{ ...primaryBtn, background: '#016c7f' }}>
                {uploading ? (isAr ? 'جاري الرفع...' : 'Uploading...') : (isAr ? '+ رفع صورة أو أكثر' : '+ Upload Photo(s)')}
              </button>
            </div>

            <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
              <input
                value={pasteUrl}
                onInput={(e) => setPasteUrl(e.target.value)}
                placeholder={isAr ? 'أو الصق رابط صورة: https://...' : 'Or paste an image URL: https://...'}
                style={{ flex: 1, padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px' }}
              />
              <button type="button" onClick={handleAddPaste} style={smallBtn}>
                {isAr ? 'إضافة' : 'Add'}
              </button>
            </div>

            {draftUrls.length === 0 ? (
              <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 16px' }}>
                {isAr ? 'لا توجد صور مخصصة حالياً — سيتم عرض الصورة الافتراضية.' : 'No custom photos yet — default image will be shown.'}
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '16px' }}>
                {draftUrls.map((url, idx) => (
                  <div key={`${url}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
                    <img src={url} alt="" style={{ width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
                    <span style={{ flex: 1, fontSize: '12px', color: '#475569', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{url}</span>
                    <button type="button" disabled={idx === 0} onClick={() => move(idx, -1)} style={smallBtn}>↑</button>
                    <button type="button" disabled={idx === draftUrls.length - 1} onClick={() => move(idx, 1)} style={smallBtn}>↓</button>
                    <button type="button" onClick={() => setDraftUrls((p) => p.filter((_, i) => i !== idx))} style={{ ...smallBtn, color: '#b91c1c', borderColor: '#fecaca' }}>
                      {isAr ? 'حذف' : 'Remove'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => setOpen(false)} style={smallBtn}>{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button type="button" disabled={saving || uploading} onClick={handleSave} style={primaryBtn}>
                {saving ? (isAr ? 'جاري الحفظ...' : 'Saving...') : (isAr ? 'حفظ' : 'Save')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

const primaryBtn = { background: '#0b2849', color: '#fff', border: 'none', borderRadius: '10px', padding: '9px 16px', fontSize: '13px', fontWeight: 700, cursor: 'pointer' };
const smallBtn = { background: '#fff', color: '#0b2849', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '6px 10px', fontSize: '12px', fontWeight: 600, cursor: 'pointer' };

