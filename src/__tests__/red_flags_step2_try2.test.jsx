import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/preact';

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
  mockFetchUserCertificates: vi.fn(),
  mockCertGeneratorProps: vi.fn(),
}));

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: (...args) => mockSupabaseFrom(...args),
    rpc: (...args) => mockSupabaseRpc(...args),
    auth: { getUser: (...args) => mockGetUser(...args) },
    functions: { invoke: vi.fn().mockResolvedValue({ data: null, error: null }) },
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
        <button data-testid="cert-close" onClick={props.onClose}>Close</button>
      </div>
    );
  },
}));

vi.mock('../features/learning-hub/components/student/CourseDetailModal', () => ({
  CourseDetailModal: ({ course, onClose }) => (
    <div data-testid="course-detail-modal">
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

import { ResearchDetailPage } from '../features/research-center/components/ResearchDetailPage';
import { ResearchHubPage } from '../features/research-center/components/ResearchHubPage';
import { HomePage } from '../features/main/components/HomePage';
import { LearningHubPage } from '../features/learning-hub/components/student/LearningHubPage';
import { CertificateVerificationPage } from '../features/learning-hub/components/certificates/CertificateVerificationPage';

function makeChain(result) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    gte: () => chain,
    single: () => Promise.resolve(result),
    maybeSingle: () => Promise.resolve(result),
    then: (res, rej) => Promise.resolve(result).then(res, rej),
  };
  return chain;
}

const SAMPLE_USER = { id: 'u-1', email: 'student@example.com' };
const TWO_COURSES = [
  {
    id: 'c-1',
    title_ar: 'دورة 1',
    title_en: 'Course 1',
    category: 'Climate',
    teaser_permission_key: 'view:public_content',
    full_access_permission_key: 'view:all_courses',
  },
  {
    id: 'c-2',
    title_ar: 'دورة 2',
    title_en: 'Course 2',
    category: 'Health',
    teaser_permission_key: 'view:public_content',
    full_access_permission_key: 'view:all_courses',
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn();
  window.alert = vi.fn();
  window.history.replaceState({}, '', '/');

  mockUseAuth.mockReturnValue({
    user: SAMPLE_USER,
    userProfile: { id: 'u-1', full_name: 'Student' },
    hasPermission: () => true,
  });
  mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
  mockSupabaseRpc.mockResolvedValue({ data: [], error: null });
  mockSupabaseFrom.mockImplementation(() => makeChain({ data: [], error: null }));

  mockFetchCourses.mockResolvedValue(TWO_COURSES);
  mockFetchEnrollments.mockResolvedValue([]);
  mockFetchUserCertificates.mockResolvedValue([]);
  mockFetchCompletedLessons.mockResolvedValue({ completedSet: new Set(), totalLessons: 3 });
  mockCheckEnrollment.mockResolvedValue(null);
  mockEnrollInCourse.mockResolvedValue({ id: 'enr-1' });
});

afterEach(() => {
  cleanup();
});

// ═══════════════════════════════════════════════════════════════════════════════
// 1. isSafeHttpUrl bypasses (ResearchDetailPage, ResearchHubPage, HomePage)
// ═══════════════════════════════════════════════════════════════════════════════
describe('1. isSafeHttpUrl bypass attacks', () => {
  const BLOCKED_URLS = [
    ['whitespace+tab javascript:', ' java\tscript:alert(1)'],
    ['mixed-case JaVaScRiPt:', 'JaVaScRiPt:alert(1)'],
    ['leading newline javascript:', '\njavascript:alert(1)'],
    ['blob:', 'blob:https://climamedix.org/550e8400-e29b-41d4-a716-446655440000'],
    ['vbscript:', 'vbscript:msgbox(1)'],
    ['file:', 'file:///etc/passwd'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
  ];

  it.each(BLOCKED_URLS)(
    'ResearchDetailPage blocks %s',
    async (_label, url) => {
      window.history.replaceState({}, '', '/research-detail?id=p1');
      mockSupabaseFrom.mockImplementation(() => makeChain({
        data: { id: 'p1', title_en: 'Test Pub', authors: 'A', year: 2026, pdf_url: url, created_at: '2026-01-01T00:00:00Z' },
        error: null,
      }));

      const { container } = render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
      await waitFor(() => expect(screen.getByText('Test Pub')).toBeTruthy());
      expect(container.querySelector('a.rdp-download-btn')).toBeNull();
    }
  );

  it.each(BLOCKED_URLS)(
    'ResearchHubPage blocks %s',
    async (_label, url) => {
      mockSupabaseFrom.mockImplementation(() => makeChain({
        data: [{ id: 'p1', title_en: 'Test Pub', authors: 'A', year: 2026, pdf_url: url, category: 'research' }],
        error: null,
      }));

      const { container } = render(<ResearchHubPage lang="en" onNavigate={vi.fn()} />);
      await waitFor(() => expect(screen.getByText('Test Pub')).toBeTruthy());
      expect(container.querySelector('a.rhp-download-btn')).toBeNull();
    }
  );

  it('protocol-relative //evil.com/x.pdf IS accepted by new URL(url, origin) (check behavior)', async () => {
    window.history.replaceState({}, '', '/research-detail?id=p-proto');
    mockSupabaseFrom.mockImplementation(() => makeChain({
      data: { id: 'p-proto', title_en: 'Proto Rel', authors: 'A', year: 2026, pdf_url: '//evil.com/x.pdf', created_at: '2026-01-01T00:00:00Z' },
      error: null,
    }));

    const { container } = render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Proto Rel')).toBeTruthy());
    // Documenting whether protocol-relative bypasses strict absolute-origin expectations
    expect(container.querySelector('a.rdp-download-btn')).toBeNull();
  });

  it('relative path /files/paper.pdf renders safely as same-origin http/https link on ResearchDetailPage', async () => {
    window.history.replaceState({}, '', '/research-detail?id=p-rel');
    mockSupabaseFrom.mockImplementation(() => makeChain({
      data: { id: 'p-rel', title_en: 'Relative PDF', authors: 'A', year: 2026, pdf_url: '/files/paper.pdf', created_at: '2026-01-01T00:00:00Z' },
      error: null,
    }));

    const { container } = render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Relative PDF')).toBeTruthy());
    const link = container.querySelector('a.rdp-download-btn');
    expect(link).toBeTruthy();
    expect(link.getAttribute('href')).toBe('/files/paper.pdf');
  });

  it('HomePage pub.cover_image with javascript: scheme (check if validated)', async () => {
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'publications_accessible') {
        return makeChain({
          data: [{ id: 'p-img', title_en: 'Cover XSS', authors: 'A', year: 2026, cover_image: 'javascript:alert(1)' }],
          error: null,
        });
      }
      return makeChain({ data: [], error: null });
    });

    const { container } = render(<HomePage lang="en" setCurrentView={vi.fn()} onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Cover XSS')).toBeTruthy());
    const badImg = container.querySelector('img[src^="javascript:"]');
    expect(badImg).toBeNull();
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 2. LearningHubPage handleEnroll enrollingRef lock & recovery
// ═══════════════════════════════════════════════════════════════════════════════
describe('2. LearningHubPage enrollingRef double-submit & recovery', () => {
  it('blocks double-submit in the same tick even when BOTH checkEnrollment promises resolve', async () => {
    const resolvers = [];
    mockCheckEnrollment.mockImplementation(
      () => new Promise((resolve) => { resolvers.push(resolve); })
    );

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Course 1')).toBeTruthy());

    const enrollBtns = screen.getAllByRole('button', { name: /Enroll Now/i });
    fireEvent.click(enrollBtns[0]);
    fireEvent.click(enrollBtns[0]);

    // Only ONE checkEnrollment call should ever have been started!
    expect(mockCheckEnrollment).toHaveBeenCalledTimes(1);

    // Resolve all captured promises
    resolvers.forEach((r) => r(null));
    await waitFor(() => expect(mockEnrollInCourse).toHaveBeenCalledTimes(1));
  });

  it('resets enrollingRef when existing enrollment is truthy (allows enrolling another course)', async () => {
    mockCheckEnrollment
      .mockResolvedValueOnce({ id: 'already-in' })
      .mockResolvedValueOnce(null);

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Course 1')).toBeTruthy());

    const enrollBtns = screen.getAllByRole('button', { name: /Enroll Now/i });
    fireEvent.click(enrollBtns[0]);

    await waitFor(() => expect(screen.getByTestId('course-detail-modal')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'CloseModal' }));
    await waitFor(() => expect(screen.queryByTestId('course-detail-modal')).toBeNull());

    const retryBtns = screen.getAllByRole('button', { name: /Enroll Now/i });
    fireEvent.click(retryBtns[1]);
    await waitFor(() => expect(mockEnrollInCourse).toHaveBeenCalledWith('u-1', 'c-2'));
  });

  it('resets enrollingRef when checkEnrollment throws (allows retry)', async () => {
    mockCheckEnrollment
      .mockRejectedValueOnce(new Error('network blip'))
      .mockResolvedValueOnce(null);

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Course 1')).toBeTruthy());

    const enrollBtn = screen.getAllByRole('button', { name: /Enroll Now/i })[0];
    fireEvent.click(enrollBtn);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());

    fireEvent.click(enrollBtn);
    await waitFor(() => expect(mockEnrollInCourse).toHaveBeenCalledTimes(1));
  });

  it('resets enrollingRef when enrollInCourse throws (allows retry)', async () => {
    mockEnrollInCourse
      .mockRejectedValueOnce(new Error('insert failed'))
      .mockResolvedValueOnce({ id: 'enr-ok' });

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Course 1')).toBeTruthy());

    const enrollBtn = screen.getAllByRole('button', { name: /Enroll Now/i })[0];
    fireEvent.click(enrollBtn);
    await waitFor(() => expect(window.alert).toHaveBeenCalled());

    fireEvent.click(enrollBtn);
    await waitFor(() => expect(mockEnrollInCourse).toHaveBeenCalledTimes(2));
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// 3. CertificateVerificationPage edge cases
// ═══════════════════════════════════════════════════════════════════════════════
describe('3. CertificateVerificationPage Try 2 edge cases', () => {
  it('handles status="approved" with null recipient_name_ar & recipient_name_en gracefully', async () => {
    mockSupabaseRpc.mockResolvedValue({
      data: [{
        id: 'cert-noname',
        status: 'approved',
        recipient_name_ar: null,
        recipient_name_en: null,
        course_title_en: 'Air Quality',
      }],
      error: null,
    });

    render(<CertificateVerificationPage lang="en" certId="cert-noname" />);
    await waitFor(() => expect(screen.getByTestId('cert-generator')).toBeTruthy());
    expect(screen.getByTestId('cert-name').textContent).toBe('');
    expect(screen.getByTestId('cert-course').textContent).toBe('Air Quality');
  });

  it('rejects status=" approved " with leading/trailing whitespace', async () => {
    mockSupabaseRpc.mockResolvedValue({
      data: [{ id: '1', status: ' approved ', recipient_name_en: 'Eve', course_title_en: 'X' }],
      error: null,
    });

    render(<CertificateVerificationPage lang="en" certId="1" />);
    await waitFor(() => expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy());
    expect(screen.queryByTestId('cert-generator')).toBeNull();
  });

  it('does NOT call RPC when certId is a number (12345) or object ({})', async () => {
    const { rerender } = render(<CertificateVerificationPage lang="en" certId={12345} />);
    await waitFor(() => expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy());
    expect(mockSupabaseRpc).not.toHaveBeenCalled();

    rerender(<CertificateVerificationPage lang="en" certId={{}} />);
    await waitFor(() => expect(screen.getByText(/Invalid Certificate/i)).toBeTruthy());
    expect(mockSupabaseRpc).not.toHaveBeenCalled();
  });

  it('onClose invokes window.location.href = "/" safely', async () => {
    mockSupabaseRpc.mockResolvedValue({
      data: [{ id: 'cert-close', status: 'approved', recipient_name_en: 'Ada', course_title_en: 'CS' }],
      error: null,
    });

    render(<CertificateVerificationPage lang="en" certId="cert-close" />);
    await waitFor(() => expect(screen.getByTestId('cert-close')).toBeTruthy());
    expect(() => fireEvent.click(screen.getByTestId('cert-close'))).not.toThrow();
  });
});
