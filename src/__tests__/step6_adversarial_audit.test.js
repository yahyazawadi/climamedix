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
  onRequestPost: fellowshipsPost,
  onRequestPatch: fellowshipsPatch,
} = await import('../../functions/api/fellowships.js');
const {
  onRequestGet: appsGet,
  onRequestPost: appsPost,
  onRequestPatch: appsPatch,
} = await import('../../functions/api/fellowship-applications.js');

const COHORT_ID = '11111111-1111-1111-1111-111111111111';
const FELLOWSHIP_ID = '55555555-5555-5555-5555-555555555555';
const APP_ID = '22222222-2222-2222-2222-222222222222';
const APP_ID_2 = '33333333-3333-3333-3333-333333333333';
const DISC_ID = '44444444-4444-4444-4444-444444444444';
const USER = { id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', email: 'applicant@climamedix.org' };
const OTHER_USER_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

function makeReq(url, { method = 'GET', body, rawBody } = {}) {
  const init = {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
  };
  if (rawBody !== undefined) {
    init.body = rawBody;
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  return new Request(url, init);
}

describe('Step 6 Adversarial Audit — AppRouter Route Split', () => {
  it('routes /fellows, /fellowships, and /admin/fellowships distinctly', () => {
    expect(getViewFromPath('/fellows')).toBe('fellows');
    expect(getViewFromPath('/fellowships')).toBe('fellowships');
    expect(getViewFromPath('/admin/fellowships')).toBe('admin-fellowships');

    expect(getPathFromView('fellows')).toBe('/fellows');
    expect(getPathFromView('fellowships')).toBe('/fellowships');
    expect(getPathFromView('admin-fellowships')).toBe('/admin/fellowships');
  });

  it('handles trailing slashes for fellowship-related routes', () => {
    expect(getViewFromPath('/fellows/')).toBe('fellows');
    expect(getViewFromPath('/fellowships/')).toBe('fellowships');
    expect(getViewFromPath('/admin/fellowships/')).toBe('admin-fellowships');
    expect(getViewFromPath('/programs/fellowships/')).toBe('fellowships');
    expect(getViewFromPath('/alumni/')).toBe('fellows');

    expect(isKnownPath('/fellows/')).toBe(true);
    expect(isKnownPath('/fellowships/')).toBe(true);
    expect(isKnownPath('/admin/fellowships/')).toBe(true);
    expect(isKnownPath('/programs/fellowships/')).toBe(true);
    expect(isKnownPath('/alumni/')).toBe(true);
  });

  it('resolves aliases /programs/fellowships and /alumni', () => {
    expect(getViewFromPath('/programs/fellowships')).toBe('fellowships');
    expect(getViewFromPath('/alumni')).toBe('fellows');
  });

  it('falls back to newhome and reports unknown for /fellowships/foo', () => {
    expect(getViewFromPath('/fellowships/foo')).toBe('newhome');
    expect(isKnownPath('/fellowships/foo')).toBe(false);
    // Double trailing slash is not normalized past a single slash
    expect(getViewFromPath('/fellowships//')).toBe('newhome');
    expect(isKnownPath('/fellowships//')).toBe(false);
  });
});

describe('Step 6 Adversarial Audit — /api/fellowships', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue(USER);
    mockHasNetworkPermission.mockResolvedValue(true);
    sb = { from: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  describe('POST create_discipline', () => {
    it('rejects non-string name_ar / name_en with 400', async () => {
      for (const bad of [123, {}, [], null, true]) {
        const res = await fellowshipsPost({
          request: makeReq('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_discipline', name_ar: bad, name_en: 'Medicine' },
          }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('discipline_fields_required');
      }
    });

    it('rejects duplicate discipline (23505) with 409', async () => {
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
      expect((await res.json()).error).toBe('conflict');
    });

    it('rejects slug composed solely of symbols with 400', async () => {
      const res = await fellowshipsPost({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: { action: 'create_discipline', name_ar: 'طب', name_en: 'Medicine', slug: '!!!@@@' },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('discipline_fields_required');
    });

    it('silently truncates float sort_order via Math.trunc and accepts non-string slug coercion (audit finding)', async () => {
      const insertMock = vi.fn().mockReturnValue({
        select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: DISC_ID }, error: null }) }),
      });
      sb.from.mockReturnValue({ insert: insertMock });

      const res = await fellowshipsPost({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: { action: 'create_discipline', name_ar: 'طب', name_en: 'Medicine', slug: 12345, sort_order: 3.9 },
        }),
        env: {},
      });
      expect(res.status).toBe(201);
      expect(insertMock).toHaveBeenCalledWith({
        slug: '12345',
        name_ar: 'طب',
        name_en: 'Medicine',
        sort_order: 3,
      });
    });
  });

  describe('POST create_fellowship DB error mapping', () => {
    it.each([
      ['23505', 409, 'conflict'],
      ['23503', 404, 'invalid_reference'],
      ['22P02', 400, 'invalid_input'],
    ])('maps Postgres error %s to HTTP %d (%s)', async (code, status, errKey) => {
      sb.from.mockReturnValue({
        insert: () => ({
          select: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: { code } }) }),
        }),
      });
      const res = await fellowshipsPost({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: { action: 'create_fellowship', name_ar: 'زمالة', name_en: 'Climate Fellowship' },
        }),
        env: {},
      });
      expect(res.status).toBe(status);
      expect((await res.json()).error).toBe(errKey);
    });
  });

  describe('POST create_cohort', () => {
    it('rejects float and negative available_seats with 400', async () => {
      for (const bad of [2.5, -1, -100, 'abc', 'Infinity']) {
        const res = await fellowshipsPost({
          request: makeReq('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: {
              action: 'create_cohort',
              fellowship_id: FELLOWSHIP_ID,
              cohort_label: '2027-Q1',
              available_seats: bad,
            },
          }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('invalid_available_seats');
      }
    });

    it('treats empty string available_seats as null', async () => {
      const insertMock = vi.fn().mockReturnValue({
        select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: COHORT_ID }, error: null }) }),
      });
      sb.from.mockReturnValue({ insert: insertMock });

      const res = await fellowshipsPost({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: {
            action: 'create_cohort',
            fellowship_id: FELLOWSHIP_ID,
            cohort_label: '2027-Q1',
            available_seats: '',
          },
        }),
        env: {},
      });
      expect(res.status).toBe(201);
      expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ available_seats: null }));
    });

    it('AUDIT FINDING: create_cohort does not call mapPgError so 23505/23503/22P02 return 500', async () => {
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      for (const code of ['23505', '23503', '22P02']) {
        sb.from.mockReturnValue({
          insert: () => ({
            select: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: { code } }) }),
          }),
        });
        const res = await fellowshipsPost({
          request: makeReq('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: {
              action: 'create_cohort',
              fellowship_id: FELLOWSHIP_ID,
              cohort_label: '2027-Q1',
            },
          }),
          env: {},
        });
        expect(res.status).toBe(500);
        expect((await res.json()).error).toBe('server_error');
      }
      errSpy.mockRestore();
    });

    it('AUDIT FINDING: create_cohort allows all-bogus available_tracks to persist as []', async () => {
      const insertMock = vi.fn().mockReturnValue({
        select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: COHORT_ID }, error: null }) }),
      });
      sb.from.mockReturnValue({ insert: insertMock });

      const res = await fellowshipsPost({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: {
            action: 'create_cohort',
            fellowship_id: FELLOWSHIP_ID,
            cohort_label: '2027-Q1',
            available_tracks: ['bogus'],
          },
        }),
        env: {},
      });
      expect(res.status).toBe(201);
      expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ available_tracks: [] }));
    });
  });

  describe('PATCH update_cohort', () => {
    it('rejects invalid status with 400', async () => {
      const res = await fellowshipsPatch({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_cohort', id: COHORT_ID, status: 'bogus_status' },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_status');
    });

    it('rejects empty array and non-array available_tracks with 400', async () => {
      for (const bad of [[], ['bogus'], 'research', {}, null, 42]) {
        const res = await fellowshipsPatch({
          request: makeReq('https://climamedix.org/api/fellowships', {
            method: 'PATCH',
            body: { action: 'update_cohort', id: COHORT_ID, available_tracks: bad },
          }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('invalid_tracks');
      }
    });

    it('rejects object/non-array application_schema with 400', async () => {
      for (const bad of [{}, { fields: [] }, '[]', null, 123]) {
        const res = await fellowshipsPatch({
          request: makeReq('https://climamedix.org/api/fellowships', {
            method: 'PATCH',
            body: { action: 'update_cohort', id: COHORT_ID, application_schema: bad },
          }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('invalid_application_schema');
      }
    });

    it('rejects array/non-object completion_rules with 400', async () => {
      for (const bad of [[], 'rules', null, 123, true]) {
        const res = await fellowshipsPatch({
          request: makeReq('https://climamedix.org/api/fellowships', {
            method: 'PATCH',
            body: { action: 'update_cohort', id: COHORT_ID, completion_rules: bad },
          }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('invalid_completion_rules');
      }
    });

    it('clears available_seats to null', async () => {
      const updateMock = vi.fn().mockReturnValue({
        eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: COHORT_ID, available_seats: null }, error: null }) }) }),
      });
      sb.from.mockReturnValue({ update: updateMock });

      const res = await fellowshipsPatch({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_cohort', id: COHORT_ID, available_seats: null },
        }),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(updateMock).toHaveBeenCalledWith({ available_seats: null });
    });

    it.each([
      ['23505', 409, 'conflict'],
      ['PGRST116', 404, 'not_found'],
      ['22P02', 400, 'invalid_input'],
    ])('maps Postgres error %s to HTTP %d (%s)', async (code, status, errKey) => {
      sb.from.mockReturnValue({
        update: () => ({
          eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: { code } }) }) }),
        }),
      });
      const res = await fellowshipsPatch({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_cohort', id: COHORT_ID, status: 'open' },
        }),
        env: {},
      });
      expect(res.status).toBe(status);
      expect((await res.json()).error).toBe(errKey);
    });
  });

  describe('PATCH update_fellowship partial clear', () => {
    it('AUDIT FINDING: clearing only name_ar returns 400 name_required without checking existing name_en', async () => {
      const res = await fellowshipsPatch({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_fellowship', id: FELLOWSHIP_ID, name_ar: '' },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('name_required');
    });

    it('allows clearing name_ar when non-empty name_en is also sent', async () => {
      const updateMock = vi.fn().mockReturnValue({
        eq: () => ({ select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: FELLOWSHIP_ID }, error: null }) }) }),
      });
      sb.from.mockReturnValue({ update: updateMock });

      const res = await fellowshipsPatch({
        request: makeReq('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_fellowship', id: FELLOWSHIP_ID, name_ar: '', name_en: 'Kept EN' },
        }),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(updateMock).toHaveBeenCalledWith({ name_ar: '', name_en: 'Kept EN' });
    });
  });
});

describe('Step 6 Adversarial Audit — /api/fellowship-applications', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue(USER);
    mockHasNetworkPermission.mockResolvedValue(false);
    sb = { from: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  describe('GET', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await appsGet({
        request: makeReq('https://climamedix.org/api/fellowship-applications'),
        env: {},
      });
      expect(res.status).toBe(401);
    });

    it('returns 400 for invalid cohort_id', async () => {
      const res = await appsGet({
        request: makeReq('https://climamedix.org/api/fellowship-applications?cohort_id=not-a-uuid'),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_cohort_id');
    });

    it('returns 403 for non-manager requesting cohort list', async () => {
      const res = await appsGet({
        request: makeReq(`https://climamedix.org/api/fellowship-applications?cohort_id=${COHORT_ID}`),
        env: {},
      });
      expect(res.status).toBe(403);
    });

    it('returns caller own applications when cohort_id is omitted', async () => {
      const ownApps = [{ id: APP_ID, cohort_id: COHORT_ID, status: 'submitted' }];
      const eqMock = vi.fn().mockReturnValue({
        order: vi.fn().mockResolvedValue({ data: ownApps, error: null }),
      });
      sb.from.mockReturnValue({
        select: () => ({ eq: eqMock }),
      });

      const res = await appsGet({
        request: makeReq('https://climamedix.org/api/fellowship-applications'),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(eqMock).toHaveBeenCalledWith('user_id', USER.id);
      expect((await res.json()).applications).toEqual(ownApps);
    });

    it('applies valid status filter and silently ignores bogus status filter', async () => {
      mockHasNetworkPermission.mockResolvedValue(true);
      const eqCalls = [];
      const chain = {
        eq: (k, v) => {
          eqCalls.push([k, v]);
          return chain;
        },
        order: () => chain,
        then: (resolve) => resolve({ data: [], error: null }),
      };
      sb.from.mockReturnValue({ select: () => chain });

      await appsGet({
        request: makeReq(`https://climamedix.org/api/fellowship-applications?cohort_id=${COHORT_ID}&status=accepted`),
        env: {},
      });
      expect(eqCalls).toEqual([
        ['cohort_id', COHORT_ID],
        ['status', 'accepted'],
      ]);

      eqCalls.length = 0;
      await appsGet({
        request: makeReq(`https://climamedix.org/api/fellowship-applications?cohort_id=${COHORT_ID}&status=bogus_status`),
        env: {},
      });
      expect(eqCalls).toEqual([['cohort_id', COHORT_ID]]);
    });

    it('escapes quotes, newlines, and EVERY formula-injection prefix (=, +, -, @, \\t, \\r) in CSV export', async () => {
      mockHasNetworkPermission.mockResolvedValue(true);
      const payloads = [
        '=SUM(A1:A2)',
        '+1+1',
        '-1+1',
        '@SUM(1+1)',
        '\t=CMD|calc!A0',
        '\r=CMD|calc!A0',
        'line1\nline2',
        'he said "hello"',
      ];
      const rows = payloads.map((notes, i) => ({
        id: `00000000-0000-0000-0000-00000000000${i}`,
        cohort_id: COHORT_ID,
        user_id: USER.id,
        discipline_id: DISC_ID,
        status: 'submitted',
        score: 80,
        submitted_at: '2026-12-21T00:00:00Z',
        reviewed_at: null,
        internal_notes: notes,
      }));
      sb.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            order: vi.fn().mockResolvedValue({ data: rows, error: null }),
          }),
        }),
      });

      const res = await appsGet({
        request: makeReq(`https://climamedix.org/api/fellowship-applications?cohort_id=${COHORT_ID}&format=csv`),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toContain('text/csv');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      const csv = await res.text();

      expect(csv).toContain("\"'=SUM(A1:A2)\"");
      expect(csv).toContain("\"'+1+1\"");
      expect(csv).toContain("\"'-1+1\"");
      expect(csv).toContain("\"'@SUM(1+1)\"");
      expect(csv).toContain("\"'\t=CMD|calc!A0\"");
      expect(csv).toContain("\"'\r=CMD|calc!A0\"");
      expect(csv).toContain('"line1\nline2"');
      expect(csv).toContain('"he said ""hello"""');
    });
  });

  describe('POST', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID },
        }),
        env: {},
      });
      expect(res.status).toBe(401);
    });

    it('returns 400 invalid_json for malformed JSON body', async () => {
      const res = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          rawBody: '{not valid json',
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_json');
    });

    it('returns 400 for invalid cohort_id and invalid discipline_id', async () => {
      const badCohort = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: 'bad' },
        }),
        env: {},
      });
      expect(badCohort.status).toBe(400);
      expect((await badCohort.json()).error).toBe('invalid_cohort_id');

      const badDisc = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID, discipline_id: 'bad-disc' },
        }),
        env: {},
      });
      expect(badDisc.status).toBe(400);
      expect((await badDisc.json()).error).toBe('invalid_discipline_id');
    });

    it('coerces non-object and array responses safely to {}', async () => {
      for (const badResponses of [[1, 2, 3], 'hello', 42, null, true]) {
        const insertMock = vi.fn().mockReturnValue({
          select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: APP_ID }, error: null }) }),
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
                eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
              }),
            }),
            insert: insertMock,
          };
        });

        const res = await appsPost({
          request: makeReq('https://climamedix.org/api/fellowship-applications', {
            method: 'POST',
            body: { cohort_id: COHORT_ID, responses: badResponses, status: 'submitted' },
          }),
          env: {},
        });
        expect(res.status).toBe(201);
        expect(insertMock).toHaveBeenCalledWith(expect.objectContaining({ responses: {} }));
      }
    });

    it('returns 404 when cohort is not found', async () => {
      sb.from.mockReturnValue({
        select: () => ({
          eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
        }),
      });
      const res = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID, status: 'submitted' },
        }),
        env: {},
      });
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe('cohort_not_found');
    });

    it('returns 409 for closed or draft cohort', async () => {
      for (const status of ['draft', 'active', 'completed', 'archived']) {
        sb.from.mockReturnValue({
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: COHORT_ID, status, application_deadline: null },
                error: null,
              }),
            }),
          }),
        });
        const res = await appsPost({
          request: makeReq('https://climamedix.org/api/fellowship-applications', {
            method: 'POST',
            body: { cohort_id: COHORT_ID, status: 'draft' },
          }),
          env: {},
        });
        expect(res.status).toBe(409);
        expect((await res.json()).error).toBe('cohort_not_open');
      }
    });

    it('upcoming cohort allows draft (201) but blocks submitted (409)', async () => {
      sb.from.mockImplementation((table) => {
        if (table === 'fellowship_cohorts') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: COHORT_ID, status: 'upcoming', application_deadline: null },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
            }),
          }),
          insert: () => ({
            select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: APP_ID, status: 'draft' }, error: null }) }),
          }),
        };
      });

      const blocked = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID, status: 'submitted' },
        }),
        env: {},
      });
      expect(blocked.status).toBe(409);
      expect((await blocked.json()).error).toBe('cohort_not_open');

      const draftOk = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID, status: 'draft' },
        }),
        env: {},
      });
      expect(draftOk.status).toBe(201);
    });

    it('returns 409 deadline_passed when submitted after deadline', async () => {
      sb.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({
              data: { id: COHORT_ID, status: 'open', application_deadline: '2020-01-01T00:00:00Z' },
              error: null,
            }),
          }),
        }),
      });
      const res = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID, status: 'submitted' },
        }),
        env: {},
      });
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('deadline_passed');
    });

    it('returns 409 duplicate_application when non-draft already exists', async () => {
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
              eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { id: APP_ID, status: 'submitted' }, error: null }) }),
            }),
          }),
        };
      });
      const res = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID, status: 'submitted' },
        }),
        env: {},
      });
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('duplicate_application');
    });

    it('upgrades existing draft to submitted with 200', async () => {
      const updateMock = vi.fn().mockReturnValue({
        eq: () => ({
          select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: APP_ID, status: 'submitted' }, error: null }) }),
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
              eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: { id: APP_ID, status: 'draft' }, error: null }) }),
            }),
          }),
          update: updateMock,
        };
      });
      const res = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID, discipline_id: DISC_ID, responses: { q: 'ans' }, status: 'submitted' },
        }),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(updateMock).toHaveBeenCalledWith(expect.objectContaining({ status: 'submitted' }));
    });

    it('maps concurrent 23505 on insert to 409 duplicate_application', async () => {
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
              eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
            }),
          }),
          insert: () => ({
            select: () => ({ single: vi.fn().mockResolvedValue({ data: null, error: { code: '23505' } }) }),
          }),
        };
      });
      const res = await appsPost({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'POST',
          body: { cohort_id: COHORT_ID, status: 'submitted' },
        }),
        env: {},
      });
      expect(res.status).toBe(409);
      expect((await res.json()).error).toBe('duplicate_application');
    });
  });

  describe('PATCH', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'withdraw', id: APP_ID },
        }),
        env: {},
      });
      expect(res.status).toBe(401);
    });

    it('withdraw: validates id, not found, ownership, rejected/withdrawn guard, and valid 200', async () => {
      const badId = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'withdraw', id: 'bad' },
        }),
        env: {},
      });
      expect(badId.status).toBe(400);

      sb.from.mockReturnValue({
        select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }) }),
      });
      const notFound = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'withdraw', id: APP_ID },
        }),
        env: {},
      });
      expect(notFound.status).toBe(404);

      sb.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: APP_ID, user_id: OTHER_USER_ID, status: 'submitted' }, error: null }),
          }),
        }),
      });
      const forbidden = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'withdraw', id: APP_ID },
        }),
        env: {},
      });
      expect(forbidden.status).toBe(403);

      for (const terminal of ['rejected', 'withdrawn']) {
        sb.from.mockReturnValue({
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { id: APP_ID, user_id: USER.id, status: terminal }, error: null }),
            }),
          }),
        });
        const conflict = await appsPatch({
          request: makeReq('https://climamedix.org/api/fellowship-applications', {
            method: 'PATCH',
            body: { action: 'withdraw', id: APP_ID },
          }),
          env: {},
        });
        expect(conflict.status).toBe(409);
        expect((await conflict.json()).error).toBe('cannot_withdraw');
      }

      sb.from.mockReturnValue({
        select: () => ({
          eq: () => ({
            maybeSingle: vi.fn().mockResolvedValue({ data: { id: APP_ID, user_id: USER.id, status: 'submitted' }, error: null }),
          }),
        }),
        update: () => ({
          eq: () => ({
            select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: APP_ID, status: 'withdrawn' }, error: null }) }),
          }),
        }),
      });
      const ok = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'withdraw', id: APP_ID },
        }),
        env: {},
      });
      expect(ok.status).toBe(200);
      expect((await ok.json()).application.status).toBe('withdrawn');
    });

    it('review: enforces manager permission, status, score bounds, null clear, and internal_notes truncation', async () => {
      const denied = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'review', id: APP_ID, status: 'accepted' },
        }),
        env: {},
      });
      expect(denied.status).toBe(403);

      mockHasNetworkPermission.mockResolvedValue(true);

      const badStatus = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'review', id: APP_ID, status: 'draft' },
        }),
        env: {},
      });
      expect(badStatus.status).toBe(400);
      expect((await badStatus.json()).error).toBe('invalid_status');

      for (const badScore of [-0.1, 100.1, 'NaN', 'abc', 'Infinity']) {
        const res = await appsPatch({
          request: makeReq('https://climamedix.org/api/fellowship-applications', {
            method: 'PATCH',
            body: { action: 'review', id: APP_ID, score: badScore },
          }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('invalid_score');
      }

      const updateMock = vi.fn().mockReturnValue({
        eq: () => ({
          select: () => ({ single: vi.fn().mockResolvedValue({ data: { id: APP_ID, score: null }, error: null }) }),
        }),
      });
      sb.from.mockReturnValue({ update: updateMock });

      const longNotes = 'x'.repeat(5000);
      const ok = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'review', id: APP_ID, status: 'under_review', score: null, internal_notes: longNotes },
        }),
        env: {},
      });
      expect(ok.status).toBe(200);
      const passedUpdates = updateMock.mock.calls[0][0];
      expect(passedUpdates.score).toBeNull();
      expect(passedUpdates.status).toBe('under_review');
      expect(passedUpdates.internal_notes.length).toBe(4000);
    });

    it('bulk_status: rejects empty, >200, bad UUID arrays, invalid status, and updates valid array', async () => {
      mockHasNetworkPermission.mockResolvedValue(true);

      const tooMany = Array.from({ length: 201 }, () => APP_ID);
      for (const badIds of [[], tooMany, [APP_ID, 'not-a-uuid'], 'not-an-array']) {
        const res = await appsPatch({
          request: makeReq('https://climamedix.org/api/fellowship-applications', {
            method: 'PATCH',
            body: { action: 'bulk_status', ids: badIds, status: 'accepted' },
          }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('invalid_ids');
      }

      const badStatus = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'bulk_status', ids: [APP_ID], status: 'withdrawn' },
        }),
        env: {},
      });
      expect(badStatus.status).toBe(400);
      expect((await badStatus.json()).error).toBe('invalid_status');

      sb.from.mockReturnValue({
        update: () => ({
          in: () => ({
            select: vi.fn().mockResolvedValue({
              data: [
                { id: APP_ID, status: 'accepted', reviewed_at: '2026-12-21T00:00:00Z' },
                { id: APP_ID_2, status: 'accepted', reviewed_at: '2026-12-21T00:00:00Z' },
              ],
              error: null,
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

    it('returns 400 unknown_action for unrecognized action', async () => {
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await appsPatch({
        request: makeReq('https://climamedix.org/api/fellowship-applications', {
          method: 'PATCH',
          body: { action: 'delete_everything', id: APP_ID },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('unknown_action');
    });
  });
});
