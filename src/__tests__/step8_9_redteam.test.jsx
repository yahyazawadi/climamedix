import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';
import fs from 'node:fs';
import path from 'node:path';

// ── Server mocks for functions/api/fellowship-enrollments.js ──
const mockGetCaller = vi.fn();
const mockHasNetworkPermission = vi.fn();
const mockAdminClient = vi.fn();

vi.mock('../../functions/_lib/network.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getCaller: (...args) => mockGetCaller(...args),
    hasNetworkPermission: (...args) => mockHasNetworkPermission(...args),
    adminClient: (...args) => mockAdminClient(...args),
  };
});

// ── Auth mock (mutable per test) ──
let mockAuthState = { user: { id: 'fellow-1', email: 'fellow@climamedix.org' }, userProfile: { full_name: 'Dr. Test' } };
vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}));

// ── Service mocks ──
const mockFetchCourses = vi.fn();
const mockFetchEnrollments = vi.fn();
vi.mock('../features/learning-hub/services/lmsService', () => ({
  fetchCourses: (...args) => mockFetchCourses(...args),
  fetchEnrollments: (...args) => mockFetchEnrollments(...args),
}));

const mockFellowshipAction = vi.fn();
const mockRemoveCohortCourse = vi.fn();
const mockFetchMyFellowshipEnrollments = vi.fn();
const mockSelectFellowshipTrack = vi.fn();
const mockFetchMyApplications = vi.fn();
vi.mock('../features/fellowships/fellowshipsService', () => ({
  fellowshipAction: (...args) => mockFellowshipAction(...args),
  removeCohortCourse: (...args) => mockRemoveCohortCourse(...args),
  fetchMyFellowshipEnrollments: (...args) => mockFetchMyFellowshipEnrollments(...args),
  selectFellowshipTrack: (...args) => mockSelectFellowshipTrack(...args),
  fetchMyApplications: (...args) => mockFetchMyApplications(...args),
}));

const mockGetMyMembership = vi.fn();
vi.mock('../features/network/services/networkApi', () => ({
  networkApi: {
    getMyMembership: (...args) => mockGetMyMembership(...args),
  },
}));

const {
  onRequestGet: enrGet,
  onRequestPost: enrPost,
  onRequestPatch: enrPatch,
} = await import('../../functions/api/fellowship-enrollments.js');
const { CourseReuseLinker } = await import('../features/fellowships/CourseReuseLinker.jsx');
const { FellowDashboardPage } = await import('../features/fellowships/FellowDashboardPage.jsx');
const { MyDashboardPage } = await import('../features/dashboard/MyDashboardPage.jsx');

const COHORT_ID = '11111111-1111-1111-1111-111111111111';
const APP_ID = '22222222-2222-2222-2222-222222222222';
const ENR_ID = '33333333-3333-3333-3333-333333333333';
const COURSE_ID = '44444444-4444-4444-4444-444444444444';
const DISC_ID = '55555555-5555-5555-5555-555555555555';

function makeReq(url, { method = 'GET', body } = {}) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
    ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  });
}

describe('Red-Team: functions/api/fellowship-enrollments.js', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue({ id: 'fellow-1', email: 'fellow@climamedix.org' });
    mockHasNetworkPermission.mockResolvedValue(false);
    sb = { from: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  // ── GET ──
  it('GET unauthenticated returns 401', async () => {
    mockGetCaller.mockResolvedValue(null);
    const res = await enrGet({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments'),
      env: {},
    });
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('unauthorized');
  });

  it('GET invalid cohort_id returns 400 (even before permission check)', async () => {
    const res = await enrGet({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments?cohort_id=not-a-uuid'),
      env: {},
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_cohort_id');
    // Documents order-of-check quirk: permission helper was never consulted
    expect(mockHasNetworkPermission).not.toHaveBeenCalled();
  });

  it('GET ?cohort_id=<valid> returns 403 for non-manager', async () => {
    const res = await enrGet({
      request: makeReq(`https://climamedix.org/api/fellowship-enrollments?cohort_id=${COHORT_ID}`),
      env: {},
    });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('forbidden');
  });

  it('GET ?cohort_id=<valid> returns 200 for manager', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          order: vi.fn().mockResolvedValue({
            data: [{ id: ENR_ID, cohort_id: COHORT_ID, user_id: 'u-1', status: 'active' }],
            error: null,
          }),
        }),
      }),
    });
    const res = await enrGet({
      request: makeReq(`https://climamedix.org/api/fellowship-enrollments?cohort_id=${COHORT_ID}`),
      env: {},
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.enrollments).toHaveLength(1);
    expect(body.enrollments[0].id).toBe(ENR_ID);
  });

  it('GET without cohort_id returns caller own enrollments (200)', async () => {
    const eqSpy = vi.fn().mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [{ id: ENR_ID, user_id: 'fellow-1', status: 'accepted' }],
        error: null,
      }),
    });
    sb.from.mockReturnValue({ select: () => ({ eq: eqSpy }) });
    const res = await enrGet({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments'),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(eqSpy).toHaveBeenCalledWith('user_id', 'fellow-1');
    expect((await res.json()).enrollments).toHaveLength(1);
  });

  // ── POST enroll_from_application ──
  it('POST enroll_from_application returns 403 for non-manager', async () => {
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: { action: 'enroll_from_application', application_id: APP_ID },
      }),
      env: {},
    });
    expect(res.status).toBe(403);
  });

  it('POST enroll_from_application returns 400 on invalid UUID', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: { action: 'enroll_from_application', application_id: 'bad-id' },
      }),
      env: {},
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_application_id');
  });

  it('POST enroll_from_application returns 404 when application not found', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
    });
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: { action: 'enroll_from_application', application_id: APP_ID },
      }),
      env: {},
    });
    expect(res.status).toBe(404);
    expect((await res.json()).error).toBe('application_not_found');
  });

  it('POST enroll_from_application returns 409 for unaccepted application', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: APP_ID, cohort_id: COHORT_ID, user_id: 'u-2', status: 'submitted' },
            error: null,
          }),
        }),
      }),
    });
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: { action: 'enroll_from_application', application_id: APP_ID },
      }),
      env: {},
    });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('application_not_accepted');
  });

  it('POST enroll_from_application maps duplicate 23505 to 409 conflict', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockImplementation((table) => {
      if (table === 'fellowship_applications') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: APP_ID, cohort_id: COHORT_ID, user_id: 'u-2', discipline_id: DISC_ID, status: 'accepted' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({ data: null, error: { code: '23505', message: 'duplicate key' } }),
          }),
        }),
      };
    });
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: { action: 'enroll_from_application', application_id: APP_ID },
      }),
      env: {},
    });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('conflict');
  });

  it('POST enroll_from_application returns 201 for accepted application', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockImplementation((table) => {
      if (table === 'fellowship_applications') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: APP_ID, cohort_id: COHORT_ID, user_id: 'u-2', discipline_id: DISC_ID, status: 'accepted' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        insert: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({
              data: { id: ENR_ID, cohort_id: COHORT_ID, user_id: 'u-2', application_id: APP_ID, status: 'accepted' },
              error: null,
            }),
          }),
        }),
      };
    });
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: { action: 'enroll_from_application', application_id: APP_ID },
      }),
      env: {},
    });
    expect(res.status).toBe(201);
    expect((await res.json()).enrollment.id).toBe(ENR_ID);
  });

  // ── POST confirm_waiver ──
  it('POST confirm_waiver returns 403 for non-manager', async () => {
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: { action: 'confirm_waiver', enrollment_id: ENR_ID, course_id: COURSE_ID, status: 'confirmed' },
      }),
      env: {},
    });
    expect(res.status).toBe(403);
  });

  it('POST confirm_waiver returns 400 on invalid enrollment_id or course_id', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: { action: 'confirm_waiver', enrollment_id: 'bad', course_id: COURSE_ID },
      }),
      env: {},
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_id');
  });

  it('POST confirm_waiver silently coerces bogus status to "confirmed" and truncates note to 500 chars', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    let capturedPayload = null;
    sb.from.mockReturnValue({
      upsert: (payload) => {
        capturedPayload = payload;
        return {
          select: () => ({
            single: vi.fn().mockResolvedValue({ data: { id: 'w-1', ...payload }, error: null }),
          }),
        };
      },
    });
    const longNote = 'A'.repeat(650);
    const res = await enrPost({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'POST',
        body: {
          action: 'confirm_waiver',
          enrollment_id: ENR_ID,
          course_id: COURSE_ID,
          status: 'bogus_reject_typo',
          note: `  ${longNote}  `,
        },
      }),
      env: {},
    });
    expect(res.status).toBe(200);
    // Proves real bug: bogus status typo accidentally becomes 'confirmed'!
    expect(capturedPayload.status).toBe('confirmed');
    expect(capturedPayload.note.length).toBe(500);
  });

  // ── PATCH select_track ──
  it('PATCH select_track returns 403 for another user enrollment', async () => {
    sb.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: ENR_ID, user_id: 'other-user', cohort_id: COHORT_ID, status: 'active' },
            error: null,
          }),
        }),
      }),
    });
    const res = await enrPatch({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'PATCH',
        body: { action: 'select_track', id: ENR_ID, track: 'research' },
      }),
      env: {},
    });
    expect(res.status).toBe(403);
  });

  it('PATCH select_track returns 400 for invalid track', async () => {
    const res = await enrPatch({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'PATCH',
        body: { action: 'select_track', id: ENR_ID, track: 'hacking' },
      }),
      env: {},
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_track');
  });

  it('PATCH select_track returns 400 for unavailable track in cohort', async () => {
    sb.from.mockImplementation((table) => {
      if (table === 'fellowship_enrollments') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: ENR_ID, user_id: 'fellow-1', cohort_id: COHORT_ID, status: 'active' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: COHORT_ID, available_tracks: ['research'], track_deadline_at: '2099-01-01T00:00:00Z' },
              error: null,
            }),
          }),
        }),
      };
    });
    const res = await enrPatch({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'PATCH',
        body: { action: 'select_track', id: ENR_ID, track: 'health_education' },
      }),
      env: {},
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('track_not_available');
  });

  it('PATCH select_track returns 409 past track_deadline_at', async () => {
    sb.from.mockImplementation((table) => {
      if (table === 'fellowship_enrollments') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: ENR_ID, user_id: 'fellow-1', cohort_id: COHORT_ID, status: 'active' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: COHORT_ID, available_tracks: ['research', 'health_education'], track_deadline_at: '2020-01-01T00:00:00Z' },
              error: null,
            }),
          }),
        }),
      };
    });
    const res = await enrPatch({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'PATCH',
        body: { action: 'select_track', id: ENR_ID, track: 'research' },
      }),
      env: {},
    });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('track_deadline_passed');
  });

  it('PATCH select_track returns 200 for valid choice before deadline (and exposes no status check on withdrawn fellow)', async () => {
    let updatedPayload = null;
    sb.from.mockImplementation((table) => {
      if (table === 'fellowship_enrollments') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: ENR_ID, user_id: 'fellow-1', cohort_id: COHORT_ID, status: 'withdrawn' },
                error: null,
              }),
            }),
          }),
          update: (p) => {
            updatedPayload = p;
            return {
              eq: () => ({
                select: () => ({
                  single: vi.fn().mockResolvedValue({ data: { id: ENR_ID, ...p }, error: null }),
                }),
              }),
            };
          },
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: COHORT_ID, available_tracks: ['research', 'health_education'], track_deadline_at: '2099-01-01T00:00:00Z' },
              error: null,
            }),
          }),
        }),
      };
    });
    const res = await enrPatch({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'PATCH',
        body: { action: 'select_track', id: ENR_ID, track: 'research' },
      }),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(updatedPayload.track).toBe('research');
    expect(typeof updatedPayload.track_selected_at).toBe('string');
  });

  // ── PATCH update_status ──
  it('PATCH update_status returns 403 for non-manager', async () => {
    const res = await enrPatch({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'PATCH',
        body: { action: 'update_status', id: ENR_ID, status: 'graduated' },
      }),
      env: {},
    });
    expect(res.status).toBe(403);
  });

  it('PATCH update_status returns 400 for invalid status', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    const res = await enrPatch({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'PATCH',
        body: { action: 'update_status', id: ENR_ID, status: 'super_graduated' },
      }),
      env: {},
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_status');
  });

  it('PATCH update_status graduated sets graduated_at and NEVER touches network_memberships', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    const touched = [];
    let capturedUpdates = null;
    sb.from.mockImplementation((table) => {
      touched.push(table);
      return {
        update: (u) => {
          capturedUpdates = u;
          return {
            eq: () => ({
              select: () => ({
                single: vi.fn().mockResolvedValue({ data: { id: ENR_ID, ...u }, error: null }),
              }),
            }),
          };
        },
      };
    });
    const res = await enrPatch({
      request: makeReq('https://climamedix.org/api/fellowship-enrollments', {
        method: 'PATCH',
        body: { action: 'update_status', id: ENR_ID, status: 'graduated' },
      }),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(capturedUpdates.status).toBe('graduated');
    expect(typeof capturedUpdates.graduated_at).toBe('string');
    expect(touched).toEqual(['fellowship_enrollments']);
    expect(touched).not.toContain('network_memberships');
  });
});

describe('Red-Team: CourseReuseLinker.jsx', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('handles empty courses / fetch failure gracefully and shows empty state', async () => {
    mockFetchCourses.mockRejectedValue(new Error('network down'));
    render(
      <CourseReuseLinker
        cohort={{ id: COHORT_ID, cohort_label: '2027', course_requirements: [] }}
        lang="en"
      />,
    );
    expect(await screen.findByText('No linked courses yet.')).toBeInTheDocument();
    // Link Course button remains disabled when no course selected
    expect(screen.getByRole('button', { name: 'Link Course' })).toBeDisabled();
    // No error banner shown because fetchCourses error is silently swallowed
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows error banner on duplicate link error (409 conflict)', async () => {
    mockFetchCourses.mockResolvedValue([{ id: COURSE_ID, title_en: 'Climate Epi 101' }]);
    mockFellowshipAction.mockRejectedValue(new Error('conflict'));
    render(
      <CourseReuseLinker
        cohort={{ id: COHORT_ID, cohort_label: '2027', course_requirements: [] }}
        lang="en"
      />,
    );
    const select = await screen.findByLabelText('Select course');
    fireEvent.change(select, { target: { value: COURSE_ID } });
    fireEvent.click(screen.getByRole('button', { name: 'Link Course' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('conflict');
  });

  it('unlinks a course and surfaces error state if unlink fails', async () => {
    const onUpdated = vi.fn();
    mockFetchCourses.mockResolvedValue([{ id: COURSE_ID, title_en: 'Climate Epi 101' }]);
    mockRemoveCohortCourse.mockRejectedValueOnce(new Error('unlink_failed'));
    mockRemoveCohortCourse.mockResolvedValueOnce({ ok: true });

    render(
      <CourseReuseLinker
        cohort={{
          id: COHORT_ID,
          cohort_label: '2027',
          course_requirements: [{ id: 'req-1', course_id: COURSE_ID, requirement_type: 'general_required', recognize_prior: true }],
        }}
        lang="en"
        onUpdated={onUpdated}
      />,
    );
    await screen.findAllByText('Climate Epi 101');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('unlink_failed');
    expect(onUpdated).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(onUpdated).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Course unlinked.')).toBeInTheDocument();
  });
});

describe('Red-Team: FellowDashboardPage.jsx', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = { user: { id: 'fellow-1', email: 'fellow@climamedix.org' }, userProfile: { full_name: 'Dr. Test' } };
  });

  it('renders guest view and navigates to auth', () => {
    mockAuthState = { user: null, userProfile: null };
    const onNavigate = vi.fn();
    render(<FellowDashboardPage lang="en" onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Log In' }));
    expect(onNavigate).toHaveBeenCalledWith('auth');
  });

  it('renders empty state and navigates to fellowships', async () => {
    mockFetchMyFellowshipEnrollments.mockResolvedValue([]);
    const onNavigate = vi.fn();
    render(<FellowDashboardPage lang="en" onNavigate={onNavigate} />);
    expect(await screen.findByText(/not enrolled in any fellowship cohort/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Explore Fellowships' }));
    expect(onNavigate).toHaveBeenCalledWith('fellowships');
  });

  it('shows role=alert error banner when track selection fails', async () => {
    mockFetchMyFellowshipEnrollments.mockResolvedValue([{
      id: ENR_ID,
      status: 'active',
      track: null,
      cohort: {
        cohort_label: '2027',
        available_tracks: ['research', 'health_education'],
        fellowship: { name_en: 'Climate Health Fellowship' },
        course_requirements: [],
      },
      waivers: [],
    }]);
    mockSelectFellowshipTrack.mockRejectedValue(new Error('track_deadline_passed'));
    render(<FellowDashboardPage lang="en" onNavigate={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Scientific Research Track' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('track_deadline_passed');
  });

  it('renders Arabic RTL layout and translated labels', async () => {
    mockFetchMyFellowshipEnrollments.mockResolvedValue([{
      id: ENR_ID,
      status: 'active',
      track: 'research',
      cohort: {
        cohort_label: '2027',
        available_tracks: ['research', 'health_education'],
        fellowship: { name_ar: 'زمالة صحة المناخ' },
        course_requirements: [],
      },
      waivers: [],
    }]);
    render(<FellowDashboardPage lang="ar" onNavigate={vi.fn()} />);
    const main = await screen.findByRole('main');
    expect(main.getAttribute('dir')).toBe('rtl');
    expect(await screen.findByText('زمالة صحة المناخ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'مسار البحث العلمي' })).toBeInTheDocument();
  });
});

describe('Red-Team: MyDashboardPage.jsx', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = { user: { id: 'user-1', email: 'u@climamedix.org' }, userProfile: { full_name: 'Dr. Unified' } };
  });

  it('renders guest view and navigates to auth', () => {
    mockAuthState = { user: null, userProfile: null };
    const onNavigate = vi.fn();
    render(<MyDashboardPage lang="en" onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Log In' }));
    expect(onNavigate).toHaveBeenCalledWith('auth');
  });

  it('survives partial API failures without crashing and defaults to not_member CTA', async () => {
    mockFetchEnrollments.mockRejectedValue(new Error('lms down'));
    mockFetchMyApplications.mockResolvedValue([{ id: 'a1' }, { id: 'a2' }]);
    mockFetchMyFellowshipEnrollments.mockRejectedValue(new Error('fellowships down'));
    mockGetMyMembership.mockRejectedValue(new Error('network down'));

    const onNavigate = vi.fn();
    render(<MyDashboardPage lang="en" onNavigate={onNavigate} />);
    expect(await screen.findByText(/Enrolled courses: 0/i)).toBeInTheDocument();
    expect(screen.getByText(/Applications: 2 · Active fellowships: 0/i)).toBeInTheDocument();
    expect(screen.getByText(/Membership status: Not a member/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Apply for Community' }));
    expect(onNavigate).toHaveBeenCalledWith('network-membership');
  });

  it('routes approved community member to network-community', async () => {
    mockFetchEnrollments.mockResolvedValue([{ id: 'c1' }]);
    mockFetchMyApplications.mockResolvedValue([]);
    mockFetchMyFellowshipEnrollments.mockResolvedValue([]);
    mockGetMyMembership.mockResolvedValue({ membership: { status: 'approved' } });

    const onNavigate = vi.fn();
    render(<MyDashboardPage lang="en" onNavigate={onNavigate} />);
    const btn = await screen.findByRole('button', { name: 'Enter Community' });
    fireEvent.click(btn);
    expect(onNavigate).toHaveBeenCalledWith('network-community');
  });
});

describe('Red-Team: Static SQL audit of 20261221i & 20261221j', () => {
  const sqlI = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261221i_fellowship_training.sql'),
    'utf8',
  );
  const sqlJ = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261221j_community_workspaces.sql'),
    'utf8',
  );

  it('flags archived->published bypass and missing member-deletion trigger in 20261221j', () => {
    // Only fires when old.status = 'forming' (not archived!)
    expect(sqlJ).toMatch(/old\.status\s*=\s*'forming'/i);
    // No trigger protects research_project_members DELETE/UPDATE after activation
    expect(sqlJ).not.toMatch(/create\s+trigger\s+.*on\s+public\.research_project_members/i);
  });

  it('flags missing reviewer_id and self-approval check in enforce_nabd_akhdar_gates', () => {
    expect(sqlJ).toMatch(/new\.stage\s*>=\s*5\s+and\s+new\.stage4_approved_at\s+is\s+null/i);
    expect(sqlJ).toMatch(/new\.stage\s*>=\s*7\s+and\s+new\.stage6_approved_at\s+is\s+null/i);
    expect(sqlJ).not.toMatch(/stage4_reviewer_id\s+is\s+null/i);
    expect(sqlJ).not.toMatch(/stage6_reviewer_id\s+is\s+null/i);
  });

  it('flags self-referential RLS policy on research_project_members', () => {
    expect(sqlJ).toMatch(/on\s+public\.research_project_members\s+for\s+select/i);
    expect(sqlJ).toMatch(/from\s+public\.research_project_members\s+m\s+where\s+m\.project_id\s*=\s*research_project_members\.project_id/i);
  });

  it('confirms RLS enabled on all Step 8 tables in 20261221i', () => {
    for (const tbl of [
      'fellowship_sessions',
      'fellowship_attendance',
      'fellowship_assignments',
      'fellowship_submissions',
      'fellowship_course_waivers',
    ]) {
      expect(sqlI).toMatch(new RegExp(`alter\\s+table\\s+public\\.${tbl}\\s+enable\\s+row\\s+level\\s+security`, 'i'));
    }
  });
});
