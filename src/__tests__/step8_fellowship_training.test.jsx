import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';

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

const MOCK_USER = { id: 'fellow-1', email: 'fellow@climamedix.org' };
vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({ user: MOCK_USER }),
}));

const mockFetchMyEnrollments = vi.fn();
const mockSelectTrack = vi.fn();
vi.mock('../features/fellowships/fellowshipsService', () => ({
  fetchMyFellowshipEnrollments: (...args) => mockFetchMyEnrollments(...args),
  selectFellowshipTrack: (...args) => mockSelectTrack(...args),
}));

const {
  onRequestGet: enrGet,
  onRequestPost: enrPost,
  onRequestPatch: enrPatch,
} = await import('../../functions/api/fellowship-enrollments.js');
const { FellowDashboardPage } = await import('../features/fellowships/FellowDashboardPage.jsx');
const { getViewFromPath, isKnownPath } = await import('../AppRouter.jsx');

const COHORT_ID = '11111111-1111-1111-1111-111111111111';
const APP_ID = '22222222-2222-2222-2222-222222222222';
const ENR_ID = '33333333-3333-3333-3333-333333333333';
const COURSE_ID = '44444444-4444-4444-4444-444444444444';

function makeReq(url, { method = 'GET', body } = {}) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('Step 8 — Fellowship Training & 2-Track Pipeline', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue({ id: 'fellow-1', email: 'fellow@climamedix.org' });
    mockHasNetworkPermission.mockResolvedValue(false);
    sb = { from: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  it('registers /fellowship/dashboard in AppRouter', () => {
    expect(getViewFromPath('/fellowship/dashboard')).toBe('fellow-dashboard');
    expect(isKnownPath('/fellowship/dashboard')).toBe(true);
  });

  it('GET ?cohort_id=... returns 403 for non-manager', async () => {
    const res = await enrGet({
      request: makeReq(`https://climamedix.org/api/fellowship-enrollments?cohort_id=${COHORT_ID}`),
      env: {},
    });
    expect(res.status).toBe(403);
  });

  it('POST enroll_from_application rejects unaccepted application (409)', async () => {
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

  it('PATCH select_track blocks after deadline (409)', async () => {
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

  it('PATCH update_status graduated does NOT touch network_memberships', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    const touchedTables = [];
    sb.from.mockImplementation((table) => {
      touchedTables.push(table);
      return {
        update: () => ({
          eq: () => ({
            select: () => ({
              single: vi.fn().mockResolvedValue({ data: { id: ENR_ID, status: 'graduated' }, error: null }),
            }),
          }),
        }),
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
    expect(touchedTables).toEqual(['fellowship_enrollments']);
    expect(touchedTables).not.toContain('network_memberships');
  });

  it('FellowDashboardPage shows no-auto-Community notice and lets fellow pick a track', async () => {
    mockFetchMyEnrollments.mockResolvedValue([{
      id: ENR_ID,
      status: 'active',
      track: null,
      cohort: {
        cohort_label: '2027',
        available_tracks: ['research', 'health_education'],
        fellowship: { name_en: 'Climate Health Fellowship' },
        course_requirements: [{ id: 'r1', course_id: COURSE_ID }],
      },
      waivers: [{ id: 'w1', course_id: COURSE_ID, status: 'confirmed' }],
    }]);
    mockSelectTrack.mockResolvedValue({ id: ENR_ID, track: 'research' });

    render(<FellowDashboardPage lang="en" onNavigate={vi.fn()} />);
    expect(await screen.findByText('Climate Health Fellowship')).toBeInTheDocument();
    expect(screen.getByText(/does not auto-activate Community membership/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Scientific Research Track' }));
    await waitFor(() => expect(mockSelectTrack).toHaveBeenCalledWith(ENR_ID, 'research'));
  });
});

