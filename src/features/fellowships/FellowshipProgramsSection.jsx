import { useState, useEffect, useRef } from 'preact/hooks';
import { useAuth } from '../auth/hooks/useAuth';
import { uploadFileToR2 } from '../../utils/s3Client';
import { fetchFellowships, fellowshipAction } from './fellowshipsService';

const TYPE_LABELS = {
  multidisciplinary: { ar: 'متعدد التخصصات', en: 'Multidisciplinary' },
  discipline_specific: { ar: 'تخصصي', en: 'Discipline-Specific' },
  thematic: { ar: 'موضوعي', en: 'Thematic' },
};

const STATUS_LABELS = {
  draft: { ar: 'مسودة', en: 'Draft', bg: '#f1f5f9', color: '#475569' },
  upcoming: { ar: 'قريباً', en: 'Upcoming', bg: '#e0f2fe', color: '#0369a1' },
  open: { ar: 'التقديم مفتوح', en: 'Open', bg: '#dcfce7', color: '#166534' },
  active: { ar: 'نشطة', en: 'Active', bg: '#fef3c7', color: '#92400e' },
  completed: { ar: 'مكتملة', en: 'Completed', bg: '#e8f6f0', color: '#0e8a5c' },
  archived: { ar: 'مؤرشفة', en: 'Archived', bg: '#f3f4f6', color: '#6b7280' },
};

export function FellowshipProgramsSection({ lang, embedded = false }) {
  const isAr = lang === 'ar';
  const { hasPermission } = useAuth();
  const canManage =
    typeof hasPermission === 'function' &&
    (hasPermission('manage:fellowships') || hasPermission('manage:disciplines'));

  const [fellowships, setFellowships] = useState([]);
  const [disciplines, setDisciplines] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const [newF, setNewF] = useState({ name_ar: '', name_en: '', type: 'multidisciplinary', description_ar: '', description_en: '', cover_url: '', is_published: true });
  const [uploadingCover, setUploadingCover] = useState(false);
  const coverInputRef = useRef(null);
  const [newC, setNewC] = useState({ fellowship_id: '', cohort_label: '2027', status: 'upcoming', available_seats: '' });
  const [newD, setNewD] = useState({ name_ar: '', name_en: '' });

  const loadReqIdRef = useRef(0);
  const load = async () => {
    const reqId = ++loadReqIdRef.current;
    try {
      const data = await fetchFellowships({ includeDrafts: canManage });
      if (reqId !== loadReqIdRef.current) return;
      setFellowships(data.fellowships || []);
      setDisciplines(data.disciplines || []);
      setErr('');
    } catch (error) {
      if (reqId !== loadReqIdRef.current) return;
      setErr(error?.message || (isAr ? 'تعذر تحميل برامج الزمالة.' : 'Failed to load fellowships.'));
    } finally {
      if (reqId === loadReqIdRef.current) setLoaded(true);
    }
  };

  useEffect(() => {
    load();
    return () => {
      loadReqIdRef.current += 1;
    };
  }, [canManage]);

  const handleCreateFellowship = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await fellowshipAction('POST', { action: 'create_fellowship', ...newF });
      setNewF({ name_ar: '', name_en: '', type: 'multidisciplinary', description_ar: '', description_en: '', cover_url: '', is_published: true });
      if (coverInputRef.current) coverInputRef.current.value = '';
      setMsg(isAr ? 'تم إنشاء الزمالة بنجاح.' : 'Fellowship created.');
      await load();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
    if (!allowed.includes(String(file.type || '').toLowerCase())) {
      setErr(isAr ? 'الرجاء اختيار صورة فقط (JPG, PNG, WebP, GIF, AVIF)' : 'Please choose a JPG, PNG, WebP, GIF, or AVIF image');
      if (coverInputRef.current) coverInputRef.current.value = '';
      return;
    }
    setUploadingCover(true);
    setErr('');
    try {
      const url = await uploadFileToR2(file, 'site-content');
      if (url) setNewF((p) => ({ ...p, cover_url: url }));
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل رفع الصورة' : 'Cover upload failed'));
    } finally {
      setUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleCreateCohort = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    if (newC.available_seats !== '' && Number(newC.available_seats) < 0) {
      setErr(isAr ? 'عدد المقاعد لا يمكن أن يكون سالباً.' : 'Available seats cannot be negative.');
      return;
    }
    try {
      await fellowshipAction('POST', {
        action: 'create_cohort',
        fellowship_id: newC.fellowship_id,
        cohort_label: newC.cohort_label,
        status: newC.status,
        available_seats: newC.available_seats ? Number(newC.available_seats) : undefined,
      });
      setNewC({ fellowship_id: newC.fellowship_id, cohort_label: '', status: 'upcoming', available_seats: '' });
      setMsg(isAr ? 'تمت إضافة الدفعة بنجاح.' : 'Cohort added.');
      await load();
    } catch (error) {
      setErr(error.message);
    }
  };

  const handleCreateDiscipline = async (e) => {
    e.preventDefault();
    setErr('');
    setMsg('');
    try {
      await fellowshipAction('POST', { action: 'create_discipline', ...newD });
      setNewD({ name_ar: '', name_en: '' });
      setMsg(isAr ? 'تمت إضافة التخصص بنجاح.' : 'Discipline added.');
      await load();
    } catch (error) {
      setErr(error.message);
    }
  };

  if (!loaded || (fellowships.length === 0 && !canManage)) return null;

  const cardContent = (
    <div
      className={embedded ? undefined : 'au-card'}
      style={
        embedded
          ? {
              background: '#ffffff',
              borderRadius: '16px',
              padding: '24px',
              border: '1px solid rgba(11, 40, 73, 0.08)',
              boxShadow: '0 4px 20px rgba(11, 40, 73, 0.05)',
              fontFamily: isAr ? 'Tajawal, sans-serif' : 'Outfit, sans-serif',
            }
          : undefined
      }
    >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '20px' }}>
            <div>
              <h2
                className={embedded ? undefined : 'au-heading'}
                style={
                  embedded
                    ? { margin: 0, fontSize: '20px', fontWeight: 800, color: '#0b2849' }
                    : { margin: 0 }
                }
              >
                {isAr ? 'برامج الزمالة والدفعات' : 'Fellowship Programmes & Cohorts'}
              </h2>
              {disciplines.length > 0 && (
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' }}>
                  {disciplines.map((d) => (
                    <span key={d.id} style={{ fontSize: '12px', padding: '4px 12px', borderRadius: '999px', background: 'rgba(12, 135, 116, 0.09)', color: '#0c8774', fontWeight: 700, border: '1px solid rgba(12, 135, 116, 0.18)' }}>
                      {isAr ? d.name_ar : d.name_en}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => setShowAdmin((v) => !v)}
                style={{
                  background: showAdmin ? '#f1f5f9' : 'linear-gradient(135deg, #0c8774 0%, #004c6d 100%)',
                  color: showAdmin ? '#0b2849' : '#fff',
                  border: showAdmin ? '1px solid rgba(11, 40, 73, 0.14)' : 'none',
                  borderRadius: '10px',
                  padding: '10px 18px',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: showAdmin ? 'none' : '0 4px 12px rgba(0, 76, 109, 0.18)',
                  transition: 'all 0.2s ease',
                  fontFamily: isAr ? 'Tajawal, sans-serif' : 'Outfit, sans-serif',
                }}
              >
                {showAdmin
                  ? (isAr ? 'إغلاق لوحة الزمالات' : 'Close Manager')
                  : (isAr ? 'إدارة الزمالات والتخصصات' : 'Manage Fellowships')}
              </button>
            )}
          </div>

          {err && !showAdmin && (
            <div role="alert" style={{ background: '#fee2e2', color: '#991b1b', padding: '10px 14px', borderRadius: '8px', marginBottom: '14px', fontSize: '13.5px', fontWeight: 600 }}>
              {err}
            </div>
          )}

          {canManage && showAdmin && (
            <div style={{ background: '#f8fafc', border: '1px solid rgba(11, 40, 73, 0.08)', borderRadius: '14px', padding: '18px', marginBottom: '20px' }}>
              {msg && <div style={{ background: '#dcfce7', color: '#166534', padding: '8px 12px', borderRadius: '8px', marginBottom: '10px', fontSize: '13px', fontWeight: 600 }}>{msg}</div>}
              {err && <div style={{ background: '#fee2e2', color: '#991b1b', padding: '8px 12px', borderRadius: '8px', marginBottom: '10px', fontSize: '13px', fontWeight: 600 }}>{err}</div>}

              <form onSubmit={handleCreateFellowship} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '14px' }}>
                <strong style={{ gridColumn: '1 / -1', fontSize: '14px', color: '#0b2849' }}>{isAr ? 'إنشاء زمالة جديدة' : 'Create Fellowship'}</strong>
                <input style={inp} placeholder={isAr ? 'الاسم (عربي)' : 'Name (AR)'} value={newF.name_ar} onInput={(e) => setNewF((p) => ({ ...p, name_ar: e.target.value }))} required={isAr && !newF.name_en} />
                <input style={inp} placeholder={isAr ? 'الاسم (إنجليزي)' : 'Name (EN)'} value={newF.name_en} onInput={(e) => setNewF((p) => ({ ...p, name_en: e.target.value }))} required={!isAr && !newF.name_ar} />
                <select style={inp} value={newF.type} onChange={(e) => setNewF((p) => ({ ...p, type: e.target.value }))}>
                  <option value="multidisciplinary">{isAr ? 'متعدد التخصصات' : 'Multidisciplinary'}</option>
                  <option value="discipline_specific">{isAr ? 'تخصصي' : 'Discipline-Specific'}</option>
                  <option value="thematic">{isAr ? 'موضوعي' : 'Thematic'}</option>
                </select>
                <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input ref={coverInputRef} type="file" accept="image/*" onChange={handleCoverUpload} style={{ display: 'none' }} />
                  <button type="button" disabled={uploadingCover} onClick={() => coverInputRef.current?.click()} style={{ ...btn, background: '#0b2849' }}>
                    {uploadingCover ? (isAr ? 'جاري رفع الصورة...' : 'Uploading...') : (isAr ? '+ صورة إعلان الزمالة' : '+ Announcement Image')}
                  </button>
                  <input
                    style={{ ...inp, flex: 1, minWidth: '180px' }}
                    placeholder={isAr ? 'أو الصق رابط صورة (اختياري): https://...' : 'Or paste image URL (optional): https://...'}
                    value={newF.cover_url}
                    onInput={(e) => setNewF((p) => ({ ...p, cover_url: e.target.value }))}
                  />
                  {newF.cover_url && (
                    <img src={newF.cover_url} alt="" style={{ width: '48px', height: '32px', objectFit: 'cover', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                  )}
                </div>
                <button type="submit" disabled={uploadingCover} style={btn}>{isAr ? 'إضافة زمالة' : 'Add Fellowship'}</button>
              </form>

              {fellowships.length > 0 && (
                <form onSubmit={handleCreateCohort} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', marginBottom: '14px' }}>
                  <strong style={{ gridColumn: '1 / -1', fontSize: '14px', color: '#0b2849' }}>{isAr ? 'إضافة دفعة جديدة' : 'Add Cohort'}</strong>
                  <select style={inp} value={newC.fellowship_id} onChange={(e) => setNewC((p) => ({ ...p, fellowship_id: e.target.value }))} required>
                    <option value="">{isAr ? 'اختر الزمالة...' : 'Select fellowship...'}</option>
                    {fellowships.map((f) => <option key={f.id} value={f.id}>{isAr ? (f.name_ar || f.name_en) : (f.name_en || f.name_ar)}</option>)}
                  </select>
                  <input style={inp} placeholder={isAr ? 'اسم الدفعة (مثال: 2027)' : 'Cohort (e.g. 2027)'} value={newC.cohort_label} onInput={(e) => setNewC((p) => ({ ...p, cohort_label: e.target.value }))} required />
                  <select style={inp} value={newC.status} onChange={(e) => setNewC((p) => ({ ...p, status: e.target.value }))}>
                    <option value="upcoming">{isAr ? 'قريباً' : 'Upcoming'}</option>
                    <option value="open">{isAr ? 'مفتوح' : 'Open'}</option>
                    <option value="active">{isAr ? 'نشطة' : 'Active'}</option>
                    <option value="completed">{isAr ? 'مكتملة' : 'Completed'}</option>
                  </select>
                  <input type="number" style={inp} placeholder={isAr ? 'عدد المقاعد' : 'Seats'} value={newC.available_seats} onInput={(e) => setNewC((p) => ({ ...p, available_seats: e.target.value }))} />
                  <button type="submit" style={btn}>{isAr ? 'إضافة دفعة' : 'Add Cohort'}</button>
                </form>
              )}

              <form onSubmit={handleCreateDiscipline} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                <strong style={{ gridColumn: '1 / -1', fontSize: '14px', color: '#0b2849' }}>{isAr ? 'إضافة تخصص صحي جديد' : 'Add Healthcare Discipline'}</strong>
                <input style={inp} placeholder={isAr ? 'التخصص (عربي)' : 'Discipline (AR)'} value={newD.name_ar} onInput={(e) => setNewD((p) => ({ ...p, name_ar: e.target.value }))} required />
                <input style={inp} placeholder={isAr ? 'التخصص (إنجليزي)' : 'Discipline (EN)'} value={newD.name_en} onInput={(e) => setNewD((p) => ({ ...p, name_en: e.target.value }))} required />
                <button type="submit" style={btn}>{isAr ? 'إضافة تخصص' : 'Add Discipline'}</button>
              </form>
            </div>
          )}

          {fellowships.length === 0 ? (
            <p className={embedded ? undefined : 'au-body'} style={{ color: '#64748b', margin: 0, fontSize: '14px' }}>
              {isAr ? 'لا توجد زمالات مضافة في النظام بعد.' : 'No fellowship programmes added yet.'}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {fellowships.map((f) => (
                <div key={f.id} style={{ border: '1px solid rgba(11,40,73,0.08)', borderRadius: '14px', overflow: 'hidden', background: embedded ? '#f8fafc' : '#fff', transition: 'border-color 0.2s ease' }}>
                  {f.cover_url && (
                    <img
                      src={f.cover_url}
                      alt={isAr ? (f.name_ar || f.name_en) : (f.name_en || f.name_ar)}
                      loading="lazy"
                      style={{ width: '100%', maxHeight: '240px', objectFit: 'cover', display: 'block' }}
                    />
                  )}
                  <div style={{ padding: '18px 20px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800, color: '#0b2849' }}>
                      {isAr ? (f.name_ar || f.name_en) : (f.name_en || f.name_ar)}
                    </h3>
                    <span style={{ fontSize: '12px', fontWeight: 700, padding: '4px 12px', borderRadius: '999px', background: 'rgba(11, 40, 73, 0.06)', color: '#0b2849' }}>
                      {TYPE_LABELS[f.type]?.[isAr ? 'ar' : 'en'] || f.type}
                    </span>
                  </div>
                  {(f.description_ar || f.description_en) && (
                    <p style={{ margin: '8px 0 12px', fontSize: '14px', color: '#475569', lineHeight: 1.65 }}>
                      {isAr ? (f.description_ar || f.description_en) : (f.description_en || f.description_ar)}
                    </p>
                  )}
                  {(f.cohorts || []).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '10px' }}>
                      {f.cohorts.map((c) => {
                        const st = STATUS_LABELS[c.status] || STATUS_LABELS.upcoming;
                        return (
                          <div key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', padding: '7px 12px', borderRadius: '10px', border: '1px solid rgba(11,40,73,0.08)', background: '#fff', fontSize: '13px' }}>
                            <strong style={{ color: '#0b2849' }}>{isAr ? `دفعة ${c.cohort_label}` : `${c.cohort_label} Cohort`}</strong>
                            <span style={{ padding: '2px 8px', borderRadius: '999px', background: st.bg, color: st.color, fontSize: '11.5px', fontWeight: 700 }}>
                              {isAr ? st.ar : st.en}
                            </span>
                            {Array.isArray(c.course_requirements) && c.course_requirements.length > 0 && (
                              <span style={{ color: '#475569', fontSize: '12px' }}>
                                {isAr
                                  ? (() => {
                                      const n = c.course_requirements.length;
                                      const mod = n % 100;
                                      if (n === 1) return 'كورس واحد';
                                      if (n === 2) return 'كورسان';
                                      if (mod >= 3 && mod <= 10) return `${n} كورسات`;
                                      if (mod >= 11 && mod <= 99) return `${n} كورساً`;
                                      return `${n} كورس`;
                                    })()
                                  : `${c.course_requirements.length} ${c.course_requirements.length === 1 ? 'course' : 'courses'}`}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  </div>
                </div>
              ))}
            </div>
          )}
    </div>
  );

  if (embedded) return cardContent;

  return (
    <section className="au-section">
      <div className="au-container">{cardContent}</div>
    </section>
  );
}

const inp = { width: '100%', padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', boxSizing: 'border-box', background: '#fff' };
const btn = { background: '#016c7f', color: '#fff', border: 'none', borderRadius: '8px', padding: '8px 14px', fontSize: '13px', fontWeight: 700, cursor: 'pointer' };

