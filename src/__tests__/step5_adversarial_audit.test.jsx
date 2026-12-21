import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';

// ─── Shared mutable mocks ────────────────────────────────────────────────────

const mockSupabaseFrom = vi.fn();
const mockGetSession = vi.fn();

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: (...args) => mockSupabaseFrom(...args),
    auth: {
      getSession: (...args) => mockGetSession(...args),
    },
    rpc: vi.fn(),
    functions: { invoke: vi.fn() },
  },
}));

vi.mock('../utils/s3Client', () => ({
  uploadFileToR2: vi.fn().mockResolvedValue('https://r2.test/cover.webp'),
}));

// Dynamic auth state for UI tests
let mockAuthState = {
  user: { id: 'u-1', email: 'student@climamedix.org' },
  userProfile: { full_name: 'Student One', role: 'student' },
  authLoading: false,
  hasPermission: (k) => k === 'view:all_courses' || k === 'view:public_content',
};

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}));

// Helpers for fluent Supabase query builder mocks
function makeQueryChain(result) {
  const chain = {
    select: vi.fn().mockReturnThis(),
    insert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    upsert: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    single: vi.fn().mockResolvedValue(result),
    maybeSingle: vi.fn().mockResolvedValue(result),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

// Import services (using real implementations backed by mocked supabaseClient)
const academyCatalogService = await import('../features/learning-hub/services/academyCatalogService.js');
const lmsService = await import('../features/learning-hub/services/lmsService.js');
const adminLmsService = await import('../features/learning-hub/services/adminLmsService.js');

// ─── 1. academyCatalogService ────────────────────────────────────────────────

describe('Step 5 Audit — academyCatalogService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('fetchActiveDisciplines', () => {
    it('returns active disciplines ordered by sort_order', async () => {
      const rows = [
        { id: 'd-1', slug: 'medicine', name_ar: 'الطب', name_en: 'Medicine', sort_order: 1 },
        { id: 'd-2', slug: 'nursing', name_ar: 'التمريض', name_en: 'Nursing', sort_order: 2 },
      ];
      const chain = makeQueryChain({ data: rows, error: null });
      mockSupabaseFrom.mockReturnValue(chain);

      const res = await academyCatalogService.fetchActiveDisciplines();
      expect(mockSupabaseFrom).toHaveBeenCalledWith('disciplines');
      expect(chain.eq).toHaveBeenCalledWith('is_active', true);
      expect(chain.order).toHaveBeenCalledWith('sort_order', { ascending: true });
      expect(res).toEqual(rows);
    });

    it('returns [] when data is null and error is null', async () => {
      mockSupabaseFrom.mockReturnValue(makeQueryChain({ data: null, error: null }));
      const res = await academyCatalogService.fetchActiveDisciplines();
      expect(res).toEqual([]);
    });

    it('throws when Supabase returns a DB error', async () => {
      const dbErr = new Error('disciplines table unavailable');
      mockSupabaseFrom.mockReturnValue(makeQueryChain({ data: null, error: dbErr }));
      await expect(academyCatalogService.fetchActiveDisciplines()).rejects.toThrow('disciplines table unavailable');
    });
  });

  describe('fetchCourseDisciplinesMap', () => {
    it('groups rows by course_id into discipline_id arrays', async () => {
      const rows = [
        { course_id: 'c-1', discipline_id: 'd-1' },
        { course_id: 'c-1', discipline_id: 'd-2' },
        { course_id: 'c-2', discipline_id: 'd-1' },
      ];
      mockSupabaseFrom.mockReturnValue(makeQueryChain({ data: rows, error: null }));

      const map = await academyCatalogService.fetchCourseDisciplinesMap();
      expect(map).toEqual({
        'c-1': ['d-1', 'd-2'],
        'c-2': ['d-1'],
      });
    });

    it('returns {} when data is null', async () => {
      mockSupabaseFrom.mockReturnValue(makeQueryChain({ data: null, error: null }));
      expect(await academyCatalogService.fetchCourseDisciplinesMap()).toEqual({});
    });

    it('throws on DB error', async () => {
      mockSupabaseFrom.mockReturnValue(makeQueryChain({ data: null, error: new Error('RLS denied') }));
      await expect(academyCatalogService.fetchCourseDisciplinesMap()).rejects.toThrow('RLS denied');
    });

    it('[BUG DOCUMENTED] does not deduplicate duplicate (course_id, discipline_id) rows', async () => {
      const rows = [
        { course_id: 'c-1', discipline_id: 'd-1' },
        { course_id: 'c-1', discipline_id: 'd-1' },
      ];
      mockSupabaseFrom.mockReturnValue(makeQueryChain({ data: rows, error: null }));

      const map = await academyCatalogService.fetchCourseDisciplinesMap();
      // Current buggy behavior pushes duplicates instead of deduplicating
      expect(map['c-1']).toEqual(['d-1', 'd-1']);
    });
  });
});

// ─── 2. lmsService.enrollInCourseViaApi ──────────────────────────────────────

describe('Step 5 Audit — lmsService.enrollInCourseViaApi', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('throws 401 unauthorized when session or access_token is missing', async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: null } });
    await expect(lmsService.enrollInCourseViaApi('c-1')).rejects.toMatchObject({
      message: 'Authentication required',
      code: 'unauthorized',
      status: 401,
    });
    expect(global.fetch).not.toHaveBeenCalled();

    mockGetSession.mockResolvedValueOnce({ data: { session: {} } });
    await expect(lmsService.enrollInCourseViaApi('c-1')).rejects.toMatchObject({
      code: 'unauthorized',
      status: 401,
    });
  });

  it('sends bearer token and returns payload on 200 happy path', async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: { access_token: 'tok-123' } } });
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: vi.fn().mockResolvedValue({ enrollment: { id: 'enr-1', course_id: 'c-1' } }),
    });

    const result = await lmsService.enrollInCourseViaApi('c-1');
    expect(global.fetch).toHaveBeenCalledWith('/api/academy-enroll', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-123',
      },
      body: JSON.stringify({ course_id: 'c-1' }),
    });
    expect(result).toEqual({ enrollment: { id: 'enr-1', course_id: 'c-1' } });
  });

  it.each([
    [401, { error: 'unauthorized' }, 'unauthorized', []],
    [403, { error: 'fellowship_only' }, 'fellowship_only', []],
    [409, { error: 'prerequisites_not_met', missing_prerequisites: ['c-pre-1'] }, 'prerequisites_not_met', ['c-pre-1']],
    [402, { error: 'payment_required', price_cents: 4900, currency: 'USD' }, 'payment_required', []],
  ])('maps HTTP %i JSON error payload accurately', async (status, body, expectedCode, expectedMissing) => {
    mockGetSession.mockResolvedValueOnce({ data: { session: { access_token: 'tok-123' } } });
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status,
      json: vi.fn().mockResolvedValue(body),
    });

    let caught;
    try {
      await lmsService.enrollInCourseViaApi('c-1');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeDefined();
    expect(caught.status).toBe(status);
    expect(caught.code).toBe(expectedCode);
    expect(caught.missing_prerequisites).toEqual(expectedMissing);
    if (body.price_cents !== undefined) {
      expect(caught.price_cents).toBe(body.price_cents);
      expect(caught.currency).toBe(body.currency);
    }
  });

  it('handles non-JSON error body gracefully with fallback enrollment_blocked code', async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: { access_token: 'tok-123' } } });
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: vi.fn().mockRejectedValue(new SyntaxError('Unexpected token < in JSON')),
    });

    await expect(lmsService.enrollInCourseViaApi('c-1')).rejects.toMatchObject({
      message: 'Enrollment failed (502)',
      code: 'enrollment_blocked',
      status: 502,
      missing_prerequisites: [],
    });
  });
});

// ─── 3. adminLmsService discipline tagging ───────────────────────────────────

describe('Step 5 Audit — adminLmsService discipline tagging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('adminFetchCourseDisciplines returns flat array of discipline IDs', async () => {
    mockSupabaseFrom.mockReturnValue(
      makeQueryChain({ data: [{ discipline_id: 'd-1' }, { discipline_id: 'd-2' }], error: null })
    );
    expect(await adminLmsService.adminFetchCourseDisciplines('c-1')).toEqual(['d-1', 'd-2']);
  });

  it('adminFetchCourseDisciplines throws on DB error and handles null data', async () => {
    mockSupabaseFrom.mockReturnValueOnce(makeQueryChain({ data: null, error: null }));
    expect(await adminLmsService.adminFetchCourseDisciplines('c-1')).toEqual([]);

    mockSupabaseFrom.mockReturnValueOnce(makeQueryChain({ data: null, error: new Error('fetch failed') }));
    await expect(adminLmsService.adminFetchCourseDisciplines('c-1')).rejects.toThrow('fetch failed');
  });

  it('adminSetCourseDisciplines deduplicates IDs and drops falsy values before inserting', async () => {
    const deleteChain = makeQueryChain({ error: null });
    const insertChain = makeQueryChain({
      data: [
        { course_id: 'c-1', discipline_id: 'd-1' },
        { course_id: 'c-1', discipline_id: 'd-2' },
      ],
      error: null,
    });
    mockSupabaseFrom.mockReturnValueOnce(deleteChain).mockReturnValueOnce(insertChain);

    const res = await adminLmsService.adminSetCourseDisciplines('c-1', ['d-1', 'd-1', '', null, undefined, 'd-2']);
    expect(deleteChain.delete).toHaveBeenCalled();
    expect(deleteChain.eq).toHaveBeenCalledWith('course_id', 'c-1');
    expect(insertChain.insert).toHaveBeenCalledWith([
      { course_id: 'c-1', discipline_id: 'd-1' },
      { course_id: 'c-1', discipline_id: 'd-2' },
    ]);
    expect(res).toHaveLength(2);
  });

  it('adminSetCourseDisciplines clears existing tags and skips insert when given empty array', async () => {
    const deleteChain = makeQueryChain({ error: null });
    mockSupabaseFrom.mockReturnValueOnce(deleteChain);

    const res = await adminLmsService.adminSetCourseDisciplines('c-1', []);
    expect(deleteChain.delete).toHaveBeenCalled();
    expect(mockSupabaseFrom).toHaveBeenCalledTimes(1);
    expect(res).toEqual([]);
  });

  it('adminSetCourseDisciplines throws on delete error without inserting', async () => {
    const deleteChain = makeQueryChain({ error: new Error('delete denied') });
    mockSupabaseFrom.mockReturnValueOnce(deleteChain);

    await expect(adminLmsService.adminSetCourseDisciplines('c-1', ['d-1'])).rejects.toThrow('delete denied');
    expect(mockSupabaseFrom).toHaveBeenCalledTimes(1);
  });

  it('[BUG DOCUMENTED] adminSetCourseDisciplines deletes existing rows before insert fails (non-atomic data loss)', async () => {
    const deleteChain = makeQueryChain({ error: null });
    const insertChain = makeQueryChain({ data: null, error: new Error('insert failed') });
    mockSupabaseFrom.mockReturnValueOnce(deleteChain).mockReturnValueOnce(insertChain);

    await expect(adminLmsService.adminSetCourseDisciplines('c-1', ['d-1'])).rejects.toThrow('insert failed');
    // Delete already ran and succeeded with no rollback/restore
    expect(deleteChain.delete).toHaveBeenCalledTimes(1);
    expect(insertChain.insert).toHaveBeenCalledTimes(1);
  });
});

// ─── 4. LearningHubPage UI & filtering audit ─────────────────────────────────

describe('Step 5 Audit — LearningHubPage', () => {
  const COURSES = [
    {
      id: 'c-free',
      title_ar: 'أساسيات المناخ',
      title_en: 'Climate Basics',
      description_ar: 'مقدمة في المناخ والصحة',
      description_en: 'Intro to climate and health',
      category: 'Climate',
      level: 'beginner',
      language: 'ar',
      price_cents: 0,
      is_fellowship_only: false,
      is_published: true,
      full_access_permission_key: 'view:all_courses',
      teaser_permission_key: 'view:public_content',
    },
    {
      id: 'c-fel',
      title_ar: 'بحث متقدم للزمالة',
      title_en: 'Advanced Fellowship Research',
      description_ar: 'مسار بحثي',
      description_en: 'Research track',
      category: 'Research',
      level: 'advanced',
      language: 'en',
      price_cents: 0,
      is_fellowship_only: true,
      is_published: true,
      full_access_permission_key: 'view:all_courses',
      teaser_permission_key: 'view:public_content',
    },
    {
      id: 'c-paid',
      title_ar: 'دورة تخصصية مدفوعة',
      title_en: 'Paid Specialist Course',
      description_ar: 'تدريب مدفوع',
      description_en: 'Paid training',
      category: 'Clinical',
      level: 'intermediate',
      language: 'bilingual',
      price_cents: 4900,
      currency: 'USD',
      is_fellowship_only: false,
      is_published: true,
      full_access_permission_key: 'view:all_courses',
      teaser_permission_key: 'view:public_content',
    },
    {
      id: 'c-draft',
      title_ar: 'مسودة غير منشورة',
      title_en: 'Unpublished Draft Course',
      category: 'Internal',
      level: 'beginner',
      language: 'en',
      price_cents: 0,
      is_fellowship_only: false,
      is_published: false,
      full_access_permission_key: 'view:all_courses',
      teaser_permission_key: 'view:public_content',
    },
  ];

  const DISCIPLINES = [
    { id: 'd-med', slug: 'medicine', name_ar: 'الطب', name_en: 'Medicine' },
    { id: 'd-nurs', slug: 'nursing', name_ar: 'التمريض', name_en: 'Nursing' },
  ];

  let LearningHubPage;

  beforeEach(async () => {
    vi.clearAllMocks();
    window.alert = vi.fn();
    mockAuthState = {
      user: { id: 'u-1', email: 'student@climamedix.org' },
      userProfile: { full_name: 'Student One', role: 'student' },
      authLoading: false,
      hasPermission: (k) => k === 'view:all_courses' || k === 'view:public_content',
    };

    // Route supabase.from calls by table name
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'courses') return makeQueryChain({ data: COURSES, error: null });
      if (table === 'enrollments') return makeQueryChain({ data: [], error: null });
      if (table === 'certificate_requests') return makeQueryChain({ data: [], error: null });
      if (table === 'disciplines') return makeQueryChain({ data: DISCIPLINES, error: null });
      if (table === 'course_disciplines') {
        return makeQueryChain({
          data: [
            { course_id: 'c-free', discipline_id: 'd-med' },
            { course_id: 'c-fel', discipline_id: 'd-nurs' },
            { course_id: 'c-paid', discipline_id: 'd-med' },
            { course_id: 'c-paid', discipline_id: 'd-nurs' },
          ],
          error: null,
        });
      }
      return makeQueryChain({ data: null, error: null });
    });

    ({ LearningHubPage } = await import('../features/learning-hub/components/student/LearningHubPage.jsx'));
  });

  it('renders 3-pillar separation notice in both AR and EN', async () => {
    const { unmount } = render(<LearningHubPage lang="ar" onNavigate={vi.fn()} />);
    expect(
      screen.getByText(/التسجيل في مساقات الأكاديمية أو إتمامها مستقل إدارياً عن القبول في برامج الزمالة أو عضوية المجتمع/)
    ).toBeInTheDocument();
    await screen.findByText('أساسيات المناخ');
    unmount();

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    expect(
      screen.getByText(/Enrolling in or completing Academy courses is independent from Fellowship acceptance and Community membership/i)
    ).toBeInTheDocument();
    await screen.findByText('Climate Basics');
  });

  it('hides unpublished courses from non-managers and shows them to manage:any_course managers', async () => {
    const { unmount } = render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await screen.findByText('Climate Basics');
    expect(screen.queryByText('Unpublished Draft Course')).not.toBeInTheDocument();
    unmount();

    mockAuthState = {
      ...mockAuthState,
      hasPermission: (k) => k === 'view:all_courses' || k === 'manage:any_course',
    };
    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    expect(await screen.findByText('Unpublished Draft Course')).toBeInTheDocument();
  });

  it('renders metadata badges (level, language, Free/Paid/Fellowship Only) on multi-card grid', async () => {
    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await screen.findByText('Climate Basics');

    expect(screen.getAllByText('Beginner').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Intermediate').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Advanced').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Arabic').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('English').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Bilingual').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Free').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('49 USD').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Fellowship Only').length).toBeGreaterThanOrEqual(1);
  });

  it('supports combined search + discipline + level + language + access filters and empty-filter state', async () => {
    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await screen.findByText('Climate Basics');

    // Search + discipline combo
    fireEvent.input(screen.getByLabelText('Search courses'), { target: { value: 'specialist' } });
    fireEvent.change(screen.getByLabelText('Filter by discipline'), { target: { value: 'd-med' } });
    expect(screen.getByText('Paid Specialist Course')).toBeInTheDocument();
    expect(screen.queryByText('Climate Basics')).not.toBeInTheDocument();

    // Add incompatible access filter -> empty-filter state
    fireEvent.change(screen.getByLabelText('Filter by access'), { target: { value: 'free' } });
    expect(screen.getByText('No courses match your filters.')).toBeInTheDocument();

    // Reset search & access, test level + language combo
    fireEvent.input(screen.getByLabelText('Search courses'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Filter by access'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Filter by discipline'), { target: { value: 'all' } });
    fireEvent.change(screen.getByLabelText('Filter by level'), { target: { value: 'advanced' } });
    fireEvent.change(screen.getByLabelText('Filter by language'), { target: { value: 'en' } });
    expect(screen.getByText('Advanced Fellowship Research')).toBeInTheDocument();
    expect(screen.queryByText('Paid Specialist Course')).not.toBeInTheDocument();
  });

  it('maps fellowship_only, prerequisites_not_met, payment_required, and course_unpublished errors to alerts', async () => {
    const enrollCases = [
      [{ message: 'Enrollment blocked: fellowship_only' }, 'This course is reserved for Fellowship cohort participants.'],
      [{ message: 'Enrollment blocked: prerequisites_not_met' }, 'Please complete the required prerequisite courses before enrolling.'],
      [{ message: 'Enrollment blocked: payment_required' }, 'This is a paid course and requires payment or scholarship approval before enrolling.'],
      [{ message: 'Enrollment blocked: course_unpublished' }, 'This course is currently unpublished.'],
    ];

    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await screen.findByText('Climate Basics');

    for (const [errObj, expectedAlert] of enrollCases) {
      mockSupabaseFrom.mockImplementation((table) => {
        if (table === 'enrollments') {
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
            insert: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: errObj }),
          };
        }
        return makeQueryChain({ data: [], error: null });
      });

      fireEvent.click(screen.getAllByRole('button', { name: 'Enroll Now' })[0]);
      await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expectedAlert));
    }
  });

  it('[BUG DOCUMENTED] err.code="P0001" masks err.message guard errors in handleEnroll alert mapping', async () => {
    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await screen.findByText('Climate Basics');

    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'enrollments') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          insert: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: null,
            error: { code: 'P0001', message: 'Enrollment blocked: fellowship_only' },
          }),
        };
      }
      return makeQueryChain({ data: [], error: null });
    });

    fireEvent.click(screen.getAllByRole('button', { name: 'Enroll Now' })[0]);
    // Because handleEnroll checks `err?.code || err?.message`, P0001 wins and hides fellowship_only!
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith('Error during enrollment'));
  });
});

// ─── 5. CourseDetailModal completion_rules.require_final_assessment audit ────

describe('Step 5 Audit — CourseDetailModal completion_rules.require_final_assessment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.alert = vi.fn();
    mockAuthState = {
      user: { id: 'u-1', email: 'student@climamedix.org' },
      userProfile: { full_name: 'Student One', role: 'student' },
      authLoading: false,
      hasPermission: () => true,
    };
  });

  it('[BUG DOCUMENTED] require_final_assessment passes silently when course has NO lessons flagged is_quiz', async () => {
    const course = {
      id: 'c-no-quiz-flag',
      title_ar: 'مساق بدون علم اختبار',
      title_en: 'Course Without Quiz Flag',
      has_certificate: true,
      completion_rules: { require_final_assessment: true },
    };
    const modules = [
      {
        id: 'm-1',
        title_ar: 'وحدة 1',
        title_en: 'Module 1',
        sequence_order: 1,
        lessons: [
          { id: 'l-1', title_ar: 'درس 1', title_en: 'Lesson 1', sequence_order: 1, is_quiz: false },
          { id: 'l-2', title_ar: 'درس 2', title_en: 'Lesson 2', sequence_order: 2, is_quiz: false },
        ],
      },
    ];

    const certUpsertSingle = vi.fn().mockResolvedValue({
      data: { id: 'cr-1', status: 'pending' },
      error: null,
    });

    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'modules') {
        return {
          select: vi.fn().mockImplementation((cols) => {
            if (cols === 'lessons(id)') {
              return {
                eq: vi.fn().mockResolvedValue({
                  data: [{ lessons: [{ id: 'l-1' }, { id: 'l-2' }] }],
                  error: null,
                }),
              };
            }
            return {
              eq: vi.fn().mockReturnThis(),
              order: vi.fn().mockResolvedValue({ data: modules, error: null }),
            };
          }),
        };
      }
      if (table === 'lesson_completions') {
        return makeQueryChain({ data: [{ lesson_id: 'l-1' }, { lesson_id: 'l-2' }], error: null });
      }
      if (table === 'lesson_watch_metrics') {
        return makeQueryChain({ data: [], error: null });
      }
      if (table === 'quizzes') {
        return makeQueryChain({ data: null, error: null });
      }
      if (table === 'enrollments') {
        return makeQueryChain({ data: { id: 'e-1', status: 'active' }, error: null });
      }
      if (table === 'certificate_requests') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          upsert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: certUpsertSingle,
            }),
          }),
        };
      }
      return makeQueryChain({ data: [], error: null });
    });

    const { CourseDetailModal } = await import('../features/learning-hub/components/student/CourseDetailModal.jsx');
    render(
      <CourseDetailModal
        lang="en"
        course={course}
        userId="u-1"
        userProfile={mockAuthState.userProfile}
        isLocked={false}
        onClose={vi.fn()}
      />
    );

    const certBtn = await screen.findByText('Official Certificate Request');
    fireEvent.click(certBtn);

    fireEvent.input(screen.getByPlaceholderText('مثال: د. محمد أحمد عبدلله'), { target: { value: 'طالب تجريبي' } });
    fireEvent.input(screen.getByPlaceholderText('Example: Dr. Mohammed Ahmed Abdullah'), { target: { value: 'Test Student' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for Audit' }));

    // Despite require_final_assessment: true, upsert proceeds because quizLessons === []
    await waitFor(() => expect(certUpsertSingle).toHaveBeenCalledTimes(1));
  });

  it('[BUG DOCUMENTED] require_final_assessment trusts completedSet (lesson_watch_metrics >= 85%) without verifying quiz_attempts', async () => {
    const course = {
      id: 'c-quiz-bypass',
      title_ar: 'مساق باختبار',
      title_en: 'Course With Quiz',
      has_certificate: true,
      completion_rules: { require_final_assessment: true, min_quiz_score: 80 },
    };
    const modules = [
      {
        id: 'm-1',
        title_ar: 'وحدة 1',
        title_en: 'Module 1',
        sequence_order: 1,
        lessons: [
          { id: 'l-1', title_ar: 'درس 1', title_en: 'Lesson 1', sequence_order: 1, is_quiz: false },
          { id: 'l-quiz', title_ar: 'اختبار نهائي', title_en: 'Final Quiz', sequence_order: 2, is_quiz: true },
        ],
      },
    ];

    const certUpsertSingle = vi.fn().mockResolvedValue({
      data: { id: 'cr-2', status: 'pending' },
      error: null,
    });

    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'modules') {
        return {
          select: vi.fn().mockImplementation((cols) => {
            if (cols === 'lessons(id)') {
              return {
                eq: vi.fn().mockResolvedValue({
                  data: [{ lessons: [{ id: 'l-1' }, { id: 'l-quiz' }] }],
                  error: null,
                }),
              };
            }
            return {
              eq: vi.fn().mockReturnThis(),
              order: vi.fn().mockResolvedValue({ data: modules, error: null }),
            };
          }),
        };
      }
      if (table === 'lesson_completions') {
        return makeQueryChain({ data: [{ lesson_id: 'l-1' }], error: null });
      }
      if (table === 'lesson_watch_metrics') {
        // l-quiz is "completed" via watch metrics alone — NO passing quiz_attempts row!
        return makeQueryChain({ data: [{ lesson_id: 'l-quiz', max_percentage_watched: 90 }], error: null });
      }
      if (table === 'quizzes') {
        return makeQueryChain({ data: null, error: null });
      }
      if (table === 'quiz_attempts') {
        return makeQueryChain({ data: [], error: null });
      }
      if (table === 'enrollments') {
        return makeQueryChain({ data: { id: 'e-1', status: 'active' }, error: null });
      }
      if (table === 'certificate_requests') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
          upsert: vi.fn().mockReturnValue({
            select: vi.fn().mockReturnValue({
              single: certUpsertSingle,
            }),
          }),
        };
      }
      return makeQueryChain({ data: [], error: null });
    });

    const { CourseDetailModal } = await import('../features/learning-hub/components/student/CourseDetailModal.jsx');
    render(
      <CourseDetailModal
        lang="en"
        course={course}
        userId="u-1"
        userProfile={mockAuthState.userProfile}
        isLocked={false}
        onClose={vi.fn()}
      />
    );

    const certBtn = await screen.findByText('Official Certificate Request');
    fireEvent.click(certBtn);

    fireEvent.input(screen.getByPlaceholderText('مثال: د. محمد أحمد عبدلله'), { target: { value: 'طالب تجريبي' } });
    fireEvent.input(screen.getByPlaceholderText('Example: Dr. Mohammed Ahmed Abdullah'), { target: { value: 'Test Student' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Submit for Audit' }));

    // Gate bypassed because completedSet has l-quiz from watch metrics, never checking quiz_attempts!
    await waitFor(() => expect(certUpsertSingle).toHaveBeenCalledTimes(1));
  });
});

// ─── 6. CourseBuilderPage audit ──────────────────────────────────────────────

describe('Step 5 Audit — CourseBuilderPage', () => {
  const EXISTING_COURSE = {
    id: 'c-existing',
    title_ar: 'مساق قائم',
    title_en: 'Existing Course',
    category: 'Climate',
    level: 'intermediate',
    language: 'bilingual',
    price_cents: 2500,
    currency: 'USD',
    is_fellowship_only: false,
    is_published: true,
    completion_rules: { require_all_lessons: true, min_quiz_score: 70, require_final_assessment: true },
    modules: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    window.alert = vi.fn();
    mockAuthState = {
      user: { id: 'admin-1', email: 'admin@climamedix.org' },
      userProfile: { full_name: 'Admin User', role: 'admin' },
      authLoading: false,
      hasPermission: () => true,
    };
  });

  it('[BUG DOCUMENTED] clicking "+ New Course" does NOT load availableDisciplines', async () => {
    const discFetchSpy = vi.fn();
    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'courses') return makeQueryChain({ data: [EXISTING_COURSE], error: null });
      if (table === 'permissions') return makeQueryChain({ data: [{ perm_key: 'view:all_courses' }], error: null });
      if (table === 'disciplines') {
        discFetchSpy();
        return makeQueryChain({
          data: [{ id: 'd-med', slug: 'medicine', name_ar: 'الطب', name_en: 'Medicine' }],
          error: null,
        });
      }
      return makeQueryChain({ data: [], error: null });
    });

    const { CourseBuilderPage } = await import('../features/learning-hub/components/admin/CourseBuilderPage.jsx');
    render(<CourseBuilderPage lang="en" onNavigate={vi.fn()} />);
    await screen.findByText('Existing Course');

    fireEvent.click(screen.getByRole('button', { name: '+ New Course' }));

    // Disciplines are never fetched when opening New Course modal
    expect(discFetchSpy).not.toHaveBeenCalled();
    expect(screen.queryByText('Medicine')).not.toBeInTheDocument();
  });

  it('[BUG DOCUMENTED] editing a course then clicking "+ New Course" leaks selectedDisciplineIds AND swallows discipline save errors', async () => {
    const insertedCoursePayloads = [];
    const courseDiscInserts = [];
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    mockSupabaseFrom.mockImplementation((table) => {
      if (table === 'courses') {
        return {
          select: vi.fn().mockReturnThis(),
          order: vi.fn().mockResolvedValue({ data: [EXISTING_COURSE], error: null }),
          insert: vi.fn().mockImplementation((payload) => {
            insertedCoursePayloads.push(payload);
            return {
              select: vi.fn().mockReturnValue({
                single: vi.fn().mockResolvedValue({ data: { id: 'c-new', ...payload }, error: null }),
              }),
            };
          }),
        };
      }
      if (table === 'modules') return makeQueryChain({ data: [], error: null });
      if (table === 'permissions') return makeQueryChain({ data: [{ perm_key: 'view:all_courses' }], error: null });
      if (table === 'disciplines') {
        return makeQueryChain({
          data: [{ id: 'd-med', slug: 'medicine', name_ar: 'الطب', name_en: 'Medicine' }],
          error: null,
        });
      }
      if (table === 'course_disciplines') {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockImplementation(() => Promise.resolve({ data: [{ discipline_id: 'd-med' }], error: null })),
          delete: vi.fn().mockReturnValue({
            eq: vi.fn().mockResolvedValue({ error: null }),
          }),
          insert: vi.fn().mockImplementation((rows) => {
            courseDiscInserts.push(rows);
            return {
              select: vi.fn().mockResolvedValue({ data: null, error: new Error('discipline write failed') }),
            };
          }),
        };
      }
      return makeQueryChain({ data: [], error: null });
    });

    const { CourseBuilderPage } = await import('../features/learning-hub/components/admin/CourseBuilderPage.jsx');
    render(<CourseBuilderPage lang="en" onNavigate={vi.fn()} />);

    // Select & edit existing course so availableDisciplines & selectedDisciplineIds=['d-med'] get populated
    fireEvent.click(await screen.findByText('Existing Course'));
    fireEvent.click(await screen.findByRole('button', { name: /Options/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Course' }));
    await screen.findByText('Medicine');

    // Close modal, then open "+ New Course"
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: '+ New Course' }));

    // Fill required Title (AR) / Title (EN) + negative float price_cents
    const textInputs = document.querySelectorAll('form.cb-form input[type="text"]');
    fireEvent.input(textInputs[0], { target: { value: 'مساق جديد' } });
    fireEvent.input(textInputs[1], { target: { value: 'New Course' } });
    const priceInput = document.querySelector('form.cb-form input[type="number"]');
    fireEvent.input(priceInput, { target: { value: '-12.7' } });

    const form = document.querySelector('form.cb-form');
    fireEvent.submit(form);

    await waitFor(() => expect(insertedCoursePayloads).toHaveLength(1));

    // Negative float silently coerced to 0
    expect(insertedCoursePayloads[0].price_cents).toBe(0);

    // Step 5 defaults missing from courseForm after "+ New Course" reset
    expect(insertedCoursePayloads[0].level).toBeUndefined();
    expect(insertedCoursePayloads[0].language).toBeUndefined();
    expect(insertedCoursePayloads[0].currency).toBeUndefined();
    expect(insertedCoursePayloads[0].completion_rules).toBeUndefined();

    // BUG: Existing course's discipline ID leaked into the newly created course!
    await waitFor(() => expect(courseDiscInserts).toHaveLength(1));
    expect(courseDiscInserts[0]).toEqual([{ course_id: 'c-new', discipline_id: 'd-med' }]);

    // BUG: adminSetCourseDisciplines failure swallowed with console.warn, NO alert shown to admin!
    expect(warnSpy).toHaveBeenCalledWith('Failed to save course disciplines:', expect.any(Error));
    expect(window.alert).not.toHaveBeenCalled();

    warnSpy.mockRestore();
  });
});
