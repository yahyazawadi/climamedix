import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/preact';
import { h } from 'preact';

/**
 * RED FLAGS — ADMIN & CONTENT BUG HUNT
 * ------------------------------------
 * Every test here asserts the CORRECT, SAFE production behavior.
 * Every test is expected to FAIL loudly because it exposes a real bug
 * in one of the 10 audited files.
 */

const { mockSupabase, mockAuthState, mockUploadFileToR2, mockResolveArticleFilter, mockDeleteArticleById } = vi.hoisted(() => ({
  mockSupabase: {
    auth: {
      getUser: vi.fn(),
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    from: vi.fn(),
    rpc: vi.fn(),
  },
  mockAuthState: {
    user: { id: 'admin-1', email: 'superadmin@climamedix.org' },
    userProfile: { id: 'admin-1', role: 'superadmin', full_name: 'Super Admin', email: 'superadmin@climamedix.org' },
    loading: false,
    authLoading: false,
    hasPermission: () => true,
  },
  mockUploadFileToR2: vi.fn(),
  mockResolveArticleFilter: vi.fn(),
  mockDeleteArticleById: vi.fn(),
}));

const useAuthSpy = vi.fn(() => mockAuthState);

vi.mock('../utils/supabaseClient', () => ({ supabase: mockSupabase }));
vi.mock('../utils/s3Client', () => ({ uploadFileToR2: mockUploadFileToR2 }));
vi.mock('../features/shared/components/AmbientParticles', () => ({ AmbientParticles: () => null }));
vi.mock('../features/shared/components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange, placeholder }) => (
    <textarea
      data-testid="rich-text-editor"
      placeholder={placeholder}
      value={value}
      onInput={(e) => onChange(e.target.value)}
    />
  ),
}));
vi.mock('../features/admin/components/CourseAnalyticsPanel', () => ({
  CourseAnalyticsPanel: () => <div data-testid="course-analytics-panel">Analytics</div>,
}));
vi.mock('../features/learning-hub/components/admin/AdminSubmissionsModal', () => ({
  AdminSubmissionsModal: () => <div data-testid="admin-submissions-modal">Submissions Modal</div>,
}));
vi.mock('../features/news-blog/services/articleService', () => ({
  resolveArticleFilter: mockResolveArticleFilter,
  deleteArticleById: mockDeleteArticleById,
}));
vi.mock('../features/auth/hooks/useAuth', () => ({
  ROLE_PERMISSIONS: {
    user: ['view:public_content', 'view:free_content'],
    subscriber: ['view:public_content', 'view:free_content', 'view:all_courses'],
    researcher: ['view:public_content', 'view:free_content', 'write:research'],
    educator: ['view:public_content', 'view:free_content', 'write:events'],
    admin: ['view:public_content', 'write:articles', 'manage:any_course'],
    superadmin: ['view:public_content', 'manage:system', 'manage:any_course'],
  },
  useAuth: () => useAuthSpy(),
}));

import { UserManagementDashboard } from '../features/admin/components/UserManagementDashboard';
import { AdminCRUD } from '../features/admin/components/AdminCRUD';
import { UserStatsDashboard } from '../features/admin/components/UserStatsDashboard';
import { ArticleEditorPage } from '../features/news-blog/components/ArticleEditorPage';
import { EventsPage } from '../features/events/EventsPage';
import { ResearchUploadPage } from '../features/research-center/components/ResearchUploadPage';
import { ResearchHubPage } from '../features/research-center/components/ResearchHubPage';
import { ResearchDetailPage } from '../features/research-center/components/ResearchDetailPage';
import { CourseBuilderPage } from '../features/learning-hub/components/admin/CourseBuilderPage';
import { uploadVideoToR2 } from '../features/learning-hub/services/adminLmsService';

function makeChain(result) {
  const chain = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    single: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('RED FLAGS — Admin & Content Bugs (MUST FAIL on real bugs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('alert', vi.fn());
    vi.stubGlobal('confirm', vi.fn(() => true));
    vi.stubGlobal('prompt', vi.fn(() => ''));
    window.scrollTo = vi.fn();
    window.history.replaceState({}, '', '/');
    sessionStorage.clear();

    mockAuthState.user = { id: 'admin-1', email: 'superadmin@climamedix.org' };
    mockAuthState.userProfile = { id: 'admin-1', role: 'superadmin', full_name: 'Super Admin', email: 'superadmin@climamedix.org' };
    mockAuthState.loading = false;
    mockAuthState.authLoading = false;
    mockAuthState.hasPermission = () => true;
    useAuthSpy.mockImplementation(() => mockAuthState);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  // 1. UserManagementDashboard.jsx:209-225 — Swallowed { error } on user_permissions delete/insert in fallback path
  it('RF-01 [SWALLOWED ERROR]: UserManagementDashboard must NOT alert "saved successfully" when user_permissions fallback delete/insert returns { error }', async () => {
    mockSupabase.rpc.mockResolvedValue({ data: null, error: { code: '42883', message: 'function not found' } });
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'profiles') {
        return {
          select: vi.fn(() => makeChain({
            data: [{ id: 'u-2', full_name: 'Target User', email: 'target@climamedix.org', role: 'user', country: 'Egypt', profession: 'doctor' }],
            error: null,
          })),
          update: vi.fn(() => makeChain({ data: null, error: null })),
        };
      }
      if (table === 'permissions') {
        return makeChain({
          data: [{ id: 'p-1', perm_key: 'write:articles', description: 'Write articles' }],
          error: null,
        });
      }
      if (table === 'user_permissions') {
        return {
          select: vi.fn(() => makeChain({ data: [], error: null })),
          delete: vi.fn(() => makeChain({ data: null, error: { code: '42501', message: 'permission denied on delete' } })),
          insert: vi.fn(() => makeChain({ data: null, error: { code: '42501', message: 'permission denied on insert' } })),
        };
      }
      return makeChain({ data: null, error: null });
    });

    const { getByText } = render(<UserManagementDashboard lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('Target User')).toBeTruthy());

    fireEvent.click(getByText('Manage Access'));
    await waitFor(() => expect(getByText('write:articles')).toBeTruthy());

    fireEvent.click(getByText('write:articles'));
    fireEvent.click(getByText('Save Access'));

    await waitFor(() => {
      expect(window.alert).toHaveBeenCalled();
    });
    expect(window.alert).not.toHaveBeenCalledWith('Permissions saved successfully');
  });

  // 2. UserManagementDashboard.jsx:38-58 — Swallowed { error } in fetchData()
  it('RF-02 [SWALLOWED ERROR]: UserManagementDashboard must show an error message instead of "No matching results" when profiles fetch fails', async () => {
    mockSupabase.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: '42501', message: 'permission denied for table profiles' } })
    );

    const { container } = render(<UserManagementDashboard lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(container.textContent).not.toContain('Loading...');
    });
    expect(container.textContent).toMatch(/error|failed|denied|حدث خطأ/i);
  });

  // 3. AdminCRUD.jsx:121-128 — Phantom approve with zero Supabase persistence
  it('RF-03 [PHANTOM UPDATE]: AdminCRUD handleApproveRequest must persist approval to Supabase before alerting success', async () => {
    const updateSpy = vi.fn(() => makeChain({ data: null, error: { code: '42501', message: 'denied' } }));
    const deleteSpy = vi.fn(() => makeChain({ data: null, error: { code: '42501', message: 'denied' } }));
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'join_requests') {
        return {
          select: vi.fn(() => makeChain({
            data: [{
              id: 'req-db-1',
              title: 'Dr. Real DB Applicant',
              full_name: 'Dr. Real DB Applicant',
              email: 'real@climamedix.org',
              profession: 'researcher',
              created_at: '2026-06-25T10:00:00Z',
            }],
            error: null,
          })),
          update: updateSpy,
          delete: deleteSpy,
        };
      }
      return makeChain({ data: null, error: null });
    });

    const { getByText, getAllByText } = render(<AdminCRUD />);
    fireEvent.click(getByText('طلبات الانضمام'));
    await waitFor(() => expect(getByText('Dr. Real DB Applicant')).toBeTruthy());

    fireEvent.click(getAllByText('قبول الطلب')[0]);

    expect(updateSpy.mock.calls.length + deleteSpy.mock.calls.length).toBeGreaterThan(0);
  });

  // 4. AdminCRUD.jsx:84-100 — Silent fallback to MOCK_JOIN_REQUESTS on Supabase error
  it('RF-04 [SWALLOWED ERROR]: AdminCRUD must show an error message instead of silently rendering fake MOCK_JOIN_REQUESTS when join_requests query fails', async () => {
    mockSupabase.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: '42501', message: 'permission denied' } })
    );

    const { getByText, container } = render(<AdminCRUD />);
    fireEvent.click(getByText('طلبات الانضمام'));

    await waitFor(() => {
      expect(container.textContent).not.toContain('جاري التحميل...');
    });
    expect(container.textContent).toMatch(/error|failed|خطأ|فشل/i);
  });

  // 5. UserStatsDashboard.jsx:31-45 — Swallowed { error } in fetchProfiles()
  it('RF-05 [SWALLOWED ERROR]: UserStatsDashboard must display an error state instead of showing 0 users when profiles fetch fails', async () => {
    mockSupabase.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: '500', message: 'database unavailable' } })
    );

    const { getByText, container } = render(<UserStatsDashboard lang="en" />);
    fireEvent.click(getByText('General User Stats'));

    await waitFor(() => {
      expect(container.textContent).not.toContain('Loading stats...');
    });
    expect(container.textContent).toMatch(/error|failed|unavailable|خطأ/i);
  });

  // 6. ArticleEditorPage.jsx:80-108 — No .catch() on article load; stays stuck on Loading forever
  it('RF-06 [UNHANDLED REJECTION / STUCK LOADING]: ArticleEditorPage must recover from rejected article fetch instead of staying stuck on "Loading..." forever', async () => {
    window.history.replaceState({}, '', '/article-editor?id=bad-article-id');
    mockResolveArticleFilter.mockReturnValue({
      single: vi.fn(() => Promise.reject(new Error('Network down'))),
    });

    const unhandled = [];
    const onUnhandled = (err) => unhandled.push(err);
    process.on('unhandledRejection', onUnhandled);

    const { container } = render(<ArticleEditorPage lang="en" onNavigate={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 50));
    process.off('unhandledRejection', onUnhandled);

    expect(unhandled.length).toBe(0);
    expect(container.textContent).not.toContain('Loading...');
  });

  // 7. ArticleEditorPage.jsx:183-184 — Overwrites BOTH content_ar and content_en with same string
  it('RF-07 [DATA LOSS]: ArticleEditorPage must preserve distinct content_ar and content_en instead of overwriting both on save', async () => {
    window.history.replaceState({}, '', '/article-editor?id=art-1');
    const updatePayloads = [];

    mockResolveArticleFilter.mockReturnValue({
      single: vi.fn(() => Promise.resolve({
        data: {
          id: 'art-1',
          title_ar: 'عنوان عربي',
          title_en: 'English Title',
          content_ar: '<p>محتوى عربي أصلي</p>',
          content_en: '<p>Original English Body</p>',
          category: 'climate_health',
          author_name: 'Dr. Author',
          published_at: '2026-01-01T12:00:00Z',
          created_by: 'admin-1',
        },
        error: null,
      })),
    });
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'news_articles') {
        return {
          select: vi.fn(() => makeChain({ data: null, error: null })),
          update: vi.fn((payload) => {
            updatePayloads.push(payload);
            return makeChain({ data: null, error: null });
          }),
        };
      }
      return makeChain({ data: null, error: null });
    });

    const { getByText } = render(<ArticleEditorPage lang="ar" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('حفظ التعديلات')).toBeTruthy());

    fireEvent.click(getByText('حفظ التعديلات'));
    await waitFor(() => expect(updatePayloads.length).toBe(1));

    expect(updatePayloads[0].content_en).toBe('<p>Original English Body</p>');
  });

  // 8. EventsPage.jsx:37-56 — Swallowed { error } in fetchEvents()
  it('RF-08 [SWALLOWED ERROR]: EventsPage must show an error message when Supabase events query returns { error }', async () => {
    mockSupabase.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: '42501', message: 'permission denied' } })
    );

    const { container } = render(<EventsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(container.textContent).not.toContain('Loading events...');
    });
    expect(container.textContent).toMatch(/error|failed|denied|خطأ/i);
  });

  // 9. ResearchUploadPage.jsx:44-52 — Silently inserts publication with pdf_url: null when uploadFileToR2 returns null
  it('RF-09 [SILENT NULL URL]: ResearchUploadPage must NOT insert publication with null pdf_url when uploadFileToR2 returns null', async () => {
    mockUploadFileToR2.mockResolvedValue(null);
    const insertSpy = vi.fn(() => makeChain({ data: null, error: null }));
    mockSupabase.from.mockImplementation(() => ({ insert: insertSpy }));

    const { container, getByText } = render(<ResearchUploadPage lang="en" onNavigate={vi.fn()} />);
    const titleInput = container.querySelector('input[placeholder="Research Title..."]');
    fireEvent.input(titleInput, { target: { value: 'Climate Study 2026' } });

    const fileInput = container.querySelector('input[type="file"]');
    const file = new File(['%PDF-1.4'], 'paper.pdf', { type: 'application/pdf' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(getByText('Save & Publish'));
    await new Promise((r) => setTimeout(r, 30));

    expect(insertSpy).not.toHaveBeenCalled();
  });

  // 10. ResearchHubPage.jsx:18-33 — Swallowed { error } in fetchPublications()
  it('RF-10 [SWALLOWED ERROR]: ResearchHubPage must show an error message instead of "No research published yet." when publications query fails', async () => {
    mockSupabase.from.mockImplementation(() =>
      makeChain({ data: null, error: { code: '42501', message: 'permission denied' } })
    );

    const { container } = render(<ResearchHubPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(container.textContent).not.toContain('Loading...');
    });
    expect(container.textContent).toMatch(/error|failed|denied|خطأ/i);
  });

  // 11. ResearchDetailPage.jsx:12-17 — Infinite loading spinner when URL has no ?id= param
  it('RF-11 [INFINITE LOADING]: ResearchDetailPage must stop loading and show not-found when URL has no ?id= query param', async () => {
    window.history.replaceState({}, '', '/research-detail');

    const { container } = render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await new Promise((r) => setTimeout(r, 30));

    expect(container.textContent).not.toContain('Loading...');
    expect(container.textContent).toContain('Publication Not Found');
  });

  // 12. ResearchDetailPage.jsx:19-165 — Missing teaser_permission_key guard on direct navigation
  it('RF-12 [MISSING AUTH GUARD]: ResearchDetailPage must hide restricted publication abstract when user lacks teaser_permission_key', async () => {
    window.history.replaceState({}, '', '/research-detail?id=pub-secret');
    mockAuthState.hasPermission = (perm) => perm === 'view:public_content';
    mockSupabase.from.mockImplementation(() =>
      makeChain({
        data: {
          id: 'pub-secret',
          title_en: 'Restricted Study',
          title_ar: 'دراسة مقيدة',
          authors: 'Dr. Secret',
          abstract_en: 'TOP SECRET ABSTRACT CONTENT',
          category: 'research',
          year: '2026',
          created_at: '2026-01-01T00:00:00Z',
          teaser_permission_key: 'view:all_research',
          full_access_permission_key: 'view:all_research',
          pdf_url: 'https://example.com/secret.pdf',
        },
        error: null,
      })
    );

    const { container } = render(<ResearchDetailPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(container.textContent).not.toContain('Loading...');
    });

    expect(container.textContent).not.toContain('TOP SECRET ABSTRACT CONTENT');
  });

  // 13. CourseBuilderPage.jsx:173-184 — Swallowed { error } in handleSelectCourse / adminFetchModules
  it('RF-13 [SWALLOWED ERROR]: CourseBuilderPage must show an error message instead of "No modules or sections added yet." when modules fetch fails', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'courses') {
        return makeChain({
          data: [{ id: 'c-1', title_en: 'Course Alpha', title_ar: 'مساق ألفا', category: 'Climate', modules: [] }],
          error: null,
        });
      }
      if (table === 'modules') {
        return makeChain({ data: null, error: { code: '42501', message: 'permission denied' } });
      }
      if (table === 'permissions') {
        return makeChain({ data: [{ perm_key: 'view:all_courses' }], error: null });
      }
      return makeChain({ data: [], error: null });
    });

    const { getByText, container } = render(<CourseBuilderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('Course Alpha')).toBeTruthy());

    fireEvent.click(getByText('Course Alpha'));
    await waitFor(() => {
      expect(container.textContent).not.toContain('Loading syllabus...');
    });

    expect(container.textContent).toMatch(/error|failed|denied|خطأ/i);
  });

  // 14. CourseBuilderPage.jsx:1044 — Conditional useAuth() hook call inside JSX
  it('RF-14 [RULES OF HOOKS]: CourseBuilderPage must NOT call useAuth() conditionally inside JSX when opening submissions modal', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'courses') {
        return makeChain({
          data: [{ id: 'c-1', title_en: 'Course Alpha', title_ar: 'مساق ألفا', category: 'Climate', modules: [] }],
          error: null,
        });
      }
      if (table === 'modules') {
        return makeChain({ data: [], error: null });
      }
      if (table === 'permissions') {
        return makeChain({ data: [{ perm_key: 'view:all_courses' }], error: null });
      }
      return makeChain({ data: [], error: null });
    });

    const { getByText } = render(<CourseBuilderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('Course Alpha')).toBeTruthy());
    fireEvent.click(getByText('Course Alpha'));

    await waitFor(() => expect(getByText('View Submissions')).toBeTruthy());
    const callsBefore = useAuthSpy.mock.calls.length;

    fireEvent.click(getByText('View Submissions'));
    await waitFor(() => expect(getByText('Submissions Modal')).toBeTruthy());
    const callsAfter = useAuthSpy.mock.calls.length;

    // A single re-render must call useAuth() exactly once (top of component), never twice!
    expect(callsAfter - callsBefore).toBe(1);
  });

  // 15. adminLmsService.js:183,191 — uploadVideoToR2 fails on malformed URL / dead canonicalHeaders before signing, and relies on external CDN esm.sh
  it('RF-15 [BROKEN UPLOAD]: uploadVideoToR2 must reject with a clear configuration error (not raw TypeError: Invalid URL) when VITE_R2_ENDPOINT is malformed', async () => {
    vi.stubEnv('VITE_R2_ENDPOINT', 'not-a-valid-url');
    vi.stubEnv('VITE_R2_BUCKET_NAME', 'bucket');
    vi.stubEnv('VITE_R2_ACCESS_KEY_ID', 'key');
    vi.stubEnv('VITE_R2_SECRET_ACCESS_KEY', 'secret');

    const fakeFile = new File(['video'], 'clip.mp4', { type: 'video/mp4' });
    await expect(uploadVideoToR2(fakeFile)).rejects.toThrow(/R2.*configured|endpoint/i);
  });
});
