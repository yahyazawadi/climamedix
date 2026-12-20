import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, waitFor, cleanup, act } from '@testing-library/preact';

// ── Shared Mocks ──────────────────────────────────────────────────────────────
const mockSupabaseFrom = vi.fn();
vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: (...args) => mockSupabaseFrom(...args),
  },
}));

const mockGetSecureVideoUrl = vi.fn();
const mockFetchCourses = vi.fn();
const mockFetchEnrollments = vi.fn();
const mockEnrollInCourse = vi.fn();
const mockCheckEnrollment = vi.fn();
const mockFetchCompletedLessons = vi.fn();
const mockIssueCertificate = vi.fn();
const mockFetchUserCertificates = vi.fn();

vi.mock('../features/learning-hub/services/lmsService', () => ({
  getSecureVideoUrl: (...args) => mockGetSecureVideoUrl(...args),
  fetchCourses: (...args) => mockFetchCourses(...args),
  fetchEnrollments: (...args) => mockFetchEnrollments(...args),
  enrollInCourse: (...args) => mockEnrollInCourse(...args),
  checkEnrollment: (...args) => mockCheckEnrollment(...args),
  fetchCompletedLessons: (...args) => mockFetchCompletedLessons(...args),
  issueCertificate: (...args) => mockIssueCertificate(...args),
  fetchUserCertificates: (...args) => mockFetchUserCertificates(...args),
}));

const mockGetAssignmentForLesson = vi.fn();
const mockGetUserSubmission = vi.fn();
const mockSubmitStudentAssignment = vi.fn();
const mockUploadAssignmentFileToR2 = vi.fn();
const mockFetchAdminSubmissions = vi.fn();

vi.mock('../features/learning-hub/services/assignmentService', () => ({
  getAssignmentForLesson: (...args) => mockGetAssignmentForLesson(...args),
  getUserSubmission: (...args) => mockGetUserSubmission(...args),
  submitStudentAssignment: (...args) => mockSubmitStudentAssignment(...args),
  uploadAssignmentFileToR2: (...args) => mockUploadAssignmentFileToR2(...args),
  fetchAdminSubmissions: (...args) => mockFetchAdminSubmissions(...args),
}));

vi.mock('gsap', () => ({
  default: {
    context: (fn) => {
      try { fn(); } catch (_) {}
      return { revert: vi.fn() };
    },
    fromTo: vi.fn(),
  },
}));

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'u1', email: 'student@example.com' },
    userProfile: { role: 'student', full_name: 'Student One' },
    hasPermission: () => true,
  }),
}));

vi.mock('../features/learning-hub/components/student/CourseDetailModal', () => ({
  CourseDetailModal: () => null,
}));

// ── Imports under test ────────────────────────────────────────────────────────
import { AdminSubmissionsModal } from '../features/learning-hub/components/admin/AdminSubmissionsModal';
import { CertificateGenerator } from '../features/learning-hub/components/certificates/CertificateGenerator';
import { CertificateVerificationPage } from '../features/learning-hub/components/certificates/CertificateVerificationPage';
import { LMSDashboard } from '../features/learning-hub/components/student/LMSDashboard';
import { AssignmentWidget } from '../features/learning-hub/components/student/AssignmentWidget';
import { CustomVideoPlayer } from '../features/learning-hub/components/player/CustomVideoPlayer';
import { LearningHubPage } from '../features/learning-hub/components/student/LearningHubPage';

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  window.scrollTo = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Wave 4 Red Flags — LMS Deep Components', () => {
  // 1. Rules of Hooks violation in AdminSubmissionsModal
  it('1. [HIGH] AdminSubmissionsModal: transitioning userProfile from non-admin to admin violates Rules of Hooks', async () => {
    mockFetchAdminSubmissions.mockResolvedValue([
      {
        id: 'sub-1',
        user_name: 'Ali',
        user_email: 'ali@example.com',
        submitted_at: '2026-10-01T10:00:00Z',
        file_url: 'https://example.com/file.pdf',
        file_name: 'file.pdf',
      },
    ]);

    const { rerender, getByText } = render(
      <AdminSubmissionsModal
        userProfile={null}
        courseId="c1"
        lessonId="l1"
        onClose={vi.fn()}
        lang="en"
      />
    );

    // Rerender with admin profile after early `return null` skipped hooks
    expect(() => {
      rerender(
        <AdminSubmissionsModal
          userProfile={{ role: 'admin' }}
          courseId="c1"
          lessonId="l1"
          onClose={vi.fn()}
          lang="en"
        />
      );
    }).not.toThrow();

    await waitFor(() => {
      expect(getByText('Ali')).toBeTruthy();
    });
  });

  // 2. CertificateGenerator crashes on recipientName={null} during export
  it('2. [HIGH] CertificateGenerator: clicking PNG with recipientName={null} triggers unhandled TypeError on .replace()', async () => {
    const rejections = [];
    const onRejection = (reason) => rejections.push(reason);
    process.on('unhandledRejection', onRejection);

    try {
      const { getByText } = render(
        <CertificateGenerator
          recipientName={null}
          courseTitle="Climate Health"
          certId="cert-123"
        />
      );

      fireEvent.click(getByText('PNG'));
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(rejections.length).toBe(0);
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });

  // 3. CertificateVerificationPage shows hardcoded wrong person name when DB names are missing
  it('3. [HIGH] CertificateVerificationPage: falls back to hardcoded "د. مريم العتيبي" when both requested names are null', async () => {
    mockSupabaseFrom.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({
            single: async () => ({
              data: {
                id: 'cert-empty-name',
                status: 'approved',
                requested_name_ar: null,
                requested_name_en: null,
                courses: { title_ar: 'مساق تجريبي', title_en: 'Test Course' },
              },
              error: null,
            }),
          }),
        }),
      }),
    });

    const { queryByText, findByText } = render(
      <CertificateVerificationPage lang="ar" certId="cert-empty-name" />
    );

    await findByText('مساق تجريبي');
    expect(queryByText('د. مريم العتيبي')).toBeNull();
  });

  // 4. CertificateVerificationPage race condition on certId change
  it('4. [MEDIUM] CertificateVerificationPage: stale response for old certId overwrites newer certId', async () => {
    const oldDef = deferred();
    const newDef = deferred();

    mockSupabaseFrom.mockImplementation(() => ({
      select: () => ({
        eq: (_col, val) => ({
          eq: () => ({
            single: () => (val === 'old-cert' ? oldDef.promise : newDef.promise),
          }),
        }),
      }),
    }));

    const { rerender, findByText, queryByText } = render(
      <CertificateVerificationPage lang="en" certId="old-cert" />
    );

    rerender(<CertificateVerificationPage lang="en" certId="new-cert" />);

    await act(async () => {
      newDef.resolve({
        data: {
          id: 'new-cert',
          status: 'approved',
          requested_name_en: 'New Recipient',
          courses: { title_en: 'New Course' },
        },
        error: null,
      });
    });

    await findByText('New Recipient');

    await act(async () => {
      oldDef.resolve({
        data: {
          id: 'old-cert',
          status: 'approved',
          requested_name_en: 'Stale Recipient',
          courses: { title_en: 'Old Course' },
        },
        error: null,
      });
    });

    expect(queryByText('New Recipient')).not.toBeNull();
    expect(queryByText('Stale Recipient')).toBeNull();
  });

  // 5. LMSDashboard fabricates fake 90% quiz score when quizScore is null or 0
  it('5. [MEDIUM] LMSDashboard: fabricates fake "90%" quizScore when quizScore is null', () => {
    const { queryByText } = render(
      <LMSDashboard
        enrolledCourses={[]}
        completedCourses={[
          { id: 'c1', title: 'Climate Disaster Course', quizScore: null },
        ]}
        onSelectCourse={vi.fn()}
        onGenerateCertificate={vi.fn()}
      />
    );

    expect(queryByText(/90%/)).toBeNull();
  });

  // 6. AssignmentWidget leaks stale submission state when switching to a lesson with no submission
  it('6. [MEDIUM] AssignmentWidget: stale submission notes and URL leak when switching to a lesson with no submission', async () => {
    mockGetAssignmentForLesson.mockResolvedValue({
      title_en: 'Assignment',
      instructions_en: 'Instructions',
    });
    mockGetUserSubmission.mockImplementation(async (_uid, lessonId) => {
      if (lessonId === 'l1') {
        return {
          submitted_at: '2026-10-01T10:00:00Z',
          solution_url: 'https://example.com/lesson1',
          notes: 'Lesson 1 secret notes',
        };
      }
      return null;
    });

    const { rerender, findByDisplayValue, queryByDisplayValue } = render(
      <AssignmentWidget
        lesson={{ id: 'l1' }}
        courseId="c1"
        userId="u1"
        userProfile={{ role: 'student' }}
        lang="en"
      />
    );

    await findByDisplayValue('Lesson 1 secret notes');

    rerender(
      <AssignmentWidget
        lesson={{ id: 'l2' }}
        courseId="c1"
        userId="u1"
        userProfile={{ role: 'student' }}
        lang="en"
      />
    );

    await waitFor(() => {
      expect(mockGetUserSubmission).toHaveBeenCalledWith('u1', 'l2');
    });

    expect(queryByDisplayValue('Lesson 1 secret notes')).toBeNull();
    expect(queryByDisplayValue('https://example.com/lesson1')).toBeNull();
  });

  // 7. AssignmentWidget unhandled rejection when getAssignmentForLesson throws
  it('7. [MEDIUM] AssignmentWidget: unhandled promise rejection when getAssignmentForLesson fails', async () => {
    const rejections = [];
    const onRejection = (reason) => rejections.push(reason);
    process.on('unhandledRejection', onRejection);

    mockGetAssignmentForLesson.mockRejectedValue(new Error('DB down'));
    mockGetUserSubmission.mockResolvedValue(null);

    try {
      render(
        <AssignmentWidget
          lesson={{ id: 'l1' }}
          courseId="c1"
          userId="u1"
          userProfile={{ role: 'student' }}
          lang="en"
        />
      );

      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(rejections.length).toBe(0);
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });

  // 8. CustomVideoPlayer formatTime(Infinity) renders "Infinity:NaN"
  it('8. [HIGH] CustomVideoPlayer: non-finite video duration (Infinity) renders "Infinity:NaN"', async () => {
    const { container, queryByText } = render(
      <CustomVideoPlayer
        videoUrl="https://example.com/live-stream.mp4"
        lessonTitle="Live Stream"
        lang="en"
      />
    );

    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    Object.defineProperty(video, 'duration', { value: Infinity, configurable: true });
    fireEvent.loadedMetadata(video);

    expect(queryByText(/Infinity:NaN/)).toBeNull();
  });

  // 9. CustomVideoPlayer crashes on non-string videoUrl
  it('9. [MEDIUM] CustomVideoPlayer: non-string videoUrl crashes with TypeError on startsWith()', () => {
    expect(() => {
      render(
        <CustomVideoPlayer
          videoUrl={{ url: 'https://example.com/video.mp4' }}
          lessonTitle="Bad URL"
          lang="en"
        />
      );
    }).not.toThrow();
  });

  // 10. CustomVideoPlayer non-offline Retry button is a no-op (never re-fetches getSecureVideoUrl)
  it('10. [MEDIUM] CustomVideoPlayer: online Retry button after video error never re-calls getSecureVideoUrl', async () => {
    mockGetSecureVideoUrl.mockResolvedValue('https://example.com/signed.mp4');

    const { container, findByText } = render(
      <CustomVideoPlayer
        videoUrl="lessons/secret.mp4"
        lessonId="l1"
        courseId="c1"
        lessonTitle="Lesson 1"
        lang="en"
      />
    );

    await waitFor(() => {
      expect(mockGetSecureVideoUrl).toHaveBeenCalledTimes(1);
    });

    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    fireEvent.error(video);

    const retryBtn = await findByText('Retry');
    fireEvent.click(retryBtn);

    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });

    expect(mockGetSecureVideoUrl).toHaveBeenCalledTimes(2);
  });

  // 11. CustomVideoPlayer subtitle fetch race condition
  it('11. [MEDIUM] CustomVideoPlayer: slow subtitle track A overwrites fast subtitle track B', async () => {
    const trackADef = deferred();
    const trackBDef = deferred();
    const origFetch = globalThis.fetch;

    globalThis.fetch = vi.fn((url) => {
      if (url.includes('track-a')) return trackADef.promise;
      return trackBDef.promise;
    });

    try {
      const tracks = [
        { id: 'ar', label: 'Arabic', src: 'https://example.com/track-a.vtt' },
        { id: 'en', label: 'English', src: 'https://example.com/track-b.vtt' },
      ];

      localStorage.setItem('lms_cc_pref', 'ar');

      const { container, getByTitle, findByText, queryByText } = render(
        <CustomVideoPlayer
          videoUrl="https://example.com/video.mp4"
          tracks={tracks}
          lang="en"
        />
      );

      // Open CC menu and switch to English track B
      fireEvent.click(getByTitle('Closed Captions (CC)'));
      fireEvent.click(await findByText('English'));

      // Track B resolves first
      await act(async () => {
        trackBDef.resolve({
          ok: true,
          text: async () => 'WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nEnglish cue B\n',
        });
      });

      // Track A resolves later (stale)
      await act(async () => {
        trackADef.resolve({
          ok: true,
          text: async () => 'WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nStale cue A\n',
        });
      });

      const video = container.querySelector('video');
      Object.defineProperty(video, 'currentTime', { value: 2, configurable: true });
      Object.defineProperty(video, 'duration', { value: 60, configurable: true });
      fireEvent.timeUpdate(video);

      expect(queryByText('English cue B')).not.toBeNull();
      expect(queryByText('Stale cue A')).toBeNull();
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  // 12. CustomVideoPlayer phantom telemetry zeroing loses watch time when upsert fails
  it('12. [MEDIUM] CustomVideoPlayer: failed telemetry upsert permanently loses accumulated actualPlayDuration', async () => {
    const upsertPayloads = [];
    let callCount = 0;
    const origNow = Date.now;
    let now = 1000000;
    Date.now = () => now;

    mockSupabaseFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            single: async () => ({ data: null, error: null }),
          }),
        }),
      }),
      upsert: async (payload) => {
        upsertPayloads.push(payload);
        callCount += 1;
        if (callCount === 1) {
          throw new Error('Network down');
        }
        return { error: null };
      },
    }));

    try {
      const { container } = render(
        <CustomVideoPlayer
          videoUrl="https://example.com/video.mp4"
          userId="u1"
          lessonId="l1"
          lang="en"
        />
      );

      const video = container.querySelector('video');
      // Session 1: play 10 seconds, then pause (first upsert throws)
      fireEvent.play(video);
      now += 10000;
      fireEvent.pause(video);

      await waitFor(() => expect(upsertPayloads.length).toBe(1));

      // Session 2: play 5 seconds, then pause (second upsert succeeds)
      fireEvent.play(video);
      now += 5000;
      fireEvent.pause(video);

      await waitFor(() => expect(upsertPayloads.length).toBe(2));

      // Should include at least the 10s from failed session 1 + 5s from session 2 = 15s
      expect(upsertPayloads[1].actual_play_duration_seconds).toBeGreaterThanOrEqual(15);
    } finally {
      Date.now = origNow;
    }
  });

  // 13. LearningHubPage handleEnroll unhandled rejection when checkEnrollment rejects
  it('13. [MEDIUM] LearningHubPage: handleEnroll leaves unhandled rejection when checkEnrollment throws', async () => {
    const rejections = [];
    const onRejection = (reason) => rejections.push(reason);
    process.on('unhandledRejection', onRejection);

    const course = {
      id: 'c1',
      title_en: 'Test Course',
      title_ar: 'مساق تجريبي',
      description_en: 'Desc',
      category: 'Climate',
    };

    mockFetchCourses.mockResolvedValue([course, { ...course, id: 'c2', title_en: 'Course 2' }]);
    mockFetchEnrollments.mockResolvedValue([]);
    mockEnrollInCourse.mockResolvedValue(null); // leave unenrolled so Enroll button renders
    mockFetchUserCertificates.mockResolvedValue([]);
    mockFetchCompletedLessons.mockResolvedValue({ completedSet: new Set(), totalLessons: 5 });
    mockCheckEnrollment.mockRejectedValue(new Error('Network error'));

    try {
      const { findAllByText } = render(
        <LearningHubPage lang="en" onNavigate={vi.fn()} />
      );

      const enrollBtns = await findAllByText('Enroll Now');
      fireEvent.click(enrollBtns[0]);

      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });

      expect(rejections.length).toBe(0);
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });
});
