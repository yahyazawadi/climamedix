import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen, waitFor } from '@testing-library/preact';
import React from 'preact/compat';

// ─── Shared Auth Mock ────────────────────────────────────────────────────────
const mockAuthState = {
  user: null,
  userProfile: null,
  hasPermission: vi.fn(() => false),
  loading: false,
  signOut: vi.fn().mockResolvedValue(undefined),
};

vi.mock('../features/auth/hooks/useAuth', () => ({
  AuthProvider: ({ children }) => <>{children}</>,
  useAuth: () => mockAuthState,
}));

// ─── LearningHubPage Mocks ───────────────────────────────────────────────────
const mockFetchCourses = vi.fn();
const mockFetchEnrollments = vi.fn();
const mockEnrollInCourse = vi.fn();
const mockCheckEnrollment = vi.fn();
const mockFetchCompletedLessons = vi.fn();
const mockIssueCertificate = vi.fn();
const mockFetchUserCertificates = vi.fn();

vi.mock('../features/learning-hub/services/lmsService', () => ({
  fetchCourses: (...args) => mockFetchCourses(...args),
  fetchEnrollments: (...args) => mockFetchEnrollments(...args),
  enrollInCourse: (...args) => mockEnrollInCourse(...args),
  checkEnrollment: (...args) => mockCheckEnrollment(...args),
  fetchCompletedLessons: (...args) => mockFetchCompletedLessons(...args),
  issueCertificate: (...args) => mockIssueCertificate(...args),
  fetchUserCertificates: (...args) => mockFetchUserCertificates(...args),
}));

vi.mock('../features/learning-hub/components/student/LMSDashboard', () => ({
  LMSDashboard: () => <div data-testid="lms-dashboard" />,
}));

vi.mock('../features/learning-hub/components/student/CourseDetailModal', () => ({
  CourseDetailModal: ({ isLocked, course, onCourseCompleted }) => (
    <div data-testid="course-detail-modal" data-locked={String(Boolean(isLocked))}>
      <span data-testid="modal-course-id">{course?.id}</span>
      <button
        type="button"
        data-testid="trigger-course-complete"
        onClick={() => onCourseCompleted && onCourseCompleted(course)}
      >
        Complete Course
      </button>
    </div>
  ),
}));

vi.mock('../features/learning-hub/components/certificates/CertificateGenerator', () => ({
  CertificateGenerator: ({ recipientName, courseTitle, certId }) => (
    <div
      data-testid="cert-generator"
      data-recipient={recipientName ?? '__UNDEFINED__'}
      data-course={courseTitle ?? '__UNDEFINED__'}
      data-cert-id={certId ?? '__UNDEFINED__'}
    />
  ),
}));

// ─── CourseAnalyticsPanel Mocks ──────────────────────────────────────────────
const mockFetchCourseStudentsProgress = vi.fn();
vi.mock('../features/admin/services/courseAnalyticsService', () => ({
  fetchCourseStudentsProgress: (...args) => mockFetchCourseStudentsProgress(...args),
}));

// ─── AboutUsPage Mocks ───────────────────────────────────────────────────────
vi.mock('../features/people/PeopleSection', () => ({
  PeopleSection: () => <div data-testid="people-section" />,
}));

// ─── App Mocks ───────────────────────────────────────────────────────────────
vi.mock('../features/main/components/Header', () => ({ Header: () => null }));
vi.mock('../features/main/components/Footer', () => ({ Footer: () => null }));
vi.mock('../features/main/components/TopBackground', () => ({ TopBackground: () => null }));
vi.mock('../features/main/components/NeatScripples', () => ({ NeatScripples: () => null }));
vi.mock('../features/main/components/ColoredBackground', () => ({ ColoredBackground: () => null }));
vi.mock('../features/shared/components/LoadingPlanet', () => ({ LoadingPlanet: () => null }));
vi.mock('../features/shared/hooks/useLenisScroll', () => ({ useLenisScroll: () => {} }));
vi.mock('../AppRouter', () => ({
  AppRouter: ({ currentView }) => <div data-testid="app-router" data-view={currentView} />,
  useAppRouting: () => ({ navigate: vi.fn() }),
  getViewFromPath: (p) => (p === '/courses' ? 'learning-hub' : 'home'),
}));

import { QuizWidget } from '../features/learning-hub/components/quizzes/QuizWidget';
import { LearningHubPage } from '../features/learning-hub/components/student/LearningHubPage';
import { CourseAnalyticsPanel } from '../features/admin/components/CourseAnalyticsPanel';
import { buildIcs } from '../features/events/utils/ics';
import { AboutUsPage } from '../features/about-us/AboutUsPage';
import { App } from '../app';

describe('Wave 5 Red Flags — Misc & Quiz Bug Hunt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.user = null;
    mockAuthState.userProfile = null;
    mockAuthState.loading = false;
    mockAuthState.hasPermission.mockReturnValue(false);
    window.history.replaceState({}, '', '/');
    window.scrollTo = vi.fn();
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── 1. QuizWidget.jsx:20 ───────────────────────────────────────────────────
  it('QuizWidget: reviewMode with pastScore=null and passingScore=0 must NOT falsely mark quiz as passed', () => {
    const quizData = {
      id: 'quiz-1',
      title_en: 'Null Score Quiz',
      passing_score: 0,
      quiz_questions: [
        {
          id: 'q1',
          question_text_en: 'Sample question?',
          quiz_options: [
            { id: 'o1', option_text_en: 'Right Answer', is_correct: true },
            { id: 'o2', option_text_en: 'Wrong Answer', is_correct: false },
          ],
        },
      ],
    };

    render(<QuizWidget quizData={quizData} lang="en" reviewMode={true} pastScore={null} />);

    expect(screen.queryByText(/Congratulations, you passed!/i)).toBeNull();
  });

  // ── 2. QuizWidget.jsx:13-16 ────────────────────────────────────────────────
  it('QuizWidget: reviewMode with partial score (50%) must NOT mark every question as correct', () => {
    const quizData = {
      id: 'quiz-2',
      title_en: 'Partial Score Quiz',
      passing_score: 50,
      quiz_questions: [
        {
          id: 'q1',
          question_text_en: 'Question One',
          quiz_options: [
            { id: 'o1', option_text_en: 'Correct One', is_correct: true },
            { id: 'o2', option_text_en: 'Wrong One', is_correct: false },
          ],
        },
        {
          id: 'q2',
          question_text_en: 'Question Two',
          quiz_options: [
            { id: 'o3', option_text_en: 'Correct Two', is_correct: true },
            { id: 'o4', option_text_en: 'Wrong Two', is_correct: false },
          ],
        },
      ],
    };

    render(<QuizWidget quizData={quizData} lang="en" reviewMode={true} pastScore={50} />);

    // A 50% score across 2 equal questions cannot have 2 questions marked "Correct"
    const correctHeaders = screen.queryAllByText(/— Correct/i);
    expect(correctHeaders.length).toBeLessThan(2);
  });

  // ── 3. LearningHubPage.jsx:249 vs 529-531 ──────────────────────────────────
  it('LearningHubPage: handleCourseCompleted must pass {name, course, certId} object (not string) to CertificateGenerator', async () => {
    mockAuthState.user = { id: 'u1', email: 'student@example.com' };
    mockAuthState.userProfile = { full_name: 'Student One' };
    mockAuthState.hasPermission.mockReturnValue(true);

    const course = {
      id: 'c1',
      title_en: 'Climate Health 101',
      title_ar: 'صحة المناخ',
      category: 'Health',
      full_access_permission_key: 'view:all_courses',
    };

    mockFetchCourses.mockResolvedValue([course]);
    mockFetchEnrollments.mockResolvedValue([{ id: 'enr1', course_id: 'c1', course }]);
    mockEnrollInCourse.mockResolvedValue({ id: 'enr1', course_id: 'c1' });
    mockFetchUserCertificates.mockResolvedValue([]);
    mockFetchCompletedLessons.mockResolvedValue({ completedSet: new Set(['l1']), totalLessons: 1 });
    mockIssueCertificate.mockResolvedValue({ id: 'cert-123' });

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);

    await waitFor(() => expect(screen.getByText('Continue Learning')).toBeTruthy());
    fireEvent.click(screen.getByText('Continue Learning'));

    await waitFor(() => expect(screen.getByTestId('trigger-course-complete')).toBeTruthy());
    fireEvent.click(screen.getByTestId('trigger-course-complete'));

    await waitFor(() => expect(screen.getByTestId('cert-generator')).toBeTruthy());
    const certEl = screen.getByTestId('cert-generator');
    expect(certEl.getAttribute('data-course')).toBe('Climate Health 101');
    expect(certEl.getAttribute('data-recipient')).toBe('Student One');
  });

  // ── 4. LearningHubPage.jsx:258 & 508 ───────────────────────────────────────
  it('LearningHubPage: unauthenticated guest must NOT receive full/unlocked access to restricted course', async () => {
    mockAuthState.user = null;
    mockAuthState.hasPermission.mockReturnValue(false);

    const lockedCourse = {
      id: 'c-paid',
      title_en: 'Members Only Fellowship',
      title_ar: 'زمالة للأعضاء فقط',
      category: 'Premium',
      full_access_permission_key: 'view:paid_fellowship',
      teaser_permission_key: 'view:member_teaser',
    };
    mockFetchCourses.mockResolvedValue([lockedCourse]);

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);

    fireEvent.click(screen.getByText(/continue without signing in/i));

    await waitFor(() => expect(screen.getByText('Members Only Fellowship')).toBeTruthy());
    expect(screen.queryByText(/Browse as Guest/i)).toBeNull();
    expect(screen.getByText(/Upgrade for Access/i)).toBeTruthy();
  });

  // ── 5. LearningHubPage.jsx:161 ─────────────────────────────────────────────
  it('LearningHubPage: handleEnroll must catch checkEnrollment rejection instead of leaving unhandled rejection', async () => {
    mockAuthState.user = { id: 'u1', email: 'student@example.com' };
    mockAuthState.hasPermission.mockReturnValue(true);

    const course = {
      id: 'c-err',
      title_en: 'Network Error Course',
      title_ar: 'مساق خطأ',
      category: 'Health',
      full_access_permission_key: 'view:all_courses',
    };

    mockFetchCourses.mockResolvedValue([course]);
    mockFetchEnrollments.mockResolvedValue([]);
    mockEnrollInCourse.mockResolvedValue(null); // simulate auto-enroll skip
    mockFetchUserCertificates.mockResolvedValue([]);
    mockCheckEnrollment.mockRejectedValue(new Error('DB connection lost'));

    const alertSpy = vi.spyOn(window, 'alert').mockImplementation(() => {});
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
      await waitFor(() => expect(screen.getByText(/Enroll in Course Now/i)).toBeTruthy());
      fireEvent.click(screen.getByText(/Enroll in Course Now/i));
      await new Promise((r) => setTimeout(r, 30));

      expect(unhandled).toHaveLength(0);
      expect(alertSpy).toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', onUnhandled);
      consoleErrorSpy.mockRestore();
    }
  });

  // ── 6. CourseAnalyticsPanel.jsx:70-72 ──────────────────────────────────────
  it('CourseAnalyticsPanel: searching must NOT crash when a student has null name/email/country', async () => {
    mockAuthState.userProfile = { role: 'superadmin' };
    mockFetchCourseStudentsProgress.mockResolvedValue({
      summary: { courseTitle: 'Test Course', totalEnrolled: 1, activeLearners: 0, fullyCompleted: 0, averageProgress: 0 },
      students: [
        {
          userId: 'u-null',
          name: null,
          email: null,
          country: null,
          completedLessonsCount: 0,
          totalLessons: 10,
          progressPercent: 0,
          totalWatchTimeSeconds: 0,
          isCompleted: false,
          firstSignInAt: '2026-01-01T00:00:00Z',
          lastActiveAt: '2026-01-01T00:00:00Z',
        },
      ],
    });

    render(<CourseAnalyticsPanel lang="ar" />);
    await waitFor(() => expect(screen.getByPlaceholderText(/ابحث عن طالب/)).toBeTruthy());

    const input = screen.getByPlaceholderText(/ابحث عن طالب/);
    expect(() => fireEvent.input(input, { target: { value: 'ali' } })).not.toThrow();
  });

  // ── 7a. CourseAnalyticsPanel.jsx:149 ───────────────────────────────────────
  it('CourseAnalyticsPanel: CSV export must NOT throw TypeError when a student has null name', async () => {
    mockAuthState.userProfile = { role: 'superadmin' };
    mockFetchCourseStudentsProgress.mockResolvedValue({
      summary: { courseTitle: 'Test Course', totalEnrolled: 1, activeLearners: 0, fullyCompleted: 0, averageProgress: 0 },
      students: [
        {
          userId: 'u-null',
          name: null,
          email: 'a@example.com',
          country: 'EG',
          completedLessonsCount: 0,
          totalLessons: 10,
          progressPercent: 0,
          totalWatchTimeSeconds: 0,
          isCompleted: false,
          firstSignInAt: '2026-01-01T00:00:00Z',
          lastActiveAt: '2026-01-01T00:00:00Z',
        },
      ],
    });

    const errors = [];
    const onError = (e) => {
      errors.push(e.error || e.message);
      e.preventDefault();
    };
    window.addEventListener('error', onError);

    try {
      render(<CourseAnalyticsPanel lang="ar" />);
      const exportBtn = await waitFor(() => screen.getByText(/تصدير كشف الطلاب/));
      fireEvent.click(exportBtn);
      expect(errors).toHaveLength(0);
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  // ── 7b. CourseAnalyticsPanel.jsx:149-151 ───────────────────────────────────
  it('CourseAnalyticsPanel: CSV export must neutralize formula injection values starting with "="', async () => {
    mockAuthState.userProfile = { role: 'superadmin' };
    mockFetchCourseStudentsProgress.mockResolvedValue({
      summary: { courseTitle: 'Test Course', totalEnrolled: 1, activeLearners: 0, fullyCompleted: 0, averageProgress: 0 },
      students: [
        {
          userId: 'u-formula',
          name: '=SUM(1+1)',
          email: 'b@example.com',
          country: 'JO',
          completedLessonsCount: 0,
          totalLessons: 10,
          progressPercent: 0,
          totalWatchTimeSeconds: 0,
          isCompleted: false,
          firstSignInAt: '2026-01-01T00:00:00Z',
          lastActiveAt: '2026-01-01T00:00:00Z',
        },
      ],
    });

    let capturedCsv = '';
    const origBlob = globalThis.Blob;
    vi.spyOn(globalThis, 'Blob').mockImplementation(function (parts, opts) {
      capturedCsv = String(parts?.[0] ?? '');
      return new origBlob(parts, opts);
    });
    const origCreateObjectURL = URL.createObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:mock-csv');
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      render(<CourseAnalyticsPanel lang="ar" />);
      const exportBtn = await waitFor(() => screen.getByText(/تصدير كشف الطلاب/));
      fireEvent.click(exportBtn);
      expect(capturedCsv).not.toContain('"=SUM(1+1)"');
    } finally {
      URL.createObjectURL = origCreateObjectURL;
      clickSpy.mockRestore();
    }
  });

  // ── 8. CourseAnalyticsPanel.jsx:13 ─────────────────────────────────────────
  it('CourseAnalyticsPanel: must render English headings when lang="en" instead of ignoring isArabic', async () => {
    mockAuthState.userProfile = { role: 'superadmin' };
    mockFetchCourseStudentsProgress.mockResolvedValue({
      summary: { courseTitle: 'Climate Fellowship', totalEnrolled: 0, activeLearners: 0, fullyCompleted: 0, averageProgress: 0 },
      students: [],
    });

    render(<CourseAnalyticsPanel lang="en" />);
    await waitFor(() => expect(screen.getByText(/Climate Fellowship/)).toBeTruthy());

    expect(screen.queryByText(/تحليلات إنجاز وحضور الطلاب/)).toBeNull();
  });

  // ── 9. CourseAnalyticsPanel.jsx:463 ────────────────────────────────────────
  it('CourseAnalyticsPanel: null lastActiveAt must display fallback text instead of 1970 epoch date', async () => {
    mockAuthState.userProfile = { role: 'superadmin' };
    mockFetchCourseStudentsProgress.mockResolvedValue({
      summary: { courseTitle: 'Test Course', totalEnrolled: 1, activeLearners: 0, fullyCompleted: 0, averageProgress: 0 },
      students: [
        {
          userId: 'u-epoch',
          name: 'Epoch Student',
          email: 'epoch@example.com',
          country: 'EG',
          completedLessonsCount: 0,
          totalLessons: 10,
          progressPercent: 0,
          totalWatchTimeSeconds: 0,
          isCompleted: false,
          firstSignInAt: null,
          lastActiveAt: null,
        },
      ],
    });

    render(<CourseAnalyticsPanel lang="ar" />);
    await waitFor(() => expect(screen.getByText('Epoch Student')).toBeTruthy());

    // Should NOT render 1970 / ١٩٧٠ for null lastActiveAt
    expect(screen.queryByText(/1970|١٩٧٠/)).toBeNull();
  });

  // ── 10. src/features/events/utils/ics.js:87 ────────────────────────────────
  it('ics.js: buildIcs must NOT allow CRLF injection of arbitrary iCalendar properties via event.link', () => {
    const ics = buildIcs(
      {
        id: 'evt-1',
        title: 'Legit Event',
        date: '2026-05-10',
        time: '10:00',
        link: 'https://example.com/ok\r\nSUMMARY:INJECTED FAKE EVENT',
      },
      new Date('2026-01-01T00:00:00Z')
    );

    const summaryLines = ics.split(/\r?\n/).filter((l) => l.startsWith('SUMMARY:'));
    expect(summaryLines).toHaveLength(1);
    expect(ics).not.toContain('\r\nSUMMARY:INJECTED FAKE EVENT');
  });

  // ── 11. src/features/events/utils/ics.js:54-56 & 68-70 ─────────────────────
  it('ics.js: buildIcs must reject impossible calendar dates like 2026-02-31 instead of emitting invalid DTSTART', () => {
    expect(() =>
      buildIcs({
        id: 'evt-bad-date',
        title: 'Impossible Date Event',
        date: '2026-02-31',
      })
    ).toThrow();
  });

  // ── 12. src/features/events/utils/ics.js:54-56 ─────────────────────────────
  it('ics.js: buildIcs must reject month 13 (2026-13-01) instead of emitting invalid DTSTART;VALUE=DATE:20261301', () => {
    expect(() =>
      buildIcs({
        id: 'evt-bad-month',
        title: 'Month 13 Event',
        date: '2026-13-01',
      })
    ).toThrow();
  });

  // ── 13. AboutUsPage.jsx:73 ─────────────────────────────────────────────────
  it('AboutUsPage: the 3rd value card (global network) must NOT duplicate the Empowerment heading', () => {
    render(<AboutUsPage lang="en" onJoinClick={vi.fn()} />);

    const headings = screen.getAllByRole('heading', { level: 3 }).map((el) => el.textContent.trim());
    const empowermentCount = headings.filter((h) => h === 'Empowerment').length;
    expect(empowermentCount).toBe(1);
  });

  // ── 14. src/app.jsx:61-82 ──────────────────────────────────────────────────
  it('App: cm_auth_redirect must reject protocol-relative URLs (//evil.example/phish) before calling replaceState', async () => {
    mockAuthState.user = { id: 'u1', email: 'user@example.com' };
    sessionStorage.setItem('cm_auth_redirect', '//evil.example/phish');

    const replaceStateSpy = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {});

    render(<App />);
    await new Promise((r) => setTimeout(r, 20));

    const badCalls = replaceStateSpy.mock.calls.filter((call) => String(call[2]).startsWith('//'));
    expect(badCalls).toHaveLength(0);
  });
});
