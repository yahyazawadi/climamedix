import { useState, useEffect, useRef } from 'preact/hooks';
import { Button } from '../../../shared/components/Button';
import { GlassCard } from '../../../shared/components/GlassCard';
import { useAuth } from '../../../auth/hooks/useAuth';
import { LMSDashboard } from './LMSDashboard';
import { CourseDetailModal } from './CourseDetailModal';
import { CertificateGenerator } from '../certificates/CertificateGenerator';
import {
  fetchCourses,
  fetchEnrollments,
  enrollInCourse,
  checkEnrollment,
  fetchCompletedLessons,
  issueCertificate,
  fetchUserCertificates,
} from '../../services/lmsService';
import {
  fetchActiveDisciplines,
  fetchCourseDisciplinesMap,
} from '../../services/academyCatalogService';
import { matchEntityByShortOrFullId, toShortId } from '../../../../utils/shortId';

export function LearningHubPage({ lang, onNavigate }) {
  const { user, userProfile, hasPermission } = useAuth();

  // ─── State ───────────────────────────────────────────────────────────────
  const [allCourses, setAllCourses] = useState([]);
  const [enrolledCourses, setEnrolledCourses] = useState([]); // enriched with progress
  const [completedCourses, setCompletedCourses] = useState([]);
  const [userCerts, setUserCerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [enrollingId, setEnrollingId] = useState(null); // courseId currently being enrolled

  const [selectedCourse, setSelectedCourse] = useState(null); // open CourseDetailModal
  const initialUrlHandledRef = useRef(false);
  const enrollingRef = useRef(false);
  const [showCertFor, setShowCertFor] = useState(null); // course title string for cert generator

  const [activeTab, setActiveTab] = useState('discover'); // 'discover' | 'my-courses'
  const [continueAsGuest, setContinueAsGuest] = useState(false);

  // Step 5: Dynamic catalog filters (disciplines, level, language, access, search)
  const [disciplines, setDisciplines] = useState([]);
  const [courseDiscMap, setCourseDiscMap] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDiscipline, setFilterDiscipline] = useState('all');
  const [filterLevel, setFilterLevel] = useState('all');
  const [filterLanguage, setFilterLanguage] = useState('all');
  const [filterAccess, setFilterAccess] = useState('all'); // 'all' | 'free' | 'paid' | 'fellowship_only'

  // ─── Load Data ───────────────────────────────────────────────────────────
  useEffect(() => {
    window.scrollTo(0, 0);
    if (user) {
      loadData();
    } else if (typeof window !== 'undefined') {
      try {
        const full = window.location.pathname + window.location.search;
        if (full.includes('/courses') || full.includes('/course') || full.includes('course=')) {
          sessionStorage.setItem('cm_auth_redirect', full);
          localStorage.setItem('cm_auth_redirect', full);
        }
      } catch (e) {}
    }
  }, [user]);

  async function loadData() {
    setLoading(true);
    try {
      const [courses, initialEnrollments, certs, activeDiscs, discMap] = await Promise.all([
        fetchCourses(),
        user ? fetchEnrollments(user.id) : Promise.resolve([]),
        user ? fetchUserCertificates(user.id) : Promise.resolve([]),
        fetchActiveDisciplines().catch(() => []),
        fetchCourseDisciplinesMap().catch(() => ({})),
      ]);

      const safeCourses = Array.isArray(courses) ? courses : [];
      const enrollments = Array.isArray(initialEnrollments) ? initialEnrollments : [];
      const safeCerts = Array.isArray(certs) ? certs : [];

      setAllCourses(safeCourses);
      setUserCerts(safeCerts);
      setDisciplines(Array.isArray(activeDiscs) ? activeDiscs : []);
      setCourseDiscMap(discMap && typeof discMap === 'object' ? discMap : {});

      // Enrich each enrollment with progress data
      const enriched = await Promise.all(
        (enrollments || []).map(async (enr) => {
          const course = enr.course;
          if (!course) return null;

          const { completedSet, totalLessons } = await fetchCompletedLessons(user.id, course.id);
          const completedCount = completedSet.size;
          const progress = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;
          const remainingLessons = totalLessons - completedCount;

          return {
            id: course.id,
            title: lang === 'ar' ? course.title_ar : (course.title_en || course.title_ar),
            category: course.category,
            cover_image: course.cover_image,
            duration: course.duration,
            full_access_permission_key: course.full_access_permission_key,
            teaser_permission_key: course.teaser_permission_key,
            enrollmentId: enr.id,
            enrolledAt: enr.enrolled_at,
            completedLessonIds: completedSet,
            progress: progress,
            remainingLessons: remainingLessons,
            _raw: course,
          };
        })
      );

      const validEnrolled = enriched.filter(Boolean);

      // Split into completed (100%) vs active
      // We mark as completed if the user has an approved certificate_request for that course
      const certCourseIds = new Set(safeCerts.map(c => c.course_id));
      const completed = validEnrolled.filter(c => certCourseIds.has(c.id));
      const active = validEnrolled.filter(c => !certCourseIds.has(c.id));

      setEnrolledCourses(active);
      setCompletedCourses(completed.map(c => {
        const cert = safeCerts.find(r => r.course_id === c.id);
        return {
          ...c,
          certName: cert?.requested_name_ar || cert?.requested_name_en,
          certId: cert?.id,
          quizScore: null
        };
      }));

      // Check URL for course auto-open ONCE on initial page mount only!
      if (!initialUrlHandledRef.current) {
        initialUrlHandledRef.current = true;
        const params = new URLSearchParams(window.location.search);
        let urlCourseId = params.get('course') || params.get('courseId') || params.get('c');
        if (!urlCourseId) {
          const pathParts = window.location.pathname.replace(/\/$/, '').split('/');
          if (pathParts.length > 2 && (pathParts[1] === 'course' || pathParts[1] === 'courses' || pathParts[1] === 'c')) {
            urlCourseId = pathParts[2];
          }
        }
        if (urlCourseId) {
          const matchedCourse = matchEntityByShortOrFullId(courses || [], urlCourseId);
          if (matchedCourse) {
            // Open course directly when navigated via direct URL link
            setSelectedCourse(matchedCourse);
          }
        }
      }
    } catch (err) {
      console.error('LearningHub loadData error:', err);
    } finally {
      setLoading(false);
    }
  }

  // ─── Enroll Handler ───────────────────────────────────────────────────────
  async function handleEnroll(course) {
    if (!user) {
      handleSelectCourse(course);
      return;
    }
    if (enrollingRef.current || enrollingId) return;

    enrollingRef.current = true;
    setEnrollingId(course.id);
    try {
      const existing = await checkEnrollment(user.id, course.id);
      if (existing) {
        enrollingRef.current = false;
        setEnrollingId(null);
        handleSelectCourse({ ...course, title: lang === 'ar' ? course.title_ar : (course.title_en || course.title_ar) });
        return;
      }
    } catch (err) {
      console.error('Enrollment check error:', err);
      alert(lang === 'ar' ? 'حدث خطأ أثناء التحقق من التسجيل.' : 'Failed to verify enrollment status.');
      enrollingRef.current = false;
      setEnrollingId(null);
      return;
    }

    try {
      await enrollInCourse(user.id, course.id);
      await loadData(); // refresh
      setActiveTab('my-courses');
    } catch (err) {
      console.error('Enrollment error:', err);
      const rawMsg = `${err?.code || ''} ${err?.message || ''}`;
      let msg;
      if (rawMsg.includes('fellowship_only')) {
        msg = lang === 'ar'
          ? 'هذا المساق مخصص لمنتسبي برنامج الزمالة فقط.'
          : 'This course is reserved for Fellowship cohort participants.';
      } else if (rawMsg.includes('prerequisites_not_met')) {
        msg = lang === 'ar'
          ? 'يرجى إتمام المساقات المتطلبة مسبقاً قبل التسجيل في هذا المساق.'
          : 'Please complete the required prerequisite courses before enrolling.';
      } else if (rawMsg.includes('payment_required')) {
        msg = lang === 'ar'
          ? 'هذا المساق مدفوع ويتطلب إتمام الدفع أو الحصول على منحة قبل التسجيل.'
          : 'This is a paid course and requires payment or scholarship approval before enrolling.';
      } else if (rawMsg.includes('course_unpublished')) {
        msg = lang === 'ar'
          ? 'هذا المساق غير متاح للتسجيل حالياً.'
          : 'This course is currently unpublished.';
      } else {
        msg = lang === 'ar' ? 'حدث خطأ أثناء التسجيل' : 'Error during enrollment';
      }
      alert(msg);
    } finally {
      enrollingRef.current = false;
      setEnrollingId(null);
    }
  }

  // ─── Auto-Refresh State Every 5 Minutes ───────────────────────────────────
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => {
      loadData();
    }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [user]);

  // ─── Course Modal ─────────────────────────────────────────────────────────
  function handleSelectCourse(course) {
    const rawCourse = course._raw || course;
    initialUrlHandledRef.current = true;
    setSelectedCourse(rawCourse);
  }

  function handleCloseCourseModal() {
    setSelectedCourse(null);
    initialUrlHandledRef.current = true;

    // Clean address bar: strip /c/:id or /course/:id or /courses/:id, plus all query parameters
    const currentPath = window.location.pathname.replace(/\/$/, '');
    const isDirectCoursePath = currentPath.startsWith('/c/') || currentPath.startsWith('/course/') || currentPath.startsWith('/courses/');

    if (isDirectCoursePath && currentPath !== '/courses') {
      window.history.replaceState({}, '', '/courses');
    } else {
      const url = new URL(window.location);
      url.searchParams.delete('course');
      url.searchParams.delete('courseId');
      url.searchParams.delete('lesson');
      url.searchParams.delete('c');
      window.history.replaceState({}, '', url.pathname + (url.search ? url.search : ''));
    }

    if (user) {
      loadData();
    }
  }

  // Called by CourseDetailModal when a lesson is completed
  function handleLessonCompleted(courseId, progressPct, remainingLessons) {
    setEnrolledCourses(prev => prev.map(c =>
      c.id === courseId ? { ...c, progress: progressPct, remainingLessons } : c
    ));
  }

  // Called by CourseDetailModal when a course reaches 100%
  async function handleCourseCompleted(course) {
    try {
      const courseTitle = lang === 'ar' ? course.title_ar : (course.title_en || course.title_ar);
      const cert = await issueCertificate({
        userId: user.id,
        courseId: course.id,
        userName: userProfile?.full_name || user.email,
        courseTitle,
        userEmail: user.email,
      });
      await loadData();
      setShowCertFor({
        name: userProfile?.full_name || user.email,
        course: courseTitle,
        certId: cert?.id,
      });
    } catch (err) {
      console.error('Certificate error:', err);
    }
  }

  // ─── Access Logic ─────────────────────────────────────────────────────────
  function getCourseAccess(course) {
    if (!user) {
      if (!course.teaser_permission_key || course.teaser_permission_key === 'view:public_content') return 'teaser';
      return 'locked';
    }
    if (course.full_access_permission_key && hasPermission(course.full_access_permission_key)) return 'full';
    if (!course.teaser_permission_key || course.teaser_permission_key === 'view:public_content' || hasPermission(course.teaser_permission_key)) return 'teaser';
    return 'locked';
  }

  // ─── Not Logged In ────────────────────────────────────────────────────────
  if (!user && !continueAsGuest) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#f0f4f8', padding: '20px' }}>
        <GlassCard style={{ padding: '48px', maxWidth: '560px', textAlign: 'center' }}>
          <div style={{ marginBottom: '20px', color: '#0b2849', display: 'flex', justifyContent: 'center' }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>
            </svg>
          </div>
          <h2 style={{ color: '#0b2849', marginBottom: '16px', fontSize: '24px', fontWeight: 'bold' }}>
            {lang === 'ar' ? 'مرحباً بك في المركز التعليمي' : 'Welcome to the Learning Hub'}
          </h2>
          <p style={{ color: 'rgba(11, 40, 73, 0.65)', marginBottom: '32px', lineHeight: '1.7' }}>
            {lang === 'ar'
              ? 'يرجى تسجيل الدخول للوصول إلى المساقات التعليمية والاختبارات والشهادات.'
              : 'Please log in to access training courses, quizzes, and certificates.'}
          </p>
          <Button variant="gradient" onClick={() => {
            try {
              const fullPath = window.location.pathname + window.location.search;
              sessionStorage.setItem('cm_auth_redirect', fullPath);
              localStorage.setItem('cm_auth_redirect', fullPath);
            } catch (e) {}
            onNavigate('auth');
          }}>
            {lang === 'ar' ? 'تسجيل الدخول / إنشاء حساب' : 'Log In / Sign Up'}
          </Button>

          <div style={{ marginTop: '20px' }}>
            <button
              type="button"
              onClick={async () => {
                const targetId = new URLSearchParams(window.location.search).get('course') || '0509ec71-4043-43d4-9865-b3bca0510458';
                try {
                  const url = new URL(window.location);
                  url.searchParams.set('course', targetId);
                  window.history.replaceState({}, '', url);
                } catch (e) {}
                setContinueAsGuest(true);
                setLoading(true);
                try {
                  const courses = await fetchCourses();
                  setAllCourses(courses || []);
                } catch (err) {
                  console.error('Error opening main course as guest:', err);
                } finally {
                  setLoading(false);
                }
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#0b2849',
                textDecoration: 'underline',
                fontSize: '15px',
                fontWeight: '600',
                cursor: 'pointer',
                fontFamily: 'inherit',
                padding: '4px 8px',
                display: 'inline-block',
                transition: 'color 0.2s ease'
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = '#15b47a'}
              onMouseLeave={(e) => e.currentTarget.style.color = '#0b2849'}
            >
              {lang === 'ar' ? 'أو تابع دون تسجيل دخول' : 'Or continue without signing in'}
            </button>
          </div>
        </GlassCard>
      </div>
    );
  }

  const enrolledCourseIds = new Set([
    ...enrolledCourses.map(c => c.id),
    ...completedCourses.map(c => c.id),
  ]);

  const filteredCourses = allCourses.filter((c) => {
    if (c.is_published === false && !hasPermission('manage:any_course')) return false;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const hay = `${c.title_ar || ''} ${c.title_en || ''} ${c.description_ar || ''} ${c.description_en || ''} ${c.category || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filterDiscipline !== 'all') {
      const tags = courseDiscMap[c.id] || [];
      if (!tags.includes(filterDiscipline)) return false;
    }
    if (filterLevel !== 'all' && (c.level || 'beginner') !== filterLevel) return false;
    if (filterLanguage !== 'all' && (c.language || 'bilingual') !== filterLanguage) return false;
    if (filterAccess === 'fellowship_only' && !c.is_fellowship_only) return false;
    if (filterAccess === 'paid' && !(Number(c.price_cents) > 0)) return false;
    if (filterAccess === 'free' && (c.is_fellowship_only || Number(c.price_cents) > 0)) return false;
    return true;
  });

  const LEVEL_LABELS = {
    beginner: lang === 'ar' ? 'مبتدئ' : 'Beginner',
    intermediate: lang === 'ar' ? 'متوسط' : 'Intermediate',
    advanced: lang === 'ar' ? 'متقدم' : 'Advanced',
  };

  const LANG_LABELS = {
    ar: lang === 'ar' ? 'عربي' : 'Arabic',
    en: lang === 'ar' ? 'إنجليزي' : 'English',
    bilingual: lang === 'ar' ? 'ثنائي اللغة' : 'Bilingual',
  };

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#f8fafc', direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
      
      {/* 1. Header Banner */}
      <div style={{
        background: 'linear-gradient(90deg, #15b47a 0%, #12a978 5%, #0c8774 23%, #066d71 41%, #025a6e 60%, #004f6d 79%, #004c6d 100%)',
        padding: '160px 20px 50px 20px',
        color: '#ffffff',
        textAlign: 'center'
      }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '36px', fontWeight: 'bold', marginBottom: '12px', color: '#ffffff' }}>
            {lang === 'ar' ? 'المركز التعليمي' : 'Learning Hub'}
          </h1>
          <p style={{ fontSize: '17px', maxWidth: '700px', margin: '0 auto', lineHeight: '1.7', color: 'rgba(255, 255, 255, 0.85)' }}>
            {lang === 'ar'
              ? 'تصفح المساقات التدريبية، شاهد المحاضرات، واختبر معلوماتك للحصول على شهادة الاعتماد.'
              : 'Browse training courses, watch lectures, and test your knowledge to earn certification.'}
          </p>
          {!hasPermission('view:all_courses') && (
            <div style={{ background: 'rgba(255, 193, 7, 0.15)', color: '#ffd54f', padding: '10px 20px', borderRadius: '10px', marginTop: '20px', display: 'inline-block', fontWeight: 'bold', fontSize: '14px', border: '1px solid rgba(255,193,7,0.3)' }}>
              {lang === 'ar'
                ? 'صلاحياتك تتيح لك الوصول للمساقات المجانية فقط. اشترك للوصول الكامل.'
                : 'Your plan gives you access to free courses only. Upgrade for full access.'}
            </div>
          )}
        </div>
      </div>

      {/* 2. Main Content */}
      <div style={{ flexGrow: 1, padding: '50px 20px 80px 20px', position: 'relative', zIndex: 2 }}>
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: '8px', marginBottom: '36px', background: 'rgba(255,255,255,0.5)', padding: '6px', borderRadius: '14px', width: 'fit-content', border: '1px solid rgba(11,40,73,0.1)' }}>
          {[
            { id: 'discover', label: lang === 'ar' ? 'استكشاف المساقات' : 'Discover Courses' },
            { id: 'my-courses', label: lang === 'ar' ? `تعلمي (${enrolledCourses.length + completedCourses.length})` : `My Learning (${enrolledCourses.length + completedCourses.length})` },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                padding: '10px 22px',
                borderRadius: '10px',
                border: 'none',
                cursor: 'pointer',
                fontWeight: 'bold',
                fontSize: '14px',
                transition: 'all 0.2s',
                background: activeTab === tab.id ? '#0b2849' : 'transparent',
                color: activeTab === tab.id ? '#ffffff' : 'rgba(11,40,73,0.6)',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* ── Tab: Discover ── */}
        {activeTab === 'discover' && (
          <div>
            {/* Pillar separation notice (ClimaMedix 2.0 core architecture rule) */}
            <div style={{
              marginBottom: '20px',
              padding: '12px 16px',
              borderRadius: '12px',
              background: '#e1f0e8',
              border: '1px solid rgba(22, 117, 104, 0.25)',
              color: '#164b40',
              fontSize: '13.5px',
              lineHeight: '1.6',
            }}>
              {lang === 'ar'
                ? 'ملاحظة: التسجيل في مساقات الأكاديمية أو إتمامها مستقل إدارياً عن القبول في برامج الزمالة أو عضوية المجتمع.'
                : 'Note: Enrolling in or completing Academy courses is independent from Fellowship acceptance and Community membership.'}
            </div>

            {/* Catalog filter bar (shown when multiple courses or filters exist) */}
            {(allCourses.length > 1 || disciplines.length > 0) && (
              <div style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '10px',
                marginBottom: '24px',
                padding: '14px',
                borderRadius: '14px',
                background: '#ffffff',
                border: '1px solid rgba(11, 40, 73, 0.1)',
                boxShadow: '0 4px 16px rgba(11, 40, 73, 0.04)',
              }}>
                <input
                  type="search"
                  aria-label={lang === 'ar' ? 'بحث في المساقات' : 'Search courses'}
                  placeholder={lang === 'ar' ? 'ابحث في المساقات...' : 'Search courses...'}
                  value={searchQuery}
                  onInput={(e) => setSearchQuery(e.target.value)}
                  style={{ flex: '1 1 200px', minWidth: '180px', padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(11,40,73,0.18)', fontSize: '13.5px' }}
                />
                {disciplines.length > 0 && (
                  <select
                    aria-label={lang === 'ar' ? 'تصفية حسب التخصص' : 'Filter by discipline'}
                    value={filterDiscipline}
                    onChange={(e) => setFilterDiscipline(e.target.value)}
                    style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(11,40,73,0.18)', fontSize: '13.5px', background: '#fff' }}
                  >
                    <option value="all">{lang === 'ar' ? 'كل التخصصات' : 'All disciplines'}</option>
                    {disciplines.map((d) => (
                      <option key={d.id} value={d.id}>{lang === 'ar' ? (d.name_ar || d.name_en) : (d.name_en || d.name_ar)}</option>
                    ))}
                  </select>
                )}
                <select
                  aria-label={lang === 'ar' ? 'تصفية حسب المستوى' : 'Filter by level'}
                  value={filterLevel}
                  onChange={(e) => setFilterLevel(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(11,40,73,0.18)', fontSize: '13.5px', background: '#fff' }}
                >
                  <option value="all">{lang === 'ar' ? 'كل المستويات' : 'All levels'}</option>
                  <option value="beginner">{LEVEL_LABELS.beginner}</option>
                  <option value="intermediate">{LEVEL_LABELS.intermediate}</option>
                  <option value="advanced">{LEVEL_LABELS.advanced}</option>
                </select>
                <select
                  aria-label={lang === 'ar' ? 'تصفية حسب اللغة' : 'Filter by language'}
                  value={filterLanguage}
                  onChange={(e) => setFilterLanguage(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(11,40,73,0.18)', fontSize: '13.5px', background: '#fff' }}
                >
                  <option value="all">{lang === 'ar' ? 'كل اللغات' : 'All languages'}</option>
                  <option value="ar">{LANG_LABELS.ar}</option>
                  <option value="en">{LANG_LABELS.en}</option>
                  <option value="bilingual">{LANG_LABELS.bilingual}</option>
                </select>
                <select
                  aria-label={lang === 'ar' ? 'تصفية حسب الوصول' : 'Filter by access'}
                  value={filterAccess}
                  onChange={(e) => setFilterAccess(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(11,40,73,0.18)', fontSize: '13.5px', background: '#fff' }}
                >
                  <option value="all">{lang === 'ar' ? 'الكل' : 'All access'}</option>
                  <option value="free">{lang === 'ar' ? 'مجاني' : 'Free'}</option>
                  <option value="paid">{lang === 'ar' ? 'مدفوع' : 'Paid'}</option>
                  <option value="fellowship_only">{lang === 'ar' ? 'للزمالة فقط' : 'Fellowship only'}</option>
                </select>
              </div>
            )}

            {loading ? (
              <LoadingSkeleton />
            ) : filteredCourses.length === 0 ? (
              <EmptyState
                lang={lang}
                message={allCourses.length === 0
                  ? (lang === 'ar' ? 'لا توجد مساقات متاحة حالياً.' : 'No courses available yet.')
                  : (lang === 'ar' ? 'لا توجد مساقات مطابقة لمعايير البحث.' : 'No courses match your filters.')}
              />
            ) : filteredCourses.length === 1 ? (() => {
              const course = filteredCourses[0];
              const access = getCourseAccess(course);
              const isAlreadyEnrolled = enrolledCourseIds.has(course.id);
              const title = lang === 'ar' ? course.title_ar : (course.title_en || course.title_ar);
              const desc = lang === 'ar' ? course.description_ar : (course.description_en || course.description_ar);

              return (
                <div
                  style={{
                    background: '#ffffff',
                    borderRadius: '24px',
                    border: '1px solid rgba(11, 40, 73, 0.1)',
                    boxShadow: '0 20px 50px rgba(11, 40, 73, 0.08)',
                    overflow: 'hidden',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
                    gap: '0',
                    transition: 'all 0.3s ease',
                  }}
                  className="cdm-hero-showcase-card"
                >
                  {/* Visual Media Column */}
                  <div style={{ position: 'relative', minHeight: '260px', background: '#ECEEF9', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    {course.cover_image ? (
                      <img
                        src={course.cover_image}
                        alt={title}
                        style={{ width: '100%', height: '100%', maxHeight: '420px', objectFit: 'contain' }}
                      />
                    ) : (
                      <div style={{ width: '100%', height: '100%', minHeight: '260px', background: '#ECEEF9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#004c6d" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.4 }}>
                          <path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>
                        </svg>
                      </div>
                    )}
                    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'linear-gradient(to top, rgba(236, 238, 249, 0.7) 0%, transparent 40%)' }} />
                    <span style={{
                      position: 'absolute',
                      top: '20px',
                      right: lang === 'ar' ? '20px' : 'auto',
                      left: lang === 'ar' ? 'auto' : '20px',
                      background: 'rgba(21, 180, 122, 0.95)',
                      backdropFilter: 'blur(10px)',
                      color: '#fff',
                      fontSize: '13px',
                      padding: '6px 16px',
                      borderRadius: '30px',
                      fontWeight: 'bold',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
                    }}>
                      {course.category || (lang === 'ar' ? 'برنامج معتمد' : 'Certified Program')}
                    </span>

                    {/* Media Footer Details */}
                    <div style={{ position: 'absolute', bottom: '20px', right: lang === 'ar' ? '20px' : 'auto', left: lang === 'ar' ? 'auto' : '20px', color: '#0b2849', background: 'rgba(255, 255, 255, 0.85)', backdropFilter: 'blur(8px)', padding: '4px 12px', borderRadius: '20px', border: '1px solid rgba(11,40,73,0.08)' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px', fontWeight: '700' }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#15b47a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="10"></circle>
                          <polyline points="12 6 12 12 16 14"></polyline>
                        </svg>
                        <span>{course.duration || '12 أسبوعاً'}</span>
                      </div>
                    </div>
                  </div>

                  {/* Content & Actions Column */}
                  <div style={{ padding: '40px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '20px' }}>
                    <div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(21, 180, 122, 0.1)', color: '#15b47a', padding: '6px 14px', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', marginBottom: '16px' }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                        {lang === 'ar' ? 'المساق التدريبي المتاح حالياً' : 'Featured Active Course'}
                      </div>

                      <h2 style={{ color: '#0b2849', fontSize: '26px', fontWeight: '800', lineHeight: '1.4', margin: '0 0 16px 0' }}>
                        {title}
                      </h2>

                      {desc && (
                        <p style={{ color: 'rgba(11, 40, 73, 0.75)', fontSize: '15px', lineHeight: '1.8', margin: '0 0 24px 0' }}>
                          {desc}
                        </p>
                      )}

                      {/* Course Highlights Badges */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', padding: '8px 14px', borderRadius: '10px', fontSize: '13px', color: '#0b2849', fontWeight: '600' }}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#004c6d" strokeWidth="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                          <span>{(() => {
                            const lessonCount = (course.modules || []).reduce((acc, m) => acc + (m.lessons?.length || 0), 0) || 30;
                            return lang === 'ar' ? `${lessonCount} درساً تطبيقياً` : `${lessonCount} Video Lessons`;
                          })()}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', padding: '8px 14px', borderRadius: '10px', fontSize: '13px', color: '#0b2849', fontWeight: '600' }}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#004c6d" strokeWidth="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
                          <span>{(() => {
                            const modCount = course.modules?.length || 4;
                            return lang === 'ar' 
                              ? (modCount === 4 ? '4 وحدات دراسية' : `${modCount} وحدات دراسية`)
                              : `${modCount} Modules`;
                          })()}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', padding: '8px 14px', borderRadius: '10px', fontSize: '13px', color: '#0b2849', fontWeight: '600' }}>
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#15b47a" strokeWidth="2"><circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/></svg>
                          <span>{lang === 'ar' ? 'شهادة إتمام معتمدة' : 'Official Certificate'}</span>
                        </div>
                      </div>
                    </div>

                    {/* Action Bar */}
                    <div style={{ display: 'flex', gap: '14px', alignItems: 'center', flexWrap: 'wrap', borderTop: '1px solid rgba(11, 40, 73, 0.08)', paddingTop: '20px' }}>
                      {access === 'locked' ? (
                        <Button variant="outline" style={{ minWidth: '220px', borderColor: '#004c6d', color: '#004c6d', fontSize: '15px', padding: '14px 28px' }} onClick={() => onNavigate('join-us')}>
                          {lang === 'ar' ? 'ترقية الحساب للوصول' : 'Upgrade for Access'}
                        </Button>
                      ) : isAlreadyEnrolled ? (
                        <Button variant="gradient" style={{ minWidth: '220px', fontSize: '15px', padding: '14px 28px' }} onClick={() => handleSelectCourse(course)}>
                          {lang === 'ar' ? 'متابعة التعلم والانتقال للمساق' : 'Continue Learning'}
                        </Button>
                      ) : user ? (
                        <Button
                          variant="gradient"
                          style={{ minWidth: '220px', fontSize: '15px', padding: '14px 28px' }}
                          onClick={() => handleEnroll(course)}
                          disabled={enrollingId === course.id}
                        >
                          {enrollingId === course.id
                            ? (lang === 'ar' ? 'جاري التسجيل في المساق...' : 'Enrolling...')
                            : (lang === 'ar' ? 'التسجيل في المساق والبدء الآن' : 'Enroll in Course Now')}
                        </Button>
                      ) : (
                        <Button variant="gradient" style={{ minWidth: '220px', fontSize: '15px', padding: '14px 28px' }} onClick={() => handleSelectCourse(course)}>
                          {lang === 'ar' ? 'استعراض المساق كزائر' : 'Browse as Guest'}
                        </Button>
                      )}
                      
                      <button
                        type="button"
                        onClick={() => handleSelectCourse(course)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#0b2849',
                          textDecoration: 'underline',
                          cursor: 'pointer',
                          fontWeight: '600',
                          fontSize: '14px'
                        }}
                      >
                        {lang === 'ar' ? 'معاينة المنهج والدروس' : 'Preview Syllabus'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })() : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '28px' }}>
                {filteredCourses.map(course => {
                  const access = getCourseAccess(course);
                  const isAlreadyEnrolled = enrolledCourseIds.has(course.id);
                  const title = lang === 'ar' ? course.title_ar : (course.title_en || course.title_ar);
                  const desc = lang === 'ar' ? course.description_ar : (course.description_en || course.description_ar);

                  return (
                    <div
                      key={course.id}
                      onClick={() => handleSelectCourse(course)}
                      style={{
                        background: 'rgba(255,255,255,0.7)',
                        backdropFilter: 'blur(20px)',
                        borderRadius: '20px',
                        cursor: 'pointer',
                        border: `1px solid ${access === 'locked' ? 'rgba(11,40,73,0.1)' : 'rgba(21,180,122,0.25)'}`,
                        boxShadow: '0 8px 24px rgba(0,76,109,0.06)',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                        transition: 'transform 0.2s, box-shadow 0.2s',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-4px)'; e.currentTarget.style.boxShadow = '0 16px 40px rgba(0,76,109,0.12)'; }}
                      onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,76,109,0.06)'; }}
                    >
                      {/* Cover Image */}
                      <div style={{ position: 'relative', height: '180px', background: '#0b2849', overflow: 'hidden' }}>
                        {course.cover_image
                          ? <img src={course.cover_image} alt={title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          : <div style={{ width: '100%', height: '100%', background: 'linear-gradient(135deg, #0b2849, #004c6d)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5 }}>
                                <path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>
                              </svg>
                            </div>
                        }
                        {access === 'locked' && (
                          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
                              <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
                            </svg>
                          </div>
                        )}
                        <span style={{ position: 'absolute', top: '12px', right: lang === 'ar' ? '12px' : 'auto', left: lang === 'ar' ? 'auto' : '12px', background: 'rgba(0,0,0,0.55)', color: '#fff', fontSize: '11px', padding: '3px 10px', borderRadius: '20px', fontWeight: 'bold' }}>
                          {course.category}
                        </span>
                      </div>

                      {/* Body */}
                      <div style={{ padding: '20px', flexGrow: 1, display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <h3 style={{ color: '#0b2849', fontSize: '16px', fontWeight: 'bold', margin: 0, lineHeight: '1.4' }}>{title}</h3>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {course.level && (
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#f1f5f9', color: '#334155' }}>
                              {LEVEL_LABELS[course.level] || course.level}
                            </span>
                          )}
                          {course.language && (
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#eff6ff', color: '#1d4ed8' }}>
                              {LANG_LABELS[course.language] || course.language}
                            </span>
                          )}
                          {course.is_fellowship_only ? (
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#fef3c7', color: '#92400e' }}>
                              {lang === 'ar' ? 'للزمالة فقط' : 'Fellowship Only'}
                            </span>
                          ) : Number(course.price_cents) > 0 ? (
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#ede9fe', color: '#5b21b6' }}>
                              {`${(Number(course.price_cents) / 100).toFixed(0)} ${course.currency || 'USD'}`}
                            </span>
                          ) : (
                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#e1f0e8', color: '#164b40' }}>
                              {lang === 'ar' ? 'مجاني' : 'Free'}
                            </span>
                          )}
                        </div>
                        {desc && <p style={{ color: 'rgba(11,40,73,0.65)', fontSize: '13px', lineHeight: '1.6', margin: 0 }}>{desc.slice(0, 120)}{desc.length > 120 ? '…' : ''}</p>}
                        {course.duration && (
                          <span style={{ fontSize: '12px', color: '#15b47a', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10"></circle>
                              <polyline points="12 6 12 12 16 14"></polyline>
                            </svg>
                            {course.duration}
                          </span>
                        )}

                        <div style={{ marginTop: 'auto', paddingTop: '14px' }}>
                          {access === 'locked' ? (
                            <Button variant="outline" style={{ width: '100%', borderColor: '#004c6d', color: '#004c6d', fontSize: '13px' }} onClick={(e) => { e.stopPropagation(); onNavigate('join-us'); }}>
                              {lang === 'ar' ? 'ترقية الحساب للوصول' : 'Upgrade for Access'}
                            </Button>
                          ) : isAlreadyEnrolled ? (
                            <Button variant="gradient" style={{ width: '100%', fontSize: '13px' }} onClick={(e) => { e.stopPropagation(); handleSelectCourse(course); }}>
                              {lang === 'ar' ? 'متابعة التعلم' : 'Continue Learning'}
                            </Button>
                          ) : user ? (
                            <Button
                              variant="gradient"
                              style={{ width: '100%', fontSize: '13px' }}
                              onClick={(e) => { e.stopPropagation(); handleEnroll(course); }}
                              disabled={enrollingId === course.id}
                            >
                              {enrollingId === course.id
                                ? (lang === 'ar' ? 'جاري التسجيل...' : 'Enrolling...')
                                : (lang === 'ar' ? 'التسجيل في المساق' : 'Enroll Now')}
                            </Button>
                          ) : (
                            <Button variant="gradient" style={{ width: '100%', fontSize: '13px', background: 'linear-gradient(90deg, #0b2849, #004c6d)' }} onClick={(e) => { e.stopPropagation(); handleSelectCourse(course); }}>
                              {lang === 'ar' ? 'تصفح المساق كزائر' : 'Browse as Guest'}
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Tab: My Courses ── */}
        {activeTab === 'my-courses' && (
          <div>
            {loading ? (
              <LoadingSkeleton />
            ) : (enrolledCourses.length === 0 && completedCourses.length === 0) ? (
              <EmptyState lang={lang} message={lang === 'ar' ? 'لم تسجل في أي مساق بعد. استكشف المساقات المتاحة!' : 'You haven\'t enrolled in any courses yet. Explore the available courses!'} />
            ) : (
              <LMSDashboard
                lang={lang}
                enrolledCourses={enrolledCourses}
                completedCourses={completedCourses}
                onSelectCourse={handleSelectCourse}
                onGenerateCertificate={(courseTitle, certName, certId) => setShowCertFor({ course: courseTitle, name: certName || userProfile?.full_name || user.email, certId })}
              />
            )}
          </div>
        )}

        </div>
      </div>

      {/* ── Course Detail Modal ── */}
      {selectedCourse && (
        <CourseDetailModal
          lang={lang}
          course={selectedCourse}
          userId={user?.id || null}
          userProfile={userProfile}
          isLocked={getCourseAccess(selectedCourse) === 'locked'}
          onClose={handleCloseCourseModal}
          onNavigate={onNavigate}
          onLessonCompleted={handleLessonCompleted}
          onCourseCompleted={handleCourseCompleted}
          onUpgrade={() => onNavigate('join-us')}
          onDownloadCertificate={(certRequest) => setShowCertFor({ 
            name: certRequest.requested_name_ar || certRequest.requested_name_en || userProfile?.full_name || user.email, 
            course: lang === 'ar' ? selectedCourse.title_ar : (selectedCourse.title_en || selectedCourse.title_ar),
            certId: certRequest.id
          })}
        />
      )}

      {/* ── Certificate Generator ── */}
      {showCertFor && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: '20px' }}>
          <div style={{ background: '#fff', borderRadius: '24px', padding: '32px', maxWidth: '800px', width: '100%', maxHeight: '90vh', overflowY: 'auto', position: 'relative' }}>
            <button onClick={() => setShowCertFor(null)} style={{ position: 'absolute', top: '16px', right: '16px', background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer', color: '#0b2849' }}>✕</button>
            <CertificateGenerator
              recipientName={showCertFor.name}
              courseTitle={showCertFor.course}
              certId={showCertFor.certId}
              onClose={() => setShowCertFor(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Helper Components ────────────────────────────────────────────────────────

function LoadingSkeleton() {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '28px' }}>
      {[1, 2, 3].map(i => (
        <div key={i} style={{ height: '340px', borderRadius: '20px', background: 'linear-gradient(90deg, rgba(255,255,255,0.4) 25%, rgba(255,255,255,0.7) 50%, rgba(255,255,255,0.4) 75%)', backgroundSize: '200% 100%', animation: 'shimmer 1.5s infinite', border: '1px solid rgba(11,40,73,0.08)' }} />
      ))}
      <style>{`@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>
    </div>
  );
}

function EmptyState({ lang, message }) {
  return (
    <div style={{ textAlign: 'center', padding: '80px 20px', background: 'rgba(255,255,255,0.5)', borderRadius: '24px', border: '1px dashed rgba(11,40,73,0.2)' }}>
      <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '56px', height: '56px', borderRadius: '50%', background: 'rgba(11,40,73,0.06)', color: '#0b2849', marginBottom: '16px' }}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
        </svg>
      </div>
      <p style={{ color: 'rgba(11,40,73,0.65)', fontSize: '15px', fontWeight: '500' }}>{message}</p>
    </div>
  );
}
