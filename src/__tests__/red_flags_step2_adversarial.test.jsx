import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/preact';

// ─── Hoisted shared mocks ─────────────────────────────────────────────────────
const {
  mockSupabaseFrom,
  mockSupabaseRpc,
  mockGetUser,
  mockUseAuth,
  mockFetchCourses,
  mockFetchEnrollments,
  mockEnrollInCourse,
  mockCheckEnrollment,
  mockFetchCompletedLessons,
  mockIssueCertificate,
  mockFetchUserCertificates,
  mockCertGeneratorProps,
} = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockSupabaseRpc: vi.fn(),
  mockGetUser: vi.fn(),
  mockUseAuth: vi.fn(),
  mockFetchCourses: vi.fn(),
  mockFetchEnrollments: vi.fn(),
  mockEnrollInCourse: vi.fn(),
  mockCheckEnrollment: vi.fn(),
  mockFetchCompletedLessons: vi.fn(),
  mockIssueCertificate: vi.fn(),
  mockFetchUserCertificates: vi.fn(),
  mockCertGeneratorProps: vi.fn(),
}));

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: (...args) => mockSupabaseFrom(...args),
    rpc: (...args) => mockSupabaseRpc(...args),
    auth: {
      getUser: (...args) => mockGetUser(...args),
    },
    functions: {
      invoke: vi.fn().mockResolvedValue({ data: null, error: null }),
    },
  },
}));

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../features/learning-hub/services/lmsService', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    fetchCourses: (...args) => mockFetchCourses(...args),
    fetchEnrollments: (...args) => mockFetchEnrollments(...args),
    enrollInCourse: (...args) => mockEnrollInCourse(...args),
    checkEnrollment: (...args) => mockCheckEnrollment(...args),
    fetchCompletedLessons: (...args) => mockFetchCompletedLessons(...args),
    issueCertificate: (...args) => mockIssueCertificate(...args),
    fetchUserCertificates: (...args) => mockFetchUserCertificates(...args),
  };
});

vi.mock('../features/learning-hub/components/certificates/CertificateGenerator', () => ({
  CertificateGenerator: (props) => {
    mockCertGeneratorProps(props);
    return (
      <div data-testid="cert-generator">
        <span data-testid="cert-name">{props.recipientName}</span>
        <span data-testid="cert-course">{props.courseTitle}</span>
        <span data-testid="cert-id">{props.certId}</span>
      </div>
    );
  },
}));

vi.mock('../features/learning-hub/components/student/CourseDetailModal', () => ({
  CourseDetailModal: ({ course, onClose, isLocked }) => (
    <div data-testid="course-detail-modal" data-locked={String(Boolean(isLocked))}>
      <span data-testid="modal-course-id">{course?.id}</span>
      <button onClick={onClose}>CloseModal</button>
    </div>
  ),
}));

vi.mock('../features/news-blog/components/HomeNewsWidget', () => ({
  HomeNewsWidget: () => <div data-testid="home-news-widget" />,
}));
vi.mock('../features/events/components/CalendarSidebarWidget', () => ({
  CalendarSidebarWidget: () => <div data-testid="calendar-sidebar" />,
}));
vi.mock('../features/main/components/DynamicHomeSlider', () => ({
  DynamicHomeSlider: () => <div data-testid="dynamic-home-slider" />,
}));
vi.mock('../features/main/components/ArabWorldMapSVG', () => ({
  ArabWorldMapSVG: () => <div data-testid="arab-world-map" />,
}));
vi.mock('../features/shared/components/AmbientParticles', () => ({
  AmbientParticles: () => <div data-testid="ambient-particles" />,
}));

import { LearningHubPage } from '../features/learning-hub/components/student/LearningHubPage';
import { CertificateVerificationPage } from '../features/learning-hub/components/certificates/CertificateVerificationPage';
import { HomePage } from '../features/main/components/HomePage';
import { ResearchHubPage } from '../features/research-center/components/ResearchHubPage';
import { ResearchDetailPage } from '../features/research-center/components/ResearchDetailPage';
import { ArticleReaderPage } from '../features/news-blog/components/ArticleReaderPage';

// Import real lmsService directly (bypasses partial vi.mock above via importActual)
async function getRealLmsService() {
  return await vi.importActual('../features/learning-hub/services/lmsService');
}

// Helper to build a chainable Supabase query mock
function makeChain(result) {
  const calls = { select: [], eq: [], in: [], order: [], limit: [], gte: [], single: 0, maybeSingle: 0 };
  const chain = {
    _calls: calls,
    select: (cols) => { calls.select.push(cols); return chain; },
    eq: (k, v) => { calls.eq.push([k, v]); return chain; },
    in: (k, v) => { calls.in.push([k, v]); return chain; },
    order: (...a) => { calls.order.push(a); return chain; },
    limit: (n) => { calls.limit.push(n); return chain; },
    gte: (...a) => { calls.gte.push(a); return chain; },
    insert: () => chain,
    update: () => chain,
    delete: () => chain,
    single: () => {
      calls.single += 1;
      return Promise.resolve(typeof result === 'function' ? result() : result);
    },
    maybeSingle: () => {
      calls.maybeSingle += 1;
      return Promise.resolve(typeof result === 'function' ? result() : result);
    },
    then: (resolve, reject) => {
      const val = typeof result === 'function' ? result() : result;
      return Promise.resolve(val).then(resolve, reject);
    },
  };
  return chain;
}

const SAMPLE_USER = { id: 'user-1', email: 'student@example.com' };
const SAMPLE_COURSES = [
  {
    id: 'course-1',
    title_ar: 'دورة أولى',
    title_en: 'Course One',
    description_ar: 'وصف 1',
    description_en: 'Description 1',
    category: 'Climate',
    duration: '4 weeks',
    teaser_permission_key: 'view:public_content',
    full_access_permission_key: 'view:all_courses',
  },
  {
    id: 'course-2',
    title_ar: 'دورة ثانية',
    title_en: 'Course Two',
    description_ar: 'وصف 2',
    description_en: 'Description 2',
    category: 'Health',
    duration: '6 weeks',
    teaser_permission_key: 'fellowship_only',
    full_access_permission_key: 'fellowship_only',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  window.alert = vi.fn();
  window.history.replaceState({}, '', '/');

  mockUseAuth.mockReturnValue({
    user: SAMPLE_USER,
    userProfile: { id: 'user-1', full_name: 'Test Student' },
    hasPermission: (key) => key === 'view:public_content' || key === 'view:all_courses',
  });
  mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
  mockSupabaseRpc.mockResolvedValue({ data: [], error: null });
  mockSupabaseFrom.mockImplementation(() => makeChain({ data: [], error: null }));

  mockFetchCourses.mockResolvedValue(SAMPLE_COURSES);
  mockFetchEnrollments.mockResolvedValue([]);
  mockFetchUserCertificates.mockResolvedValue([]);
  mockFetchCompletedLessons.mockResolvedValue({ completedSet: new Set(), totalLessons: 5 });
  mockCheckEnrollment.mockResolvedValue(null);
  mockEnrollInCourse.mockResolvedValue({ id: 'enr-1', course_id: 'course-1' });
});

afterEach(() => {
  cleanup();
});

// ═══════════════════════════════════════════════════════════════════════════════
// 1. LearningHubPage.jsx
// ═══════════════════════════════════════════════════════════════════════════════
describe('1. LearningHubPage adversarial QA', () => {
  it('does NOT auto-enroll on initial load or when clicking a course card', async () => {
    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Course One')).toBeTruthy();
    });

    expect(mockEnrollInCourse).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Course One'));
    await waitFor(() => {
      expect(screen.getByTestId('course-detail-modal')).toBeTruthy();
    });

    expect(mockEnrollInCourse).not.toHaveBeenCalled();
  });

  it('handles fetchCourses / fetchEnrollments / fetchUserCertificates returning null without crashing', async () => {
    mockFetchCourses.mockResolvedValue(null);
    mockFetchEnrollments.mockResolvedValue(null);
    mockFetchUserCertificates.mockResolvedValue(null);

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/No courses available yet/i)).toBeTruthy();
    });
    expect(mockEnrollInCourse).not.toHaveBeenCalled();
  });

  it('handles fetchUserCertificates rejecting without crashing or hanging on loading', async () => {
    mockFetchUserCertificates.mockRejectedValue(new Error('certs 500'));

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/No courses available yet/i)).toBeTruthy();
    });
  });

  it('handles non-array object response from fetchCourses without crashing', async () => {
    mockFetchCourses.mockResolvedValue({ bad: 'shape' });
    mockFetchEnrollments.mockResolvedValue({});
    mockFetchUserCertificates.mockResolvedValue({});

    expect(() => render(<LearningHubPage lang="en" onNavigate={vi.fn()} />)).not.toThrow();
    await waitFor(() => {
      expect(screen.queryByText('Course One')).toBeNull();
    });
  });

  it('RED FLAG: rapid double-click on Enroll must NOT call enrollInCourse twice (race condition)', async () => {
    let resolveCheck;
    mockCheckEnrollment.mockImplementation(
      () => new Promise((resolve) => { resolveCheck = resolve; })
    );

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Course One')).toBeTruthy();
    });

    const enrollBtn = screen.getByRole('button', { name: /Enroll Now/i });
    fireEvent.click(enrollBtn);
    fireEvent.click(enrollBtn);

    // Resolve both in-flight checkEnrollment calls
    resolveCheck(null);

    await waitFor(() => {
      expect(mockEnrollInCourse).toHaveBeenCalled();
    });

    expect(mockEnrollInCourse).toHaveBeenCalledTimes(1);
  });

  it('does NOT expose Enroll button on locked fellowship_only course', async () => {
    mockUseAuth.mockReturnValue({
      user: SAMPLE_USER,
      userProfile: { id: 'user-1', full_name: 'Plain Student' },
      hasPermission: (key) => key === 'view:public_content',
    });

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Course Two')).toBeTruthy();
    });

    const upgradeButtons = screen.getAllByRole('button', { name: /Upgrade for Access/i });
    expect(upgradeButtons.length).toBeGreaterThan(0);
    expect(mockEnrollInCourse).not.toHaveBeenCalled();
  });

  it('handleCloseCourseModal clears modal and strips course query params cleanly', async () => {
    window.history.replaceState({}, '', '/courses?course=course-1&lesson=l1');

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByTestId('course-detail-modal')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'CloseModal' }));

    await waitFor(() => {
      expect(screen.queryByTestId('course-detail-modal')).toBeNull();
    });
    expect(window.location.search).toBe('');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 2. CertificateVerificationPage.jsx
// ═══════════════════════════════════════════════════════════════════════════════
describe('2. CertificateVerificationPage adversarial QA', () => {
  it('RED FLAG: whitespace-only certId must NOT call verify_certificate RPC', async () => {
    render(<CertificateVerificationPage lang="en" certId="   " />);

    await waitFor(() => {
      expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy();
    });
    expect(mockSupabaseRpc).not.toHaveBeenCalled();
  });

  it('handles undefined / null certId without calling RPC', async () => {
    const { rerender } = render(<CertificateVerificationPage lang="en" certId={undefined} />);
    await waitFor(() => {
      expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy();
    });
    expect(mockSupabaseRpc).not.toHaveBeenCalled();

    rerender(<CertificateVerificationPage lang="en" certId={null} />);
    await waitFor(() => {
      expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy();
    });
    expect(mockSupabaseRpc).not.toHaveBeenCalled();
  });

  it('handles extremely long string and SQL-like special chars safely', async () => {
    mockSupabaseRpc.mockResolvedValue({ data: [], error: null });
    const malicious = "'; DROP TABLE certificates; -- " + 'A'.repeat(1000);

    render(<CertificateVerificationPage lang="en" certId={malicious} />);
    await waitFor(() => {
      expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy();
    });
    expect(screen.queryByTestId('cert-generator')).toBeNull();
  });

  it('handles empty array [] and { data: null, error: null } responses as invalid', async () => {
    mockSupabaseRpc.mockResolvedValueOnce({ data: [], error: null });
    const { rerender } = render(<CertificateVerificationPage lang="en" certId="c-empty" />);
    await waitFor(() => {
      expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy();
    });

    mockSupabaseRpc.mockResolvedValueOnce({ data: null, error: null });
    rerender(<CertificateVerificationPage lang="en" certId="c-null" />);
    await waitFor(() => {
      expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy();
    });
  });

  it('RED FLAG: non-approved object {} with no status must NOT render a valid certificate', async () => {
    mockSupabaseRpc.mockResolvedValue({ data: {}, error: null });

    render(<CertificateVerificationPage lang="en" certId="c-obj" />);
    await waitFor(() => {
      expect(screen.queryByText(/Verifying certificate/i)).toBeNull();
    });
    expect(screen.queryByTestId('cert-generator')).toBeNull();
    expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy();
  });

  it.each(['revoked', 'REVOKED', 'pending', 'rejected', null, ''])(
    'RED FLAG: status=%s must NOT render a valid certificate',
    async (badStatus) => {
      mockSupabaseRpc.mockResolvedValue({
        data: [{ id: 'c-1', status: badStatus, recipient_name_en: 'Eve', course_title_en: 'Course' }],
        error: null,
      });

      render(<CertificateVerificationPage lang="en" certId="c-1" />);
      await waitFor(() => {
        expect(screen.queryByText(/Verifying certificate/i)).toBeNull();
      });
      expect(screen.queryByTestId('cert-generator')).toBeNull();
      expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy();
    }
  );

  it('renders valid certificate for status="approved" and leaks ZERO PII even if RPC includes extra fields', async () => {
    mockSupabaseRpc.mockResolvedValue({
      data: [{
        id: 'cert-ok',
        status: 'approved',
        recipient_name_en: 'Dr. Nadia',
        course_title_en: 'Climate Epidemiology',
        email: 'nadia-secret@example.com',
        phone: '+966555123456',
      }],
      error: null,
    });

    const { container } = render(<CertificateVerificationPage lang="en" certId="cert-ok" />);
    await waitFor(() => {
      expect(screen.getByTestId('cert-generator')).toBeTruthy();
    });

    expect(screen.getByTestId('cert-name').textContent).toBe('Dr. Nadia');
    expect(container.textContent).not.toContain('nadia-secret@example.com');
    expect(container.textContent).not.toContain('+966555123456');
    const lastCall = mockCertGeneratorProps.mock.calls.at(-1)?.[0];
    expect(JSON.stringify(lastCall)).not.toContain('nadia-secret@example.com');
    expect(JSON.stringify(lastCall)).not.toContain('+966555123456');
  });

  it('guards against stale-response race when certId changes rapidly (cert-slow -> cert-fast)', async () => {
    let resolveSlow;
    let resolveFast;
    mockSupabaseRpc.mockImplementation((_fn, params) => {
      if (params.p_cert_id === 'cert-slow') {
        return new Promise((r) => { resolveSlow = r; });
      }
      return new Promise((r) => { resolveFast = r; });
    });

    const { rerender } = render(<CertificateVerificationPage lang="en" certId="cert-slow" />);
    rerender(<CertificateVerificationPage lang="en" certId="cert-fast" />);

    resolveFast({
      data: [{ id: 'cert-fast', status: 'approved', recipient_name_en: 'Fast Winner', course_title_en: 'Fast' }],
      error: null,
    });

    await waitFor(() => {
      expect(screen.getByTestId('cert-name').textContent).toBe('Fast Winner');
    });

    // Now the stale slow response arrives
    resolveSlow({
      data: [{ id: 'cert-slow', status: 'approved', recipient_name_en: 'Stale Loser', course_title_en: 'Slow' }],
      error: null,
    });

    await waitFor(() => {
      expect(screen.getByTestId('cert-name').textContent).toBe('Fast Winner');
    });
    expect(screen.getByTestId('cert-id').textContent).toBe('cert-fast');
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 3. HomePage, ResearchHubPage, ResearchDetailPage
// ═══════════════════════════════════════════════════════════════════════════════
describe('3. Research views (publications_accessible & XSS) adversarial QA', () => {
  it('HomePage queries publications_accessible and NEVER raw publications', async () => {
    const queriedTables = [];
    mockSupabaseFrom.mockImplementation((table) => {
      queriedTables.push(table);
      return makeChain({ data: [], error: null });
    });

    render(<HomePage lang="en" setCurrentView={vi.fn()} onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(queriedTables).toContain('publications_accessible');
    });
    expect(queriedTables).not.toContain('publications');
  });

  it('RED FLAG: HomePage should distinguish error state from empty state when publications_accessible fails', async () => {
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'publications_accessible') {
        return makeChain({ data: null, error: { message: 'boom' } });
      }
      return makeChain({ data: [], error: null });
    });

    render(<HomePage lang="en" setCurrentView={vi.fn()} onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.queryByText(/Loading research/i)).toBeNull();
    });
    expect(screen.queryByText(/No research available/i)).toBeNull();
  });

  it('ResearchHubPage queries publications_accessible, handles null data & missing titles, and never queries raw publications', async () => {
    const queriedTables = [];
    mockSupabaseFrom.mockImplementation((table) => {
      queriedTables.push(table);
      return makeChain({ data: null, error: null });
    });

    render(<ResearchHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/No research published yet/i)).toBeTruthy();
    });
    expect(queriedTables).toContain('publications_accessible');
    expect(queriedTables).not.toContain('publications');
  });

  it('ResearchHubPage shows alert error state (not empty state) when publications_accessible fails', async () => {
    mockSupabaseFrom.mockImplementation(() => makeChain({ data: null, error: { message: 'RLS error' } }));

    render(<ResearchHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
    expect(screen.queryByText(/No research published yet/i)).toBeNull();
  });

  it('ResearchHubPage handles paywall-masked pdf_url: null and missing title_ar/title_en without crashing', async () => {
    mockSupabaseFrom.mockImplementation(() => makeChain({
      data: [{
        id: 'pub-masked',
        title_ar: null,
        title_en: null,
        authors: 'Author A',
        year: 2026,
        abstract_ar: null,
        abstract_en: null,
        pdf_url: null,
        category: 'research',
      }],
      error: null,
    }));

    render(<ResearchHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText(/No file/i)).toBeTruthy();
    });
  });

  it('RED FLAG: ResearchHubPage must NOT render javascript: pdf_url as href', async () => {
    mockSupabaseFrom.mockImplementation(() => makeChain({
      data: [{
        id: 'pub-xss',
        title_en: 'XSS Paper',
        authors: 'Attacker',
        year: 2026,
        pdf_url: 'javascript:alert(1)',
        category: 'research',
      }],
      error: null,
    }));

    const { container } = render(<ResearchHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('XSS Paper')).toBeTruthy();
    });

    const dangerousLink = container.querySelector('a[href^="javascript:"]');
    expect(dangerousLink).toBeNull();
  });

  it('ResearchDetailPage queries publications_accessible and handles missing id cleanly', async () => {
    window.history.replaceState({}, '', '/research-detail');
    render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/Publication Not Found/i)).toBeTruthy();
    });
  });

  it('ResearchDetailPage handles paywall-masked pdf_url: null safely', async () => {
    const queriedTables = [];
    window.history.replaceState({}, '', '/research-detail?id=pub-1');
    mockSupabaseFrom.mockImplementation((table) => {
      queriedTables.push(table);
      return makeChain({
        data: {
          id: 'pub-1',
          title_en: 'Paywalled Paper',
          authors: 'Dr. A',
          year: 2026,
          pdf_url: null,
          created_at: '2026-01-01T00:00:00Z',
        },
        error: null,
      });
    });

    const { container } = render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Paywalled Paper')).toBeTruthy();
    });

    expect(queriedTables).toContain('publications_accessible');
    expect(queriedTables).not.toContain('publications');
    expect(container.querySelector('.rdp-download-btn')).toBeNull();
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
  ])('RED FLAG: ResearchDetailPage must NOT render dangerous href=%s', async (badUrl) => {
    window.history.replaceState({}, '', '/research-detail?id=pub-xss');
    mockSupabaseFrom.mockImplementation(() => makeChain({
      data: {
        id: 'pub-xss',
        title_en: 'Bad Link Paper',
        authors: 'Mallory',
        year: 2026,
        pdf_url: badUrl,
        created_at: '2026-01-01T00:00:00Z',
      },
      error: null,
    }));

    const { container } = render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Bad Link Paper')).toBeTruthy();
    });

    const link = container.querySelector('a.rdp-download-btn');
    expect(link).toBeNull();
  });

  it('RED FLAG: ResearchDetailPage must NOT crash when pdf_url is a non-string (url.split)', async () => {
    window.history.replaceState({}, '', '/research-detail?id=pub-num');
    mockSupabaseFrom.mockImplementation(() => makeChain({
      data: {
        id: 'pub-num',
        title_en: 'Non-String URL Paper',
        authors: 'Tester',
        year: 2026,
        pdf_url: 12345,
        created_at: '2026-01-01T00:00:00Z',
      },
      error: null,
    }));

    expect(() => render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />)).not.toThrow();
    await waitFor(() => {
      expect(screen.getByText('Non-String URL Paper')).toBeTruthy();
    });
  });

  it('RED FLAG: ResearchDetailPage should render an error alert instead of "Not Found" on DB error', async () => {
    window.history.replaceState({}, '', '/research-detail?id=pub-err');
    mockSupabaseFrom.mockImplementation(() => makeChain({
      data: null,
      error: { message: 'network failure' },
    }));

    render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.queryByText(/Loading/i)).toBeNull();
    });
    expect(screen.getByRole('alert')).toBeTruthy();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 4. lmsService.js & ArticleReaderPage.jsx
// ═══════════════════════════════════════════════════════════════════════════════
describe('4. public_profiles & PII hardening adversarial QA', () => {
  it('fetchLessonComments queries public_profiles (never profiles) and excludes role/email', async () => {
    const { fetchLessonComments } = await getRealLmsService();
    const callsByTable = {};
    mockSupabaseFrom.mockImplementation((table) => {
      const dataByTable = {
        lesson_comments: [{ id: 'c1', user_id: 'u1', content: 'hi', is_anonymous: false }],
        public_profiles: [{ id: 'u1', full_name: 'Alice', avatar_url: null }],
        lesson_comment_hearts: [],
      };
      const chain = makeChain({ data: dataByTable[table] ?? [], error: null });
      callsByTable[table] = chain._calls;
      return chain;
    });

    const result = await fetchLessonComments('lesson-1', 'u1');
    expect(result).toHaveLength(1);
    expect(callsByTable.public_profiles).toBeTruthy();
    expect(callsByTable.profiles).toBeUndefined();
    const selectStr = callsByTable.public_profiles.select.join(',');
    expect(selectStr).not.toMatch(/\brole\b/i);
    expect(selectStr).not.toMatch(/\bemail\b/i);
    expect(selectStr).not.toMatch(/\bphone\b/i);
  });

  it('fetchLessonComments survives public_profiles error or null response', async () => {
    const { fetchLessonComments } = await getRealLmsService();
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'lesson_comments') {
        return makeChain({ data: [{ id: 'c1', user_id: 'u1', content: 'hi', is_anonymous: false }], error: null });
      }
      if (table === 'public_profiles') {
        return makeChain({ data: null, error: { message: 'boom' } });
      }
      return makeChain({ data: [], error: null });
    });

    const res = await fetchLessonComments('lesson-1', 'u1');
    expect(res).toHaveLength(1);
    expect(res[0].profile).toBeNull();
  });

  it('RED FLAG: fetchLessonComments must NOT pass null user_id into public_profiles .in()', async () => {
    const { fetchLessonComments } = await getRealLmsService();
    let inArgs = null;
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'lesson_comments') {
        return makeChain({ data: [{ id: 'c1', user_id: null, content: 'orphan', is_anonymous: false }], error: null });
      }
      if (table === 'public_profiles') {
        const chain = makeChain({ data: [], error: null });
        inArgs = chain._calls;
        return chain;
      }
      return makeChain({ data: [], error: null });
    });

    await fetchLessonComments('lesson-1', 'u1');
    if (inArgs && inArgs.in.length > 0) {
      expect(inArgs.in[0][1]).not.toContain(null);
    }
  });

  it('RED FLAG: postLessonComment must query public_profiles (not raw profiles with role)', async () => {
    const { postLessonComment } = await getRealLmsService();
    const callsByTable = {};
    mockSupabaseFrom.mockImplementation((table) => {
      const chain = makeChain({ data: { id: 'c-new', user_id: 'u1', content: 'hello' }, error: null });
      callsByTable[table] = chain._calls;
      return chain;
    });

    await postLessonComment({ courseId: 'co-1', lessonId: 'l-1', userId: 'u1', content: 'hello' });
    expect(callsByTable.profiles).toBeUndefined();
    expect(callsByTable.public_profiles).toBeTruthy();
  });

  it('ArticleReaderPage queries public_profiles (never profiles) and renders article even if profile returns error/null', async () => {
    window.history.replaceState({}, '', '/article?id=art-1');
    const queriedTables = [];
    mockSupabaseFrom.mockImplementation((table) => {
      queriedTables.push(table);
      if (table === 'news_articles_accessible') {
        return makeChain({
          data: {
            id: 'art-1',
            title_en: 'Resilient Article',
            content_en: '<p>Body text</p>',
            author_name: 'Editor',
            created_by: 'author-1',
            published_at: '2026-01-01T00:00:00Z',
            views_count: 5,
            likes_count: 1,
          },
          error: null,
        });
      }
      if (table === 'public_profiles') {
        return makeChain({ data: null, error: { message: 'not found' } });
      }
      return makeChain({ data: null, error: null });
    });

    render(<ArticleReaderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Resilient Article')).toBeTruthy();
    });

    expect(queriedTables).toContain('public_profiles');
    expect(queriedTables).not.toContain('profiles');
  });

  it('RED FLAG: ArticleReaderPage should still render article if public_profiles lookup throws', async () => {
    window.history.replaceState({}, '', '/article?id=art-2');
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'news_articles_accessible') {
        return makeChain({
          data: {
            id: 'art-2',
            title_en: 'Should Survive Avatar Error',
            content_en: '<p>Still readable</p>',
            author_name: 'Editor',
            created_by: 'author-2',
            published_at: '2026-01-01T00:00:00Z',
            views_count: 1,
            likes_count: 0,
          },
          error: null,
        });
      }
      if (table === 'public_profiles') {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.reject(new Error('profile network crash')),
              maybeSingle: () => Promise.reject(new Error('profile network crash')),
            }),
          }),
        };
      }
      return makeChain({ data: null, error: null });
    });

    render(<ArticleReaderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(screen.queryByText(/Error loading article/i) || screen.queryByText('Should Survive Avatar Error')).toBeTruthy();
    });
    expect(screen.getByText('Should Survive Avatar Error')).toBeTruthy();
  });
});
