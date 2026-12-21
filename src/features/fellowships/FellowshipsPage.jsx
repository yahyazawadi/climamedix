import { useState, useEffect } from 'preact/hooks';
import { useAuth } from '../auth/hooks/useAuth';
import { fetchFellowships, fetchMyApplications } from './fellowshipsService';
import { ApplicationFormModal } from './ApplicationFormModal';

const STATUS_STYLE = {
  draft: { bg: '#f1f5f9', color: '#475569', ar: 'مسودة', en: 'Draft' },
  upcoming: { bg: '#e0f2fe', color: '#0369a1', ar: 'قريباً', en: 'Upcoming' },
  open: { bg: '#dcfce7', color: '#166534', ar: 'التقديم مفتوح', en: 'Open' },
  active: { bg: '#fef3c7', color: '#92400e', ar: 'نشطة', en: 'Active' },
  completed: { bg: '#e1f0e8', color: '#164b40', ar: 'مكتملة', en: 'Completed' },
  archived: { bg: '#f3f4f6', color: '#6b7280', ar: 'مؤرشفة', en: 'Archived' },
};

export function FellowshipsPage({ lang = 'en', onNavigate }) {
  const isAr = lang === 'ar';
  const { user, hasPermission } = useAuth();
  const canManage = hasPermission?.('manage:fellowships') || hasPermission?.('manage:disciplines');

  const [fellowships, setFellowships] = useState([]);
  const [disciplines, setDisciplines] = useState([]);
  const [myApps, setMyApps] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [applyTarget, setApplyTarget] = useState(null); // { fellowship, cohort, existing }

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchFellowships({ includeDrafts: false });
      setFellowships(data.fellowships || []);
      setDisciplines(data.disciplines || []);
      if (user) {
        try {
          const apps = await fetchMyApplications();
          setMyApps(Array.isArray(apps) ? apps : []);
        } catch {
          setMyApps([]);
          setError(isAr ? 'تعذر تحميل حالة طلباتك.' : 'Could not load your application statuses.');
        }
      } else {
        setMyApps([]);
      }
    } catch (err) {
      setError(err?.message || (isAr ? 'تعذر تحميل برامج الزمالة.' : 'Failed to load fellowships.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  const appByCohort = {};
  myApps.forEach((a) => { appByCohort[a.cohort_id] = a; });

  return (
    <main dir={isAr ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#f7f8f7', paddingBottom: '72px' }}>
      <div style={{
        background: 'linear-gradient(90deg, #167568 0%, #164b40 100%)',
        padding: '150px 20px 56px 20px',
        color: '#fff',
        textAlign: 'center',
      }}>
        <div style={{ maxWidth: '960px', margin: '0 auto' }}>
          <h1 style={{ margin: '0 0 12px', fontSize: 'clamp(28px, 4vw, 40px)', fontWeight: 800 }}>
            {isAr ? 'برامج الزمالة والدفعات' : 'Fellowship Programmes & Cohorts'}
          </h1>
          <p style={{ margin: '0 auto', maxWidth: '720px', fontSize: '16px', lineHeight: 1.7, color: 'rgba(255,255,255,0.9)' }}>
            {isAr
              ? 'برامج زمالة متعددة التخصصات تجمع بين المساقات التأسيسية ومساري البحث العلمي والتثقيف الصحي.'
              : 'Multidisciplinary fellowships combining foundational learning with Research and Health Education tracks.'}
          </p>
          {onNavigate && (user || canManage) && (
            <div style={{ marginTop: '18px', display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
              {user && (
                <button
                  type="button"
                  onClick={() => onNavigate('fellow-dashboard')}
                  style={{ padding: '10px 20px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.45)', background: 'rgba(255,255,255,0.18)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                >
                  {isAr ? 'لوحة الزميل' : 'Fellow Dashboard'}
                </button>
              )}
              {canManage && (
                <button
                  type="button"
                  onClick={() => onNavigate('admin-fellowships')}
                  style={{ padding: '10px 20px', borderRadius: '10px', border: '1px solid rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.12)', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                >
                  {isAr ? 'إدارة الزمالات' : 'Manage Fellowships'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div style={{ maxWidth: '1060px', margin: '28px auto 0', padding: '0 20px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        <div style={{ padding: '12px 16px', borderRadius: '12px', background: '#e1f0e8', border: '1px solid rgba(22,117,104,0.25)', color: '#164b40', fontSize: '13.5px', lineHeight: 1.6 }}>
          {isAr
            ? 'ملاحظة: التقديم أو القبول أو التخرج من الزمالة مستقل إدارياً عن شراء مساقات الأكاديمية وعن عضوية المجتمع.'
            : 'Note: Applying to, joining, or graduating from a Fellowship is independent from Academy course purchases and Community membership.'}
        </div>

        {error && (
          <div role="alert" style={{ padding: '12px 16px', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '14px' }}>
            {error}
          </div>
        )}

        {loading ? (
          <div style={{ padding: '24px', color: '#475569' }}>{isAr ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : fellowships.length === 0 ? (
          <div style={{ padding: '32px', borderRadius: '16px', background: '#fff', border: '1px solid rgba(11,40,73,0.1)', textAlign: 'center', color: '#475569' }}>
            {isAr ? 'لا توجد برامج زمالة منشورة حالياً.' : 'No published fellowship programmes yet.'}
          </div>
        ) : (
          fellowships.map((f) => {
            const name = isAr ? (f.name_ar || f.name_en) : (f.name_en || f.name_ar);
            const desc = isAr ? (f.description_ar || f.description_en) : (f.description_en || f.description_ar);
            return (
              <div key={f.id} style={{ background: '#fff', borderRadius: '18px', border: '1px solid rgba(11,40,73,0.1)', padding: '24px', boxShadow: '0 6px 20px rgba(11,40,73,0.05)' }}>
                <h2 style={{ margin: '0 0 6px', fontSize: '22px', color: '#0b2849', fontWeight: 800 }}>{name}</h2>
                {desc && <p style={{ margin: '0 0 16px', color: '#334155', fontSize: '14.5px', lineHeight: 1.65 }}>{desc}</p>}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {(f.cohorts || []).map((c) => {
                    const st = STATUS_STYLE[c.status] || STATUS_STYLE.upcoming;
                    const existingApp = appByCohort[c.id] || null;
                    const canApply = c.status === 'open' || (c.status === 'upcoming' && !existingApp);
                    return (
                      <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', padding: '14px 16px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                            <strong style={{ color: '#0b2849', fontSize: '15px' }}>
                              {isAr ? `دفعة ${c.cohort_label}` : `${c.cohort_label} Cohort`}
                            </strong>
                            <span style={{ padding: '2px 10px', borderRadius: '999px', background: st.bg, color: st.color, fontSize: '12px', fontWeight: 700 }}>
                              {isAr ? st.ar : st.en}
                            </span>
                            {existingApp && (
                              <span style={{ padding: '2px 10px', borderRadius: '999px', background: '#e0e7ff', color: '#3730a3', fontSize: '12px', fontWeight: 700 }}>
                                {existingApp.status}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '12.5px', color: '#475569' }}>
                            {c.available_seats !== null && c.available_seats !== undefined && (
                              <span>{isAr ? `المقاعد: ${c.available_seats} · ` : `Seats: ${c.available_seats} · `}</span>
                            )}
                            {c.application_deadline && (
                              <span>{isAr ? `الموعد النهائي: ${String(c.application_deadline).slice(0, 10)}` : `Deadline: ${String(c.application_deadline).slice(0, 10)}`}</span>
                            )}
                          </div>
                        </div>

                        {canApply && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!user) {
                                onNavigate?.('auth');
                                return;
                              }
                              setApplyTarget({ fellowship: f, cohort: c, existing: existingApp });
                            }}
                            style={{ padding: '9px 18px', borderRadius: '10px', border: 'none', background: '#167568', color: '#fff', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer' }}
                          >
                            {existingApp?.status === 'draft'
                              ? (isAr ? 'إكمال المسودة' : 'Continue Draft')
                              : c.status === 'open'
                                ? (isAr ? 'قدّم الآن' : 'Apply Now')
                                : (isAr ? 'حفظ مسودة' : 'Start Draft')}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {applyTarget && (
        <ApplicationFormModal
          fellowship={applyTarget.fellowship}
          cohort={applyTarget.cohort}
          disciplines={disciplines}
          existingApplication={applyTarget.existing}
          lang={lang}
          onClose={() => setApplyTarget(null)}
          onSaved={() => {
            setApplyTarget(null);
            load();
          }}
        />
      )}
    </main>
  );
}

