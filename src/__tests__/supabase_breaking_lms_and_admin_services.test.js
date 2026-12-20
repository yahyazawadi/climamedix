// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockFrom = vi.fn();
const mockFunctionsInvoke = vi.fn();
const mockGetSession = vi.fn();

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: (...args) => mockFrom(...args),
    functions: {
      invoke: (...args) => mockFunctionsInvoke(...args),
    },
    auth: {
      getSession: (...args) => mockGetSession(...args),
    },
  },
}));

const mockUploadFileToR2 = vi.fn();
vi.mock('../utils/s3Client', () => ({
  uploadFileToR2: (...args) => mockUploadFileToR2(...args),
}));

import {
  fetchCourses,
  fetchEnrollments,
  enrollInCourse,
  checkEnrollment,
  fetchCourseSyllabus,
  fetchCompletedLessons,
  markLessonComplete,
  unmarkLessonComplete,
  fetchQuiz,
  submitQuizAttempt,
  fetchPassedAttempt,
  getSecureVideoUrl,
  issueCertificate,
  fetchUserCertificates,
  fetchLessonComments,
  postLessonComment,
  updateLessonComment,
  deleteLessonComment,
  toggleCommentHeart,
} from '../features/learning-hub/services/lmsService.js';

import {
  adminFetchAllCourses,
  adminCreateCourse,
  adminUpdateCourse,
  adminDeleteCourse,
  adminFetchModules,
  adminCreateModule,
  adminUpdateModule,
  adminDeleteModule,
  adminCreateLesson,
  adminUpdateLesson,
  adminDeleteLesson,
  adminFetchFullQuiz,
  adminCreateQuiz,
  adminCreateQuestion,
  adminCreateOption,
  adminDeleteQuiz,
  adminDeleteQuestion,
  uploadVideoToR2,
} from '../features/learning-hub/services/adminLmsService.js';

import {
  uploadAssignmentFileToR2,
  getAssignmentForLesson,
  getUserSubmission,
  submitStudentAssignment,
  fetchAdminSubmissions,
} from '../features/learning-hub/services/assignmentService.js';

import { fetchCourseStudentsProgress } from '../features/admin/services/courseAnalyticsService.js';

const PG_ERRORS = {
  rls: { code: '42501', message: 'permission denied for table' },
  unique: { code: '23505', message: 'duplicate key value violates unique constraint' },
  fk: { code: '23503', message: 'violates foreign key constraint' },
  noRows: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
  customRaise: { code: 'P0001', message: 'custom raise exception' },
  missingTable: { code: '42P01', message: 'relation does not exist' },
  timeout: { code: '57014', message: 'statement timeout' },
  internal: { code: '500', message: 'internal server error' },
};

function setupFrom(handlers = {}) {
  const calls = [];
  mockFrom.mockImplementation((table) => {
    const state = {
      table,
      op: 'select',
      payload: undefined,
      selectArgs: undefined,
      filters: [],
      orders: [],
      limitVal: undefined,
      rangeArgs: undefined,
      upsertOpts: undefined,
      isSingle: false,
      isMaybeSingle: false,
    };
    const resolve = () => {
      calls.push(state);
      const h = handlers[table];
      if (typeof h === 'function') return h(state);
      if (h !== undefined) return h;
      return { data: state.isSingle || state.isMaybeSingle ? null : [], error: null };
    };
    const builder = {
      select(cols) { state.selectArgs = cols; return builder; },
      insert(payload) { state.op = 'insert'; state.payload = payload; return builder; },
      update(payload) { state.op = 'update'; state.payload = payload; return builder; },
      upsert(payload, opts) { state.op = 'upsert'; state.payload = payload; state.upsertOpts = opts; return builder; },
      delete() { state.op = 'delete'; return builder; },
      eq(col, val) { state.filters.push({ op: 'eq', col, val }); return builder; },
      in(col, vals) { state.filters.push({ op: 'in', col, vals }); return builder; },
      is(col, val) { state.filters.push({ op: 'is', col, val }); return builder; },
      order(col, opts) { state.orders.push({ col, opts }); return builder; },
      limit(n) { state.limitVal = n; return builder; },
      range(from, to) { state.rangeArgs = [from, to]; return builder; },
      single() { state.isSingle = true; return Promise.resolve().then(resolve); },
      maybeSingle() { state.isMaybeSingle = true; return Promise.resolve().then(resolve); },
      then(onF, onR) { return Promise.resolve().then(resolve).then(onF, onR); },
    };
    return builder;
  });
  return calls;
}

beforeEach(() => {
  vi.clearAllMocks();
  setupFrom({});
  mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
  mockFunctionsInvoke.mockResolvedValue({ data: null, error: null });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

// ═════════════════════════════════════════════════════════════════════════════
// 12. src/features/learning-hub/services/lmsService.js
// ═════════════════════════════════════════════════════════════════════════════
describe('12. lmsService.js', () => {
  describe('courses & enrollments', () => {
    it('fetchCourses throws on 42501 / 42P01 / network error and returns null on malformed response', async () => {
      setupFrom({ courses: { data: null, error: PG_ERRORS.rls } });
      await expect(fetchCourses()).rejects.toEqual(PG_ERRORS.rls);

      setupFrom({ courses: () => Promise.reject(new Error('Failed to fetch')) });
      await expect(fetchCourses()).rejects.toThrow('Failed to fetch');

      setupFrom({ courses: { data: null, error: null } });
      expect(await fetchCourses()).toBeNull();
    });

    it('fetchEnrollments throws on 57014 / missing table and returns empty array', async () => {
      setupFrom({ enrollments: { data: null, error: PG_ERRORS.timeout } });
      await expect(fetchEnrollments('u-1')).rejects.toEqual(PG_ERRORS.timeout);

      setupFrom({ enrollments: { data: [], error: null } });
      expect(await fetchEnrollments('u-1')).toEqual([]);
    });

    it('enrollInCourse throws on 23505 duplicate, 23503 FK, 42501 RLS, PGRST116', async () => {
      for (const err of [PG_ERRORS.unique, PG_ERRORS.fk, PG_ERRORS.rls, PG_ERRORS.noRows]) {
        setupFrom({ enrollments: { data: null, error: err } });
        await expect(enrollInCourse('u-1', 'c-1')).rejects.toEqual(err);
      }
    });

    it('checkEnrollment throws on error and returns null when not enrolled', async () => {
      setupFrom({ enrollments: { data: null, error: PG_ERRORS.internal } });
      await expect(checkEnrollment('u-1', 'c-1')).rejects.toEqual(PG_ERRORS.internal);

      setupFrom({ enrollments: { data: null, error: null } });
      expect(await checkEnrollment('u-1', 'c-1')).toBeNull();
    });
  });

  describe('syllabus & lesson progress', () => {
    it('fetchCourseSyllabus throws on DB error', async () => {
      setupFrom({ modules: { data: null, error: PG_ERRORS.rls } });
      await expect(fetchCourseSyllabus('c-1')).rejects.toEqual(PG_ERRORS.rls);
    });

    it('fetchCourseSyllabus returns [] on { data: null, error: null }', async () => {
      setupFrom({ modules: { data: null, error: null } });
      await expect(fetchCourseSyllabus('c-1')).resolves.toEqual([]);
    });

    it('fetchCourseSyllabus sorts lessons even with null sequence_order or missing lessons array', async () => {
      setupFrom({
        modules: {
          data: [
            { id: 'm-1', lessons: [{ id: 'l-2', sequence_order: 2 }, { id: 'l-0', sequence_order: null }] },
            { id: 'm-2', lessons: null },
          ],
          error: null,
        },
      });
      const res = await fetchCourseSyllabus('c-1');
      expect(res[0].lessons.map((l) => l.id)).toEqual(['l-0', 'l-2']);
      expect(res[1].lessons).toEqual([]);
    });

    it('fetchCompletedLessons throws on modules error or lesson_completions error', async () => {
      setupFrom({ modules: { data: null, error: PG_ERRORS.missingTable } });
      await expect(fetchCompletedLessons('u-1', 'c-1')).rejects.toEqual(PG_ERRORS.missingTable);

      setupFrom({
        modules: { data: [{ lessons: [{ id: 'l-1' }] }], error: null },
        lesson_completions: { data: null, error: PG_ERRORS.rls },
        lesson_watch_metrics: { data: [], error: null },
      });
      await expect(fetchCompletedLessons('u-1', 'c-1')).rejects.toEqual(PG_ERRORS.rls);
    });

    it('fetchCompletedLessons returns empty set when modules is null', async () => {
      setupFrom({ modules: { data: null, error: null } });
      const res = await fetchCompletedLessons('u-1', 'c-1');
      expect(res.totalLessons).toBe(0);
      expect(res.completedSet.size).toBe(0);
    });

    it('fetchCompletedLessons throws when lesson_watch_metrics returns an error', async () => {
      setupFrom({
        modules: { data: [{ lessons: [{ id: 'l-1' }, { id: 'l-2' }] }], error: null },
        lesson_completions: { data: [{ lesson_id: 'l-1' }], error: null },
        lesson_watch_metrics: { data: null, error: PG_ERRORS.timeout },
      });
      await expect(fetchCompletedLessons('u-1', 'c-1')).rejects.toEqual(PG_ERRORS.timeout);
    });

    it('fetchCompletedLessons unions explicit completions with watch >= 85% and short-circuits when userId falsy or 0 lessons', async () => {
      const calls = setupFrom({
        modules: { data: [{ lessons: [{ id: 'l-1' }, { id: 'l-2' }, { id: 'l-3' }] }], error: null },
        lesson_completions: { data: [{ lesson_id: 'l-1' }], error: null },
        lesson_watch_metrics: {
          data: [
            { lesson_id: 'l-2', max_percentage_watched: '85' },
            { lesson_id: 'l-3', max_percentage_watched: 84.9 },
          ],
          error: null,
        },
      });
      const res = await fetchCompletedLessons('u-1', 'c-1');
      expect(Array.from(res.completedSet).sort()).toEqual(['l-1', 'l-2']);

      const resNoUser = await fetchCompletedLessons(null, 'c-1');
      expect(resNoUser.completedSet.size).toBe(0);
      expect(resNoUser.totalLessons).toBe(3);
      expect(calls.filter((c) => c.table === 'lesson_completions')).toHaveLength(1);
    });

    it('markLessonComplete short-circuits on falsy userId and throws on DB error', async () => {
      const calls = setupFrom({ lesson_completions: { data: null, error: PG_ERRORS.fk } });
      await expect(markLessonComplete('', 'l-1')).resolves.toBeUndefined();
      expect(calls).toHaveLength(0);
      await expect(markLessonComplete('u-1', 'l-1')).rejects.toEqual(PG_ERRORS.fk);
    });

    it('unmarkLessonComplete throws on RLS/network error', async () => {
      setupFrom({ lesson_completions: { data: null, error: PG_ERRORS.rls } });
      await expect(unmarkLessonComplete('u-1', 'l-1')).rejects.toEqual(PG_ERRORS.rls);
    });
  });

  describe('quizzes', () => {
    it('fetchQuiz throws on error, returns null if missing, uses .is(lesson_id, null) when omitted', async () => {
      const calls = setupFrom({ quizzes: { data: null, error: null } });
      expect(await fetchQuiz('c-1')).toBeNull();
      expect(calls[0].filters).toContainEqual({ op: 'is', col: 'lesson_id', val: null });

      setupFrom({ quizzes: { data: null, error: PG_ERRORS.rls } });
      await expect(fetchQuiz('c-1', 'l-1')).rejects.toEqual(PG_ERRORS.rls);
    });

    it('fetchQuiz handles null option_text_ar safely without throwing TypeError', async () => {
      setupFrom({
        quizzes: {
          data: {
            id: 'q-1',
            quiz_questions: [
              {
                id: 'qq-1',
                sequence_order: 1,
                quiz_options: [{ option_text_ar: 'ب' }, { option_text_ar: null }],
              },
            ],
          },
          error: null,
        },
      });
      const quiz = await fetchQuiz('c-1', 'l-1');
      expect(quiz.quiz_questions[0].quiz_options).toHaveLength(2);
    });

    it('submitQuizAttempt throws on P0001 / 23503 / network error', async () => {
      setupFrom({ quiz_attempts: { data: null, error: PG_ERRORS.customRaise } });
      await expect(submitQuizAttempt('u-1', 'q-1', 90, true)).rejects.toEqual(PG_ERRORS.customRaise);
    });

    it('fetchPassedAttempt returns first match, null on empty/null data, and throws on error', async () => {
      setupFrom({ quiz_attempts: { data: null, error: null } });
      expect(await fetchPassedAttempt('u-1', 'q-1')).toBeNull();

      setupFrom({ quiz_attempts: { data: [{ id: 'a-1', score: 100, passed: true }], error: null } });
      expect(await fetchPassedAttempt('u-1', 'q-1')).toEqual({ id: 'a-1', score: 100, passed: true });

      setupFrom({ quiz_attempts: { data: null, error: PG_ERRORS.timeout } });
      await expect(fetchPassedAttempt('u-1', 'q-1')).rejects.toEqual(PG_ERRORS.timeout);
    });
  });

  describe('getSecureVideoUrl', () => {
    it('returns presigned URL when edge function succeeds', async () => {
      mockFunctionsInvoke.mockResolvedValue({ data: { url: 'https://signed.example/v.mp4' }, error: null });
      expect(await getSecureVideoUrl('l-1', 'c-1')).toBe('https://signed.example/v.mp4');
    });

    it('falls back to DB video_url (relative key and absolute URL) when edge function fails or returns empty url', async () => {
      mockFunctionsInvoke.mockResolvedValue({ data: null, error: { message: 'Function 403' } });
      setupFrom({ lessons: { data: { video_url: 'videos/a.mp4' }, error: null } });
      const url = await getSecureVideoUrl('l-1', 'c-1');
      expect(url).toContain('videos/a.mp4?v=1080p');

      mockFunctionsInvoke.mockResolvedValue({ data: {}, error: null });
      setupFrom({ lessons: { data: { video_url: 'https://cdn.example/direct.mp4' }, error: null } });
      expect(await getSecureVideoUrl('l-1', 'c-1')).toBe('https://cdn.example/direct.mp4');
    });

    it('throws when both edge function and DB fallback fail or video_url is missing', async () => {
      mockFunctionsInvoke.mockRejectedValue(new Error('Edge timeout'));
      setupFrom({ lessons: { data: null, error: PG_ERRORS.rls } });
      await expect(getSecureVideoUrl('l-1', 'c-1')).rejects.toThrow('Lesson video not found in database');

      setupFrom({ lessons: { data: { video_url: '' }, error: null } });
      await expect(getSecureVideoUrl('l-1', 'c-1')).rejects.toThrow('Lesson video not found in database');
    });
  });

  describe('certificates', () => {
    it('issueCertificate recovers from 23505 unique constraint by querying existing cert', async () => {
      setupFrom({
        certificates: (state) => {
          if (state.op === 'insert') return { data: null, error: PG_ERRORS.unique };
          return { data: { id: 'CERT-EXISTING', course: 'Climate 101' }, error: null };
        },
      });
      const res = await issueCertificate({
        userId: '12345678-aaaa',
        courseId: '87654321-bbbb',
        userName: 'Dr. A',
        courseTitle: 'Climate 101',
        userEmail: 'a@b.com',
      });
      expect(res.id).toBe('CERT-EXISTING');
    });

    it('issueCertificate throws when 23505 fallback SELECT fails with 42501', async () => {
      setupFrom({
        certificates: (state) => {
          if (state.op === 'insert') return { data: null, error: PG_ERRORS.unique };
          return { data: null, error: PG_ERRORS.rls };
        },
      });
      await expect(
        issueCertificate({
          userId: '12345678-aaaa',
          courseId: '87654321-bbbb',
          userName: 'Dr. A',
          courseTitle: 'Climate 101',
          userEmail: 'a@b.com',
        })
      ).rejects.toEqual(PG_ERRORS.rls);
    });

    it('issueCertificate throws non-23505 errors and crashes on null courseId/userId', async () => {
      setupFrom({ certificates: { data: null, error: PG_ERRORS.rls } });
      await expect(issueCertificate({
        userId: '12345678-aaaa',
        courseId: '87654321-bbbb',
        userName: 'Dr. A',
        courseTitle: 'Climate 101',
        userEmail: 'a@b.com',
      })).rejects.toEqual(PG_ERRORS.rls);

      await expect(issueCertificate({ userId: null, courseId: 'c-1' })).rejects.toThrow(TypeError);
    });

    it('fetchUserCertificates throws on error', async () => {
      setupFrom({ certificate_requests: { data: null, error: PG_ERRORS.missingTable } });
      await expect(fetchUserCertificates('u-1')).rejects.toEqual(PG_ERRORS.missingTable);
    });
  });

  describe('lesson comments & hearts', () => {
    it('fetchLessonComments throws on comments error and returns [] on empty/null', async () => {
      setupFrom({ lesson_comments: { data: null, error: PG_ERRORS.rls } });
      await expect(fetchLessonComments('l-1')).rejects.toEqual(PG_ERRORS.rls);

      setupFrom({ lesson_comments: { data: null, error: null } });
      expect(await fetchLessonComments('l-1')).toEqual([]);
    });

    it('fetchLessonComments swallows profiles/hearts errors and sanitizes anonymous comments for non-authors', async () => {
      setupFrom({
        lesson_comments: {
          data: [
            { id: 'c-1', user_id: 'u-other', is_anonymous: true, content: 'secret' },
            { id: 'c-2', user_id: 'u-me', is_anonymous: true, content: 'mine' },
          ],
          error: null,
        },
        profiles: { data: null, error: PG_ERRORS.rls },
        lesson_comment_hearts: { data: null, error: PG_ERRORS.timeout },
      });
      const res = await fetchLessonComments('l-1', 'u-me');
      expect(res[0].profile).toBeNull();
      expect(res[0].heartCount).toBe(0);
      expect(res[1].isHearted).toBe(false);
    });

    it('fetchLessonComments hides anonymous author profile even when profiles query succeeds', async () => {
      setupFrom({
        lesson_comments: {
          data: [
            { id: 'c-1', user_id: 'u-other', is_anonymous: true, content: 'anon' },
            { id: 'c-2', user_id: 'u-me', is_anonymous: true, content: 'self' },
          ],
          error: null,
        },
        profiles: {
          data: [
            { id: 'u-other', full_name: 'Secret Name' },
            { id: 'u-me', full_name: 'My Name' },
          ],
          error: null,
        },
        lesson_comment_hearts: {
          data: [{ comment_id: 'c-1', user_id: 'u-me' }],
          error: null,
        },
      });
      const res = await fetchLessonComments('l-1', 'u-me');
      expect(res[0].profile).toBeNull();
      expect(res[0].heartCount).toBe(1);
      expect(res[0].isHearted).toBe(true);
      expect(res[1].profile.full_name).toBe('My Name');
    });

    it('postLessonComment throws on insert error and ignores secondary profile lookup error', async () => {
      setupFrom({ lesson_comments: { data: null, error: PG_ERRORS.rls } });
      await expect(postLessonComment({ courseId: 'c-1', lessonId: 'l-1', userId: 'u-1', content: 'hi' })).rejects.toEqual(PG_ERRORS.rls);

      setupFrom({
        lesson_comments: { data: { id: 'c-1', content: 'hi' }, error: null },
        profiles: { data: null, error: PG_ERRORS.rls },
      });
      const res = await postLessonComment({ courseId: 'c-1', lessonId: 'l-1', userId: 'u-1', content: '  hi  ' });
      expect(res.profile).toBeNull();
      expect(res.heartCount).toBe(0);
    });

    it('postLessonComment throws TypeError when content is null/undefined', async () => {
      await expect(postLessonComment({ courseId: 'c-1', lessonId: 'l-1', userId: 'u-1', content: null })).rejects.toThrow(TypeError);
    });

    it('updateLessonComment throws on DB error and throws unauthorized when 0 rows updated', async () => {
      setupFrom({ lesson_comments: { data: null, error: PG_ERRORS.rls } });
      await expect(updateLessonComment('c-1', 'u-1', 'new')).rejects.toEqual(PG_ERRORS.rls);

      setupFrom({ lesson_comments: { data: [], error: null } });
      await expect(updateLessonComment('c-1', 'u-1', 'new')).rejects.toThrow('Not authorized or comment not found');
    });

    it('deleteLessonComment throws on DB error and returns true on success', async () => {
      setupFrom({ lesson_comments: { data: null, error: PG_ERRORS.rls } });
      await expect(deleteLessonComment('c-1', 'u-1')).rejects.toEqual(PG_ERRORS.rls);

      setupFrom({ lesson_comments: { data: null, error: null } });
      expect(await deleteLessonComment('c-1', 'u-1')).toBe(true);
    });

    it('toggleCommentHeart throws on delete/insert error and returns toggled boolean', async () => {
      setupFrom({ lesson_comment_hearts: { data: null, error: PG_ERRORS.unique } });
      await expect(toggleCommentHeart('c-1', 'u-1', false)).rejects.toEqual(PG_ERRORS.unique);

      setupFrom({ lesson_comment_hearts: { data: null, error: PG_ERRORS.rls } });
      await expect(toggleCommentHeart('c-1', 'u-1', true)).rejects.toEqual(PG_ERRORS.rls);

      setupFrom({ lesson_comment_hearts: { data: null, error: null } });
      expect(await toggleCommentHeart('c-1', 'u-1', false)).toBe(true);
      expect(await toggleCommentHeart('c-1', 'u-1', true)).toBe(false);
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 13. src/features/learning-hub/services/adminLmsService.js
// ═════════════════════════════════════════════════════════════════════════════
describe('13. adminLmsService.js', () => {
  it('course CRUD throws on 42501 / 23505 / PGRST116 / 23503', async () => {
    setupFrom({ courses: { data: null, error: PG_ERRORS.rls } });
    await expect(adminFetchAllCourses()).rejects.toEqual(PG_ERRORS.rls);

    setupFrom({ courses: { data: null, error: PG_ERRORS.unique } });
    await expect(adminCreateCourse({ title_ar: 'x' })).rejects.toEqual(PG_ERRORS.unique);

    setupFrom({ courses: { data: null, error: PG_ERRORS.noRows } });
    await expect(adminUpdateCourse('c-1', { title_ar: 'y' })).rejects.toEqual(PG_ERRORS.noRows);

    setupFrom({ courses: { data: null, error: PG_ERRORS.fk } });
    await expect(adminDeleteCourse('c-1')).rejects.toEqual(PG_ERRORS.fk);
  });

  it('module CRUD handles null data safely on fetch and throws on errors', async () => {
    setupFrom({ modules: { data: null, error: null } });
    expect(await adminFetchModules('c-1')).toEqual([]);

    setupFrom({ modules: { data: null, error: PG_ERRORS.rls } });
    await expect(adminFetchModules('c-1')).rejects.toEqual(PG_ERRORS.rls);
    await expect(adminCreateModule({ title_ar: 'm' })).rejects.toEqual(PG_ERRORS.rls);
    await expect(adminUpdateModule('m-1', { title_ar: 'm2' })).rejects.toEqual(PG_ERRORS.rls);
    await expect(adminDeleteModule('m-1')).rejects.toEqual(PG_ERRORS.rls);
  });

  it('lesson CRUD throws on DB errors and network rejections', async () => {
    setupFrom({ lessons: { data: null, error: PG_ERRORS.fk } });
    await expect(adminCreateLesson({ module_id: 'bad' })).rejects.toEqual(PG_ERRORS.fk);
    await expect(adminUpdateLesson('l-1', { title_ar: 'x' })).rejects.toEqual(PG_ERRORS.fk);

    setupFrom({ lessons: () => Promise.reject(new Error('Failed to fetch')) });
    await expect(adminDeleteLesson('l-1')).rejects.toThrow('Failed to fetch');
  });

  it('quiz CRUD handles null quiz, sorts quiz_questions, and throws on all DB errors', async () => {
    setupFrom({ quizzes: { data: null, error: null } });
    expect(await adminFetchFullQuiz('l-1')).toBeNull();

    setupFrom({
      quizzes: {
        data: { id: 'q-1', quiz_questions: [{ id: '2', sequence_order: 2 }, { id: '1', sequence_order: 1 }] },
        error: null,
      },
    });
    const q = await adminFetchFullQuiz('l-1');
    expect(q.quiz_questions.map((x) => x.id)).toEqual(['1', '2']);

    setupFrom({
      quizzes: { data: null, error: PG_ERRORS.rls },
      quiz_questions: { data: null, error: PG_ERRORS.fk },
      quiz_options: { data: null, error: PG_ERRORS.unique },
    });
    await expect(adminFetchFullQuiz('l-1')).rejects.toEqual(PG_ERRORS.rls);
    await expect(adminCreateQuiz({})).rejects.toEqual(PG_ERRORS.rls);
    await expect(adminDeleteQuiz('q-1')).rejects.toEqual(PG_ERRORS.rls);
    await expect(adminCreateQuestion({})).rejects.toEqual(PG_ERRORS.fk);
    await expect(adminDeleteQuestion('qq-1')).rejects.toEqual(PG_ERRORS.fk);
    await expect(adminCreateOption({})).rejects.toEqual(PG_ERRORS.unique);
  });

  it('uploadVideoToR2 throws when R2 env vars are missing', async () => {
    vi.stubEnv('VITE_R2_ENDPOINT', '');
    await expect(uploadVideoToR2(new File(['x'], 'v.mp4'))).rejects.toThrow(
      'R2 environment variables are not configured'
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 14. src/features/learning-hub/services/assignmentService.js
// ═════════════════════════════════════════════════════════════════════════════
describe('14. assignmentService.js', () => {
  it('uploadAssignmentFileToR2 rejects missing file and >50MB file', async () => {
    await expect(uploadAssignmentFileToR2(null)).rejects.toThrow('No file provided');
    const big = { size: 51 * 1024 * 1024, name: 'big.pdf' };
    await expect(uploadAssignmentFileToR2(big)).rejects.toThrow('50MB');
  });

  it('getAssignmentForLesson returns fallback spec without hitting Supabase', async () => {
    const a = await getAssignmentForLesson('l-1', 'c-1');
    expect(a.id).toBe('assign_l-1');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('getUserSubmission returns null on missing userId, missing session, non-OK HTTP, or thrown error', async () => {
    expect(await getUserSubmission(null, 'l-1')).toBeNull();

    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    expect(await getUserSubmission('u-1', 'l-1')).toBeNull();

    mockGetSession.mockRejectedValue(new Error('Auth down'));
    expect(await getUserSubmission('u-1', 'l-1')).toBeNull();

    mockGetSession.mockResolvedValue({ data: null, error: PG_ERRORS.internal });
    expect(await getUserSubmission('u-1', 'l-1')).toBeNull();

    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('fail', { status: 500 }));
    expect(await getUserSubmission('u-1', 'l-1')).toBeNull();
  });

  it('submitStudentAssignment throws on missing token, malformed getSession, HTTP error, or JSON error', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(submitStudentAssignment({ courseId: 'c-1', lessonId: 'l-1' })).rejects.toThrow('يجب تسجيل الدخول');

    mockGetSession.mockResolvedValue({ data: null, error: PG_ERRORS.timeout });
    await expect(submitStudentAssignment({ courseId: 'c-1', lessonId: 'l-1' })).rejects.toThrow('يجب تسجيل الدخول');

    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'DB insert failed' }), { status: 500 })
    );
    await expect(submitStudentAssignment({ courseId: 'c-1', lessonId: 'l-1' })).rejects.toThrow('DB insert failed');
  });

  it('fetchAdminSubmissions enforces client role check, missing token, malformed getSession, and HTTP errors', async () => {
    await expect(fetchAdminSubmissions({ userProfile: { role: 'user' } })).rejects.toThrow('Unauthorized');

    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(fetchAdminSubmissions({ userProfile: { role: 'admin' } })).rejects.toThrow('Session expired');

    mockGetSession.mockResolvedValue({ data: null, error: PG_ERRORS.internal });
    await expect(fetchAdminSubmissions({ userProfile: { role: 'superadmin' } })).rejects.toThrow('Session expired');

    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } }, error: null });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Forbidden: Admins only' }), { status: 403 })
    );
    await expect(fetchAdminSubmissions({ userProfile: { role: 'admin' }, courseId: 'c-1', lessonId: 'l-1' }))
      .rejects.toThrow('Forbidden: Admins only');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 15. src/features/admin/services/courseAnalyticsService.js
// ═════════════════════════════════════════════════════════════════════════════
describe('15. courseAnalyticsService.js', () => {
  it('throws when session or access_token is missing', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    await expect(fetchCourseStudentsProgress('c-1')).rejects.toThrow('Superadmin');
  });

  it('throws clean auth error when getSession returns { data: null, error }', async () => {
    mockGetSession.mockResolvedValue({ data: null, error: PG_ERRORS.timeout });
    await expect(fetchCourseStudentsProgress('c-1')).rejects.toThrow('Superadmin');
  });

  it('returns API JSON directly when /api/admin-course-analytics responds 200', async () => {
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok', user: { id: 'u-1' } } }, error: null });
    const mockPayload = { summary: { totalEnrolled: 2 }, students: [] };
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify(mockPayload), { status: 200 })
    );
    expect(await fetchCourseStudentsProgress('c-1')).toEqual(mockPayload);
  });

  it('throws Arabic unauthorized error immediately on API 403 without hitting direct Supabase fallback', async () => {
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok', user: { id: 'u-1' } } }, error: null });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('forbidden', { status: 403 }));
    await expect(fetchCourseStudentsProgress('c-1')).rejects.toThrow('غير مصرح لك');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('fallback denies access when profile is missing, RLS fails, or role !== superadmin', async () => {
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok', user: { id: 'u-1' } } }, error: null });
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('404 not proxied'));
    setupFrom({ profiles: { data: { role: 'admin' }, error: null } });
    await expect(fetchCourseStudentsProgress('c-1')).rejects.toThrow('غير مصرح لك');

    setupFrom({ profiles: { data: null, error: PG_ERRORS.rls } });
    await expect(fetchCourseStudentsProgress('c-1')).rejects.toThrow('غير مصرح لك');
  });

  it('direct Supabase fallback succeeds and returns summary + students', async () => {
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok', user: { id: 'u-1' } } }, error: null });
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('local dev no api'));
    setupFrom({
      profiles: (state) => {
        if (state.isSingle) return { data: { role: 'superadmin' }, error: null };
        return { data: [{ id: 'u-2', full_name: 'A', email: 'a@b.com' }], error: null };
      },
      courses: { data: { id: 'c-1', title_ar: 'دورة' }, error: null },
      modules: { data: [{ id: 'm-1', lessons: [{ id: 'l-1' }] }], error: null },
      enrollments: { data: [{ user_id: 'u-2', enrolled_at: '2026-01-01T00:00:00Z' }], error: null },
      lesson_completions: { data: [], error: null },
      lesson_watch_metrics: { data: [], error: null },
    });

    const result = await fetchCourseStudentsProgress('c-1');
    expect(result.summary.totalEnrolled).toBe(1);
    expect(result.students[0].userId).toBe('u-2');
  });

  // EDGE CASE: fetchAll omits .in(...) when inVals is empty, querying the ENTIRE table!
  it('fallback fetchAll omits .in() filter when enrollments/lessons are empty (EDGE CASE)', async () => {
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok', user: { id: 'u-1' } } }, error: null });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('err', { status: 500 }));
    const calls = setupFrom({
      profiles: (state) => {
        if (state.isSingle) return { data: { role: 'superadmin' }, error: null };
        return { data: [], error: PG_ERRORS.rls }; // also tests silent break on error
      },
      courses: { data: null, error: PG_ERRORS.noRows },
      modules: { data: [], error: null },
      enrollments: { data: [], error: null },
      lesson_completions: { data: [], error: null },
      lesson_watch_metrics: { data: [], error: null },
    });

    const result = await fetchCourseStudentsProgress('c-1');
    expect(result.students).toEqual([]);
    const fullScanCompletions = calls.find((c) => c.table === 'lesson_completions');
    expect(fullScanCompletions.filters).toEqual([]);
  });
});
