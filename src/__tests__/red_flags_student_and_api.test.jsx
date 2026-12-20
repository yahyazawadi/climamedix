import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/preact';
import { h } from 'preact';

/**
 * RED-FLAG BUG HUNTER TEST SUITE — STUDENT UI & API ENDPOINTS
 * -----------------------------------------------------------
 * Every test asserts the CORRECT, SAFE production behavior.
 * Tests that FAIL are exposing genuine bugs in the target files.
 */

const {
  mockSupabase,
  mockUseAuth,
  mockLmsService,
  mockUploadFileToR2,
  mockMapbox,
  createClientMock,
  mockSbUserClient,
  mockSbAdminClient,
} = vi.hoisted(() => {
  const sb = {
    auth: {
      getUser: vi.fn(),
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    from: vi.fn(),
    rpc: vi.fn(),
  };

  const userClient = {
    auth: { getUser: vi.fn() },
  };

  const adminClient = {
    from: vi.fn(),
    auth: { admin: { listUsers: vi.fn() } },
  };

  const mapboxState = {
    lastPopups: [],
    lastMarkers: [],
  };

  return {
    mockSupabase: sb,
    mockUseAuth: vi.fn(),
    mockLmsService: {
      fetchCourseSyllabus: vi.fn(),
      fetchCompletedLessons: vi.fn(),
      markLessonComplete: vi.fn(),
      unmarkLessonComplete: vi.fn(),
      fetchQuiz: vi.fn(),
      submitQuizAttempt: vi.fn(),
      fetchPassedAttempt: vi.fn(),
      checkEnrollment: vi.fn(),
      enrollInCourse: vi.fn(),
      getSecureVideoUrl: vi.fn(),
    },
    mockUploadFileToR2: vi.fn(),
    mockMapbox: mapboxState,
    mockSbUserClient: userClient,
    mockSbAdminClient: adminClient,
    createClientMock: vi.fn((_url, key) => {
      if (key === 'service-role-key') return adminClient;
      return userClient;
    }),
  };
});

vi.mock('../utils/supabaseClient', () => ({ supabase: mockSupabase }));
vi.mock('../utils/s3Client', () => ({ uploadFileToR2: mockUploadFileToR2 }));
vi.mock('../features/auth/hooks/useAuth', () => ({ useAuth: mockUseAuth }));
vi.mock('../features/shared/components/AmbientParticles', () => ({ AmbientParticles: () => null }));
vi.mock('../features/learning-hub/services/lmsService', () => mockLmsService);
vi.mock('../features/learning-hub/components/comments/LessonCommentsSection', () => ({
  LessonCommentsSection: () => null,
}));
vi.mock('../features/learning-hub/components/quizzes/QuizWidget', () => ({
  QuizWidget: ({ onQuizFinished }) =>
    h('button', { 'data-testid': 'finish-quiz', onClick: () => onQuizFinished(100, true, 'quiz-1') }, 'Finish Quiz'),
}));
vi.mock('../features/learning-hub/components/student/AssignmentWidget', () => ({
  AssignmentWidget: () => null,
}));
vi.mock('../features/learning-hub/components/admin/AdminSubmissionsModal', () => ({
  AdminSubmissionsModal: () => null,
}));
vi.mock('../features/learning-hub/components/certificates/CertificateGenerator', () => ({
  CertificateGenerator: ({ recipientName, certId }) =>
    h('div', { 'data-testid': 'cert-generator' }, `${recipientName} | ${certId}`),
}));
vi.mock('../features/shared/components/RichTextRenderer', () => ({
  RichTextRenderer: ({ html }) => h('div', null, html),
}));
vi.mock('../features/shared/components/ShareActionButtons', () => ({
  ShareActionButtons: () => null,
}));
vi.mock('../features/shared/components/BaseMap', () => ({
  BaseMap: ({ onMapLoad, children }) => {
    // Immediately call onMapLoad once with a lightweight fake Mapbox map
    const map = {
      once: vi.fn((evt, cb) => {
        if (evt === 'idle') cb();
      }),
      on: vi.fn(),
      off: vi.fn(),
      isStyleLoaded: vi.fn(() => true),
      getSource: vi.fn(() => ({ setData: vi.fn() })),
      addSource: vi.fn(),
      addLayer: vi.fn(),
      getCanvas: vi.fn(() => ({ style: {} })),
      resize: vi.fn(),
      fitBounds: vi.fn(),
      flyTo: vi.fn(),
      getZoom: vi.fn(() => 4),
    };
    setTimeout(() => onMapLoad && onMapLoad(map), 0);
    return h('div', { 'data-testid': 'base-map' }, children);
  },
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: createClientMock,
}));

import { CourseDetailModal } from '../features/learning-hub/components/student/CourseDetailModal';
import { CustomVideoPlayer } from '../features/learning-hub/components/player/CustomVideoPlayer';
import { CustomAudioPlayer } from '../features/shared/components/CustomAudioPlayer';
import { ProfilePage } from '../features/profile/components/ProfilePage';
import { CertificateVerificationPage } from '../features/learning-hub/components/certificates/CertificateVerificationPage';
import { NewsMap } from '../features/news-blog/components/NewsMap';
import { DynamicHomeSlider } from '../features/main/components/DynamicHomeSlider';
import {
  onRequestPost as assignmentsPost,
  onRequestGet as assignmentsGet,
} from '../../functions/api/assignments.js';
import { onRequestGet as analyticsGet } from '../../functions/api/admin-course-analytics.js';
import { onRequestPatch as networkAdminPatch } from '../../functions/api/network-admin.js';

function makeChain(result) {
  const chain = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    upsert: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    range: vi.fn(() => chain),
    single: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

const BASE_ENV = {
  VITE_SUPABASE_URL: 'https://test.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
};

describe('RED FLAGS — Student UI & API Bugs (must FAIL on real bugs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMapbox.lastPopups = [];
    mockMapbox.lastMarkers = [];

    vi.stubGlobal('alert', vi.fn());
    vi.stubGlobal('confirm', vi.fn(() => true));
    window.scrollTo = vi.fn();
    window.history.replaceState({}, '', '/');

    mockUseAuth.mockReturnValue({
      user: { id: 'u-1', email: 'student@climamedix.org' },
      userProfile: { id: 'u-1', role: 'user', full_name: 'Student One' },
      hasPermission: () => false,
      loading: false,
    });

    window.mapboxgl = {
      Popup: class FakePopup {
        setHTML(html) {
          mockMapbox.lastPopups.push(html);
          this.html = html;
          return this;
        }
        getElement() { return null; }
        addTo() { return this; }
        remove() { return this; }
        isOpen() { return false; }
      },
      Marker: class FakeMarker {
        setLngLat() { return this; }
        setPopup() { return this; }
        addTo() { return this; }
        remove() { return this; }
      },
    };
  });

  // ─── 1. CourseDetailModal.jsx ──────────────────────────────────────────────
  it('RF-01 [CourseDetailModal:51] must NOT violate Rules of Hooks when course transitions from null to object', () => {
    mockLmsService.fetchCourseSyllabus.mockResolvedValue([]);
    mockLmsService.fetchCompletedLessons.mockResolvedValue({ completedSet: new Set() });
    mockLmsService.checkEnrollment.mockResolvedValue(null);

    const { rerender } = render(h(CourseDetailModal, { lang: 'en', course: null, userId: 'u-1' }));

    expect(() => {
      rerender(
        h(CourseDetailModal, {
          lang: 'en',
          course: { id: 'c-1', title_en: 'Climate 101', title_ar: 'مناخ' },
          userId: 'u-1',
        })
      );
    }).not.toThrow();
  });

  it('RF-02 [CourseDetailModal:244] handleSubmitCertRequest must recover from rejected network upsert and clear loading state', async () => {
    const course = { id: 'c-cert', title_en: 'Cert Course', title_ar: 'دورة', has_certificate: true };
    const syllabus = [
      {
        id: 'm-1',
        title_en: 'Mod 1',
        lessons: [
          { id: 'l-1', title_en: 'Lesson 1', content_en: 'A' },
          { id: 'l-2', title_en: 'Lesson 2', content_en: 'B' },
        ],
      },
    ];

    mockLmsService.fetchCourseSyllabus.mockResolvedValue(syllabus);
    mockLmsService.fetchCompletedLessons.mockResolvedValue({ completedSet: new Set(['l-1', 'l-2']) });
    mockLmsService.fetchQuiz.mockResolvedValue(null);
    mockLmsService.checkEnrollment.mockResolvedValue({ status: 'active' });

    mockSupabase.from.mockImplementation((table) => {
      if (table === 'certificate_requests') {
        const chain = makeChain({ data: null, error: null });
        chain.upsert = vi.fn(() => ({
          select: () => ({
            single: () => Promise.reject(new Error('Network down')),
          }),
        }));
        return chain;
      }
      return makeChain({ data: null, error: null });
    });

    const { getByText, getByPlaceholderText } = render(
      h(CourseDetailModal, { lang: 'en', course, userId: 'u-1' })
    );

    await waitFor(() => expect(getByText('Official Certificate Request')).toBeTruthy());
    fireEvent.click(getByText('Official Certificate Request'));

    fireEvent.input(getByPlaceholderText('مثال: د. محمد أحمد عبدلله'), { target: { value: 'أحمد' } });
    fireEvent.input(getByPlaceholderText('Example: Dr. Mohammed Ahmed Abdullah'), { target: { value: 'Ahmed' } });

    const submitBtn = getByText('Submit for Audit');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(window.alert).toHaveBeenCalled();
    });
    expect(submitBtn.disabled).toBe(false);
  });

  it('RF-03 [CourseDetailModal:297] must NOT keep lesson marked complete when retroactive markLessonComplete fails', async () => {
    const course = { id: 'c-1', title_en: 'Quiz Course', title_ar: 'دورة' };
    const syllabus = [
      { id: 'm-1', title_en: 'Mod 1', lessons: [{ id: 'l-1', title_en: 'Lesson 1', content_en: 'Hello' }] },
    ];

    mockLmsService.fetchCourseSyllabus.mockResolvedValue(syllabus);
    mockLmsService.fetchCompletedLessons.mockResolvedValue({ completedSet: new Set() });
    mockLmsService.checkEnrollment.mockResolvedValue({ status: 'active' });
    mockLmsService.fetchQuiz.mockResolvedValue({ id: 'q-1', title_en: 'Quiz 1', questions: [] });
    mockLmsService.fetchPassedAttempt.mockResolvedValue({ id: 'a-1', score: 90, passed: true });
    mockLmsService.markLessonComplete.mockRejectedValue(new Error('RLS 42501: permission denied'));

    const { queryByText } = render(h(CourseDetailModal, { lang: 'en', course, userId: 'u-1' }));

    await waitFor(() => {
      expect(mockLmsService.markLessonComplete).toHaveBeenCalledWith('u-1', 'l-1');
    });

    // Give rejection handler a tick to roll back
    await Promise.resolve();
    await Promise.resolve();

    expect(queryByText('Lesson Completed!')).toBeNull();
  });

  // ─── 2. CustomVideoPlayer.jsx ──────────────────────────────────────────────
  it('RF-04 [CustomVideoPlayer:422] copyFrame must catch clipboard write rejection and alert instead of unhandled rejection', async () => {
    const unhandled = [];
    const onUnhandled = (e) => unhandled.push(e);
    window.addEventListener('unhandledrejection', onUnhandled);

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag) => {
      const el = origCreateElement(tag);
      if (tag === 'canvas') {
        el.getContext = () => ({ drawImage: vi.fn() });
        el.toBlob = (cb) => cb(new Blob(['png'], { type: 'image/png' }));
      }
      return el;
    });
    vi.stubGlobal('ClipboardItem', class MockClipboardItem { constructor(data) { this.data = data; } });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { write: vi.fn().mockRejectedValue(new Error('Clipboard blocked')) },
    });

    try {
      const { getByTitle } = render(
        h(CustomVideoPlayer, {
          videoUrl: 'https://cdn.example.com/v.mp4',
          lang: 'en',
          userId: 'u-1',
          lessonId: 'l-1',
          courseId: 'c-1',
        })
      );

      fireEvent.click(getByTitle('Copy Frame'));
      await new Promise((r) => setTimeout(r, 20));

      expect(unhandled.length).toBe(0);
      expect(window.alert).toHaveBeenCalled();
    } finally {
      window.removeEventListener('unhandledrejection', onUnhandled);
      vi.restoreAllMocks();
    }
  });

  // ─── 3. CustomAudioPlayer.jsx ──────────────────────────────────────────────
  it('RF-05 [CustomAudioPlayer:124] togglePlay must NOT flip UI to playing state when audio.play() rejects', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('CORS blocked')));
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockRejectedValue(new Error('NotAllowedError'));

    const { container } = render(
      h(CustomAudioPlayer, { src: 'https://cdn.example.com/a.mp3', title: 'Track 1' })
    );

    const playBtn = container.querySelector('button');
    fireEvent.click(playBtn);
    await new Promise((r) => setTimeout(r, 20));

    // When play() fails, button should still render the play triangle (<path>), NOT pause (<rect>)
    expect(playBtn.querySelector('rect')).toBeNull();
  });

  it('RF-06 [CustomAudioPlayer:196] handleSeek must guard zero-width waveform (no NaN currentTime)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('CORS')));
    const { container } = render(
      h(CustomAudioPlayer, { src: 'https://cdn.example.com/a.mp3', title: 'Track 1' })
    );

    const audio = container.querySelector('audio');
    Object.defineProperty(audio, 'duration', { value: 120, configurable: true });
    fireEvent.loadedMetadata(audio);

    const progressBar = container.querySelector('div[style*="height: 2px"]');
    fireEvent.click(progressBar, { clientX: 50 });

    expect(Number.isNaN(audio.currentTime)).toBe(false);
  });

  // ─── 4. ProfilePage.jsx ────────────────────────────────────────────────────
  it('RF-07 [ProfilePage:199] handleAvatarChange must roll back avatar_url and sanitize error when profiles.update fails with RLS 42501', async () => {
    const oldAvatar = 'https://cdn.example.com/old-avatar.webp';
    const newAvatar = 'https://cdn.example.com/new-avatar.webp';

    mockUseAuth.mockReturnValue({
      user: { id: 'u-1', email: 'student@climamedix.org' },
      userProfile: { id: 'u-1', role: 'user', full_name: 'Student One', city: 'Amman', country: 'Jordan', avatar_url: oldAvatar },
      hasPermission: () => false,
      loading: false,
    });
    mockUploadFileToR2.mockResolvedValue(newAvatar);
    mockSupabase.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: '42501', message: 'new row violates row-level security policy for table "profiles"' } })
    );

    const { container } = render(h(ProfilePage, { lang: 'en', onNavigate: vi.fn() }));
    const fileInput = container.querySelector('input[type="file"]');
    const file = new File(['not-image'], 'doc.txt', { type: 'text/plain' });

    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => {
      const alertEl = container.querySelector('.profile-status-alert.alert-error');
      expect(alertEl).toBeTruthy();
    });

    const img = container.querySelector('img.avatar-image-el');
    expect(img.getAttribute('src')).toBe(oldAvatar);

    const alertText = container.querySelector('.profile-status-alert .alert-message').textContent;
    expect(alertText).not.toMatch(/row-level security policy/i);
  });

  it('RF-08 [ProfilePage:250] handleSave must NOT leak raw Postgres RLS error message in alert banner', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u-1', email: 'student@climamedix.org' },
      userProfile: { id: 'u-1', role: 'user', full_name: 'Student One', city: 'Amman', country: 'Jordan' },
      hasPermission: () => false,
      loading: false,
    });
    mockSupabase.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: '42501', message: 'permission denied for table profiles' } })
    );

    const { container } = render(h(ProfilePage, { lang: 'en', onNavigate: vi.fn() }));
    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(container.querySelector('.profile-status-alert.alert-error')).toBeTruthy();
    });

    const alertText = container.querySelector('.profile-status-alert .alert-message').textContent;
    expect(alertText).not.toMatch(/permission denied for table profiles/i);
  });

  it('RF-09 [ProfilePage:351] must NOT crash when user.email is null/undefined', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'u-1', email: null },
      userProfile: { id: 'u-1', role: 'user', full_name: '', city: 'Amman', country: 'Jordan' },
      hasPermission: () => false,
      loading: false,
    });

    expect(() => {
      render(h(ProfilePage, { lang: 'en', onNavigate: vi.fn() }));
    }).not.toThrow();
  });

  // ─── 5. CertificateVerificationPage.jsx ────────────────────────────────────
  it('RF-10 [CertificateVerificationPage:25] ?mock=1 must NOT bypass Supabase and certify arbitrary fake IDs', async () => {
    window.history.replaceState({}, '', '/verify/FAKE-FORGED-ID?mock=1');
    mockSupabase.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: 'PGRST116', message: '0 rows' } })
    );

    const { queryByTestId } = render(
      h(CertificateVerificationPage, { lang: 'en', certId: 'FAKE-FORGED-ID' })
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(queryByTestId('cert-generator')).toBeNull();
  });

  it('RF-11 [CertificateVerificationPage:57] missing certId must show invalid error instead of infinite loading', async () => {
    const { queryByText } = render(
      h(CertificateVerificationPage, { lang: 'en', certId: '' })
    );

    await new Promise((r) => setTimeout(r, 20));
    expect(queryByText('Verifying certificate...')).toBeNull();
  });

  // ─── 6. NewsMap.jsx ────────────────────────────────────────────────────────
  it('RF-12 [NewsMap:308] popup HTML must escape XSS payloads in node descriptions', async () => {
    const xssPayload = '<img src=x onerror="alert(1)">';
    mockSupabase.from.mockImplementation(() =>
      makeChain({
        data: [
          {
            id: 'n-1',
            latitude: 31.5,
            longitude: 34.5,
            radius_km: 50,
            icon_type: 'danger',
            description_en: xssPayload,
            description_ar: xssPayload,
            link: '',
          },
        ],
        error: null,
      })
    );

    render(h(NewsMap, { lang: 'en' }));

    await waitFor(() => expect(mockMapbox.lastPopups.length).toBeGreaterThan(0));
    expect(mockMapbox.lastPopups[0]).not.toContain('<img src=x onerror=');
  });

  it('RF-13 [NewsMap:310] must NOT crash when a node row has null icon_type', async () => {
    const errors = [];
    const origError = console.error;
    console.error = (...args) => errors.push(args.join(' '));

    mockSupabase.from.mockImplementation(() =>
      makeChain({
        data: [
          {
            id: 'n-null-icon',
            latitude: 31.5,
            longitude: 34.5,
            radius_km: 25,
            icon_type: null,
            description_en: 'Test',
            description_ar: 'تجربة',
            link: '',
          },
        ],
        error: null,
      })
    );

    try {
      render(h(NewsMap, { lang: 'en' }));
      await new Promise((r) => setTimeout(r, 40));
      expect(mockMapbox.lastPopups.length).toBeGreaterThan(0);
    } finally {
      console.error = origError;
    }
  });

  // ─── 7. DynamicHomeSlider.jsx ──────────────────────────────────────────────
  it('RF-14 [DynamicHomeSlider:53] must NOT crash when useAuth returns undefined hasPermission', async () => {
    mockUseAuth.mockReturnValue({ userProfile: null });
    mockSupabase.from.mockImplementation(() => makeChain({ data: [], error: null }));

    expect(() => {
      render(h(DynamicHomeSlider, { lang: 'en', onNavigate: vi.fn() }));
    }).not.toThrow();
  });

  // ─── 8. functions/api/assignments.js ───────────────────────────────────────
  it('RF-15 [assignments.js:37] POST with malformed JSON must return 400 (not 500) and not leak SyntaxError', async () => {
    mockSbUserClient.auth.getUser.mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null });

    const req = new Request('https://climamedix.org/api/assignments', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid', 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });

    const res = await assignmentsPost({ request: req, env: BASE_ENV });
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).not.toMatch(/JSON|SyntaxError|Expected/i);
  });

  it('RF-16 [assignments.js:38] POST with JSON null body must return 400 (not 500 TypeError)', async () => {
    mockSbUserClient.auth.getUser.mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null });

    const req = new Request('https://climamedix.org/api/assignments', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid', 'Content-Type': 'application/json' },
      body: 'null',
    });

    const res = await assignmentsPost({ request: req, env: BASE_ENV });
    expect(res.status).toBe(400);
  });

  it('RF-17 [assignments.js:181] GET must NOT leak raw Postgres error message on 500', async () => {
    mockSbUserClient.auth.getUser.mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null });
    mockSbAdminClient.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: '42P01', message: 'relation "assignment_submissions" does not exist' } })
    );

    const req = new Request('https://climamedix.org/api/assignments', {
      method: 'GET',
      headers: { Authorization: 'Bearer valid' },
    });

    const res = await assignmentsGet({ request: req, env: BASE_ENV });
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).not.toMatch(/assignment_submissions|does not exist/i);
  });

  // ─── 9. functions/api/admin-course-analytics.js ────────────────────────────
  it('RF-18 [admin-course-analytics.js:66] must return 500 (not fake 200 empty summary) when enrollments query errors', async () => {
    mockSbUserClient.auth.getUser.mockResolvedValue({ data: { user: { id: 'sa-1' } }, error: null });
    mockSbAdminClient.auth.admin.listUsers.mockResolvedValue({ data: { users: [] } });
    mockSbAdminClient.from.mockImplementation((table) => {
      if (table === 'profiles') {
        return makeChain({ data: { id: 'sa-1', role: 'superadmin' }, error: null });
      }
      if (table === 'courses') {
        return makeChain({ data: { id: 'c-1', title_ar: 'دورة', title_en: 'Course' }, error: null });
      }
      if (table === 'modules') {
        return makeChain({ data: [{ id: 'm-1', lessons: [{ id: 'l-1' }] }], error: null });
      }
      if (table === 'enrollments') {
        return makeChain({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } });
      }
      return makeChain({ data: [], error: null });
    });

    const req = new Request('https://climamedix.org/api/admin-course-analytics?courseId=c-1', {
      method: 'GET',
      headers: { Authorization: 'Bearer valid' },
    });

    const res = await analyticsGet({ request: req, env: BASE_ENV });
    expect(res.status).toBe(500);
  });

  it('RF-19 [admin-course-analytics.js:219] must NOT leak raw Postgres timeout error message on 500', async () => {
    mockSbUserClient.auth.getUser.mockResolvedValue({ data: { user: { id: 'sa-1' } }, error: null });
    mockSbAdminClient.from.mockImplementation((table) => {
      if (table === 'profiles') {
        return makeChain({ data: { id: 'sa-1', role: 'superadmin' }, error: null });
      }
      if (table === 'courses') {
        return makeChain({ data: { id: 'c-1', title_ar: 'دورة' }, error: null });
      }
      if (table === 'modules') {
        return makeChain({ data: [{ id: 'm-1', lessons: [{ id: 'l-1' }] }], error: null });
      }
      if (table === 'enrollments') {
        return makeChain({ data: [], error: null });
      }
      if (table === 'lesson_completions') {
        return makeChain({ data: null, error: { code: '57014', message: 'canceling statement due to statement timeout' } });
      }
      return makeChain({ data: [], error: null });
    });

    const req = new Request('https://climamedix.org/api/admin-course-analytics?courseId=c-1', {
      method: 'GET',
      headers: { Authorization: 'Bearer valid' },
    });

    const res = await analyticsGet({ request: req, env: BASE_ENV });
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).not.toMatch(/statement timeout|canceling statement/i);
  });

  // ─── 10. functions/api/network-admin.js ────────────────────────────────────
  it('RF-20 [network-admin.js:121] PATCH message with empty string id must return 400 (not 500)', async () => {
    mockSbUserClient.auth.getUser.mockResolvedValue({ data: { user: { id: 'admin-1' } }, error: null });
    mockSbAdminClient.from.mockImplementation((table) => {
      if (table === 'profiles') {
        return makeChain({ data: { role: 'admin' }, error: null });
      }
      if (table === 'network_contact_messages') {
        return makeChain({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid: ""' } });
      }
      return makeChain({ data: null, error: null });
    });

    const req = new Request('https://climamedix.org/api/network-admin', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer valid', 'Content-Type': 'application/json' },
      body: JSON.stringify({ resource: 'message', id: '', status: 'read' }),
    });

    const res = await networkAdminPatch({ request: req, env: BASE_ENV });
    expect(res.status).toBe(400);
  });
});
