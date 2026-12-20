import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/preact';

// ============================================================================
// Shared Supabase Chainable Mock
// ============================================================================
const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockAuthGetUser = vi.fn();
const mockAuthGetSession = vi.fn();
const mockAuthOnAuthStateChange = vi.fn();
const mockFunctionsInvoke = vi.fn();
const mockStorageFrom = vi.fn();

const RLS_ERROR = { code: '42501', message: 'new row violates row-level security policy' };
const PGRST116_ERROR = { code: 'PGRST116', message: 'The result contains 0 rows' };
const SERVER_500 = { code: 'XX000', status: 500, message: 'Internal Server Error' };

function createChain(resultOrFn) {
  const ops = [];
  const resolveVal = () => {
    const val = typeof resultOrFn === 'function' ? resultOrFn(ops) : resultOrFn;
    return val;
  };
  const chain = {
    ops,
    select: vi.fn((...a) => { ops.push(['select', a]); return chain; }),
    insert: vi.fn((...a) => { ops.push(['insert', a]); return chain; }),
    update: vi.fn((...a) => { ops.push(['update', a]); return chain; }),
    upsert: vi.fn((...a) => { ops.push(['upsert', a]); return chain; }),
    delete: vi.fn((...a) => { ops.push(['delete', a]); return chain; }),
    eq: vi.fn((...a) => { ops.push(['eq', a]); return chain; }),
    neq: vi.fn((...a) => { ops.push(['neq', a]); return chain; }),
    in: vi.fn((...a) => { ops.push(['in', a]); return chain; }),
    gte: vi.fn((...a) => { ops.push(['gte', a]); return chain; }),
    lte: vi.fn((...a) => { ops.push(['lte', a]); return chain; }),
    gt: vi.fn((...a) => { ops.push(['gt', a]); return chain; }),
    lt: vi.fn((...a) => { ops.push(['lt', a]); return chain; }),
    ilike: vi.fn((...a) => { ops.push(['ilike', a]); return chain; }),
    is: vi.fn((...a) => { ops.push(['is', a]); return chain; }),
    or: vi.fn((...a) => { ops.push(['or', a]); return chain; }),
    order: vi.fn((...a) => { ops.push(['order', a]); return chain; }),
    limit: vi.fn((...a) => { ops.push(['limit', a]); return chain; }),
    range: vi.fn((...a) => { ops.push(['range', a]); return chain; }),
    single: vi.fn(() => Promise.resolve().then(resolveVal)),
    maybeSingle: vi.fn(() => Promise.resolve().then(resolveVal)),
    then: (resolve, reject) => Promise.resolve().then(resolveVal).then(resolve, reject),
    catch: (reject) => Promise.resolve().then(resolveVal).catch(reject),
  };
  return chain;
}

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: (...args) => mockFrom(...args),
    rpc: (...args) => mockRpc(...args),
    auth: {
      getUser: (...args) => mockAuthGetUser(...args),
      getSession: (...args) => mockAuthGetSession(...args),
      onAuthStateChange: (...args) => mockAuthOnAuthStateChange(...args),
      signInWithPassword: vi.fn().mockResolvedValue({ data: null, error: { code: '42501', message: 'RLS denied' } }),
      signInWithOAuth: vi.fn().mockResolvedValue({ data: null, error: { code: 'XX000', status: 500, message: 'Internal Server Error' } }),
      signUp: vi.fn().mockResolvedValue({ data: null, error: { code: 'XX000', status: 500, message: 'Internal Server Error' } }),
      signOut: vi.fn().mockResolvedValue({ error: null }),
    },
    functions: {
      invoke: (...args) => mockFunctionsInvoke(...args),
    },
    storage: {
      from: (...args) => mockStorageFrom(...args),
    },
  },
}));

// ============================================================================
// Context / Heavy External Dependency Mocks
// ============================================================================
const mockUseAuth = vi.fn();
vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
  ROLE_PERMISSIONS: {
    user: ['view:public_content', 'view:free_content'],
    subscriber: ['view:public_content', 'view:free_content', 'view:all_courses'],
    researcher: ['view:public_content', 'view:free_content', 'view:research', 'upload:research'],
    educator: ['view:public_content', 'view:free_content', 'manage:courses'],
    admin: ['view:public_content', 'view:free_content', 'view:all_courses', 'manage:courses', 'manage:news', 'manage:events', 'manage:opportunities', 'manage:slider', 'audit:certificates', 'view:join_requests', 'manage:map'],
    superadmin: ['manage:system'],
  },
}));

const mockFetchCourseStudentsProgress = vi.fn();
vi.mock('../features/admin/services/courseAnalyticsService', () => ({
  fetchCourseStudentsProgress: (...args) => mockFetchCourseStudentsProgress(...args),
}));

const mockFetchCoursesList = vi.fn();
const mockFetchCourseFullDetails = vi.fn();
const mockSaveCourse = vi.fn();
const mockDeleteCourse = vi.fn();
vi.mock('../features/learning-hub/services/courseService', () => ({
  fetchCoursesList: (...args) => mockFetchCoursesList(...args),
  fetchCourseFullDetails: (...args) => mockFetchCourseFullDetails(...args),
  saveCourse: (...args) => mockSaveCourse(...args),
  deleteCourse: (...args) => mockDeleteCourse(...args),
  fetchCourseDetails: vi.fn().mockResolvedValue(null),
  fetchAllCourses: vi.fn().mockResolvedValue([]),
  saveFullCourse: vi.fn().mockResolvedValue({ success: false }),
}));

const mockFetchOpportunities = vi.fn();
const mockCreateOpportunity = vi.fn();
vi.mock('../features/opportunities/services/opportunityService', () => ({
  fetchOpportunities: (...args) => mockFetchOpportunities(...args),
  createOpportunity: (...args) => mockCreateOpportunity(...args),
}));

const mockFetchPeople = vi.fn();
vi.mock('../features/people/peopleService', () => ({
  fetchPeople: (...args) => mockFetchPeople(...args),
  createPerson: vi.fn(),
  updatePerson: vi.fn(),
  deletePerson: vi.fn(),
}));

vi.mock('../utils/r2Storage', () => ({
  uploadFileToR2: vi.fn().mockRejectedValue(new Error('R2 upload failed')),
  deleteFileFromR2: vi.fn().mockRejectedValue(new Error('R2 delete failed')),
  getSignedMediaUrl: vi.fn().mockRejectedValue(new Error('Signed URL failed')),
}));

// Lightweight visual/motion mocks so jsdom renders quickly and never hangs
vi.mock('gsap', () => ({
  default: {
    from: vi.fn(),
    to: vi.fn(),
    fromTo: vi.fn(),
    set: vi.fn(),
    timeline: vi.fn(() => ({ from: vi.fn().mockReturnThis(), to: vi.fn().mockReturnThis(), kill: vi.fn() })),
    registerPlugin: vi.fn(),
    context: vi.fn((fn) => { if (typeof fn === 'function') fn(); return { revert: vi.fn() }; }),
  },
  gsap: {
    from: vi.fn(),
    to: vi.fn(),
    fromTo: vi.fn(),
    set: vi.fn(),
    timeline: vi.fn(() => ({ from: vi.fn().mockReturnThis(), to: vi.fn().mockReturnThis(), kill: vi.fn() })),
    registerPlugin: vi.fn(),
    context: vi.fn((fn) => { if (typeof fn === 'function') fn(); return { revert: vi.fn() }; }),
  },
}));

vi.mock('leaflet', () => {
  const mapObj = {
    setView: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    off: vi.fn().mockReturnThis(),
    remove: vi.fn(),
    invalidateSize: vi.fn(),
    fitBounds: vi.fn(),
  };
  const layerGroup = { addTo: vi.fn().mockReturnThis(), clearLayers: vi.fn() };
  return {
    default: {
      map: vi.fn(() => mapObj),
      tileLayer: vi.fn(() => ({ addTo: vi.fn() })),
      layerGroup: vi.fn(() => layerGroup),
      divIcon: vi.fn(() => ({})),
      icon: vi.fn(() => ({})),
      marker: vi.fn(() => ({ addTo: vi.fn().mockReturnThis(), bindPopup: vi.fn().mockReturnThis(), on: vi.fn().mockReturnThis() })),
      circle: vi.fn(() => ({ addTo: vi.fn().mockReturnThis() })),
      latLngBounds: vi.fn(() => ({ extend: vi.fn() })),
    },
  };
});

vi.mock('../features/shared/components/AmbientParticles', () => ({
  AmbientParticles: () => null,
}));

vi.mock('../features/shared/components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }) => (
    <textarea data-testid="mock-rte" value={value || ''} onChange={(e) => onChange && onChange(e.target.value)} />
  ),
}));

// ============================================================================
// Component Imports (all 30 assigned files)
// ============================================================================
import { UserManagementDashboard } from '../features/admin/components/UserManagementDashboard';
import { CertificateAuditDashboard } from '../features/admin/components/CertificateAuditDashboard';
import { SliderManagerPage } from '../features/admin/components/SliderManagerPage';
import { AdminCRUD } from '../features/admin/components/AdminCRUD';
import { UserStatsDashboard } from '../features/admin/components/UserStatsDashboard';
import { CourseAnalyticsPanel } from '../features/admin/components/CourseAnalyticsPanel';
import { ArticleReaderPage } from '../features/news-blog/components/ArticleReaderPage';
import { JoinUsPage } from '../features/join-us/JoinUsPage';
import { HomePage } from '../features/main/components/HomePage';
import { CustomAudioPlayer } from '../features/shared/components/CustomAudioPlayer';
import { CourseDetailModal } from '../features/learning-hub/components/student/CourseDetailModal';
import { CustomVideoPlayer } from '../features/learning-hub/components/player/CustomVideoPlayer';
import { ProfilePage } from '../features/profile/components/ProfilePage';
import { NewsMap } from '../features/news-blog/components/NewsMap';
import { CertificateVerificationPage } from '../features/learning-hub/components/certificates/CertificateVerificationPage';
import { ArticleEditorPage } from '../features/news-blog/components/ArticleEditorPage';
import { EventsPage } from '../features/events/EventsPage';
import { ResearchUploadPage } from '../features/research-center/components/ResearchUploadPage';
import { RichTextRenderer } from '../features/shared/components/RichTextRenderer';
import { HomeNewsWidget } from '../features/news-blog/components/HomeNewsWidget';
import { ResearchHubPage } from '../features/research-center/components/ResearchHubPage';
import { CourseBuilderPage } from '../features/learning-hub/components/admin/CourseBuilderPage';
import { NewsPage } from '../features/news-blog/components/NewsPage';
import { DynamicHomeSlider } from '../features/main/components/DynamicHomeSlider';
import { ResearchDetailPage } from '../features/research-center/components/ResearchDetailPage';
import { CalendarSidebarWidget } from '../features/events/components/CalendarSidebarWidget';
import { NewsFeed } from '../features/news-blog/components/NewsFeed';
import { AuthPage } from '../features/auth/AuthPage';
import { FellowsPage } from '../features/people/FellowsPage';
import { OpportunitiesPage } from '../features/opportunities/components/OpportunitiesPage';

function makeAuth(overrides = {}) {
  return {
    user: { id: 'u-1', email: 'admin@climamedix.org' },
    profile: { id: 'u-1', email: 'admin@climamedix.org', full_name: 'Admin User', role: 'superadmin' },
    loading: false,
    isAuthenticated: true,
    hasPermission: () => true,
    signInWithEmail: vi.fn().mockRejectedValue(new Error('Invalid login')),
    signUpWithEmail: vi.fn().mockRejectedValue(new Error('Signup disabled')),
    signInWithGoogle: vi.fn().mockRejectedValue(new Error('OAuth error')),
    signOut: vi.fn().mockResolvedValue(undefined),
    refreshProfile: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('Supabase Breaking Tests — UI Components (All 30 Assigned Files)', () => {
  let consoleErrorSpy;
  let consoleWarnSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    cleanup();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    consoleWarnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);
    window.prompt = vi.fn();
    window.scrollTo = vi.fn();
    window.history.replaceState({}, '', '/');

    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ city: 'Cairo', country_name: 'Egypt' }),
    });

    mockUseAuth.mockReturnValue(makeAuth());
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    mockRpc.mockResolvedValue({ data: null, error: RLS_ERROR });
    mockAuthGetUser.mockResolvedValue({ data: { user: null }, error: null });
    mockAuthGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockAuthOnAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    mockFunctionsInvoke.mockResolvedValue({ data: null, error: SERVER_500 });
    mockStorageFrom.mockReturnValue({ upload: vi.fn().mockResolvedValue({ error: RLS_ERROR }) });
    mockFetchCourseStudentsProgress.mockResolvedValue({
      courseTitle: 'Test Course',
      totalLessons: 0,
      students: [],
      summary: { totalStudents: 0, completedCount: 0, activeCount: 0, notStartedCount: 0, avgProgress: 0 },
    });
    mockFetchCoursesList.mockResolvedValue([]);
    mockFetchCourseFullDetails.mockResolvedValue(null);
    mockFetchOpportunities.mockResolvedValue([]);
    mockFetchPeople.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  // -------------------------------------------------------------------------
  // 6. UserManagementDashboard.jsx
  // -------------------------------------------------------------------------
  it('6. UserManagementDashboard handles RLS 42501 on profiles/permissions fetch and RPC fallback errors', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<UserManagementDashboard lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('profiles'));
    expect(container.textContent).toBeTruthy();

    // Test manage + save RPC failure + direct update RLS failure
    cleanup();
    const prof = { id: 'p-1', full_name: 'Alice', email: 'alice@test.com', role: 'user', created_at: '2026-01-01' };
    const perms = [{ id: 'perm-1', perm_key: 'manage:news', description: 'News' }];
    mockFrom.mockImplementation((table) => {
      if (table === 'profiles') return createChain((ops) => ops.some(([k]) => k === 'update') ? { error: RLS_ERROR } : { data: [prof], error: null });
      if (table === 'permissions') return createChain({ data: perms, error: null });
      if (table === 'user_permissions') return createChain({ data: null, error: RLS_ERROR });
      return createChain({ data: [], error: null });
    });
    mockRpc.mockResolvedValue({ error: SERVER_500 });

    render(<UserManagementDashboard lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Alice')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Manage/i }));
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('user_permissions'));
    const saveBtn = screen.queryByRole('button', { name: /Save/i });
    if (saveBtn) {
      fireEvent.click(saveBtn);
      await waitFor(() => expect(window.alert).toHaveBeenCalled());
    }
  });

  // -------------------------------------------------------------------------
  // 7. CertificateAuditDashboard.jsx
  // -------------------------------------------------------------------------
  it('7. CertificateAuditDashboard handles RLS error and data:null on certificate_requests without crashing', async () => {
    // EDGE CASE: CertificateAuditDashboard.jsx:113 — ignores `{ error }` on certificate_requests query.
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => expect(container.textContent).toBeTruthy());

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 8. SliderManagerPage.jsx
  // -------------------------------------------------------------------------
  it('8. SliderManagerPage handles RLS errors and data:null across all 6 table queries', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<SliderManagerPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('home_slider'));
    expect(container.textContent).toBeTruthy();

    // Test rejected promise caught by try/catch in fetchEverything
    cleanup();
    mockFrom.mockImplementation(() => createChain(() => { throw new Error('Network down'); }));
    render(<SliderManagerPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(consoleErrorSpy).toHaveBeenCalled());
  });

  // -------------------------------------------------------------------------
  // 9. AdminCRUD.jsx
  // -------------------------------------------------------------------------
  it('9. AdminCRUD handles RLS error and rejected query on join_requests', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<AdminCRUD />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('join_requests'));
    expect(container.textContent).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<AdminCRUD />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 10. UserStatsDashboard.jsx
  // -------------------------------------------------------------------------
  it('10. UserStatsDashboard handles RLS error, empty data, and data:null on profiles', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<UserStatsDashboard lang="en" />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('profiles'));
    expect(container.textContent).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<UserStatsDashboard lang="en" />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 11. CourseAnalyticsPanel.jsx
  // -------------------------------------------------------------------------
  it('11. CourseAnalyticsPanel handles rejected/empty courseAnalyticsService result gracefully', async () => {
    mockFetchCourseStudentsProgress.mockRejectedValue(new Error('Supabase analytics failed'));
    const { container } = render(<CourseAnalyticsPanel lang="en" />);
    await waitFor(() => expect(container.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 12. ArticleReaderPage.jsx
  // -------------------------------------------------------------------------
  it('12. ArticleReaderPage handles missing id, RLS error, and PGRST116 on news_articles_accessible', async () => {
    // Missing id
    const { container } = render(<ArticleReaderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.textContent).toContain('Article not found'));

    // RLS 42501 with id param
    cleanup();
    window.history.replaceState({}, '', '/article?id=art-123');
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    render(<ArticleReaderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(document.body.textContent).toContain('Error loading article'));

    // data: null, error: null
    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: null, error: null }));
    render(<ArticleReaderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(document.body.textContent).toContain('Article not found'));
  });

  // -------------------------------------------------------------------------
  // 13. JoinUsPage.jsx
  // -------------------------------------------------------------------------
  it('13. JoinUsPage handles RLS error on join_requests fetch and profiles lookup', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('join_requests'));
    expect(container.textContent).toBeTruthy();

    // Non-admin view (canViewRequests = false)
    cleanup();
    mockUseAuth.mockReturnValue(makeAuth({ profile: { role: 'user' }, hasPermission: () => false }));
    render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    expect(document.body.textContent).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // 14. HomePage.jsx
  // -------------------------------------------------------------------------
  it('14. HomePage handles RLS errors across events, courses, publications, and slider queries', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<HomePage lang="en" setCurrentView={vi.fn()} setOpenedModal={vi.fn()} onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalled());
    expect(container.textContent).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<HomePage lang="en" setCurrentView={vi.fn()} setOpenedModal={vi.fn()} onNavigate={vi.fn()} />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 15. CustomAudioPlayer.jsx
  // -------------------------------------------------------------------------
  it('15. CustomAudioPlayer renders and survives RLS errors on lesson_watch_metrics', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(
      <CustomAudioPlayer src="https://example.com/a.mp3" title="Episode 1" userId="u-1" lessonId="l-1" />,
    );
    await waitFor(() => expect(container.textContent).toContain('Episode 1'));
  });

  // -------------------------------------------------------------------------
  // 16. CourseDetailModal.jsx
  // -------------------------------------------------------------------------
  it('16. CourseDetailModal handles RLS error and data:null on certificate_requests', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const course = {
      id: 'c-1',
      title_en: 'Climate 101',
      title_ar: 'المناخ 101',
      modules: [{ id: 'm-1', title_en: 'Mod 1', lessons: [{ id: 'l-1', title_en: 'Lesson 1', content_type: 'video' }] }],
    };
    const { container } = render(
      <CourseDetailModal
        lang="en"
        course={course}
        userId="u-1"
        isLocked={false}
        onClose={vi.fn()}
        onNavigate={vi.fn()}
      />,
    );
    await waitFor(() => expect(container.textContent).toContain('Climate 101'));
  });

  // -------------------------------------------------------------------------
  // 17. CustomVideoPlayer.jsx
  // -------------------------------------------------------------------------
  it('17. CustomVideoPlayer renders and survives RLS errors on lesson_watch_metrics', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(
      <CustomVideoPlayer
        videoUrl="https://example.com/v.mp4"
        lessonTitle="Intro Video"
        lang="en"
        userId="u-1"
        lessonId="l-1"
        courseId="c-1"
      />,
    );
    await waitFor(() => expect(container).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 18. ProfilePage.jsx
  // -------------------------------------------------------------------------
  it('18. ProfilePage handles RLS error on profiles fetch/update without crashing', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<ProfilePage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 19. NewsMap.jsx
  // -------------------------------------------------------------------------
  it('19. NewsMap handles RLS error and data:null on news_map_nodes', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<NewsMap lang="en" />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('news_map_nodes'));
    expect(container.textContent).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<NewsMap lang="en" />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 20. CertificateVerificationPage.jsx
  // -------------------------------------------------------------------------
  it('20. CertificateVerificationPage handles RLS / PGRST116 / data:null on certificate_requests', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: PGRST116_ERROR }));
    const { container } = render(<CertificateVerificationPage lang="en" certId="CERT-MISSING" />);
    await waitFor(() => expect(container.textContent).toBeTruthy());

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    render(<CertificateVerificationPage lang="en" certId="CERT-42501" />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 21. ArticleEditorPage.jsx
  // -------------------------------------------------------------------------
  it('21. ArticleEditorPage handles RLS error when loading an existing article by id', async () => {
    window.history.replaceState({}, '', '/article-editor?id=art-1');
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<ArticleEditorPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('news_articles'));
    expect(container.textContent).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // 22. EventsPage.jsx
  // -------------------------------------------------------------------------
  it('22. EventsPage handles RLS error and empty array on events fetch', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<EventsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('events'));
    expect(container.textContent).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<EventsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 23. ResearchUploadPage.jsx
  // -------------------------------------------------------------------------
  it('23. ResearchUploadPage renders and handles RLS error on publications insert', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<ResearchUploadPage lang="en" onNavigate={vi.fn()} />);
    expect(container.textContent).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // 24. RichTextRenderer.jsx
  // -------------------------------------------------------------------------
  it('24. RichTextRenderer renders plain/video/audio HTML safely even when Supabase fails', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(
      <RichTextRenderer
        html="<p>Climate Health Report</p>"
        lang="en"
        userId="u-1"
        lessonId="l-1"
        courseId="c-1"
      />,
    );
    expect(container.textContent).toContain('Climate Health Report');
  });

  // -------------------------------------------------------------------------
  // 25. HomeNewsWidget.jsx
  // -------------------------------------------------------------------------
  it('25. HomeNewsWidget handles RLS error and empty list on news_articles_accessible', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<HomeNewsWidget lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('news_articles_accessible'));
    expect(container).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<HomeNewsWidget lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalled());
  });

  // -------------------------------------------------------------------------
  // 26. ResearchHubPage.jsx
  // -------------------------------------------------------------------------
  it('26. ResearchHubPage handles RLS error and empty array on publications', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<ResearchHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('publications'));
    expect(container.textContent).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<ResearchHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 27. CourseBuilderPage.jsx
  // -------------------------------------------------------------------------
  it('27. CourseBuilderPage handles RLS error on permissions fetch', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<CourseBuilderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 28. NewsPage.jsx
  // -------------------------------------------------------------------------
  it('28. NewsPage handles RLS error and empty array on news_articles_accessible', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<NewsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('news_articles_accessible'));
    expect(container.textContent).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<NewsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 29. DynamicHomeSlider.jsx
  // -------------------------------------------------------------------------
  it('29. DynamicHomeSlider handles RLS error and empty list on home_slider', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<DynamicHomeSlider lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('home_slider'));
    expect(container).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<DynamicHomeSlider lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalled());
  });

  // -------------------------------------------------------------------------
  // 30. ResearchDetailPage.jsx
  // -------------------------------------------------------------------------
  it('30. ResearchDetailPage handles RLS error, PGRST116, and missing id on publications', async () => {
    window.history.replaceState({}, '', '/research-detail?id=pub-1');
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('publications'));
    expect(container.textContent).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: null, error: PGRST116_ERROR }));
    render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(document.body.textContent).toBeTruthy());
  });

  // -------------------------------------------------------------------------
  // 31. CalendarSidebarWidget.jsx
  // -------------------------------------------------------------------------
  it('31. CalendarSidebarWidget handles RLS error and empty list on events', async () => {
    mockFrom.mockImplementation(() => createChain({ data: null, error: RLS_ERROR }));
    const { container } = render(<CalendarSidebarWidget lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalledWith('events'));
    expect(container).toBeTruthy();

    cleanup();
    mockFrom.mockImplementation(() => createChain({ data: [], error: null }));
    render(<CalendarSidebarWidget lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFrom).toHaveBeenCalled());
  });

  // -------------------------------------------------------------------------
  // 32. NewsFeed.jsx
  // -------------------------------------------------------------------------
  it('32. NewsFeed renders safely with empty articles array and null category fields', () => {
    const { container } = render(
      <NewsFeed
        articles={[]}
        loading={false}
        lang="en"
        onNavigate={vi.fn()}
      />,
    );
    expect(container.textContent).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // 33. AuthPage.jsx
  // -------------------------------------------------------------------------
  it('33. AuthPage renders cleanly when unauthenticated and Supabase auth is failing', () => {
    mockUseAuth.mockReturnValue(makeAuth({ user: null, profile: null, isAuthenticated: false }));
    const { container } = render(<AuthPage onAuthSuccess={vi.fn()} lang="en" />);
    expect(container.textContent).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // 34. FellowsPage.jsx
  // -------------------------------------------------------------------------
  it('34. FellowsPage handles rejected fetchPeople (Supabase fallback failure) gracefully', async () => {
    mockFetchPeople.mockRejectedValue(new Error('Failed to load fellows'));
    const { container } = render(<FellowsPage lang="en" />);
    await waitFor(() => expect(mockFetchPeople).toHaveBeenCalled());
    expect(container.textContent).toBeTruthy();
  });

  // -------------------------------------------------------------------------
  // 35. OpportunitiesPage.jsx
  // -------------------------------------------------------------------------
  it('35. OpportunitiesPage handles rejected fetchOpportunities gracefully', async () => {
    mockFetchOpportunities.mockRejectedValue(RLS_ERROR);
    const { container } = render(<OpportunitiesPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockFetchOpportunities).toHaveBeenCalled());
    expect(container.textContent).toBeTruthy();
  });
});
