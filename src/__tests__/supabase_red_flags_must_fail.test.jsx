import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/preact';
import { h } from 'preact';

/**
 * INTENTIONALLY RED-FLAG CONTRACT TESTS
 * -------------------------------------
 * Unlike the passing characterization tests, every test in this file asserts
 * the CORRECT, SAFE, EXPECTED behavior against current production code.
 *
 * When a test here FAILS, it is flagging a REAL bug, crash, swallowed error,
 * or security vulnerability in production code. Fix the underlying bug to make
 * the test turn green.
 */

const { mockSupabase, mockFetch } = vi.hoisted(() => {
  const mkSupabase = () => ({
    auth: {
      getSession: vi.fn(),
      getUser: vi.fn(),
      signInWithPassword: vi.fn(),
      signInWithOAuth: vi.fn(),
      signOut: vi.fn(),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    from: vi.fn(),
    rpc: vi.fn(),
  });
  return { mockSupabase: mkSupabase(), mockFetch: vi.fn() };
});

vi.mock('../utils/supabaseClient', () => ({ supabase: mockSupabase }));

import { fetchCourseStudentsProgress } from '../features/admin/services/courseAnalyticsService';
import { authService } from '../features/auth/services/authService';
import { AuthProvider, useAuth } from '../features/auth/hooks/useAuth';
import {
  fetchCourseSyllabus,
  fetchCompletedLessons,
  fetchQuiz,
  issueCertificate,
} from '../features/learning-hub/services/lmsService';
import {
  submitStudentAssignment,
  fetchAdminSubmissions,
} from '../features/learning-hub/services/assignmentService';
import { getCaller } from '../../functions/_lib/network';
import { fetchCmsSections, fetchPublicStats, fetchUpcomingEvents } from '../features/network/services/networkApi';
import { createOpportunity } from '../features/opportunities/services/opportunityService';
import { deleteArticleById } from '../features/news-blog/services/articleService';
import { onRequestPost as fellowshipsPost } from '../../functions/api/fellowships';
import { onRequestGet as peopleGet } from '../../functions/api/people';

function makeChain(result) {
  const chain = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    is: vi.fn(() => chain),
    in: vi.fn(() => chain),
    order: vi.fn(() => chain),
    range: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    single: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('RED FLAGS — Real Bugs That MUST Be Fixed (expected to FAIL right now)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    global.fetch = mockFetch;
  });

  // 1. courseAnalyticsService.js:104 — ReferenceError: watchRes is not defined
  it('RED FLAG 1 [CRASH]: courseAnalyticsService direct Supabase fallback must NOT crash with ReferenceError: watchRes is not defined', async () => {
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: 'tok', user: { id: 'sa-1' } } },
      error: null,
    });
    // Force fallback (local Vite dev where /api/admin-course-analytics returns 404)
    mockFetch.mockResolvedValue({ ok: false, status: 404, json: async () => ({}) });

    mockSupabase.from.mockImplementation((table) => {
      if (table === 'profiles') {
        const singleObj = { id: 'sa-1', role: 'superadmin', full_name: 'Admin' };
        const chain = makeChain({ data: [singleObj], error: null });
        chain.single = vi.fn(() => Promise.resolve({ data: singleObj, error: null }));
        return chain;
      }
      if (table === 'courses') {
        return makeChain({ data: { id: 'c-1', title_ar: 'دورة', title_en: 'Course' }, error: null });
      }
      if (table === 'modules') {
        return makeChain({ data: [{ id: 'm-1', sequence_order: 1, lessons: [{ id: 'l-1', title_ar: 'درس' }] }], error: null });
      }
      if (table === 'enrollments') {
        return makeChain({ data: [{ user_id: 'u-1', status: 'active', enrolled_at: '2026-01-01' }], error: null });
      }
      return makeChain({ data: [], error: null });
    });

    const result = await fetchCourseStudentsProgress('c-1');
    expect(result).toBeDefined();
  });

  // 2. useAuth.jsx:138-141 — verifyAndSetDevAdmin grants superadmin with zero verification
  it('RED FLAG 2 [SECURITY]: verifyAndSetDevAdmin must NOT unconditionally grant superadmin role with no password/server check', async () => {
    mockSupabase.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });

    let capturedAuth;
    function Probe() {
      capturedAuth = useAuth();
      return (
        <button onClick={() => capturedAuth.verifyAndSetDevAdmin('wrong-password')}>
          elevate
        </button>
      );
    }

    const { getByText } = render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    await waitFor(() => expect(capturedAuth.loading).toBe(false));
    fireEvent.click(getByText('elevate'));

    await waitFor(() => {
      expect(capturedAuth.userProfile?.role).not.toBe('superadmin');
    });
    expect(capturedAuth.hasPermission('manage:system')).toBe(false);
  });

  // 3. authService.js:68-73 — signIn fails completely if updateOnlineStatus hits RLS error
  it('RED FLAG 3 [BUG]: authService.signIn must still succeed when non-critical updateOnlineStatus fails with RLS 42501', async () => {
    mockSupabase.auth.signInWithPassword.mockResolvedValue({
      data: { user: { id: 'u-1', email: 'a@b.com' }, session: { access_token: 'tok' } },
      error: null,
    });
    mockSupabase.from.mockReturnValue(
      makeChain({ data: null, error: { code: '42501', message: 'permission denied for table profiles' } })
    );

    const res = await authService.signIn('a@b.com', 'secret');
    expect(res.user.id).toBe('u-1');
  });

  // 4. authService.js:153-167 — getUserProfile ignores { error } from user_permissions query and caches empty array
  it('RED FLAG 4 [SWALLOWED ERROR]: authService.getUserProfile must NOT cache custom_permissions=[] when user_permissions query returns RLS 42501 error', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'profiles') {
        return makeChain({ data: { id: 'u-2', role: 'user', full_name: 'Test' }, error: null });
      }
      if (table === 'user_permissions') {
        return makeChain({ data: null, error: { code: '42501', message: 'permission denied' } });
      }
      return makeChain({ data: [], error: null });
    });

    await authService.getUserProfile('u-2', { forceRefresh: true });
    // If permissions failed to load, profile must NOT be cached as having confirmed zero permissions
    expect(authService.getCachedProfile('u-2')).toBeNull();
  });

  // 5. authService.js:161,168 — TypeError when profiles returns { data: null, error: null }
  it('RED FLAG 5 [CRASH]: authService.getUserProfile must return null instead of throwing TypeError when profiles returns { data: null, error: null }', async () => {
    mockSupabase.from.mockReturnValue(makeChain({ data: null, error: null }));

    await expect(authService.getUserProfile('u-ghost', { forceRefresh: true })).resolves.toBeNull();
  });

  // 6. lmsService.js:87 — fetchCourseSyllabus crashes on null data
  it('RED FLAG 6 [CRASH]: fetchCourseSyllabus must return [] instead of throwing TypeError when Supabase returns { data: null, error: null }', async () => {
    mockSupabase.from.mockReturnValue(makeChain({ data: null, error: null }));

    await expect(fetchCourseSyllabus('c-null')).resolves.toEqual([]);
  });

  // 7. lmsService.js:110 — fetchCompletedLessons crashes on null modules
  it('RED FLAG 7 [CRASH]: fetchCompletedLessons must handle { data: null, error: null } on modules without throwing TypeError', async () => {
    mockSupabase.from.mockReturnValue(makeChain({ data: null, error: null }));

    await expect(fetchCompletedLessons('u-1', 'c-null')).resolves.toEqual({
      completedSet: expect.any(Set),
      totalLessons: 0,
    });
  });

  // 8. lmsService.js:128 — fetchCompletedLessons silently swallows watchRes.error
  it('RED FLAG 8 [SWALLOWED ERROR]: fetchCompletedLessons must throw when lesson_watch_metrics query fails', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'modules') {
        return makeChain({ data: [{ lessons: [{ id: 'l-1' }] }], error: null });
      }
      if (table === 'lesson_completions') {
        return makeChain({ data: [], error: null });
      }
      if (table === 'lesson_watch_metrics') {
        return makeChain({ data: null, error: { code: '57014', message: 'statement timeout' } });
      }
      return makeChain({ data: [], error: null });
    });

    await expect(fetchCompletedLessons('u-1', 'c-1')).rejects.toMatchObject({ code: '57014' });
  });

  // 9. lmsService.js:203 — fetchQuiz crashes when option_text_ar is null
  it('RED FLAG 9 [CRASH]: fetchQuiz must NOT throw TypeError when a quiz option has option_text_ar = null', async () => {
    mockSupabase.from.mockReturnValue(
      makeChain({
        data: {
          id: 'q-1',
          quiz_questions: [
            {
              id: 'qq-1',
              sequence_order: 1,
              quiz_options: [
                { id: 'o-1', option_text_ar: 'أ' },
                { id: 'o-2', option_text_ar: null },
              ],
            },
          ],
        },
        error: null,
      })
    );

    const quiz = await fetchQuiz('c-1', null);
    expect(quiz.quiz_questions[0].quiz_options).toHaveLength(2);
  });

  // 10. functions/api/fellowships.js — returns 400 invalid_json before checking auth (401)
  it('RED FLAG 10 [AUTH ORDER]: /api/fellowships POST must return 401 for unauthenticated malformed JSON instead of 400', async () => {
    const req = new Request('https://climamedix.org/api/fellowships', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-valid-json',
    });
    const res = await fellowshipsPost({
      request: req,
      env: {
        SUPABASE_URL: 'https://test.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'svc',
      },
    });
    expect(res.status).toBe(401);
  });

  // 11. functions/api/people.js — leaks raw DB error message on 500
  it('RED FLAG 11 [ERROR LEAK]: /api/people GET must NOT leak raw Postgres error messages in 500 responses', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => JSON.stringify({ code: '42P01', message: 'relation "public.people" does not exist in schema pg_secret' }),
      json: async () => ({ code: '42P01', message: 'relation "public.people" does not exist in schema pg_secret' }),
    });

    const req = new Request('https://climamedix.org/api/people?kind=team');
    const res = await peopleGet({
      request: req,
      env: {
        SUPABASE_URL: 'https://test.supabase.co',
        SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'svc',
      },
    });
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain('pg_secret');
  });

  // 12. lmsService.js:311-320 — issueCertificate silently ignores { error } on 23505 fallback SELECT
  it('RED FLAG 12 [SWALLOWED ERROR]: issueCertificate must throw (not return null) when 23505 duplicate fallback SELECT fails with RLS 42501', async () => {
    let callCount = 0;
    mockSupabase.from.mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return makeChain({ data: null, error: { code: '23505', message: 'duplicate key value' } });
      }
      return makeChain({ data: null, error: { code: '42501', message: 'permission denied for table certificates' } });
    });

    await expect(
      issueCertificate({
        userId: 'user-12345678',
        courseId: 'course-12345678',
        userName: 'Dr Test',
        courseTitle: 'Climate 101',
        userEmail: 'test@climamedix.org',
      })
    ).rejects.toMatchObject({ code: '42501' });
  });

  // 13. assignmentService.js:100 — crashes with TypeError if getSession() returns { data: null, error }
  it('RED FLAG 13 [CRASH]: submitStudentAssignment must NOT crash with TypeError when getSession returns { data: null }', async () => {
    mockSupabase.auth.getSession.mockResolvedValue({ data: null, error: { message: 'session failed' } });

    let caught;
    try {
      await submitStudentAssignment({
        userId: 'u-1',
        courseId: 'c-1',
        lessonId: 'l-1',
        fileUrl: 'https://r2.example.com/a.pdf',
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(caught).not.toBeInstanceOf(TypeError);
  });

  // 14. assignmentService.js:140 — crashes with TypeError if getSession() returns { data: null, error }
  it('RED FLAG 14 [CRASH]: fetchAdminSubmissions must NOT crash with TypeError when getSession returns { data: null }', async () => {
    mockSupabase.auth.getSession.mockResolvedValue({ data: null, error: { message: 'session failed' } });

    let caught;
    try {
      await fetchAdminSubmissions({ userProfile: { role: 'admin' }, courseId: 'c-1' });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(caught).not.toBeInstanceOf(TypeError);
  });

  // 15. courseAnalyticsService.js:12 — crashes with TypeError if getSession() returns { data: null, error }
  it('RED FLAG 15 [CRASH]: fetchCourseStudentsProgress must NOT crash with TypeError when getSession returns { data: null }', async () => {
    mockSupabase.auth.getSession.mockResolvedValue({ data: null, error: { message: 'session failed' } });

    let caught;
    try {
      await fetchCourseStudentsProgress('c-1');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(caught).not.toBeInstanceOf(TypeError);
  });

  // 16. functions/_lib/network.js:41-42 — bare "Bearer" header is not rejected early
  it('RED FLAG 16 [EDGE CASE]: getCaller must short-circuit bare "Bearer" header without calling Supabase auth endpoint', async () => {
    mockFetch.mockClear();
    const req = new Request('https://climamedix.org/api/people', {
      headers: { Authorization: 'Bearer   ' },
    });
    const caller = await getCaller(req, {
      SUPABASE_URL: 'https://test.supabase.co',
      SUPABASE_ANON_KEY: 'anon',
      SUPABASE_SERVICE_ROLE_KEY: 'svc',
    });
    expect(caller).toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  // 17. networkApi.js:66 — fetchCmsSections crashes if Supabase returns null element inside data array
  it('RED FLAG 17 [CRASH]: fetchCmsSections must NOT throw TypeError when data array contains a null row', async () => {
    mockSupabase.from.mockReturnValue(
      makeChain({ data: [{ section_key: 'hero', content_ar: 'مرحبا' }, null], error: null })
    );

    await expect(fetchCmsSections()).resolves.toMatchObject({
      hero: { section_key: 'hero', content_ar: 'مرحبا' },
    });
  });

  // 18. networkApi.js:62 — fetchCmsSections has no try/catch on rejected network promise
  it('RED FLAG 18 [UNHANDLED REJECT]: fetchCmsSections must resolve to {} on network rejection instead of throwing', async () => {
    mockSupabase.from.mockReturnValue({
      select: vi.fn(() => Promise.reject(new Error('Failed to fetch'))),
    });

    await expect(fetchCmsSections()).resolves.toEqual({});
  });

  // 19. networkApi.js:71 — fetchPublicStats has no try/catch on rejected rpc promise
  it('RED FLAG 19 [UNHANDLED REJECT]: fetchPublicStats must resolve to null on network rejection instead of throwing', async () => {
    mockSupabase.rpc.mockRejectedValue(new Error('Failed to fetch'));

    await expect(fetchPublicStats()).resolves.toBeNull();
  });

  // 20. networkApi.js:77 — fetchUpcomingEvents has no try/catch on rejected query promise
  it('RED FLAG 20 [UNHANDLED REJECT]: fetchUpcomingEvents must resolve to [] on network rejection instead of throwing', async () => {
    mockSupabase.from.mockReturnValue({
      select: vi.fn(() => ({
        gte: vi.fn(() => ({
          order: vi.fn(() => ({
            limit: vi.fn(() => Promise.reject(new Error('Failed to fetch'))),
          })),
        })),
      })),
    });

    await expect(fetchUpcomingEvents(3)).resolves.toEqual([]);
  });

  // 21. opportunityService.js:26 — return data[0] throws TypeError when Supabase returns { data: null, error: null }
  it('RED FLAG 21 [CRASH]: createOpportunity must NOT throw TypeError when Supabase returns { data: null, error: null }', async () => {
    mockSupabase.from.mockReturnValue(makeChain({ data: null, error: null }));

    await expect(createOpportunity({ title_ar: 'فرصة' })).resolves.toBeNull();
  });

  // 22. articleService.js:40-41 — deletes on article_reactions / article_comments silently ignore RLS errors
  it('RED FLAG 22 [SWALLOWED ERROR]: deleteArticleById must throw when deleting article_reactions fails with RLS 42501', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'article_reactions') {
        return makeChain({ data: null, error: { code: '42501', message: 'permission denied for article_reactions' } });
      }
      return makeChain({ data: null, error: null });
    });

    await expect(deleteArticleById('art-1')).rejects.toMatchObject({ code: '42501' });
  });
});

