import { useEffect } from 'preact/hooks';
import { lazy, Suspense } from 'preact/compat';
import { useAuth } from './features/auth/hooks/useAuth';
import { HomePage, NewHomePage } from './features/main/components/NewHomePage';

// Route-level code-splitting: lazy load heavy secondary pages
const AboutUsPage = lazy(() => import('./features/about-us/AboutUsPage').then(m => ({ default: m.AboutUsPage })));
const AuthPage = lazy(() => import('./features/auth/AuthPage').then(m => ({ default: m.AuthPage })));
const JoinUsPage = lazy(() => import('./features/join-us/JoinUsPage').then(m => ({ default: m.JoinUsPage })));
const OpportunitiesPage = lazy(() => import('./features/opportunities/components/OpportunitiesPage').then(m => ({ default: m.OpportunitiesPage })));
const EventsPage = lazy(() => import('./features/events/EventsPage').then(m => ({ default: m.EventsPage })));
const ArticleEditorPage = lazy(() => import('./features/news-blog/components/ArticleEditorPage').then(m => ({ default: m.ArticleEditorPage })));
const NewsPage = lazy(() => import('./features/news-blog/components/NewsPage').then(m => ({ default: m.NewsPage })));
const ArticleReaderPage = lazy(() => import('./features/news-blog/components/ArticleReaderPage').then(m => ({ default: m.ArticleReaderPage })));
const ProfilePage = lazy(() => import('./features/profile/components/ProfilePage').then(m => ({ default: m.ProfilePage })));
const LearningHubPage = lazy(() => import('./features/learning-hub/components/student/LearningHubPage').then(m => ({ default: m.LearningHubPage })));
const UserManagementDashboard = lazy(() => import('./features/admin/components/UserManagementDashboard').then(m => ({ default: m.UserManagementDashboard })));
const UserStatsDashboard = lazy(() => import('./features/admin/components/UserStatsDashboard').then(m => ({ default: m.UserStatsDashboard })));
const CourseBuilderPage = lazy(() => import('./features/learning-hub/components/admin/CourseBuilderPage').then(m => ({ default: m.CourseBuilderPage })));
const CertificateAuditDashboard = lazy(() => import('./features/admin/components/CertificateAuditDashboard').then(m => ({ default: m.CertificateAuditDashboard })));
const ResearchHubPage = lazy(() => import('./features/research-center/components/ResearchHubPage').then(m => ({ default: m.ResearchHubPage })));
const ResearchUploadPage = lazy(() => import('./features/research-center/components/ResearchUploadPage').then(m => ({ default: m.ResearchUploadPage })));
const ResearchDetailPage = lazy(() => import('./features/research-center/components/ResearchDetailPage').then(m => ({ default: m.ResearchDetailPage })));
const CertificateVerificationPage = lazy(() => import('./features/learning-hub/components/certificates/CertificateVerificationPage').then(m => ({ default: m.CertificateVerificationPage })));
const SliderManagerPage = lazy(() => import('./features/admin/components/SliderManagerPage').then(m => ({ default: m.SliderManagerPage })));
const LoadingViewerPage = lazy(() => import('./features/shared/components/LoadingViewerPage').then(m => ({ default: m.LoadingViewerPage })));
const PrivacyPolicyPage = lazy(() => import('./features/legal/PrivacyPolicyPage').then(m => ({ default: m.PrivacyPolicyPage })));
const CopyrightPolicyPage = lazy(() => import('./features/legal/CopyrightPolicyPage').then(m => ({ default: m.CopyrightPolicyPage })));
const NetworkSection = lazy(() => import('./features/network/components/NetworkSection').then(m => ({ default: m.NetworkSection })));
const NetworkAdminDashboard = lazy(() => import('./features/network/components/admin/NetworkAdminDashboard').then(m => ({ default: m.NetworkAdminDashboard })));
const AssetsExplorerPage = lazy(() => import('./features/assets/AssetsExplorerPage').then(m => ({ default: m.AssetsExplorerPage })));
const FellowsPage = lazy(() => import('./features/people/FellowsPage').then(m => ({ default: m.FellowsPage })));
const FellowshipProgramsSection = lazy(() => import('./features/fellowships/FellowshipProgramsSection').then(m => ({ default: m.FellowshipProgramsSection })));
const FellowshipsPage = lazy(() => import('./features/fellowships/FellowshipsPage').then(m => ({ default: m.FellowshipsPage })));
const FellowshipAdminDashboard = lazy(() => import('./features/fellowships/FellowshipAdminDashboard').then(m => ({ default: m.FellowshipAdminDashboard })));
const FellowDashboardPage = lazy(() => import('./features/fellowships/FellowDashboardPage').then(m => ({ default: m.FellowDashboardPage })));
const MyDashboardPage = lazy(() => import('./features/dashboard/MyDashboardPage').then(m => ({ default: m.MyDashboardPage })));

const ROUTE_ALIASES = {
  // Public Pages
  'newhome': ['/newhome', '/home', '/index', '/main', '/', '/footer', '/contact'],
  'home': ['/home', '/newhome', '/index', '/main', '/', '/footer', '/contact'],
  'about': ['/about', '/about-us', '/info', '/who-we-are'],
  'fellows': ['/fellows', '/alumni', '/our-fellows'],
  'fellowships': ['/fellowships', '/programs/fellowships'],
  'fellow-dashboard': ['/fellowship/dashboard', '/fellowships/dashboard'],
  'my-dashboard': ['/my-dashboard', '/account/dashboard'],
  'admin-fellowships': ['/admin/fellowships'],
  'auth': ['/login', '/auth', '/signin', '/register', '/signup'],
  'join': ['/join', '/join-us', '/apply', '/membership', '/register-network'],
  'profile': ['/profile', '/account', '/me', '/settings'],
  'loading': ['/loading', '/loader', '/planet-test'],
  'assets': ['/assets', '/asset-explorer', '/icons-list'],
  'privacy': ['/privacy', '/terms', '/privacy-policy', '/terms-of-use'],
  'copyright': ['/copyright', '/intellectual-property', '/publishing-policy', '/ip'],
  
  // Content & Hubs
  'news': ['/news', '/blog', '/feed', '/articles'],
  'article': ['/article', '/post', '/read', '/story'],
  'opportunities': ['/opportunities', '/jobs', '/careers', '/grants'],
  'events': ['/events', '/calendar', '/activities', '/webinars'],
  'courses': ['/courses', '/lms', '/learning', '/hub', '/dashboard'],
  
  // Research Center
  'research': ['/research', '/publications', '/papers', '/studies'],
  'research-detail': ['/research-detail', '/paper', '/study'],
  'research-upload': ['/research-upload', '/upload-research', '/submit-research', '/new-research'],
  
  // Admin & Creators
  'write-article': ['/write-article', '/new-article', '/editor', '/publish'],
  'admin-users': ['/admin/users', '/admin/members', '/admin/people'],
  'admin-stats': ['/admin/stats', '/admin/analytics', '/admin/dashboard'],
  'admin-courses': ['/admin/courses', '/admin/lms', '/admin/builder'],
  'admin-certificates': ['/admin/certificates', '/admin/certs', '/admin/audit'],
  'admin-slider': ['/admin/slider', '/admin/homepage-slider'],
  'admin-network': ['/admin/network'],

  // ClimaMedix Professionals Network
  'network': ['/network', '/community', '/professionals-network'],
  'network-about': ['/network/about'],
  'network-focus': ['/network/focus-areas'],
  'network-membership': ['/network/membership', '/network/join'],
  'network-opportunities': ['/network/opportunities'],
  'network-activities': ['/network/activities'],
  'network-community': ['/network/community'],
  'network-contact': ['/network/contact']
};

// Focus-area detail pages: /network/focus-areas/<slug> <-> view 'network-focus:<slug>'
export const NETWORK_FOCUS_SLUGS = ['research', 'education', 'sustainability', 'advocacy', 'opportunities'];
const NETWORK_FOCUS_PREFIX = '/network/focus-areas/';

const getNetworkFocusView = (p) => {
  if (!p.startsWith(NETWORK_FOCUS_PREFIX)) return null;
  const slug = p.slice(NETWORK_FOCUS_PREFIX.length);
  return NETWORK_FOCUS_SLUGS.includes(slug) ? `network-focus:${slug}` : null;
};

export const getViewFromPath = (path) => {
  if (typeof path !== 'string') return 'newhome';
  let p = path.replace(/\/$/, "");
  if (!p) p = '/';

  // Exact matching against all aliases
  for (const [view, aliases] of Object.entries(ROUTE_ALIASES)) {
    if (aliases.includes(p)) return view;
  }

  const focusView = getNetworkFocusView(p);
  if (focusView) return focusView;

  // Dynamic parameterized routes
  if (p.startsWith('/verify/') || p.startsWith('/certificate/') || p.startsWith('/cert/')) {
    return 'verify';
  }
  if (p.startsWith('/c/') || p.startsWith('/course/') || p.startsWith('/courses/')) {
    return 'courses';
  }
  if (p.startsWith('/research-detail/') || p.startsWith('/research/')) {
    return 'research-detail';
  }
  if (p.startsWith('/article/') || p.startsWith('/news/')) {
    return 'article';
  }
  
  if (p === '/meeting' || p === '/meet') {
    if (typeof window !== 'undefined') {
      window.location.replace('https://meet.google.com/dhu-mvmr-dyp');
    }
    return 'newhome';
  }

  return 'newhome'; // Default fallback
};

export const isKnownPath = (path) => {
  if (typeof path !== 'string') return false;
  let p = path.replace(/\/$/, "");
  if (!p) return true;

  if (p === '/meeting' || p === '/meet') return true;
  if (getNetworkFocusView(p)) return true;

  for (const aliases of Object.values(ROUTE_ALIASES)) {
    if (aliases.includes(p)) return true;
  }

  if (
    p.startsWith('/verify/') || p.startsWith('/certificate/') || p.startsWith('/cert/') ||
    p.startsWith('/c/') || p.startsWith('/course/') || p.startsWith('/courses/') ||
    p.startsWith('/research-detail/') || p.startsWith('/research/') ||
    p.startsWith('/article/') || p.startsWith('/news/')
  ) {
    return true;
  }

  return false;
};

export const getPathFromView = (view) => {
  if (typeof view === 'string' && view.startsWith('network-focus:')) {
    const slug = view.slice('network-focus:'.length);
    return NETWORK_FOCUS_SLUGS.includes(slug) ? NETWORK_FOCUS_PREFIX + slug : '/network';
  }
  // The first alias in the array is treated as the "canonical" or primary URL for that view
  return ROUTE_ALIASES[view] ? ROUTE_ALIASES[view][0] : '/newhome';
};

export function useAppRouting(currentView, setCurrentView, setOpenedModal) {
  useEffect(() => {
    const handlePopState = (e) => {
      const p = window.location.pathname.replace(/\/$/, "");
      setOpenedModal(null);
      if (!isKnownPath(p)) {
        window.history.replaceState({}, '', '/');
      }
      setCurrentView(getViewFromPath(p));

      // When returning with browser back/forward arrow, restore saved scroll position or scroll down to target
      const savedScrollY = e?.state?.scrollY;
      const wasAtFooter = Boolean(e?.state?.wasAtFooter);
      const hash = window.location.hash.replace(/^#/, '');
      const segment = window.location.pathname.substring(1);
      const target = (wasAtFooter || hash === 'footer' || segment === 'footer') 
        ? 'footer' 
        : (hash || (['about', 'research', 'training', 'upcoming', 'contact'].includes(segment) ? segment : null));

      // If navigating to auth, always scroll to top and avoid restoring previous page scroll
      if (getViewFromPath(p) === 'auth') {
        if (window.__lenis) {
          window.__lenis.scrollTo(0, { immediate: true });
        }
        window.scrollTo({ top: 0, behavior: 'instant' });
        return;
      }

      const performScroll = () => {
        if (target === 'footer' || target === 'contact') {
          const bottomEl = document.getElementById('footer-bottom');
          const el = document.getElementById('footer') || document.querySelector('footer');
          
          if (window.__lenis) {
            window.__lenis.scrollTo(bottomEl || el || 'bottom', { immediate: false, duration: 1.2 });
          } else {
            if (bottomEl) {
              bottomEl.scrollIntoView({ behavior: 'smooth' });
            } else if (el) {
              el.scrollIntoView({ behavior: 'smooth' });
            }
          }

          if (typeof window !== 'undefined' && document.documentElement) {
            const docHeight = Math.max(
              document.body?.scrollHeight || 0,
              document.documentElement?.scrollHeight || 0
            );
            if (docHeight > window.innerHeight) {
              window.scrollTo({ top: docHeight, behavior: 'smooth' });
            }
          }
        } else if (target) {
          const el = document.getElementById(target);
          if (window.__lenis && el) {
            window.__lenis.scrollTo(el, { immediate: false, duration: 1.2 });
          } else if (el) {
            el.scrollIntoView({ behavior: 'smooth' });
          }
        } else if (typeof savedScrollY === 'number' && savedScrollY > 0) {
          const docHeight = document.documentElement?.scrollHeight || 0;
          const maxScroll = docHeight > window.innerHeight ? docHeight - window.innerHeight : 0;
          const finalY = (maxScroll > 0 && savedScrollY >= maxScroll - 600) ? maxScroll : savedScrollY;

          if (window.__lenis) {
            window.__lenis.scrollTo(finalY, { immediate: false, duration: 1.2 });
          } else {
            window.scrollTo({ top: finalY, behavior: 'smooth' });
          }
        }
      };

      // Perform scroll with multiple ticks to account for async page layout and dynamic content mounting
      setTimeout(performScroll, 50);
      setTimeout(performScroll, 250);
      setTimeout(performScroll, 500);
      setTimeout(performScroll, 900);
    };
    
    // Initial load
    handlePopState();
    
    // Scroll to segment or hash if matching section or footer
    const scrollToTarget = () => {
      const hash = window.location.hash.replace(/^#/, '');
      const segment = window.location.pathname.substring(1);
      const target = hash || (['about', 'research', 'training', 'upcoming', 'footer', 'contact'].includes(segment) ? segment : null);
      
      if (target === 'footer' || target === 'contact') {
        const scrollBottom = () => {
          const bottomEl = document.getElementById('footer-bottom');
          const el = document.getElementById('footer') || document.querySelector('footer');
          if (window.__lenis) {
            window.__lenis.scrollTo(bottomEl || el || 'bottom', { immediate: false, duration: 1.2 });
          } else {
            if (bottomEl) {
              bottomEl.scrollIntoView({ behavior: 'smooth' });
            } else if (el) {
              el.scrollIntoView({ behavior: 'smooth' });
            }
          }
          if (typeof window !== 'undefined' && document.documentElement) {
            const docHeight = Math.max(
              document.body?.scrollHeight || 0,
              document.documentElement?.scrollHeight || 0
            );
            if (docHeight > window.innerHeight) {
              window.scrollTo({ top: docHeight, behavior: 'smooth' });
            }
          }
        };
        setTimeout(scrollBottom, 50);
        setTimeout(scrollBottom, 250);
        setTimeout(scrollBottom, 500);
        setTimeout(scrollBottom, 900);
      } else if (target) {
        setTimeout(() => {
          const el = document.getElementById(target);
          if (window.__lenis && el) {
            window.__lenis.scrollTo(el, { immediate: false, duration: 1.2 });
          } else if (el) {
            el.scrollIntoView({ behavior: 'smooth' });
          }
        }, 150);
      }
    };

    if (getViewFromPath(window.location.pathname) !== 'auth') {
      scrollToTarget();
    }
    window.addEventListener('hashchange', scrollToTarget);

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', scrollToTarget);
    };
  }, []);

  useEffect(() => {
    if (currentView === 'auth') {
      if (window.__lenis) {
        window.__lenis.scrollTo(0, { immediate: true });
      }
      window.scrollTo(0, 0);
    }
  }, [currentView]);

  const navigate = (view, sectionId, extraParam = '') => {
    // Record current scroll position on outgoing history entry
    const currentScrollY = typeof window !== 'undefined' ? (window.scrollY || window.pageYOffset || 0) : 0;
    const isNearBottom = typeof document !== 'undefined' && document.documentElement
      ? (currentScrollY >= (document.documentElement.scrollHeight - window.innerHeight - 800))
      : false;

    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(
        { 
          ...(window.history.state || {}), 
          scrollY: currentScrollY,
          wasAtFooter: isNearBottom || (typeof window !== 'undefined' && (window.location.hash === '#footer' || window.location.pathname.endsWith('/footer')))
        },
        ''
      );
    }

    if (view) {
      setCurrentView(view);
    }

    if (extraParam) {
      window.history.pushState({}, '', `${getPathFromView(view)}?${extraParam}`);
      if (typeof window !== 'undefined' && window.scrollTo) {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    } else if (sectionId) {
      window.history.pushState({}, '', '/' + sectionId);
      setTimeout(() => {
        if (sectionId === 'footer' || sectionId === 'contact') {
          const el = document.getElementById('footer') || document.querySelector('footer');
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'end' });
          } else {
            window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
          }
        } else {
          const el = document.getElementById(sectionId);
          if (el) el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 100);
    } else {
      window.history.pushState({}, '', getPathFromView(view));
      if (typeof window !== 'undefined' && window.scrollTo) {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
  };

  return { navigate };
}

function ProtectedRoute({ permission, children, lang = 'ar', onNavigate }) {
  const { hasPermission, loading } = useAuth();

  if (loading) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: '#0b2849', fontFamily: 'Tajawal, sans-serif' }}>
          {lang === 'ar' ? 'جاري التحقق من الصلاحيات...' : 'Verifying permissions...'}
        </p>
      </div>
    );
  }

  const isAllowed = Array.isArray(permission)
    ? permission.some(p => hasPermission(p))
    : hasPermission(permission);

  if (!isAllowed) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', textAlign: 'center' }}>
        <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: 'rgba(239, 68, 68, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
        </div>
        <h2 style={{ color: '#0b2849', marginBottom: '8px', fontSize: '22px', fontWeight: 'bold', fontFamily: 'Tajawal, sans-serif' }}>
          {lang === 'ar' ? 'غير مصرح بالدخول' : 'Access Denied'}
        </h2>
        <p style={{ color: 'rgba(11, 40, 73, 0.7)', maxWidth: '400px', marginBottom: '24px', lineHeight: '1.6', fontSize: '14px', fontFamily: 'Tajawal, sans-serif' }}>
          {lang === 'ar' ? 'ليس لديك الصلاحيات الكافية للوصول إلى هذه الصفحة أو إدارة محتواها.' : 'You do not have sufficient permissions to access or manage this page.'}
        </p>
        <button 
          onClick={() => onNavigate('home')}
          style={{ background: '#0b2849', color: '#ffffff', border: 'none', padding: '10px 24px', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px', fontFamily: 'Tajawal, sans-serif' }}
        >
          {lang === 'ar' ? 'العودة للرئيسية' : 'Back to Home'}
        </button>
      </div>
    );
  }

  return children;
}

export function AppRouter({ currentView, setCurrentView, lang, setOpenedModal, navigate }) {
  const simpleNav = (view) => navigate(view);
  const paramNav = (view, idName, id) => navigate(view, null, `${idName}=${id}`);

  const renderView = () => {
    if (currentView === 'home' || currentView === 'newhome' || currentView === 'debug') return <NewHomePage lang={lang} setCurrentView={setCurrentView} setOpenedModal={setOpenedModal} onNavigate={simpleNav} />;
    if (currentView === 'about') return <AboutUsPage lang={lang} onJoinClick={() => navigate('network-membership')} onNavigate={(view, sectionId) => navigate(view, sectionId)} />;
    if (currentView === 'auth') return (
      <AuthPage 
        lang={lang} 
        onAuthSuccess={() => {
          let redirectUrl = null;
          try {
            redirectUrl = sessionStorage.getItem('cm_auth_redirect') || localStorage.getItem('cm_auth_redirect');
            if (redirectUrl) {
              sessionStorage.removeItem('cm_auth_redirect');
              localStorage.removeItem('cm_auth_redirect');
            }
          } catch (e) {}
          if (!redirectUrl) {
            try {
              const params = new URLSearchParams(window.location.search);
              redirectUrl = params.get('redirect');
            } catch (e) {}
          }
          let pathWithQuery = null;
          if (redirectUrl && typeof redirectUrl === 'string') {
            if (redirectUrl.startsWith('/') && !redirectUrl.startsWith('//')) {
              pathWithQuery = redirectUrl;
            } else if (redirectUrl.startsWith('http://') || redirectUrl.startsWith('https://')) {
              try {
                const u = new URL(redirectUrl);
                if (typeof window !== 'undefined' && u.origin === window.location.origin) {
                  pathWithQuery = u.pathname + u.search;
                }
              } catch (e) {}
            }
          }
          if (pathWithQuery) {
            const [targetPath] = pathWithQuery.split('?');
            const targetView = getViewFromPath(targetPath);
            window.history.pushState({}, '', pathWithQuery);
            setCurrentView(targetView);
          } else {
            setCurrentView('newhome');
          }
        }} 
      />
    );
    if (currentView === 'opportunities') return <OpportunitiesPage lang={lang} onNavigate={simpleNav} />;
    if (currentView === 'join') return <JoinUsPage lang={lang} onNavigate={navigate} />;
    if (currentView === 'write-article') return (
      <ProtectedRoute permission={['write:articles', 'manage:any_article']} lang={lang} onNavigate={simpleNav}>
        <ArticleEditorPage lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );
    if (currentView === 'profile') return <ProfilePage lang={lang} onNavigate={simpleNav} />;
    if (currentView === 'events') return <EventsPage lang={lang} onNavigate={simpleNav} />;
    
    if (currentView === 'news') return <NewsPage lang={lang} onNavigate={(v, id) => {
      if (v === 'article') paramNav('article', 'id', id); 
      else if (v === 'write-article' && id) navigate('write-article', null, id);
      else simpleNav(v);
    }} />;
    
    if (currentView === 'article') return <ArticleReaderPage lang={lang} onNavigate={(v, id) => {
      if (v === 'write-article' && id) navigate('write-article', null, id);
      else simpleNav(v);
    }} />;
    if (currentView === 'courses') return <LearningHubPage lang={lang} onNavigate={simpleNav} />;
    
    // Guarded Admin Portals
    if (currentView === 'admin-users') return (
      <ProtectedRoute permission={['manage:system', 'approve:users']} lang={lang} onNavigate={simpleNav}>
        <UserManagementDashboard lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );
    if (currentView === 'admin-stats') return (
      <ProtectedRoute permission="view:user_stats" lang={lang} onNavigate={simpleNav}>
        <UserStatsDashboard lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );
    if (currentView === 'admin-courses') return (
      <ProtectedRoute permission={['manage:any_course', 'manage:courses', 'write:courses']} lang={lang} onNavigate={simpleNav}>
        <CourseBuilderPage lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );
    if (currentView === 'admin-certificates') return (
      <ProtectedRoute permission={['issue:certs', 'manage:system']} lang={lang} onNavigate={simpleNav}>
        <CertificateAuditDashboard lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );
    if (currentView === 'admin-slider') return (
      <ProtectedRoute permission="manage:slider" lang={lang} onNavigate={simpleNav}>
        <SliderManagerPage lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );
    
    // ClimaMedix Professionals Network (public pages; member-only actions are enforced server-side)
    if (typeof currentView === 'string' && currentView.startsWith('network')) {
      return <NetworkSection view={currentView} lang={lang} navigate={navigate} />;
    }
    if (currentView === 'admin-network') return (
      <ProtectedRoute permission="manage:network" lang={lang} onNavigate={simpleNav}>
        <NetworkAdminDashboard lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );

    if (currentView === 'research') return <ResearchHubPage lang={lang} onNavigate={(v, id) => {
      if (v === 'research-detail') paramNav('research-detail', 'id', id); else simpleNav(v);
    }} />;
    
    if (currentView === 'research-upload') return (
      <ProtectedRoute permission="write:research" lang={lang} onNavigate={simpleNav}>
        <ResearchUploadPage lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );
    if (currentView === 'research-detail') return <ResearchDetailPage lang={lang} onNavigate={simpleNav} />;
    
    if (currentView === 'verify') return <CertificateVerificationPage lang={lang} certId={window.location.pathname.split('/').pop()} />;
    if (currentView === 'fellows') return <FellowsPage lang={lang} onNavigate={simpleNav} />;
    if (currentView === 'fellowships') return <FellowshipsPage lang={lang} onNavigate={simpleNav} />;
    if (currentView === 'fellow-dashboard') return <FellowDashboardPage lang={lang} onNavigate={simpleNav} />;
    if (currentView === 'my-dashboard') return <MyDashboardPage lang={lang} onNavigate={simpleNav} />;
    if (currentView === 'admin-fellowships') return (
      <ProtectedRoute permission={['manage:fellowships', 'manage:disciplines']} lang={lang} onNavigate={simpleNav}>
        <FellowshipAdminDashboard lang={lang} onNavigate={simpleNav} />
      </ProtectedRoute>
    );
    
    if (currentView === 'loading') return <LoadingViewerPage lang={lang} />;
    if (currentView === 'assets') return <AssetsExplorerPage lang={lang} onNavigate={simpleNav} />;
    if (currentView === 'privacy') return <PrivacyPolicyPage lang={lang} onNavigate={simpleNav} />;
    if (currentView === 'copyright') return <CopyrightPolicyPage lang={lang} onNavigate={simpleNav} />;

    return <NewHomePage lang={lang} setCurrentView={setCurrentView} setOpenedModal={setOpenedModal} onNavigate={simpleNav} />;
  };

  return (
    <Suspense fallback={
      <div style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: '36px', height: '36px', border: '3px solid #E2EFFA', borderTopColor: '#0b2849', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
      </div>
    }>
      {renderView()}
    </Suspense>
  );
}
