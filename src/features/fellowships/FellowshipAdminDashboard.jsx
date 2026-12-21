import { useState, useEffect } from 'preact/hooks';
import { fetchFellowships } from './fellowshipsService';
import { FellowshipProgramsSection } from './FellowshipProgramsSection';
import { ApplicationFormBuilder } from './ApplicationFormBuilder';
import { ApplicantReviewPanel } from './ApplicantReviewPanel';
import { CourseReuseLinker } from './CourseReuseLinker';

export function FellowshipAdminDashboard({ lang = 'en', onNavigate }) {
  const isAr = lang === 'ar';
  const [tab, setTab] = useState('programmes'); // 'programmes' | 'form' | 'applications'
  const [fellowships, setFellowships] = useState([]);
  const [disciplines, setDisciplines] = useState([]);
  const [selectedCohortId, setSelectedCohortId] = useState('');
  const [err, setErr] = useState('');

  const load = async () => {
    try {
      const data = await fetchFellowships({ includeDrafts: true });
      const list = data.fellowships || [];
      setFellowships(list);
      setDisciplines(data.disciplines || []);
      const allCohorts = list.flatMap((f) => (f.cohorts || []).map((c) => ({ ...c, fellowship: f })));
      if (!selectedCohortId && allCohorts.length > 0) {
        setSelectedCohortId(allCohorts[0].id);
      }
      setErr('');
    } catch (error) {
      setErr(error?.message || (isAr ? 'تعذر تحميل الزمالات.' : 'Failed to load fellowships.'));
    }
  };

  useEffect(() => {
    load();
  }, []);

  const allCohorts = fellowships.flatMap((f) => (f.cohorts || []).map((c) => ({ ...c, fellowship: f })));
  const activeCohort = allCohorts.find((c) => c.id === selectedCohortId) || null;

  return (
    <main dir={isAr ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#f7f8f7', paddingTop: '110px', paddingBottom: '64px' }}>
      <div style={{ maxWidth: '1140px', margin: '0 auto', padding: '0 20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '28px', color: '#0b2849', fontWeight: 800 }}>
              {isAr ? 'إدارة الزمالات والدفعات' : 'Fellowships Admin'}
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '14px', color: '#475569' }}>
              {isAr
                ? 'أنشئ البرامج والدفعات، خصّص نموذج التقديم، وراجع المتقدمين وصدّر CSV.'
                : 'Manage programmes, cohorts, structured application forms, applicant reviews, and CSV exports.'}
            </p>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('fellowships')}
              style={{ padding: '9px 16px', borderRadius: '10px', border: '1px solid #167568', background: '#e1f0e8', color: '#164b40', fontWeight: 700, cursor: 'pointer' }}
            >
              {isAr ? 'عرض الصفحة العامة' : 'View Public Page'}
            </button>
          )}
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px' }}>
          {[
            { id: 'programmes', ar: 'البرامج والدفعات', en: 'Programmes & Cohorts' },
            { id: 'courses', ar: 'المساقات المرتبطة', en: 'Linked Courses' },
            { id: 'form', ar: 'نموذج التقديم', en: 'Form Builder' },
            { id: 'applications', ar: 'الطلبات والمراجعة', en: 'Applications & Review' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              style={{
                padding: '9px 18px',
                borderRadius: '10px',
                border: 'none',
                background: tab === t.id ? '#164b40' : '#fff',
                color: tab === t.id ? '#fff' : '#0b2849',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(11,40,73,0.06)',
              }}
            >
              {isAr ? t.ar : t.en}
            </button>
          ))}
        </div>

        {err && <div role="alert" style={{ padding: '10px 14px', borderRadius: '10px', background: '#fef2f2', color: '#991b1b', marginBottom: '14px', fontSize: '13.5px' }}>{err}</div>}

        {tab === 'programmes' && <FellowshipProgramsSection lang={lang} />}

        {(tab === 'courses' || tab === 'form' || tab === 'applications') && (
          <div style={{ background: '#fff', borderRadius: '16px', padding: '20px', border: '1px solid rgba(11,40,73,0.1)', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {allCohorts.length === 0 ? (
              <div style={{ color: '#475569', fontSize: '14px' }}>
                {isAr ? 'أنشئ دفعة أولاً من تبويب البرامج والدفعات.' : 'Create a cohort first in the Programmes & Cohorts tab.'}
              </div>
            ) : (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontWeight: 700, color: '#0b2849', fontSize: '14px', flexWrap: 'wrap' }}>
                  <span>{isAr ? 'اختر الدفعة:' : 'Select cohort:'}</span>
                  <select
                    value={selectedCohortId}
                    onChange={(e) => setSelectedCohortId(e.target.value)}
                    style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13.5px' }}
                  >
                    {allCohorts.map((c) => {
                      const fName = isAr ? (c.fellowship?.name_ar || c.fellowship?.name_en) : (c.fellowship?.name_en || c.fellowship?.name_ar);
                      return (
                        <option key={c.id} value={c.id}>
                          {fName} — {c.cohort_label} ({c.status})
                        </option>
                      );
                    })}
                  </select>
                </label>

                {tab === 'courses' && activeCohort && (
                  <CourseReuseLinker cohort={activeCohort} disciplines={disciplines} lang={lang} onUpdated={load} />
                )}
                {tab === 'form' && activeCohort && (
                  <ApplicationFormBuilder cohort={activeCohort} lang={lang} onSaved={load} />
                )}
                {tab === 'applications' && activeCohort && (
                  <ApplicantReviewPanel cohort={activeCohort} lang={lang} />
                )}
              </>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

