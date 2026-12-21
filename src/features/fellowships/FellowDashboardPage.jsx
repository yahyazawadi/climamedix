import { useState, useEffect } from 'preact/hooks';
import { useAuth } from '../auth/hooks/useAuth';
import { fetchMyFellowshipEnrollments, selectFellowshipTrack } from './fellowshipsService';
import { PageBanner } from '../shared/components/PageBanner';

const TRACK_LABELS = {
  research: { ar: 'مسار البحث العلمي', en: 'Scientific Research Track' },
  health_education: { ar: 'مسار التثقيف الصحي المبني على الأدلة', en: 'Evidence-Based Health Education Track' },
};

export function FellowDashboardPage({ lang = 'en', onNavigate }) {
  const isAr = lang === 'ar';
  const { user } = useAuth();
  const [enrollments, setEnrollments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErr('');
    try {
      const list = await fetchMyFellowshipEnrollments();
      setEnrollments(list);
    } catch (error) {
      setErr(error?.message || (isAr ? 'تعذر تحميل لوحة الزمالة.' : 'Failed to load fellow dashboard.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [user?.id]);

  const handleTrackPick = async (enrollmentId, track) => {
    setErr('');
    setMsg('');
    try {
      await selectFellowshipTrack(enrollmentId, track);
      setMsg(isAr ? 'تم اختيار المسار بنجاح.' : 'Track selected.');
      await load();
    } catch (error) {
      setErr(error?.message || (isAr ? 'تعذر تحديث المسار.' : 'Failed to select track.'));
    }
  };

  return (
    <main dir={isAr ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#f7f8f7', paddingBottom: '64px' }}>
      <PageBanner
        eyebrow={isAr ? 'الركيزة الثانية · مسار التدريب' : 'Pillar 2 · Training Track'}
        title={isAr ? 'لوحة الزميل' : 'Fellow Dashboard'}
        subtitle={
          isAr
            ? 'تابع زمالاتك النشطة، واختر مسارك التخصصي، واطّلع على المساقات المطلوبة والإعفاءات.'
            : 'Track your active fellowships, select your specialization track, and view required courses and waivers.'
        }
      />

      <div style={{ maxWidth: '1000px', margin: '28px auto 0', padding: '0 20px', display: 'flex', flexDirection: 'column', gap: '16px' }}>

        <div style={{ padding: '12px 16px', borderRadius: '12px', background: '#e1f0e8', color: '#164b40', fontSize: '13.5px', lineHeight: 1.6 }}>
          {isAr
            ? 'ملاحظة: التخرج من برنامج الزمالة لا يفعّل عضوية المجتمع تلقائياً؛ لكل ركيزة تقديم وقبول مستقل.'
            : 'Note: Graduating from a Fellowship does not auto-activate Community membership; each pillar has independent admission.'}
        </div>

        {msg && <div style={{ padding: '10px 14px', borderRadius: '10px', background: '#dcfce7', color: '#166534', fontSize: '13.5px', fontWeight: 600 }}>{msg}</div>}
        {err && <div role="alert" style={{ padding: '10px 14px', borderRadius: '10px', background: '#fef2f2', color: '#991b1b', fontSize: '13.5px' }}>{err}</div>}

        {!user ? (
          <div style={{ padding: '28px', borderRadius: '16px', background: '#fff', textAlign: 'center' }}>
            <button type="button" onClick={() => onNavigate?.('auth')} style={priBtnStyle}>
              {isAr ? 'تسجيل الدخول' : 'Log In'}
            </button>
          </div>
        ) : loading ? (
          <div style={{ padding: '20px', color: '#475569' }}>{isAr ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : enrollments.length === 0 ? (
          <div style={{ padding: '28px', borderRadius: '16px', background: '#fff', border: '1px solid rgba(11,40,73,0.1)', textAlign: 'center', color: '#475569' }}>
            <p style={{ marginTop: 0 }}>{isAr ? 'لا توجد لديك زمالات نشطة حالياً.' : 'You are not enrolled in any fellowship cohort yet.'}</p>
            <button type="button" onClick={() => onNavigate?.('fellowships')} style={priBtnStyle}>
              {isAr ? 'استكشاف الزمالات' : 'Explore Fellowships'}
            </button>
          </div>
        ) : (
          enrollments.map((enr) => {
            const fName = isAr
              ? (enr.cohort?.fellowship?.name_ar || enr.cohort?.fellowship?.name_en || '')
              : (enr.cohort?.fellowship?.name_en || enr.cohort?.fellowship?.name_ar || '');
            const tracks = Array.isArray(enr.cohort?.available_tracks) && enr.cohort.available_tracks.length
              ? enr.cohort.available_tracks
              : ['research', 'health_education'];
            const reqs = Array.isArray(enr.cohort?.course_requirements) ? enr.cohort.course_requirements : [];
            const waivers = Array.isArray(enr.waivers) ? enr.waivers : [];

            return (
              <div key={enr.id} style={{ background: '#fff', borderRadius: '16px', padding: '22px', border: '1px solid rgba(11,40,73,0.1)', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '20px', color: '#0b2849', fontWeight: 800 }}>{fName}</h2>
                    <div style={{ fontSize: '13px', color: '#475569' }}>
                      {isAr ? `دفعة ${enr.cohort?.cohort_label || ''}` : `${enr.cohort?.cohort_label || ''} Cohort`}
                    </div>
                  </div>
                  <span style={{ padding: '4px 12px', borderRadius: '999px', background: '#e1f0e8', color: '#164b40', fontSize: '12.5px', fontWeight: 700 }}>
                    {enr.status}
                  </span>
                </div>

                <div>
                  <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#0b2849', marginBottom: '8px' }}>
                    {isAr ? 'اختر المسار التخصصي:' : 'Select your track:'}
                  </div>
                  <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                    {tracks.map((tr) => {
                      const active = enr.track === tr;
                      return (
                        <button
                          key={tr}
                          type="button"
                          onClick={() => handleTrackPick(enr.id, tr)}
                          style={{
                            padding: '9px 16px',
                            borderRadius: '10px',
                            border: active ? '2px solid #167568' : '1px solid #cbd5e1',
                            background: active ? '#e1f0e8' : '#fff',
                            color: active ? '#164b40' : '#0b2849',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {isAr ? (TRACK_LABELS[tr]?.ar || tr) : (TRACK_LABELS[tr]?.en || tr)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div style={{ fontSize: '13px', color: '#334155' }}>
                  <strong>{isAr ? 'المساقات المرتبطة:' : 'Linked courses:'}</strong> {reqs.length} ·{' '}
                  <strong>{isAr ? 'الإعفاءات المؤكدة:' : 'Confirmed waivers:'}</strong>{' '}
                  {waivers.filter((w) => w.status === 'confirmed').length}
                </div>
              </div>
            );
          })
        )}
      </div>
    </main>
  );
}

const priBtnStyle = { padding: '10px 20px', borderRadius: '10px', border: 'none', background: '#167568', color: '#fff', fontWeight: 700, cursor: 'pointer' };

