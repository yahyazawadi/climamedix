import { useState, useEffect } from 'preact/hooks';
import { useAuth } from '../auth/hooks/useAuth';
import { fetchEnrollments } from '../learning-hub/services/lmsService';
import { fetchMyFellowshipEnrollments, fetchMyApplications } from '../fellowships/fellowshipsService';
import { networkApi } from '../network/services/networkApi';

export function MyDashboardPage({ lang = 'en', onNavigate }) {
  const isAr = lang === 'ar';
  const { user, userProfile } = useAuth();
  const [academyCount, setAcademyCount] = useState(0);
  const [fellowshipAppsCount, setFellowshipAppsCount] = useState(0);
  const [fellowshipEnrollmentsCount, setFellowshipEnrollmentsCount] = useState(0);
  const [communityStatus, setCommunityStatus] = useState('not_member');
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }
    let active = true;
    const errors = [];
    Promise.all([
      fetchEnrollments(user.id).catch(() => { errors.push('academy'); return []; }),
      fetchMyApplications().catch(() => { errors.push('applications'); return []; }),
      fetchMyFellowshipEnrollments().catch(() => { errors.push('fellowships'); return []; }),
      networkApi.getMyMembership().catch(() => { errors.push('community'); return null; }),
    ]).then(([courses, apps, felEnrs, membershipRes]) => {
      if (!active) return;
      setAcademyCount(Array.isArray(courses) ? courses.length : 0);
      setFellowshipAppsCount(Array.isArray(apps) ? apps.length : 0);
      setFellowshipEnrollmentsCount(Array.isArray(felEnrs) ? felEnrs.length : 0);
      setCommunityStatus(membershipRes?.membership?.status || membershipRes?.status || 'not_member');
      if (errors.length > 0) {
        setLoadError(
          isAr
            ? 'تعذر تحميل بعض بيانات حسابك مؤقتاً. يرجى إعادة المحاولة.'
            : 'Some account pillar statuses could not be loaded. Please refresh.'
        );
      } else {
        setLoadError('');
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [user?.id]);

  if (!user) {
    return (
      <main dir={isAr ? 'rtl' : 'ltr'} style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '120px 20px' }}>
        <div style={{ textAlign: 'center', background: '#fff', padding: '36px', borderRadius: '18px', border: '1px solid #e2e8f0', maxWidth: '460px' }}>
          <h1 style={{ margin: '0 0 10px', fontSize: '22px', color: '#0b2849' }}>{isAr ? 'لوحة حسابي' : 'My Dashboard'}</h1>
          <p style={{ color: '#475569', marginBottom: '18px' }}>{isAr ? 'سجّل الدخول لعرض حالة الركائز الثلاث.' : 'Sign in to view your status across all 3 ClimaMedix pillars.'}</p>
          <button type="button" onClick={() => onNavigate?.('auth')} style={priBtnStyle}>{isAr ? 'تسجيل الدخول' : 'Log In'}</button>
        </div>
      </main>
    );
  }

  return (
    <main dir={isAr ? 'rtl' : 'ltr'} style={{ minHeight: '100vh', background: '#f7f8f7', paddingTop: '120px', paddingBottom: '64px' }}>
      <div style={{ maxWidth: '1080px', margin: '0 auto', padding: '0 20px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '28px', fontWeight: 800, color: '#0b2849' }}>
            {isAr ? `مرحباً، ${userProfile?.full_name || user.email}` : `Welcome, ${userProfile?.full_name || user.email}`}
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: '14.5px', color: '#475569' }}>
            {isAr
              ? 'حساب واحد يجمع 3 ركائز مستقلة إدارياً: الأكاديمية، الزمالات، والمجتمع.'
              : 'One unified account across 3 administratively independent pillars: Academy, Fellowships, and Community.'}
          </p>
        </div>

        {loadError && (
          <div role="alert" style={{ padding: '10px 14px', borderRadius: '10px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '13.5px' }}>
            {loadError}
          </div>
        )}

        {loading ? (
          <div style={{ color: '#475569' }}>{isAr ? 'جاري التحميل...' : 'Loading...'}</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
            {/* Pillar 1: Academy */}
            <div style={cardStyle}>
              <span style={badgeStyle}>{isAr ? 'الركيزة 1 · الأكاديمية' : 'Pillar 1 · Academy'}</span>
              <h2 style={h2Style}>{isAr ? 'المساقات التعليمية' : 'Learning Hub'}</h2>
              <p style={pStyle}>
                {isAr ? `المساقات المسجل بها: ${academyCount}` : `Enrolled courses: ${academyCount}`}
              </p>
              <button type="button" onClick={() => onNavigate?.('courses')} style={priBtnStyle}>
                {isAr ? 'افتح الأكاديمية' : 'Open Academy'}
              </button>
            </div>

            {/* Pillar 2: Fellowships */}
            <div style={cardStyle}>
              <span style={badgeStyle}>{isAr ? 'الركيزة 2 · الزمالات' : 'Pillar 2 · Fellowships'}</span>
              <h2 style={h2Style}>{isAr ? 'برامج الزمالة' : 'Fellowships'}</h2>
              <p style={pStyle}>
                {isAr
                  ? `الطلبات: ${fellowshipAppsCount} · الزمالات النشطة: ${fellowshipEnrollmentsCount}`
                  : `Applications: ${fellowshipAppsCount} · Active fellowships: ${fellowshipEnrollmentsCount}`}
              </p>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => onNavigate?.('fellowships')} style={secBtnStyle}>
                  {isAr ? 'استكشاف الزمالات' : 'Browse'}
                </button>
                <button type="button" onClick={() => onNavigate?.('fellow-dashboard')} style={priBtnStyle}>
                  {isAr ? 'لوحة الزميل' : 'Fellow Dashboard'}
                </button>
              </div>
            </div>

            {/* Pillar 3: Community */}
            <div style={cardStyle}>
              <span style={badgeStyle}>{isAr ? 'الركيزة 3 · المجتمع' : 'Pillar 3 · Community'}</span>
              <h2 style={h2Style}>{isAr ? 'مجتمع كلايما ميدكس' : 'Professionals Network'}</h2>
              <p style={pStyle}>
                {isAr ? `حالة العضوية: ${communityStatus}` : `Membership status: ${communityStatus}`}
              </p>
              <button type="button" onClick={() => onNavigate?.(communityStatus === 'approved' ? 'network-community' : 'network-membership')} style={priBtnStyle}>
                {communityStatus === 'approved'
                  ? (isAr ? 'دخول المجتمع' : 'Enter Community')
                  : (isAr ? 'طلب العضوية' : 'Apply for Community')}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

const cardStyle = { background: '#fff', borderRadius: '16px', padding: '22px', border: '1px solid rgba(11,40,73,0.1)', display: 'flex', flexDirection: 'column', gap: '10px', boxShadow: '0 4px 16px rgba(11,40,73,0.04)' };
const badgeStyle = { alignSelf: 'flex-start', padding: '3px 10px', borderRadius: '999px', background: '#e1f0e8', color: '#164b40', fontSize: '11.5px', fontWeight: 700 };
const h2Style = { margin: 0, fontSize: '19px', fontWeight: 800, color: '#0b2849' };
const pStyle = { margin: 0, fontSize: '14px', color: '#334155', flexGrow: 1 };
const priBtnStyle = { padding: '9px 16px', borderRadius: '10px', border: 'none', background: '#167568', color: '#fff', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer' };
const secBtnStyle = { padding: '9px 16px', borderRadius: '10px', border: '1px solid #167568', background: '#e1f0e8', color: '#164b40', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer' };
