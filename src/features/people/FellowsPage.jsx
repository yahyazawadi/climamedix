import { useState, useEffect } from 'preact/hooks';
import { PeopleSection } from './PeopleSection';
import { fetchPeople } from './peopleService';
import { FellowshipProgramsSection } from '../fellowships/FellowshipProgramsSection';

export function FellowsPage({ lang, onNavigate }) {
  const isAr = lang === 'ar';
  const [cohorts, setCohorts] = useState([]);
  const [selectedCohort, setSelectedCohort] = useState('all');
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    fetchPeople({ kind: 'fellow' })
      .then((list) => {
        const safeList = Array.isArray(list) ? list : [];
        const unique = Array.from(new Set(safeList.map((p) => p.cohort).filter(Boolean)));
        setCohorts(unique);
      })
      .catch((err) => {
        console.error('Error loading fellows cohorts:', err);
        setLoadError(isAr ? 'تعذر تحميل قائمة الزملاء.' : 'Unable to load fellows list.');
      });
  }, []);

  return (
    <main dir={isAr ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#f8fafc', paddingBottom: '64px' }}>
      {/* ══ SIGNATURE CLIMAMEDIX BANNER ══ */}
      <div
        style={{
          background: 'linear-gradient(90deg, #15b47a 0%, #12a978 5%, #0c8774 23%, #066d71 41%, #025a6e 60%, #004f6d 79%, #004c6d 100%)',
          padding: '150px 20px 56px 20px',
          textAlign: 'center',
          boxShadow: '0 4px 20px rgba(11, 40, 73, 0.1)',
        }}
      >
        <div style={{ maxWidth: '1000px', margin: '0 auto' }}>
          <p style={{ margin: '0 0 8px', fontSize: '13px', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#e8f6f0' }}>
            {isAr ? 'تعلّم · تخصص · اصنع أثراً' : 'Learn. Specialize. Create Impact.'}
          </p>
          <h1 style={{ margin: '0 0 14px', fontSize: 'clamp(28px, 4vw, 40px)', fontWeight: 800, color: '#ffffff', textShadow: '0 2px 4px rgba(0,0,0,0.15)' }}>
            {isAr ? 'زمالات كلايما ميدكس' : 'ClimaMedix Fellowships'}
          </h1>
          <p style={{ margin: '0 auto', maxWidth: '700px', fontSize: 'clamp(14px, 1.8vw, 16px)', lineHeight: 1.7, color: 'rgba(255, 255, 255, 0.92)' }}>
            {isAr
              ? 'برامج زمالة منظمة تجمع مختلف التخصصات الصحية بين التعلم التأسيسي، والتدريب المتخصص في البحث العلمي أو التثقيف الصحي المبني على الأدلة.'
              : 'Structured fellowship programmes bringing healthcare disciplines together across foundational learning and specialized tracks in scientific research or evidence-based health education.'}
          </p>
        </div>
      </div>

      {/* ══ DYNAMIC FELLOWSHIP PROGRAMMES & COHORTS ══ */}
      <FellowshipProgramsSection lang={lang} />

      {loadError && (
        <div role="alert" style={{ maxWidth: '1000px', margin: '20px auto 0', padding: '12px 16px', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '14px' }}>
          {loadError}
        </div>
      )}

      {onNavigate && (
        <div style={{ maxWidth: '1000px', margin: '18px auto 0', padding: '0 20px', textAlign: 'center' }}>
          <button
            type="button"
            onClick={() => onNavigate('fellowships')}
            style={{ padding: '10px 22px', borderRadius: '10px', border: 'none', background: '#167568', color: '#fff', fontWeight: 700, fontSize: '14px', cursor: 'pointer' }}
          >
            {isAr ? 'تصفح البرامج المفتوحة وقدّم الآن' : 'Explore Open Fellowships & Apply'}
          </button>
        </div>
      )}

      {/* ══ FELLOWS & ALUMNI PROFILES ══ */}
      <section className="au-section">
        <div className="au-container">
          <div className="au-card">
            <h2 className="au-heading" style={{ marginBottom: '10px' }}>
              {isAr ? 'زملاء وخريجو كلايما ميدكس' : 'Our Fellows & Alumni'}
            </h2>
            <p className="au-body" style={{ marginBottom: '20px' }}>
              {isAr
                ? 'تعرفوا على المشاركين والخريجين في زمالات كلايما ميدكس من مختلف التخصصات الصحية.'
                : 'Meet the healthcare professionals and researchers who are part of ClimaMedix fellowships and alumni cohorts.'}
            </p>

            {cohorts.length > 0 && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '22px' }}>
                <button
                  type="button"
                  onClick={() => setSelectedCohort('all')}
                  style={pillStyle(selectedCohort === 'all')}
                >
                  {isAr ? 'جميع الدفعات' : 'All Cohorts'}
                </button>
                {cohorts.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedCohort(c)}
                    style={pillStyle(selectedCohort === c)}
                  >
                    {isAr ? `دفعة ${c}` : `${c} Cohort`}
                  </button>
                ))}
              </div>
            )}

            <PeopleSection
              kind="fellow"
              lang={lang}
              cohortFilter={selectedCohort}
              emptyText={
                isAr
                  ? 'سيتم نشر ملفات زملاء دفعة 2026 قريباً.'
                  : '2026 Fellows & Alumni profiles will be published soon.'
              }
            />
          </div>
        </div>
      </section>
    </main>
  );
}

const pillStyle = (active) => ({
  padding: '7px 16px',
  borderRadius: '999px',
  border: active ? '1px solid #0b2849' : '1px solid rgba(11, 40, 73, 0.16)',
  background: active ? '#0b2849' : '#fff',
  color: active ? '#fff' : '#0b2849',
  fontWeight: 700,
  fontSize: '13.5px',
  cursor: 'pointer',
});
