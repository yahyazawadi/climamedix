import { useState, useEffect } from 'preact/hooks';
import { Layers, BookOpen, ClipboardList, Users, ExternalLink, AlertCircle, FolderOpen } from 'lucide-preact';
import { fetchFellowships } from './fellowshipsService';
import { FellowshipProgramsSection } from './FellowshipProgramsSection';
import { ApplicationFormBuilder } from './ApplicationFormBuilder';
import { ApplicantReviewPanel } from './ApplicantReviewPanel';
import { CourseReuseLinker } from './CourseReuseLinker';
import { PageBanner } from '../shared/components/PageBanner';

const TABS = [
  { id: 'programmes', ar: 'البرامج والدفعات', en: 'Programmes & Cohorts', Icon: Layers },
  { id: 'courses', ar: 'المساقات المرتبطة', en: 'Linked Courses', Icon: BookOpen },
  { id: 'form', ar: 'نموذج التقديم', en: 'Form Builder', Icon: ClipboardList },
  { id: 'applications', ar: 'الطلبات والمراجعة', en: 'Applications & Review', Icon: Users },
];

export function FellowshipAdminDashboard({ lang = 'en', onNavigate }) {
  const isAr = lang === 'ar';
  const fontFamily = isAr ? 'Tajawal, sans-serif' : 'Outfit, sans-serif';
  const [tab, setTab] = useState('programmes'); // 'programmes' | 'courses' | 'form' | 'applications'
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
    <main
      dir={isAr ? 'rtl' : 'ltr'}
      style={{ minHeight: '100vh', background: '#f8fafc', paddingBottom: '72px', fontFamily }}
    >
      <PageBanner
        eyebrow={isAr ? 'لوحة الإدارة · الزمالات' : 'Admin Portal · Fellowships'}
        title={isAr ? 'إدارة الزمالات والدفعات' : 'Fellowships Admin'}
        subtitle={
          isAr
            ? 'أنشئ البرامج والدفعات، خصّص نموذج التقديم، وراجع المتقدمين وصدّر CSV.'
            : 'Manage programmes, cohorts, structured application forms, applicant reviews, and CSV exports.'
        }
        maxWidth="1140px"
      >
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('fellowships')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              padding: '9px 18px',
              borderRadius: '10px',
              border: '1px solid rgba(255,255,255,0.45)',
              background: 'rgba(255,255,255,0.16)',
              color: '#fff',
              fontWeight: 700,
              fontSize: '13.5px',
              cursor: 'pointer',
              fontFamily,
              transition: 'background 0.2s ease',
            }}
          >
            <ExternalLink size={15} />
            <span>{isAr ? 'عرض الصفحة العامة' : 'View Public Page'}</span>
          </button>
        )}
      </PageBanner>

      <div style={{ maxWidth: '1140px', margin: '28px auto 0', padding: '0 20px', boxSizing: 'border-box' }}>
        {/* Segmented Tab Bar */}
        <div
          style={{
            display: 'flex',
            gap: '6px',
            flexWrap: 'wrap',
            background: '#ffffff',
            padding: '6px',
            borderRadius: '14px',
            border: '1px solid rgba(11, 40, 73, 0.08)',
            boxShadow: '0 4px 20px rgba(11, 40, 73, 0.04)',
            marginBottom: '20px',
          }}
        >
          {TABS.map(({ id, ar, en, Icon }) => {
            const isActive = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                style={{
                  flex: '1 1 160px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  padding: '11px 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: isActive ? '#0b2849' : 'transparent',
                  color: isActive ? '#ffffff' : '#475569',
                  fontWeight: isActive ? 700 : 600,
                  fontSize: '14px',
                  fontFamily,
                  cursor: 'pointer',
                  boxShadow: isActive ? '0 4px 12px rgba(11, 40, 73, 0.16)' : 'none',
                  transition: 'all 0.2s ease',
                }}
              >
                <Icon size={16} strokeWidth={2.2} color={isActive ? '#15b47a' : '#64748b'} />
                <span>{isAr ? ar : en}</span>
              </button>
            );
          })}
        </div>

        {err && (
          <div
            role="alert"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '12px 16px',
              borderRadius: '12px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#991b1b',
              marginBottom: '20px',
              fontSize: '13.5px',
              fontWeight: 600,
            }}
          >
            <AlertCircle size={18} />
            <span>{err}</span>
          </div>
        )}

        {tab === 'programmes' && <FellowshipProgramsSection lang={lang} embedded />}

        {(tab === 'courses' || tab === 'form' || tab === 'applications') && (
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              padding: '24px',
              border: '1px solid rgba(11, 40, 73, 0.08)',
              boxShadow: '0 4px 20px rgba(11, 40, 73, 0.05)',
              display: 'flex',
              flexDirection: 'column',
              gap: '20px',
            }}
          >
            {allCohorts.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '10px',
                  padding: '40px 20px',
                  textAlign: 'center',
                  color: '#64748b',
                  background: '#f8fafc',
                  borderRadius: '12px',
                  border: '1px dashed rgba(11, 40, 73, 0.16)',
                }}
              >
                <FolderOpen size={34} color="#94a3b8" strokeWidth={1.6} />
                <p style={{ margin: 0, fontSize: '14.5px', fontWeight: 600, color: '#334155' }}>
                  {isAr ? 'أنشئ دفعة أولاً من تبويب البرامج والدفعات.' : 'Create a cohort first in the Programmes & Cohorts tab.'}
                </p>
              </div>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                    padding: '14px 16px',
                    background: '#f8fafc',
                    borderRadius: '12px',
                    border: '1px solid rgba(11, 40, 73, 0.08)',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      fontWeight: 700,
                      color: '#0b2849',
                      fontSize: '14px',
                      flexWrap: 'wrap',
                      width: '100%',
                    }}
                  >
                    <span>{isAr ? 'اختر الدفعة:' : 'Select cohort:'}</span>
                    <select
                      value={selectedCohortId}
                      onChange={(e) => setSelectedCohortId(e.target.value)}
                      style={{
                        flex: '1 1 260px',
                        maxWidth: '460px',
                        padding: '9px 14px',
                        borderRadius: '10px',
                        border: '1px solid rgba(11, 40, 73, 0.18)',
                        background: '#ffffff',
                        color: '#0b2849',
                        fontSize: '13.5px',
                        fontWeight: 600,
                        fontFamily,
                        outline: 'none',
                      }}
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
                </div>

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

