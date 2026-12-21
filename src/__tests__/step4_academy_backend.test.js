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

const { onRequestGet, onRequestPost, onRequestOptions } = await import('../../functions/api/academy-enroll.js');
const { onRequestPatch: fellowshipsPatch } = await import('../../functions/api/fellowships.js');

const COURSE_ID = '11111111-1111-1111-1111-111111111111';
const PREREQ_ID = '22222222-2222-2222-2222-222222222222';
const DISC_ID = '33333333-3333-3333-3333-333333333333';
const USER = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', email: 'student@climamedix.org' };

function makeReq(url, { method = 'GET', body } = {}) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

describe('Step 4 — /api/academy-enroll', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue(USER);
    sb = {
      rpc: vi.fn(),
      from: vi.fn(),
    };
    mockAdminClient.mockReturnValue(sb);
  });

  it('OPTIONS returns 204 CORS headers', async () => {
    const res = await onRequestOptions();
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Methods')).toContain('POST');
  });

  it('GET returns 401 when unauthenticated', async () => {
    mockGetCaller.mockResolvedValue(null);
    const res = await onRequestGet({
      request: makeReq(`https://climamedix.org/api/academy-enroll?course_id=${COURSE_ID}`),
      env: {},
    });
    expect(res.status).toBe(401);
  });

  it('GET returns 400 on invalid course_id UUID', async () => {
    const res = await onRequestGet({
      request: makeReq('https://climamedix.org/api/academy-enroll?course_id=not-a-uuid'),
      env: {},
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_course_id');
  });

  it('GET returns eligibility from can_enroll_in_course RPC', async () => {
    sb.rpc.mockResolvedValue({
      data: { allowed: false, reason: 'prerequisites_not_met', missing_prerequisites: [PREREQ_ID] },
      error: null,
    });
    const res = await onRequestGet({
      request: makeReq(`https://climamedix.org/api/academy-enroll?course_id=${COURSE_ID}`),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(sb.rpc).toHaveBeenCalledWith('can_enroll_in_course', {
      p_user_id: USER.id,
      p_course_id: COURSE_ID,
    });
    expect((await res.json()).eligibility.missing_prerequisites).toEqual([PREREQ_ID]);
  });

  it('POST returns 401 when unauthenticated', async () => {
    mockGetCaller.mockResolvedValue(null);
    const res = await onRequestPost({
      request: makeReq('https://climamedix.org/api/academy-enroll', { method: 'POST', body: { course_id: COURSE_ID } }),
      env: {},
    });
    expect(res.status).toBe(401);
  });

  it('POST returns 400 on invalid UUID', async () => {
    const res = await onRequestPost({
      request: makeReq('https://climamedix.org/api/academy-enroll', { method: 'POST', body: { course_id: 'bad' } }),
      env: {},
    });
    expect(res.status).toBe(400);
  });

  it('POST returns 200 already_enrolled without re-inserting', async () => {
    const existing = { id: 'enr-1', user_id: USER.id, course_id: COURSE_ID, status: 'active' };
    sb.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: existing, error: null }) }),
        }),
      }),
    });
    const res = await onRequestPost({
      request: makeReq('https://climamedix.org/api/academy-enroll', { method: 'POST', body: { course_id: COURSE_ID } }),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ enrollment: existing, already_enrolled: true });
    expect(sb.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['course_not_found', 404, {}],
    ['fellowship_only', 403, {}],
    ['course_unpublished', 403, {}],
    ['prerequisites_not_met', 409, { missing_prerequisites: [PREREQ_ID] }],
    ['payment_required', 402, { price_cents: 4900, currency: 'USD' }],
  ])('POST maps guard reason %s -> HTTP %i', async (reason, expectedStatus, extra) => {
    sb.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
        }),
      }),
    });
    sb.rpc.mockResolvedValue({
      data: { allowed: false, reason, ...extra },
      error: null,
    });
    const res = await onRequestPost({
      request: makeReq('https://climamedix.org/api/academy-enroll', { method: 'POST', body: { course_id: COURSE_ID } }),
      env: {},
    });
    expect(res.status).toBe(expectedStatus);
    const json = await res.json();
    expect(json.error).toBe(reason);
    if (extra.missing_prerequisites) expect(json.missing_prerequisites).toEqual(extra.missing_prerequisites);
    if (extra.price_cents) expect(json.price_cents).toBe(extra.price_cents);
  });

  it('POST inserts enrollment and returns 201 when allowed', async () => {
    const created = { id: 'enr-new', user_id: USER.id, course_id: COURSE_ID, status: 'active' };
    sb.from.mockReturnValue({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
        }),
      }),
      insert: () => ({
        select: () => ({ single: vi.fn().mockResolvedValue({ data: created, error: null }) }),
      }),
    });
    sb.rpc.mockResolvedValue({ data: { allowed: true, reason: 'ok' }, error: null });

    const res = await onRequestPost({
      request: makeReq('https://climamedix.org/api/academy-enroll', { method: 'POST', body: { course_id: COURSE_ID } }),
      env: {},
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ enrollment: created, already_enrolled: false });
  });
});

describe('Step 4 — /api/fellowships PATCH update_discipline', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue(USER);
    sb = { from: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  it('returns 401 when unauthenticated (even with empty body)', async () => {
    mockGetCaller.mockResolvedValue(null);
    const res = await fellowshipsPatch({
      request: makeReq('https://climamedix.org/api/fellowships', { method: 'PATCH', body: {} }),
      env: {},
    });
    expect(res.status).toBe(401);
  });

  it('returns 403 when caller lacks manage:disciplines', async () => {
    mockHasNetworkPermission.mockImplementation(async (_sb, _uid, perm) => perm === 'manage:fellowships');
    const res = await fellowshipsPatch({
      request: makeReq('https://climamedix.org/api/fellowships', {
        method: 'PATCH',
        body: { action: 'update_discipline', id: DISC_ID, name_en: 'Public Health' },
      }),
      env: {},
    });
    expect(res.status).toBe(403);
  });

  it('updates discipline with manage:disciplines (without manage:fellowships)', async () => {
    mockHasNetworkPermission.mockImplementation(async (_sb, _uid, perm) => perm === 'manage:disciplines');
    const updated = { id: DISC_ID, slug: 'public-health', name_ar: 'الصحة العامة', name_en: 'Public Health', is_active: true };
    const updateMock = vi.fn().mockReturnValue({
      eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: updated, error: null }) }) }),
    });
    sb.from.mockReturnValue({ update: updateMock });

    const res = await fellowshipsPatch({
      request: makeReq('https://climamedix.org/api/fellowships', {
        method: 'PATCH',
        body: { action: 'update_discipline', id: DISC_ID, name_ar: 'الصحة العامة', name_en: 'Public Health', slug: 'Public Health!' },
      }),
      env: {},
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ discipline: updated });
    expect(updateMock).toHaveBeenCalledWith({
      name_ar: 'الصحة العامة',
      name_en: 'Public Health',
      slug: 'public-health',
    });
  });

  it('returns 409 on duplicate slug (23505)', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockReturnValue({
      update: () => ({
        eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } }) }) }),
      }),
    });
    const res = await fellowshipsPatch({
      request: makeReq('https://climamedix.org/api/fellowships', {
        method: 'PATCH',
        body: { action: 'update_discipline', id: DISC_ID, slug: 'medicine' },
      }),
      env: {},
    });
    expect(res.status).toBe(409);
  });

  it('returns 404 when discipline does not exist (PGRST116)', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    sb.from.mockReturnValue({
      update: () => ({
        eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST116' } }) }) }),
      }),
    });
    const res = await fellowshipsPatch({
      request: makeReq('https://climamedix.org/api/fellowships', {
        method: 'PATCH',
        body: { action: 'update_discipline', id: DISC_ID, is_active: false },
      }),
      env: {},
    });
    expect(res.status).toBe(404);
  });

  it('rejects non-string name_ar and ignores empty/null sort_order', async () => {
    mockHasNetworkPermission.mockResolvedValue(true);
    const badNameRes = await fellowshipsPatch({
      request: makeReq('https://climamedix.org/api/fellowships', {
        method: 'PATCH',
        body: { action: 'update_discipline', id: DISC_ID, name_ar: { bad: 1 } },
      }),
      env: {},
    });
    expect(badNameRes.status).toBe(400);

    const emptyOrderRes = await fellowshipsPatch({
      request: makeReq('https://climamedix.org/api/fellowships', {
        method: 'PATCH',
        body: { action: 'update_discipline', id: DISC_ID, sort_order: '' },
      }),
      env: {},
    });
    expect(emptyOrderRes.status).toBe(400);
    expect((await emptyOrderRes.json()).error).toBe('no_updates_provided');
  });
});

