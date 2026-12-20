import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/preact';
import { h } from 'preact';

/**
 * WAVE 6 DEEP BUG HUNT — Admin Dashboards & JoinUsPage
 * ---------------------------------------------------
 * Every test asserts the CORRECT, SAFE production behavior.
 * Only tests that FAIL on genuine, unfixed production bugs are kept.
 */

const { mockSupabase, mockAuthState, mockUploadFileToR2 } = vi.hoisted(() => ({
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
}));

const useAuthSpy = vi.fn(() => mockAuthState);

vi.mock('../utils/supabaseClient', () => ({ supabase: mockSupabase }));
vi.mock('../utils/s3Client', () => ({ uploadFileToR2: mockUploadFileToR2 }));
vi.mock('../features/admin/components/CourseAnalyticsPanel', () => ({
  CourseAnalyticsPanel: () => <div data-testid="course-analytics-panel">Analytics</div>,
}));
vi.mock('../features/shared/components/DatePicker', () => ({
  DatePicker: ({ value, onChange }) => (
    <input
      data-testid="date-picker"
      type="text"
      value={value}
      onInput={(e) => onChange(e.target.value)}
    />
  ),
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

import { SliderManagerPage } from '../features/admin/components/SliderManagerPage';
import { CertificateAuditDashboard } from '../features/admin/components/CertificateAuditDashboard';
import { UserManagementDashboard } from '../features/admin/components/UserManagementDashboard';
import { UserStatsDashboard } from '../features/admin/components/UserStatsDashboard';
import { JoinUsPage } from '../features/join-us/JoinUsPage';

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

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeSliderMock({ sliderRows = [], sliderError = null, deleteResult = { error: null }, insertResult = { error: null }, contentRows = {} } = {}) {
  const deleteChain = makeChain(deleteResult);
  const insertChain = makeChain(insertResult);
  const fromMock = (table) => {
    if (table === 'home_slider') {
      return {
        select: vi.fn(() => ({
          order: vi.fn(() => Promise.resolve({ data: sliderRows, error: sliderError })),
        })),
        delete: vi.fn(() => deleteChain),
        insert: vi.fn(() => insertChain),
      };
    }
    return makeChain({ data: contentRows[table] || [], error: null });
  };
  return { fromMock, deleteChain, insertChain };
}

describe('WAVE 6 DEEP RED FLAGS — Admin & JoinUsPage (MUST FAIL on real bugs)', () => {
  const originalAlert = window.alert;
  const originalConfirm = window.confirm;
  const originalPrompt = window.prompt;
  const originalInnerWidth = window.innerWidth;
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    cleanup();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/');
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);
    window.prompt = vi.fn(() => null);
    window.scrollTo = vi.fn();
    global.fetch = vi.fn(() => Promise.resolve({ json: () => Promise.resolve({}) }));
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    mockAuthState.user = { id: 'admin-1', email: 'superadmin@climamedix.org' };
    mockAuthState.userProfile = { id: 'admin-1', role: 'superadmin', full_name: 'Super Admin', email: 'superadmin@climamedix.org' };
    mockAuthState.loading = false;
    mockAuthState.hasPermission = () => true;
    useAuthSpy.mockImplementation(() => mockAuthState);
    mockSupabase.rpc.mockResolvedValue({ data: null, error: null });
    mockUploadFileToR2.mockResolvedValue('https://cdn.example.com/file.pdf');
  });

  afterEach(() => {
    window.alert = originalAlert;
    window.confirm = originalConfirm;
    window.prompt = originalPrompt;
    global.fetch = originalFetch;
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
    cleanup();
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. SliderManagerPage.jsx
  // ═══════════════════════════════════════════════════════════════════════════

  it('RF6-01 [SliderManagerPage:155-160] handleRemoveFromSlider must roll back and alert on DB delete error', async () => {
    const { fromMock } = makeSliderMock({
      sliderRows: [{ id: 's-1', entity_type: 'custom', title_en: 'Hero Slide 1', title_ar: 'شريحة 1', image_url: 'https://cdn.example.com/1.jpg' }],
      deleteResult: { error: { message: 'RLS delete denied' } },
    });
    mockSupabase.from.mockImplementation(fromMock);

    const { getByText, queryByText } = render(<SliderManagerPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('Hero Slide 1')).toBeTruthy());

    fireEvent.click(getByText('×'));

    await waitFor(() => {
      expect(window.alert).toHaveBeenCalled();
    });
    expect(queryByText('Hero Slide 1')).toBeTruthy();
  });

  it('RF6-02 [SliderManagerPage:136-153] handleAddCustomAnnouncement must roll back and alert on DB insert error', async () => {
    const { fromMock } = makeSliderMock({
      sliderRows: [],
      insertResult: { error: { message: 'Insert rejected by policy' } },
    });
    mockSupabase.from.mockImplementation(fromMock);

    const { getByText, queryByText, container } = render(<SliderManagerPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('Custom Announcement')).toBeTruthy());

    fireEvent.click(getByText('Custom Announcement'));
    const inputs = container.querySelectorAll('input[type="text"]');
    // inputs[0] is search box; modal inputs follow
    fireEvent.input(inputs[1], { target: { value: 'Failed Promo' } });
    fireEvent.input(inputs[2], { target: { value: 'https://cdn.example.com/promo.jpg' } });
    fireEvent.click(getByText('Publish to Slider'));

    await waitFor(() => {
      expect(window.alert).toHaveBeenCalled();
    });
    expect(queryByText('Failed Promo')).toBeNull();
  });

  it('RF6-03 [SliderManagerPage:155-156] removing one unsaved optimistic slide must NOT delete other unsaved slides', async () => {
    const pendingInsert = deferred();
    const fromMock = (table) => {
      if (table === 'home_slider') {
        return {
          select: vi.fn(() => ({ order: vi.fn(() => Promise.resolve({ data: [], error: null })) })),
          insert: vi.fn(() => pendingInsert.promise),
          delete: vi.fn(() => makeChain({ error: null })),
        };
      }
      return makeChain({ data: [], error: null });
    };
    mockSupabase.from.mockImplementation(fromMock);

    const { getByText, queryByText, container } = render(<SliderManagerPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('Custom Announcement')).toBeTruthy());

    // Add first optimistic slide (no id yet)
    fireEvent.click(getByText('Custom Announcement'));
    let inputs = container.querySelectorAll('input[type="text"]');
    fireEvent.input(inputs[1], { target: { value: 'Optimistic One' } });
    fireEvent.input(inputs[2], { target: { value: 'https://cdn.example.com/1.jpg' } });
    fireEvent.click(getByText('Publish to Slider'));

    // Add second optimistic slide (no id yet)
    fireEvent.click(getByText('Custom Announcement'));
    inputs = container.querySelectorAll('input[type="text"]');
    fireEvent.input(inputs[1], { target: { value: 'Optimistic Two' } });
    fireEvent.input(inputs[2], { target: { value: 'https://cdn.example.com/2.jpg' } });
    fireEvent.click(getByText('Publish to Slider'));

    await waitFor(() => {
      expect(getByText('Optimistic One')).toBeTruthy();
      expect(getByText('Optimistic Two')).toBeTruthy();
    });

    // Click remove on the first slide only
    const removeButtons = Array.from(container.querySelectorAll('button')).filter(b => b.textContent.trim() === '×');
    expect(removeButtons.length).toBe(2);
    fireEvent.click(removeButtons[0]);

    // Second unsaved slide must remain visible
    expect(queryByText('Optimistic Two')).toBeTruthy();
  });

  it('RF6-04 [SliderManagerPage:136-152] handleAddCustomAnnouncement must reject javascript: link_url XSS', async () => {
    const insertSpy = vi.fn(() => Promise.resolve({ error: null }));
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'home_slider') {
        return {
          select: vi.fn(() => ({ order: vi.fn(() => Promise.resolve({ data: [], error: null })) })),
          insert: insertSpy,
        };
      }
      return makeChain({ data: [], error: null });
    });

    const { getByText, container } = render(<SliderManagerPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('Custom Announcement')).toBeTruthy());

    fireEvent.click(getByText('Custom Announcement'));
    const inputs = container.querySelectorAll('input[type="text"]');
    fireEvent.input(inputs[1], { target: { value: 'XSS Slide' } });
    fireEvent.input(inputs[2], { target: { value: 'https://cdn.example.com/ok.jpg' } });
    fireEvent.input(inputs[3], { target: { value: 'javascript:alert(document.cookie)' } });
    fireEvent.click(getByText('Publish to Slider'));

    await waitFor(() => {
      expect(insertSpy).not.toHaveBeenCalledWith(expect.objectContaining({
        link_url: expect.stringMatching(/^javascript:/i),
      }));
    });
  });

  it('RF6-05 [SliderManagerPage:33-74] fetchEverything must display error feedback when home_slider query fails', async () => {
    const { fromMock } = makeSliderMock({
      sliderRows: null,
      sliderError: { message: 'Permission denied on home_slider' },
    });
    mockSupabase.from.mockImplementation(fromMock);

    const { container } = render(<SliderManagerPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => {
      expect(container.textContent).not.toContain('Loading Database...');
    });

    expect(container.textContent).toMatch(/error|failed|denied/i);
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. CertificateAuditDashboard.jsx
  // ═══════════════════════════════════════════════════════════════════════════

  it('RF6-06 [CertificateAuditDashboard:54] ?mock=1 query param must NOT bypass RBAC check', async () => {
    window.history.replaceState({}, '', '/admin-certs?mock=1');
    mockAuthState.hasPermission = () => false;

    const { container } = render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => {
      expect(container.textContent).toMatch(/Access Denied/i);
    });
  });

  it('RF6-07 [CertificateAuditDashboard:147-158] handleApprove must surface DB error instead of failing silently', async () => {
    const pendingReq = {
      id: 'req-1',
      user_id: 'u-1',
      course_id: 'c-1',
      requested_name_ar: 'أحمد',
      requested_name_en: 'Ahmad Test',
      status: 'pending',
      courses: { title_ar: 'مساق 1', title_en: 'Course 1' },
    };
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'certificate_requests') {
        return {
          select: vi.fn(() => makeChain({ data: [pendingReq], error: null })),
          update: vi.fn(() => makeChain({ error: { message: 'Update denied' } })),
        };
      }
      return makeChain({ data: [], error: null });
    });

    const { getByText, container } = render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => expect(getByText('Ahmad Test')).toBeTruthy());

    fireEvent.click(getByText('Ahmad Test'));
    await waitFor(() => expect(getByText(/Approve Certificate/)).toBeTruthy());

    fireEvent.click(getByText(/Approve Certificate/));
    await waitFor(() => {
      expect(window.alert.mock.calls.length > 0 || /error|failed|denied/i.test(container.textContent)).toBe(true);
    });
  });

  it('RF6-08 [CertificateAuditDashboard:160-178] handleReject must reject whitespace-only reason and surface DB error', async () => {
    const pendingReq = {
      id: 'req-2',
      user_id: 'u-2',
      course_id: 'c-2',
      requested_name_ar: 'سارة',
      requested_name_en: 'Sara Test',
      status: 'pending',
      courses: { title_ar: 'مساق 2', title_en: 'Course 2' },
    };
    const updateSpy = vi.fn(() => makeChain({ error: { message: 'Reject update failed' } }));
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'certificate_requests') {
        return {
          select: vi.fn(() => makeChain({ data: [pendingReq], error: null })),
          update: updateSpy,
        };
      }
      return makeChain({ data: [], error: null });
    });

    const { getByText, getByPlaceholderText } = render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => expect(getByText('Sara Test')).toBeTruthy());

    fireEvent.click(getByText('Sara Test'));
    await waitFor(() => expect(getByPlaceholderText(/Rejection reason/)).toBeTruthy());

    fireEvent.input(getByPlaceholderText(/Rejection reason/), { target: { value: '   ' } });
    fireEvent.click(getByText('Reject Request'));

    await new Promise(r => setTimeout(r, 20));
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('RF6-09 [CertificateAuditDashboard:118-136] loadMetricsForRequest race condition must NOT overwrite active request telemetry', async () => {
    const reqA = { id: 'req-a', user_id: 'user-a', course_id: 'c-1', requested_name_ar: 'أ', requested_name_en: 'Student A', status: 'pending', courses: { title_ar: 'C1' } };
    const reqB = { id: 'req-b', user_id: 'user-b', course_id: 'c-1', requested_name_ar: 'ب', requested_name_en: 'Student B', status: 'pending', courses: { title_ar: 'C1' } };
    const metricsA = deferred();
    const metricsB = deferred();

    mockSupabase.from.mockImplementation((table) => {
      if (table === 'certificate_requests') return makeChain({ data: [reqA, reqB], error: null });
      if (table === 'lesson_watch_metrics') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn((col, val) => (val === 'user-a' ? metricsA.promise : metricsB.promise)),
          })),
        };
      }
      return makeChain({ data: [], error: null });
    });

    const { getByText, container } = render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => expect(getByText('Student A')).toBeTruthy());

    fireEvent.click(getByText('Student A'));
    fireEvent.click(getByText('Student B'));

    // B resolves first with clean 99% / 600s watch
    metricsB.resolve({ data: [{ max_percentage_watched: 99, actual_play_duration_seconds: 600 }], error: null });
    await waitFor(() => expect(container.textContent).toContain('600s'));

    // A resolves late with suspicious 99% / 2s watch
    metricsA.resolve({ data: [{ max_percentage_watched: 99, actual_play_duration_seconds: 2 }], error: null });
    await new Promise(r => setTimeout(r, 20));

    // Must still display B's 600s, NOT A's stale 2s!
    expect(container.textContent).toContain('600s');
    expect(container.textContent).not.toContain('2s');
  });

  it('RF6-10 [CertificateAuditDashboard:126-134] DB error loading telemetry must NOT falsely accuse student of bypass', async () => {
    const req = { id: 'req-e', user_id: 'user-e', course_id: 'c-1', requested_name_ar: 'ه', requested_name_en: 'Student Err', status: 'pending', courses: { title_ar: 'C1' } };
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'certificate_requests') return makeChain({ data: [req], error: null });
      if (table === 'lesson_watch_metrics') return makeChain({ data: null, error: { message: 'RLS denied' } });
      return makeChain({ data: [], error: null });
    });

    const { getByText, container } = render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => expect(getByText('Student Err')).toBeTruthy());

    fireEvent.click(getByText('Student Err'));
    await waitFor(() => {
      expect(container.textContent).not.toContain('Possible bypass');
    });
  });

  it('RF6-11 [CertificateAuditDashboard:156] mobile real approve must return to list view instead of blank screen', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 375 });
    const req = { id: 'req-m', user_id: 'user-m', course_id: 'c-1', requested_name_ar: 'م', requested_name_en: 'Mobile Student', status: 'pending', courses: { title_ar: 'C1' } };
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'certificate_requests') {
        return {
          select: vi.fn(() => makeChain({ data: [req], error: null })),
          update: vi.fn(() => makeChain({ error: null })),
        };
      }
      return makeChain({ data: [], error: null });
    });

    const { getByText, container } = render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => expect(getByText('Mobile Student')).toBeTruthy());

    fireEvent.click(getByText('Mobile Student'));
    await waitFor(() => expect(getByText(/Approve Certificate/)).toBeTruthy());

    fireEvent.click(getByText(/Approve Certificate/));
    await waitFor(() => {
      expect(container.textContent).toMatch(/No requests found|0 pending request/i);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. UserManagementDashboard.jsx
  // ═══════════════════════════════════════════════════════════════════════════

  it('RF6-13 [UserManagementDashboard:112-138] handleManageClick race condition must NOT overwrite User B custom perms with User A', async () => {
    const permsA = deferred();
    const permsB = deferred();
    const profiles = [
      { id: 'u-a', full_name: 'User Alpha', email: 'alpha@test.com', role: 'user', created_at: '2026-01-02T00:00:00Z' },
      { id: 'u-b', full_name: 'User Beta', email: 'beta@test.com', role: 'user', created_at: '2026-01-01T00:00:00Z' },
    ];
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'profiles') return makeChain({ data: profiles, error: null });
      if (table === 'permissions') return makeChain({ data: [{ id: 'p-admin', perm_key: 'manage:any_course' }], error: null });
      if (table === 'user_permissions') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn((col, val) => (val === 'u-a' ? permsA.promise : permsB.promise)),
          })),
        };
      }
      return makeChain({ data: [], error: null });
    });

    const { getAllByText, container } = render(<UserManagementDashboard lang="en" />);
    await waitFor(() => expect(getAllByText('Manage Access').length).toBe(2));

    const buttons = getAllByText('Manage Access');
    fireEvent.click(buttons[0]); // User Alpha (slow, has manage:any_course)
    fireEvent.click(buttons[1]); // User Beta (fast, has NO custom perms)

    permsB.resolve({ data: [], error: null });
    await new Promise(r => setTimeout(r, 15));

    permsA.resolve({ data: [{ permission_id: 'p-admin', is_granted: true }], error: null });
    await new Promise(r => setTimeout(r, 15));

    const grantedCards = container.querySelectorAll('.umd-perm-card.granted');
    expect(grantedCards.length).toBe(0);
  });

  it('RF6-14 [UserManagementDashboard:159-169] cancelling superadmin prompt when target email is null must NOT promote user', async () => {
    window.prompt = vi.fn(() => null); // User clicks CANCEL!
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'profiles') {
        return makeChain({
          data: [{ id: 'u-null', full_name: 'Null Email', email: null, role: 'user', created_at: '2026-01-01T00:00:00Z' }],
          error: null,
        });
      }
      if (table === 'permissions') return makeChain({ data: [{ id: 'p-1', perm_key: 'write:articles' }], error: null });
      return makeChain({ data: [], error: null });
    });

    const { getByText, container } = render(<UserManagementDashboard lang="en" />);
    await waitFor(() => expect(getByText('Manage Access')).toBeTruthy());

    fireEvent.click(getByText('Manage Access'));
    await waitFor(() => expect(container.querySelector('.umd-role-select-trigger')).toBeTruthy());

    fireEvent.click(container.querySelector('.umd-role-select-trigger'));
    await waitFor(() => expect(container.querySelector('.umd-role-option .role-superadmin')).toBeTruthy());
    fireEvent.click(container.querySelector('.umd-role-option .role-superadmin'));
    fireEvent.click(getByText('Save Access'));

    await new Promise(r => setTimeout(r, 20));
    expect(mockSupabase.rpc).not.toHaveBeenCalled();
  });

  it('RF6-15 [UserManagementDashboard:134-138] DB error loading user_permissions must warn admin instead of silently wiping draft perms', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'profiles') {
        return makeChain({
          data: [{ id: 'u-1', full_name: 'Alice', email: 'alice@test.com', role: 'educator', created_at: '2026-01-01T00:00:00Z' }],
          error: null,
        });
      }
      if (table === 'permissions') return makeChain({ data: [{ id: 'p-1', perm_key: 'issue:certs' }], error: null });
      if (table === 'user_permissions') return makeChain({ data: null, error: { message: 'Permission fetch failed' } });
      return makeChain({ data: [], error: null });
    });

    const { getByText, container } = render(<UserManagementDashboard lang="en" />);
    await waitFor(() => expect(getByText('Manage Access')).toBeTruthy());

    fireEvent.click(getByText('Manage Access'));
    await waitFor(() => {
      expect(window.alert.mock.calls.length > 0 || /error|failed/i.test(container.textContent)).toBe(true);
    });
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. UserStatsDashboard.jsx
  // ═══════════════════════════════════════════════════════════════════════════

  it('RF6-16 [UserStatsDashboard:72] null user role must NOT render literal "null" in Roles Distribution legend', async () => {
    mockSupabase.from.mockImplementation(() => makeChain({
      data: [{ id: 'u-1', role: null, country: 'Jordan', profession: 'Doctor', online: false, created_at: '2026-01-01T00:00:00Z' }],
      error: null,
    }));

    const { getByText, container } = render(<UserStatsDashboard lang="en" />);
    fireEvent.click(getByText(/General User Stats/));

    await waitFor(() => expect(container.querySelector('.usd-donut-legend')).toBeTruthy());
    const legendLabels = Array.from(container.querySelectorAll('.usd-legend-label')).map(el => el.textContent.trim());
    expect(legendLabels).not.toContain('null');
  });

  it('RF6-17 [UserStatsDashboard:222-260] when stats fetch fails, users tab must NOT display misleading 0 KPI cards', async () => {
    mockSupabase.from.mockImplementation(() => makeChain({
      data: null,
      error: { message: 'Database unreachable' },
    }));

    const { getByText, container } = render(<UserStatsDashboard lang="en" />);
    fireEvent.click(getByText(/General User Stats/));

    await waitFor(() => expect(container.querySelector('[role="alert"]')).toBeTruthy());
    expect(container.querySelector('.usd-kpi-grid')).toBeNull();
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. JoinUsPage.jsx
  // ═══════════════════════════════════════════════════════════════════════════

  it('RF6-18 [JoinUsPage:606] cv_url must NOT render executable javascript: href link', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'join_requests') {
        return makeChain({
          data: [{
            id: 'jr-xss',
            full_name: 'Attacker',
            email: 'attacker@evil.test',
            profession: 'Tester',
            track: 'research',
            cv_url: 'javascript:alert(1)',
            created_at: '2026-01-01T00:00:00Z',
          }],
          error: null,
        });
      }
      return makeChain({ data: [], error: null });
    });

    const { container } = render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.textContent).toContain('Attacker'));

    const links = Array.from(container.querySelectorAll('a'));
    const dangerousLink = links.find(a => /^javascript:/i.test(a.getAttribute('href') || ''));
    expect(dangerousLink).toBeUndefined();
  });

  it('RF6-19 [JoinUsPage:60-75] handleApproveRequest must NOT downgrade an existing superadmin/admin profile', async () => {
    const updateSpy = vi.fn(() => makeChain({ error: null }));
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'join_requests') {
        return makeChain({
          data: [{
            id: 'jr-sa',
            full_name: 'Fake Request For Boss',
            email: 'boss@climamedix.org',
            profession: 'Intern',
            track: 'research',
            created_at: '2026-01-01T00:00:00Z',
          }],
          error: null,
        });
      }
      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(() => Promise.resolve({ data: { id: 'boss-id', role: 'superadmin' }, error: null })),
            })),
            then: (res, rej) => Promise.resolve({ data: [{ id: 'boss-id', email: 'other@test.com', role: 'user' }], error: null }).then(res, rej),
          })),
          update: updateSpy,
        };
      }
      return makeChain({ data: [], error: null });
    });

    const { getByText } = render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(getByText('Approve & Promote')).toBeTruthy());

    fireEvent.click(getByText('Approve & Promote'));
    await new Promise(r => setTimeout(r, 20));

    expect(updateSpy).not.toHaveBeenCalledWith(expect.objectContaining({ role: 'researcher' }));
  });

  it('RF6-20 [JoinUsPage:160-185] handleSubmit must abort instead of inserting cv_url: null when CV upload returns null', async () => {
    mockAuthState.hasPermission = () => false;
    mockUploadFileToR2.mockResolvedValue(null);
    const insertSpy = vi.fn(() => Promise.resolve({ error: null }));
    mockSupabase.from.mockImplementation(() => ({ insert: insertSpy }));

    const { container, getByText } = render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    // Select research track
    fireEvent.click(container.querySelector('h4'));
    await waitFor(() => expect(container.querySelector('form')).toBeTruthy());

    const textInputs = container.querySelectorAll('form input[type="text"], form input[type="email"]');
    fireEvent.input(textInputs[0], { target: { value: 'Jane Doe' } });
    fireEvent.input(textInputs[1], { target: { value: 'jane@example.com' } });
    // textInputs[2] is mocked date-picker
    fireEvent.input(textInputs[3], { target: { value: 'Physician' } });

    const fileInput = container.querySelector('input[type="file"]');
    const file = new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' });
    Object.defineProperty(fileInput, 'files', { value: [file] });
    fireEvent.change(fileInput);

    fireEvent.submit(container.querySelector('form'));
    await new Promise(r => setTimeout(r, 30));

    expect(insertSpy).not.toHaveBeenCalled();
  });

  it('RF6-21 [JoinUsPage:188-194] handleSubmit must NOT leak raw Postgres error message to public users', async () => {
    mockAuthState.hasPermission = () => false;
    mockSupabase.from.mockImplementation(() => ({
      insert: vi.fn(() => Promise.resolve({ error: { message: 'duplicate key value violates unique constraint "join_requests_pkey"' } })),
    }));

    const { container } = render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    fireEvent.click(container.querySelector('h4'));
    await waitFor(() => expect(container.querySelector('form')).toBeTruthy());

    const textInputs = container.querySelectorAll('form input[type="text"], form input[type="email"]');
    fireEvent.input(textInputs[0], { target: { value: 'Jane Doe' } });
    fireEvent.input(textInputs[1], { target: { value: 'jane@example.com' } });
    fireEvent.input(textInputs[3], { target: { value: 'Physician' } });

    fireEvent.submit(container.querySelector('form'));
    await waitFor(() => expect(container.textContent).toMatch(/error/i));
    expect(container.textContent).not.toContain('join_requests_pkey');
  });

  it('RF6-22 [JoinUsPage:135-146] fetchRequests must surface profiles lookup failure instead of showing approved users as unapproved', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'join_requests') {
        return makeChain({
          data: [{ id: 'jr-1', full_name: 'Dr. Ali', email: 'ali@test.com', profession: 'MD', track: 'research', created_at: '2026-01-01T00:00:00Z' }],
          error: null,
        });
      }
      if (table === 'profiles') {
        return makeChain({ data: null, error: { message: 'Profiles RLS error' } });
      }
      return makeChain({ data: [], error: null });
    });

    const { container } = render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.textContent).toContain('Dr. Ali'));
    expect(container.querySelector('[role="alert"]')).toBeTruthy();
  });

  it('RF6-23 [JoinUsPage:137-142] fetchRequests must match approved profile email case-insensitively', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'join_requests') {
        return makeChain({
          data: [{ id: 'jr-case', full_name: 'Case User', email: 'CaseUser@Example.com', profession: 'MD', track: 'research', created_at: '2026-01-01T00:00:00Z' }],
          error: null,
        });
      }
      if (table === 'profiles') {
        return makeChain({
          data: [{ id: 'p-case', email: 'caseuser@example.com', role: 'researcher' }],
          error: null,
        });
      }
      return makeChain({ data: [], error: null });
    });

    const { container } = render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.textContent).toContain('Case User'));
    expect(container.textContent).toContain('Approved & Registered');
  });
});
