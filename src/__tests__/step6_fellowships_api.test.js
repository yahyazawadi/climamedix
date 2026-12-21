import { describe, it, expect, vi, beforeEach } from 'vitest';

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

const { getViewFromPath, getPathFromView, isKnownPath } = await import('../AppRouter.jsx');
const {
  onRequestGet: appsGet,
  onRequestPost: appsPost,
  onRequestPatch: appsPatch,
} = await import('../../functions/api/fellowship-applications.js');
const {
  onRequestPatch: fellowshipsPatch,
  onRequestPost: fellowshipsPost,
} = await import('../../functions/api/fellowships.js');

const COHORT_ID = '11111111-1111-1111-1111-111111111111';
const APP_ID = '22222222-2222-2222-2222-222222222222';
const APP_ID_2 = '33333333-3333-3333-3333-333333333333';
const DISC_ID = '44444444-4444-4444-4444-444444444444';
const USER = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', email: 'applicant@climamedix.org' };

function makeReq(url, { method = 'GET', body } = {}) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('Step 6 — Fellowships Route Split (AppRouter)', () => {
  it('keeps /fellows separate from /fellowships and /admin/fellowships', () => {
    expect(getViewFromPath('/fellows')).toBe('fellows');
    expect(getViewFromPath('/fellowships')).toBe('fellowships');
    expect(getViewFromPath('/admin/fellowships')).toBe('admin-fellowships');

    expect(getPathFromView('fellows')).toBe('/fellows');
    expect(getPathFromView('fellowships')).toBe('/fellowships');
    expect(getPathFromView('admin-fellowships')).toBe('/admin/fellowships');

    expect(isKnownPath('/fellowships')).toBe(true);
    expect(isKnownPath('/admin/fellowships')).toBe(true);
  });
});

describe('Step 6 — /api/fellowships update_cohort & POST hardening', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue(USER);
    mockHasNetworkPermission.mockResolvedValue(true);
    sb = { from: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  it('update_cohort rejects non-integer and invalid available_seats with 400', async () => {
    for (const bad of ['abc', 12.5, -1]) {
      const res = await fellowshipsPatch({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_cohort', id: COHORT_ID, available_seats: bad },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_available_seats');
    }
  });

  it('update_cohort allows clearing available_seats to null and updating application_schema/tracks', async () => {
    const updateMock = vi.fn().mockReturnValue({
      eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: COHORT_ID }, error: null }) }) }),
    });
    sb.from.mockReturnValue({ update: updateMock });

    const res = await fellowshipsPatch({
      request: makeReq('https://climamedix.org/api/fellowships', {
        method: 'PATCH',
        body: {
          action: 'update_cohort',
          id: COHORT_ID,
          available_seats: null,
          available_tracks: ['research', 'bogus'],
          application_schema: [{ key: 'motivation', type: 'textarea', required: true }],
        },
      }),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalledWith({
      available_seats: null,
      available_tracks: ['research'],
      application_schema: [{ key: 'motivation', type: 'textarea', required: true }],
    });
  });

  it('create_discipline checks getCaller once and maps 23505 to 409', async () => {
    sb.from.mockReturnValue({
      insert: () => ({
        select: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } }) }),
      }),
    });
    const res = await fellowshipsPost({
      request: makeReq('https://climamedix.org/api/fellowships', {
        method: 'POST',
        body: { action: 'create_discipline', name_ar: 'طب', name_en: 'Medicine' },
      }),
      env: {},
    });
    expect(res.status).toBe(409);
    expect(mockGetCaller).toHaveBeenCalledTimes(1);
  });
});

describe('Step 6 — /api/fellowship-applications', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue(USER);
    mockHasNetworkPermission.mockResolvedValue(false);
    sb = { from: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  it('GET returns 401 when unauthenticated', async () => {
    mockGetCaller.mockResolvedValue(null);
    const res = await appsGet({
      request: makeReq('https://climamedix.org/api/fellowship-applications'),
      env: {},
    });
    expect(res.status).toBe(401);
  });

  it('GET ?cohort_id=... returns 403 for non-manager', async () => {
    const res = await appsGet({
      request: makeReq(`https://climamedix.org/api/fellowship-applications?cohort_id=${COHORT_ID}`),
      env: {},
    });
    expect(res.status).toBe(403);
  });

  it('GET ?cohort_id=...&format=csv neutralizes CSV formula injection', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          order: vi.fn().mockResolvedValue({
            data: [{
              id: APP_ID,
              cohort_id: COHORT_ID,
              user_id: USER.id,
              discipline_id: DISC_ID,
              status: 'submitted',
              score: 90,
              submitted_at: '2026-12-21T00:00:00Z',
              reviewed_at: null,
              internal_notes: '=CMD|calc!A0',
            }],
            error: null,
          }),
        }),
      }),
    });

    const res = await appsGet({
      request: makeReq(`https://climamedix.org/api/fellowship-applications?cohort_id=${COHORT_ID}&format=csv`),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/csv');
    const csv = await res.text();
    expect(csv).toContain("\"'=CMD|calc!A0\"");
  });

  it('POST returns 409 duplicate_application when non-draft already exists', async () => {
    sb.from.mockImplementation((table) => {
      if (table === 'fellowship_cohorts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: COHORT_ID, status: 'open', application_deadline: null },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { id: APP_ID, status: 'submitted' }, error: null }),
            }),
          }),
        }),
      };
    });

    const res = await appsPost({
      request: makeReq('https://climamedix.org/api/fellowship-applications', {
        method: 'POST',
        body: { cohort_id: COHORT_ID, responses: { motivation: 'Hi' }, status: 'submitted' },
      }),
      env: {},
    });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('duplicate_application');
  });

  it('POST upgrades existing draft to submitted', async () => {
    const updateMock = vi.fn().mockReturnValue({
      eq: () => ({
        eq: () => ({
          select: () => ({
            single: vi.fn().mockResolvedValue({ data: { id: APP_ID, status: 'submitted' }, error: null }),
          }),
        }),
      }),
    });
    sb.from.mockImplementation((table) => {
      if (table === 'fellowship_cohorts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: COHORT_ID, status: 'open', application_deadline: null },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { id: APP_ID, status: 'draft' }, error: null }),
            }),
          }),
        }),
        update: updateMock,
      };
    });

    const res = await appsPost({
      request: makeReq('https://climamedix.org/api/fellowship-applications', {
        method: 'POST',
        body: { cohort_id: COHORT_ID, discipline_id: DISC_ID, responses: { q1: 'yes' }, status: 'submitted' },
      }),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(updateMock).toHaveBeenCalled();
  });

  it('PATCH bulk_status rejects invalid score/non-manager and updates valid IDs for manager', async () => {
    const denied = await appsPatch({
      request: makeReq('https://climamedix.org/api/fellowship-applications', {
        method: 'PATCH',
        body: { action: 'bulk_status', ids: [APP_ID], status: 'accepted' },
      }),
      env: {},
    });
    expect(denied.status).toBe(403);

    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockReturnValue({
      update: () => ({
        in: () => ({
          in: () => ({
            select: vi.fn().mockResolvedValue({
              data: [{ id: APP_ID, status: 'accepted' }, { id: APP_ID_2, status: 'accepted' }],
              error: null,
            }),
          }),
        }),
      }),
    });
    const ok = await appsPatch({
      request: makeReq('https://climamedix.org/api/fellowship-applications', {
        method: 'PATCH',
        body: { action: 'bulk_status', ids: [APP_ID, APP_ID_2], status: 'accepted' },
      }),
      env: {},
    });
    expect(ok.status).toBe(200);
    expect((await ok.json()).count).toBe(2);
  });
});

