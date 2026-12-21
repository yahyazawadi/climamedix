// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockGetCaller = vi.fn();
const mockHasNetworkPermission = vi.fn();
const mockAdminClient = vi.fn();

vi.mock('../../functions/_lib/network.js', async () => {
  const actual = await vi.importActual('../../functions/_lib/network.js');
  return {
    ...actual,
    adminClient: (...args) => mockAdminClient(...args),
    getCaller: (...args) => mockGetCaller(...args),
    hasNetworkPermission: (...args) => mockHasNetworkPermission(...args),
  };
});

const mockGetSession = vi.fn();
vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: (...args) => mockGetSession(...args),
    },
  },
}));

import {
  onRequestOptions as fellowshipsOptions,
  onRequestGet as fellowshipsGet,
  onRequestPost as fellowshipsPost,
  onRequestPatch as fellowshipsPatch,
  onRequestDelete as fellowshipsDelete,
} from '../../functions/api/fellowships.js';

import {
  onRequestOptions as peopleOptions,
  onRequestGet as peopleGet,
  onRequestPost as peoplePost,
  onRequestPatch as peoplePatch,
  onRequestDelete as peopleDelete,
} from '../../functions/api/people.js';

import {
  fetchFellowships,
  fellowshipAction,
  removeCohortCourse,
} from '../features/fellowships/fellowshipsService.js';

const ENV = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
};

function makeRequest(url, { method = 'GET', body, headers = {}, rawBody } = {}) {
  const init = {
    method,
    headers: { ...headers },
  };
  if (rawBody !== undefined) {
    init.body = rawBody;
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    if (!init.headers['Content-Type']) {
      init.headers['Content-Type'] = 'application/json';
    }
  }
  return new Request(url, init);
}

/**
 * Creates a flexible chainable mock Supabase client that records calls
 * and resolves per-table results configured via `handlers`.
 */
function createMockSupabase(handlers = {}) {
  const calls = [];

  const from = (table) => {
    const state = {
      table,
      op: 'select',
      payload: undefined,
      selectArgs: undefined,
      filters: [],
      orders: [],
      isSingle: false,
    };
    calls.push(state);

    const resolveResult = () => {
      const fn = handlers[table];
      if (typeof fn === 'function') return fn(state);
      if (fn !== undefined) return fn;
      return { data: state.isSingle ? {} : [], error: null };
    };

    const builder = {
      select(cols) {
        state.selectArgs = cols;
        return builder;
      },
      insert(payload) {
        state.op = 'insert';
        state.payload = payload;
        return builder;
      },
      update(payload) {
        state.op = 'update';
        state.payload = payload;
        return builder;
      },
      delete() {
        state.op = 'delete';
        return builder;
      },
      eq(col, val) {
        state.filters.push({ op: 'eq', col, val });
        return builder;
      },
      order(col, opts) {
        state.orders.push({ col, opts });
        return builder;
      },
      single() {
        state.isSingle = true;
        return Promise.resolve(resolveResult());
      },
      then(onFulfilled, onRejected) {
        return Promise.resolve(resolveResult()).then(onFulfilled, onRejected);
      },
    };
    return builder;
  };

  return { from, _calls: calls };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetCaller.mockResolvedValue(null);
  mockHasNetworkPermission.mockResolvedValue(false);
  mockAdminClient.mockReturnValue(createMockSupabase());
  mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok-123' } } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// ============================================================================
// 1. functions/api/fellowships.js
// ============================================================================
describe('functions/api/fellowships.js', () => {
  describe('onRequestOptions', () => {
    it('returns 204 with CORS headers', async () => {
      const res = await fellowshipsOptions();
      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(res.headers.get('Access-Control-Allow-Headers')).toContain('authorization');
      expect(res.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
    });
  });

  describe('onRequestGet', () => {
    it('returns published fellowships, non-draft cohorts, and active disciplines publicly', async () => {
      const sb = createMockSupabase({
        disciplines: () => ({
          data: [
            { id: 'd1', slug: 'med', is_active: true },
            { id: 'd2', slug: 'old', is_active: false },
          ],
          error: null,
        }),
        fellowships: (state) => {
          expect(state.filters).toContainEqual({ op: 'eq', col: 'is_published', val: true });
          return {
            data: [
              {
                id: 'f1',
                is_published: true,
                cohorts: [
                  { id: 'c1', status: 'open' },
                  { id: 'c2', status: 'draft' },
                ],
              },
              { id: 'f2', is_published: true, cohorts: null },
            ],
            error: null,
          };
        },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await fellowshipsGet({
        request: makeRequest('https://climamedix.org/api/fellowships'),
        env: ENV,
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.disciplines).toEqual([{ id: 'd1', slug: 'med', is_active: true }]);
      expect(body.fellowships).toEqual([
        { id: 'f1', is_published: true, cohorts: [{ id: 'c1', status: 'open' }] },
        { id: 'f2', is_published: true, cohorts: [] },
      ]);
      expect(mockGetCaller).not.toHaveBeenCalled();
    });

    it('returns 401 when includeDrafts=true and caller is unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await fellowshipsGet({
        request: makeRequest('https://climamedix.org/api/fellowships?includeDrafts=true'),
        env: ENV,
      });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'unauthorized' });
    });

    it('returns 403 when includeDrafts=true and caller lacks manage:fellowships', async () => {
      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await fellowshipsGet({
        request: makeRequest('https://climamedix.org/api/fellowships?includeDrafts=true'),
        env: ENV,
      });
      expect(res.status).toBe(403);
      expect(mockHasNetworkPermission).toHaveBeenCalledWith(expect.anything(), 'u1', 'manage:fellowships');
      expect(await res.json()).toEqual({ error: 'forbidden' });
    });

    it('returns drafts and inactive disciplines when authorized for includeDrafts=true', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);

      const sb = createMockSupabase({
        disciplines: () => ({
          data: [
            { id: 'd1', is_active: true },
            { id: 'd2', is_active: false },
          ],
          error: null,
        }),
        fellowships: (state) => {
          expect(state.filters).toEqual([]);
          return {
            data: [
              { id: 'f1', is_published: false, cohorts: [{ id: 'c1', status: 'draft' }] },
            ],
            error: null,
          };
        },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await fellowshipsGet({
        request: makeRequest('https://climamedix.org/api/fellowships?includeDrafts=true'),
        env: ENV,
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.disciplines).toHaveLength(2);
      expect(body.fellowships[0].cohorts).toEqual([{ id: 'c1', status: 'draft' }]);
    });

    it('handles null data arrays gracefully', async () => {
      const sb = createMockSupabase({
        disciplines: { data: null, error: null },
        fellowships: { data: null, error: null },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await fellowshipsGet({
        request: makeRequest('https://climamedix.org/api/fellowships'),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ disciplines: [], fellowships: [] });
    });

    it('returns 500 on disciplines DB error', async () => {
      const sb = createMockSupabase({
        disciplines: { data: null, error: new Error('disciplines_boom') },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await fellowshipsGet({
        request: makeRequest('https://climamedix.org/api/fellowships'),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });

    it('returns 500 on fellowships DB error and falls back to server_error when message missing', async () => {
      const sb = createMockSupabase({
        disciplines: { data: [], error: null },
        fellowships: { data: null, error: {} },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await fellowshipsGet({
        request: makeRequest('https://climamedix.org/api/fellowships'),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });
  });

  describe('onRequestPost', () => {
    it('returns 400 invalid_json for malformed JSON body', async () => {
      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await fellowshipsPost({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'POST',
          rawBody: '{not-json',
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_json' });
    });

    it('returns 400 invalid_json for non-object JSON body', async () => {
      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await fellowshipsPost({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'POST',
          rawBody: '"hello"',
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_json' });
    });

    describe('create_discipline', () => {
      it('returns 401 when unauthenticated', async () => {
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_discipline', name_ar: 'طب', name_en: 'Medicine' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({ error: 'unauthorized' });
      });

      it('returns 403 when lacking manage:disciplines', async () => {
        mockGetCaller.mockResolvedValue({ id: 'u1' });
        mockHasNetworkPermission.mockResolvedValue(false);
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_discipline', name_ar: 'طب', name_en: 'Medicine' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(403);
        expect(mockHasNetworkPermission).toHaveBeenCalledWith(expect.anything(), 'u1', 'manage:disciplines');
      });

      it('returns 400 when name_ar, name_en, or slug is missing', async () => {
        mockGetCaller.mockResolvedValue({ id: 'u1' });
        mockHasNetworkPermission.mockResolvedValue(true);

        const res1 = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_discipline', name_ar: 'طب' },
          }),
          env: ENV,
        });
        expect(res1.status).toBe(400);
        expect(await res1.json()).toEqual({ error: 'discipline_fields_required' });

        // slugify returns empty string for symbols-only slug
        const res2 = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_discipline', name_ar: 'طب', name_en: 'Med', slug: '!!!' },
          }),
          env: ENV,
        });
        expect(res2.status).toBe(400);
        expect(await res2.json()).toEqual({ error: 'discipline_fields_required' });
      });

      it('creates discipline with slugified name_en and default sort_order 0', async () => {
        mockGetCaller.mockResolvedValue({ id: 'u1' });
        mockHasNetworkPermission.mockResolvedValue(true);
        const sb = createMockSupabase({
          disciplines: (state) => ({ data: { id: 'd-new', ...state.payload }, error: null }),
        });
        mockAdminClient.mockReturnValue(sb);

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_discipline', name_ar: ' الصحة العامة ', name_en: '  Public Health & Climate! ', sort_order: 'not-a-num' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(body.discipline).toEqual({
          id: 'd-new',
          slug: 'public-health-climate',
          name_ar: 'الصحة العامة',
          name_en: 'Public Health & Climate!',
          sort_order: 0,
        });
      });

      it('uses numeric sort_order and custom slug when provided', async () => {
        mockGetCaller.mockResolvedValue({ id: 'u1' });
        mockHasNetworkPermission.mockResolvedValue(true);
        const sb = createMockSupabase({
          disciplines: (state) => ({ data: { id: 'd2', ...state.payload }, error: null }),
        });
        mockAdminClient.mockReturnValue(sb);

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_discipline', name_ar: 'تمريض', name_en: 'Nursing', slug: 'Nursing-Track', sort_order: 5 },
          }),
          env: ENV,
        });
        expect(res.status).toBe(201);
        expect((await res.json()).discipline).toMatchObject({ slug: 'nursing-track', sort_order: 5 });
      });

      it('returns 500 on DB error', async () => {
        mockGetCaller.mockResolvedValue({ id: 'u1' });
        mockHasNetworkPermission.mockResolvedValue(true);
        mockAdminClient.mockReturnValue(
          createMockSupabase({ disciplines: { data: null, error: new Error('insert_failed') } })
        );

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_discipline', name_ar: 'طب', name_en: 'Medicine' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: 'server_error' });
      });
    });

    it('returns 401/403 for non-discipline actions when unauthorized/forbidden', async () => {
      const r401 = await fellowshipsPost({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: { action: 'create_fellowship', name_en: 'Test' },
        }),
        env: ENV,
      });
      expect(r401.status).toBe(401);

      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(false);
      const r403 = await fellowshipsPost({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: { action: 'create_fellowship', name_en: 'Test' },
        }),
        env: ENV,
      });
      expect(r403.status).toBe(403);
    });

    describe('create_fellowship', () => {
      beforeEach(() => {
        mockGetCaller.mockResolvedValue({ id: 'admin-1' });
        mockHasNetworkPermission.mockResolvedValue(true);
      });

      it('returns 400 when both name_ar and name_en are missing', async () => {
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_fellowship' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'name_required' });
      });

      it('creates fellowship with fallback type and auto-generated slug when only name_ar is given', async () => {
        const sb = createMockSupabase({
          fellowships: (state) => ({ data: { id: 'f-1', ...state.payload }, error: null }),
        });
        mockAdminClient.mockReturnValue(sb);

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_fellowship', name_ar: 'زمالة المناخ', type: 'invalid_type', is_published: 1 },
          }),
          env: ENV,
        });
        expect(res.status).toBe(201);
        const { fellowship } = await res.json();
        expect(fellowship.type).toBe('multidisciplinary');
        expect(fellowship.slug).toMatch(/^fellowship-\d+$/);
        expect(fellowship.is_published).toBe(true);
        expect(fellowship.created_by).toBe('admin-1');
      });

      it('creates fellowship with explicit valid type', async () => {
        const sb = createMockSupabase({
          fellowships: (state) => ({ data: { id: 'f-2', ...state.payload }, error: null }),
        });
        mockAdminClient.mockReturnValue(sb);

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_fellowship', name_en: 'Climate Fellows', type: 'thematic', is_published: false },
          }),
          env: ENV,
        });
        expect(res.status).toBe(201);
        const { fellowship } = await res.json();
        expect(fellowship.type).toBe('thematic');
        expect(fellowship.slug).toBe('climate-fellows');
        expect(fellowship.is_published).toBe(false);
      });

      it('returns 500 on DB error', async () => {
        mockAdminClient.mockReturnValue(
          createMockSupabase({ fellowships: { data: null, error: new Error('f_err') } })
        );
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_fellowship', name_en: 'Fail' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: 'server_error' });
      });
    });

    describe('create_cohort', () => {
      beforeEach(() => {
        mockGetCaller.mockResolvedValue({ id: 'admin-1' });
        mockHasNetworkPermission.mockResolvedValue(true);
      });

      it('returns 400 when fellowship_id is missing', async () => {
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_cohort', cohort_label: '2026' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'fellowship_id_required' });
      });

      it('returns 400 when cohort_label is missing', async () => {
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_cohort', fellowship_id: 'f1' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'cohort_label_required' });
      });

      it('creates cohort with default status, tracks, and null seats/dates', async () => {
        const sb = createMockSupabase({
          fellowship_cohorts: (state) => ({ data: { id: 'c1', ...state.payload }, error: null }),
        });
        mockAdminClient.mockReturnValue(sb);

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: {
              action: 'create_cohort',
              fellowship_id: 'f1',
              cohort_label: 'Cohort 1',
              status: 'bogus',
              available_seats: 'abc',
              available_tracks: [],
            },
          }),
          env: ENV,
        });
        expect(res.status).toBe(201);
        const { cohort } = await res.json();
        expect(cohort).toMatchObject({
          status: 'draft',
          available_seats: null,
          available_tracks: ['research', 'health_education'],
          application_open_at: null,
          application_deadline: null,
          start_date: null,
          end_date: null,
        });
      });

      it('creates cohort filtering valid tracks and keeping valid status/seats', async () => {
        const sb = createMockSupabase({
          fellowship_cohorts: (state) => ({ data: { id: 'c2', ...state.payload }, error: null }),
        });
        mockAdminClient.mockReturnValue(sb);

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: {
              action: 'create_cohort',
              fellowship_id: 'f1',
              cohort_label: 'Cohort 2',
              status: 'open',
              available_seats: 30,
              available_tracks: ['research', 'invalid'],
              start_date: '2026-09-01',
              end_date: '2027-03-01',
              application_open_at: '2026-06-01',
              application_deadline: '2026-08-01',
            },
          }),
          env: ENV,
        });
        expect(res.status).toBe(201);
        const { cohort } = await res.json();
        expect(cohort).toMatchObject({
          status: 'open',
          available_seats: 30,
          available_tracks: ['research'],
          start_date: '2026-09-01',
          end_date: '2027-03-01',
          application_open_at: '2026-06-01',
          application_deadline: '2026-08-01',
        });
      });

      it('returns 500 on DB error', async () => {
        mockAdminClient.mockReturnValue(
          createMockSupabase({ fellowship_cohorts: { data: null, error: new Error('c_err') } })
        );
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'create_cohort', fellowship_id: 'f1', cohort_label: 'C1' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: 'server_error' });
      });
    });

    describe('link_course', () => {
      beforeEach(() => {
        mockGetCaller.mockResolvedValue({ id: 'admin-1' });
        mockHasNetworkPermission.mockResolvedValue(true);
      });

      it('returns 400 when cohort_id or course_id is missing', async () => {
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'link_course', cohort_id: 'c1' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(400);
        expect(await res.json()).toEqual({ error: 'cohort_and_course_required' });
      });

      it('links course with fallback requirement_type and defaults', async () => {
        const sb = createMockSupabase({
          fellowship_course_requirements: (state) => ({ data: { id: 'r1', ...state.payload }, error: null }),
        });
        mockAdminClient.mockReturnValue(sb);

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'link_course', cohort_id: 'c1', course_id: 'crs1', requirement_type: 'other' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(201);
        expect((await res.json()).requirement).toMatchObject({
          cohort_id: 'c1',
          course_id: 'crs1',
          requirement_type: 'general_required',
          discipline_id: null,
          recognize_prior: true,
          sort_order: 0,
        });
      });

      it('links course with explicit requirement_type, discipline_id, recognize_prior=false, sort_order', async () => {
        const sb = createMockSupabase({
          fellowship_course_requirements: (state) => ({ data: { id: 'r2', ...state.payload }, error: null }),
        });
        mockAdminClient.mockReturnValue(sb);

        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: {
              action: 'link_course',
              cohort_id: 'c1',
              course_id: 'crs2',
              requirement_type: 'elective',
              discipline_id: 'd1',
              recognize_prior: false,
              sort_order: 3,
            },
          }),
          env: ENV,
        });
        expect(res.status).toBe(201);
        expect((await res.json()).requirement).toMatchObject({
          requirement_type: 'elective',
          discipline_id: 'd1',
          recognize_prior: false,
          sort_order: 3,
        });
      });

      it('returns 500 on DB error', async () => {
        mockAdminClient.mockReturnValue(
          createMockSupabase({ fellowship_course_requirements: { data: null, error: new Error('r_err') } })
        );
        const res = await fellowshipsPost({
          request: makeRequest('https://climamedix.org/api/fellowships', {
            method: 'POST',
            body: { action: 'link_course', cohort_id: 'c1', course_id: 'crs1' },
          }),
          env: ENV,
        });
        expect(res.status).toBe(500);
        expect(await res.json()).toEqual({ error: 'server_error' });
      });
    });

    it('returns 400 unknown_action for unrecognized action', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await fellowshipsPost({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: { action: 'do_magic' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'unknown_action' });
    });

    it('returns 500 with fallback server_error when thrown error has no message', async () => {
      mockGetCaller.mockRejectedValue({});
      const res = await fellowshipsPost({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'POST',
          body: { action: 'create_fellowship', name_en: 'X' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });
  });

  describe('onRequestPatch', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_fellowship', id: 'f1' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(401);
    });

    it('returns 403 when lacking manage:fellowships', async () => {
      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_fellowship', id: 'f1' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(403);
    });

    it('returns 400 when body or id is missing', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_fellowship' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'id_required' });
    });

    it('updates fellowship fields (valid and invalid type)', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      let captured;
      const sb = createMockSupabase({
        fellowships: (state) => {
          captured = state;
          return { data: { id: 'f1', ...state.payload }, error: null };
        },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: {
            action: 'update_fellowship',
            id: 'f1',
            name_ar: 'اسم',
            name_en: 'Name',
            type: 'discipline_specific',
            description_ar: 'وصف',
            description_en: 'Desc',
            is_published: true,
          },
        }),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(captured.payload).toEqual({
        name_ar: 'اسم',
        name_en: 'Name',
        type: 'discipline_specific',
        description_ar: 'وصف',
        description_en: 'Desc',
        is_published: true,
      });
      expect(captured.filters).toContainEqual({ op: 'eq', col: 'id', val: 'f1' });

      // Ignores invalid type
      const res2 = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_fellowship', id: 'f1', type: 'invalid' },
        }),
        env: ENV,
      });
      expect(res2.status).toBe(200);
      expect(captured.payload).toEqual({});
    });

    it('returns 500 on update_fellowship DB error', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      mockAdminClient.mockReturnValue(
        createMockSupabase({ fellowships: { data: null, error: new Error('uf_err') } })
      );
      const res = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_fellowship', id: 'f1', name_en: 'X' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });

    it('updates cohort fields and ignores invalid status/seats', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      let captured;
      const sb = createMockSupabase({
        fellowship_cohorts: (state) => {
          captured = state;
          return { data: { id: 'c1', ...state.payload }, error: null };
        },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: {
            action: 'update_cohort',
            id: 'c1',
            status: 'active',
            cohort_label: 'Fall 2026',
            available_seats: 25,
            application_deadline: '2026-10-01',
          },
        }),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(captured.payload).toEqual({
        status: 'active',
        cohort_label: 'Fall 2026',
        available_seats: 25,
        application_deadline: '2026-10-01',
      });

      const res2 = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: {
            action: 'update_cohort',
            id: 'c1',
            status: 'invalid',
            available_seats: 'nope',
            application_deadline: '',
          },
        }),
        env: ENV,
      });
      expect(res2.status).toBe(200);
      expect(captured.payload).toEqual({ application_deadline: null });
    });

    it('returns 500 on update_cohort DB error', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      mockAdminClient.mockReturnValue(
        createMockSupabase({ fellowship_cohorts: { data: null, error: {} } })
      );
      const res = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'update_cohort', id: 'c1', status: 'open' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });

    it('returns 400 unknown_action for unrecognized action', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await fellowshipsPatch({
        request: makeRequest('https://climamedix.org/api/fellowships', {
          method: 'PATCH',
          body: { action: 'nope', id: 'f1' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'unknown_action' });
    });
  });

  describe('onRequestDelete', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await fellowshipsDelete({
        request: makeRequest('https://climamedix.org/api/fellowships?type=course_requirement&id=r1', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(401);
    });

    it('returns 403 when lacking manage:fellowships', async () => {
      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await fellowshipsDelete({
        request: makeRequest('https://climamedix.org/api/fellowships?type=course_requirement&id=r1', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(403);
    });

    it('returns 400 when id is missing', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await fellowshipsDelete({
        request: makeRequest('https://climamedix.org/api/fellowships?type=course_requirement', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'id_required' });
    });

    it('deletes course_requirement and returns { deleted: true, id }', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const sb = createMockSupabase({
        fellowship_course_requirements: { error: null },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await fellowshipsDelete({
        request: makeRequest('https://climamedix.org/api/fellowships?type=course_requirement&id=r-99', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ deleted: true, id: 'r-99' });
      expect(sb._calls[0]).toMatchObject({
        table: 'fellowship_course_requirements',
        op: 'delete',
        filters: [{ op: 'eq', col: 'id', val: 'r-99' }],
      });
    });

    it('returns 400 for unknown type', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await fellowshipsDelete({
        request: makeRequest('https://climamedix.org/api/fellowships?type=cohort&id=c1', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'unknown_type' });
    });

    it('returns 500 on DB error', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      mockAdminClient.mockReturnValue(
        createMockSupabase({ fellowship_course_requirements: { error: new Error('del_err') } })
      );
      const res = await fellowshipsDelete({
        request: makeRequest('https://climamedix.org/api/fellowships?type=course_requirement&id=r1', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });
  });
});

// ============================================================================
// 2. src/features/fellowships/fellowshipsService.js
// ============================================================================
describe('src/features/fellowships/fellowshipsService.js', () => {
  describe('fetchFellowships', () => {
    it('fetches public fellowships without auth header', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ disciplines: [], fellowships: [{ id: 'f1' }] }),
      });
      vi.stubGlobal('fetch', fetchMock);

      const data = await fetchFellowships();
      expect(fetchMock).toHaveBeenCalledWith('/api/fellowships', { headers: {} });
      expect(data).toEqual({ disciplines: [], fellowships: [{ id: 'f1' }] });
    });

    it('fetches drafts with Bearer token when includeDrafts is true', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ disciplines: [], fellowships: [] }),
      });
      vi.stubGlobal('fetch', fetchMock);

      await fetchFellowships({ includeDrafts: true });
      expect(fetchMock).toHaveBeenCalledWith('/api/fellowships?includeDrafts=true', {
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-123',
        },
      });
    });

    it('omits Authorization header when no session token exists', async () => {
      mockGetSession.mockResolvedValue({ data: { session: null } });
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ disciplines: [], fellowships: [] }),
      });
      vi.stubGlobal('fetch', fetchMock);

      await fetchFellowships({ includeDrafts: true });
      expect(fetchMock).toHaveBeenCalledWith('/api/fellowships?includeDrafts=true', {
        headers: { 'Content-Type': 'application/json' },
      });
    });

    it('throws server error message on non-ok JSON response', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 403,
          json: async () => ({ error: 'forbidden' }),
        })
      );
      await expect(fetchFellowships({ includeDrafts: true })).rejects.toThrow('forbidden');
    });

    it('throws fallback status message when error response is not JSON', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 502,
          json: async () => { throw new Error('not json'); },
        })
      );
      await expect(fetchFellowships()).rejects.toThrow('Failed to load fellowships (502)');
    });
  });

  describe('fellowshipAction', () => {
    it('sends POST with Bearer token and returns data', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ fellowship: { id: 'f1' } }),
      });
      vi.stubGlobal('fetch', fetchMock);

      const data = await fellowshipAction('POST', { action: 'create_fellowship', name_en: 'Test' });
      expect(fetchMock).toHaveBeenCalledWith('/api/fellowships', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-123',
        },
        body: JSON.stringify({ action: 'create_fellowship', name_en: 'Test' }),
      });
      expect(data).toEqual({ fellowship: { id: 'f1' } });
    });

    it('sends PATCH and throws server error message on failure', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 400,
          json: async () => ({ error: 'id_required' }),
        })
      );
      await expect(fellowshipAction('PATCH', { action: 'update_cohort' })).rejects.toThrow('id_required');
    });

    it('throws fallback error message when response body is invalid JSON', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 500,
          json: async () => { throw new Error('bad json'); },
        })
      );
      await expect(fellowshipAction('POST', {})).rejects.toThrow('Request failed (500)');
    });
  });

  describe('removeCohortCourse', () => {
    it('sends DELETE with URL-encoded id and Bearer token', async () => {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ deleted: true, id: 'a/b c' }),
      });
      vi.stubGlobal('fetch', fetchMock);

      const data = await removeCohortCourse('a/b c');
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/fellowships?type=course_requirement&id=a%2Fb%20c',
        {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer tok-123',
          },
        }
      );
      expect(data).toEqual({ deleted: true, id: 'a/b c' });
    });

    it('throws server error message on failure', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 403,
          json: async () => ({ error: 'forbidden' }),
        })
      );
      await expect(removeCohortCourse('r1')).rejects.toThrow('forbidden');
    });

    it('throws fallback error message when error body is not JSON', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: false,
          status: 500,
          json: async () => { throw new Error('bad'); },
        })
      );
      await expect(removeCohortCourse('r1')).rejects.toThrow('Delete failed (500)');
    });
  });
});

// ============================================================================
// 3. functions/api/people.js
// ============================================================================
describe('functions/api/people.js', () => {
  describe('onRequestOptions', () => {
    it('returns 204 with CORS headers', async () => {
      const res = await peopleOptions();
      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
      expect(res.headers.get('Access-Control-Allow-Methods')).toContain('DELETE');
    });
  });

  describe('onRequestGet', () => {
    it('returns only visible people by default for kind=all', async () => {
      let captured;
      const sb = createMockSupabase({
        people: (state) => {
          captured = state;
          return { data: [{ id: 'p1', kind: 'team', is_visible: true }], error: null };
        },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await peopleGet({
        request: makeRequest('https://climamedix.org/api/people'),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ people: [{ id: 'p1', kind: 'team', is_visible: true }] });
      expect(captured.filters).toEqual([{ op: 'eq', col: 'is_visible', val: true }]);
    });

    it('filters by valid kind (fellow) and handles null data', async () => {
      let captured;
      const sb = createMockSupabase({
        people: (state) => {
          captured = state;
          return { data: null, error: null };
        },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await peopleGet({
        request: makeRequest('https://climamedix.org/api/people?kind=fellow'),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ people: [] });
      expect(captured.filters).toContainEqual({ op: 'eq', col: 'kind', val: 'fellow' });
      expect(captured.filters).toContainEqual({ op: 'eq', col: 'is_visible', val: true });
    });

    it('returns 400 invalid_kind for unknown kind', async () => {
      const res = await peopleGet({
        request: makeRequest('https://climamedix.org/api/people?kind=robot'),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_kind' });
    });

    it('returns 401 when unauthenticated and 403 when forbidden for includeHidden=true', async () => {
      const r1 = await peopleGet({
        request: makeRequest('https://climamedix.org/api/people?includeHidden=true'),
        env: ENV,
      });
      expect(r1.status).toBe(401);

      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(false);
      const r2 = await peopleGet({
        request: makeRequest('https://climamedix.org/api/people?includeHidden=true'),
        env: ENV,
      });
      expect(r2.status).toBe(403);
      expect(mockHasNetworkPermission).toHaveBeenCalledWith(expect.anything(), 'u1', 'manage:people');
    });

    it('returns hidden people when authorized for includeHidden=true', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      let captured;
      const sb = createMockSupabase({
        people: (state) => {
          captured = state;
          return { data: [{ id: 'p1', is_visible: false }], error: null };
        },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await peopleGet({
        request: makeRequest('https://climamedix.org/api/people?includeHidden=true'),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(captured.filters).toEqual([]);
      expect((await res.json()).people).toEqual([{ id: 'p1', is_visible: false }]);
    });

    it('returns 500 on DB error', async () => {
      mockAdminClient.mockReturnValue(
        createMockSupabase({ people: { data: null, error: new Error('db_down') } })
      );
      const res = await peopleGet({
        request: makeRequest('https://climamedix.org/api/people'),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });
  });

  describe('onRequestPost', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', { method: 'POST', body: {} }),
        env: ENV,
      });
      expect(res.status).toBe(401);
    });

    it('returns 403 when lacking manage:people', async () => {
      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', { method: 'POST', body: {} }),
        env: ENV,
      });
      expect(res.status).toBe(403);
    });

    it('returns 400 for invalid JSON or non-object JSON', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);

      const r1 = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', { method: 'POST', rawBody: '{bad' }),
        env: ENV,
      });
      expect(r1.status).toBe(400);
      expect(await r1.json()).toEqual({ error: 'invalid_json' });

      const r2 = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', { method: 'POST', rawBody: '123' }),
        env: ENV,
      });
      expect(r2.status).toBe(400);
      expect(await r2.json()).toEqual({ error: 'invalid_json' });
    });

    it('returns 400 for invalid kind', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'POST',
          body: { kind: 'donor', name_en: 'Test' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_kind' });
    });

    it('returns 400 when both name_ar and name_en are missing', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'POST',
          body: { kind: 'team', name_ar: '  ' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'name_required' });
    });

    it('returns 400 for unsafe or malformed photo_url', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);

      const r1 = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'POST',
          body: { kind: 'team', name_en: 'Alice', photo_url: 'javascript:alert(1)' },
        }),
        env: ENV,
      });
      expect(r1.status).toBe(400);
      expect(await r1.json()).toEqual({ error: 'invalid_photo_url' });

      const r2 = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'POST',
          body: { kind: 'team', name_en: 'Alice', photo_url: 'not a valid url' },
        }),
        env: ENV,
      });
      expect(r2.status).toBe(400);
      expect(await r2.json()).toEqual({ error: 'invalid_photo_url' });
    });

    it('creates person with valid relative/https photo_url and defaults', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const sb = createMockSupabase({
        people: (state) => ({ data: { id: 'p-1', ...state.payload }, error: null }),
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'POST',
          body: {
            kind: 'team',
            name_en: '  Dr. Alice  ',
            photo_url: '/avatars/alice.jpg',
            sort_order: 'bad',
          },
        }),
        env: ENV,
      });
      expect(res.status).toBe(201);
      expect((await res.json()).person).toMatchObject({
        id: 'p-1',
        kind: 'team',
        name_en: 'Dr. Alice',
        photo_url: '/avatars/alice.jpg',
        sort_order: 0,
        is_visible: true,
        updated_by: 'admin-1',
      });

      const res2 = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'POST',
          body: {
            kind: 'fellow',
            name_ar: 'فادي',
            photo_url: 'https://cdn.example.com/fadi.png',
            sort_order: 4,
            is_visible: false,
          },
        }),
        env: ENV,
      });
      expect(res2.status).toBe(201);
      expect((await res2.json()).person).toMatchObject({
        photo_url: 'https://cdn.example.com/fadi.png',
        sort_order: 4,
        is_visible: false,
      });
    });

    it('returns 500 on DB error', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      mockAdminClient.mockReturnValue(
        createMockSupabase({ people: { data: null, error: new Error('insert_err') } })
      );
      const res = await peoplePost({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'POST',
          body: { kind: 'team', name_en: 'Bob' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });
  });

  describe('onRequestPatch', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await peoplePatch({
        request: makeRequest('https://climamedix.org/api/people', { method: 'PATCH', body: { id: 'p1' } }),
        env: ENV,
      });
      expect(res.status).toBe(401);
    });

    it('returns 403 when lacking manage:people', async () => {
      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await peoplePatch({
        request: makeRequest('https://climamedix.org/api/people', { method: 'PATCH', body: { id: 'p1' } }),
        env: ENV,
      });
      expect(res.status).toBe(403);
    });

    it('returns 400 when id is missing', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await peoplePatch({
        request: makeRequest('https://climamedix.org/api/people', { method: 'PATCH', body: {} }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'id_required' });
    });

    it('returns 400 for invalid kind', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await peoplePatch({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'PATCH',
          body: { id: 'p1', kind: 'invalid' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_kind' });
    });

    it('returns 400 for unsafe photo_url', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await peoplePatch({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'PATCH',
          body: { id: 'p1', photo_url: 'data:text/html,<script>' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'invalid_photo_url' });
    });

    it('updates all valid fields and returns 200', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      let captured;
      const sb = createMockSupabase({
        people: (state) => {
          captured = state;
          return { data: { id: 'p1', ...state.payload }, error: null };
        },
      });
      mockAdminClient.mockReturnValue(sb);

      const res = await peoplePatch({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'PATCH',
          body: {
            id: 'p1',
            kind: 'fellow',
            cohort: '2026',
            name_ar: 'اسم',
            name_en: 'Name',
            role_ar: 'دور',
            role_en: 'Role',
            bio_ar: 'نبذة',
            bio_en: 'Bio',
            photo_url: '',
            sort_order: 7,
            is_visible: false,
          },
        }),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(captured.payload).toEqual({
        updated_by: 'admin-1',
        kind: 'fellow',
        cohort: '2026',
        name_ar: 'اسم',
        name_en: 'Name',
        role_ar: 'دور',
        role_en: 'Role',
        bio_ar: 'نبذة',
        bio_en: 'Bio',
        photo_url: '',
        sort_order: 7,
        is_visible: false,
      });
    });

    it('returns 500 on DB error', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      mockAdminClient.mockReturnValue(
        createMockSupabase({ people: { data: null, error: {} } })
      );
      const res = await peoplePatch({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'PATCH',
          body: { id: 'p1', name_en: 'Fail', sort_order: 'bad' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });
  });

  describe('onRequestDelete', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await peopleDelete({
        request: makeRequest('https://climamedix.org/api/people?id=p1', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(401);
    });

    it('returns 403 when lacking manage:people', async () => {
      mockGetCaller.mockResolvedValue({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await peopleDelete({
        request: makeRequest('https://climamedix.org/api/people?id=p1', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(403);
    });

    it('returns 400 when id is missing in both query and body', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const res = await peopleDelete({
        request: makeRequest('https://climamedix.org/api/people', { method: 'DELETE', body: {} }),
        env: ENV,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'id_required' });
    });

    it('deletes person using query param id', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const sb = createMockSupabase({ people: { error: null } });
      mockAdminClient.mockReturnValue(sb);

      const res = await peopleDelete({
        request: makeRequest('https://climamedix.org/api/people?id=p-q', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ deleted: true, id: 'p-q' });
      expect(sb._calls[0]).toMatchObject({
        table: 'people',
        op: 'delete',
        filters: [{ op: 'eq', col: 'id', val: 'p-q' }],
      });
    });

    it('deletes person using JSON body id', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      const sb = createMockSupabase({ people: { error: null } });
      mockAdminClient.mockReturnValue(sb);

      const res = await peopleDelete({
        request: makeRequest('https://climamedix.org/api/people', {
          method: 'DELETE',
          body: { id: 'p-body' },
        }),
        env: ENV,
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ deleted: true, id: 'p-body' });
      expect(sb._calls[0]).toMatchObject({
        table: 'people',
        op: 'delete',
        filters: [{ op: 'eq', col: 'id', val: 'p-body' }],
      });
    });

    it('returns 500 on DB error', async () => {
      mockGetCaller.mockResolvedValue({ id: 'admin-1' });
      mockHasNetworkPermission.mockResolvedValue(true);
      mockAdminClient.mockReturnValue(
        createMockSupabase({ people: { error: new Error('del_fail') } })
      );
      const res = await peopleDelete({
        request: makeRequest('https://climamedix.org/api/people?id=p1', { method: 'DELETE' }),
        env: ENV,
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });
  });
});
