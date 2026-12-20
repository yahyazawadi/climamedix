// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockFrom = vi.fn();
const mockRpc = vi.fn();
const mockGetSession = vi.fn();

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: (...args) => mockFrom(...args),
    rpc: (...args) => mockRpc(...args),
    auth: {
      getSession: (...args) => mockGetSession(...args),
    },
  },
}));

import {
  apiRequest,
  networkApi,
  fetchCmsSections,
  fetchPublicStats,
  fetchUpcomingEvents,
} from '../features/network/services/networkApi.js';
import {
  fetchPeople,
  createPerson,
  updatePerson,
  deletePerson,
} from '../features/people/peopleService.js';
import {
  fetchOpportunities,
  createOpportunity,
} from '../features/opportunities/services/opportunityService.js';
import {
  toShortArticleId,
  resolveArticleFilter,
  deleteArticleById,
} from '../features/news-blog/services/articleService.js';
import {
  fetchFellowships,
  fellowshipAction,
  removeCohortCourse,
} from '../features/fellowships/fellowshipsService.js';

function createChain(resultOrFn) {
  const ops = [];
  const chain = {
    ops,
    select: vi.fn((...a) => { ops.push(['select', a]); return chain; }),
    insert: vi.fn((...a) => { ops.push(['insert', a]); return chain; }),
    update: vi.fn((...a) => { ops.push(['update', a]); return chain; }),
    delete: vi.fn((...a) => { ops.push(['delete', a]); return chain; }),
    eq: vi.fn((...a) => { ops.push(['eq', a]); return chain; }),
    neq: vi.fn((...a) => { ops.push(['neq', a]); return chain; }),
    gte: vi.fn((...a) => { ops.push(['gte', a]); return chain; }),
    lte: vi.fn((...a) => { ops.push(['lte', a]); return chain; }),
    order: vi.fn((...a) => { ops.push(['order', a]); return chain; }),
    limit: vi.fn((...a) => { ops.push(['limit', a]); return chain; }),
    single: vi.fn(() => Promise.resolve().then(() => (typeof resultOrFn === 'function' ? resultOrFn(ops) : resultOrFn))),
    maybeSingle: vi.fn(() => Promise.resolve().then(() => (typeof resultOrFn === 'function' ? resultOrFn(ops) : resultOrFn))),
    then: (resolve, reject) =>
      Promise.resolve()
        .then(() => (typeof resultOrFn === 'function' ? resultOrFn(ops) : resultOrFn))
        .then(resolve, reject),
  };
  return chain;
}

const RLS_ERROR = { code: '42501', message: 'new row violates row-level security policy' };
const UNIQUE_ERROR = { code: '23505', message: 'duplicate key value violates unique constraint' };
const PGRST116_ERROR = { code: 'PGRST116', message: 'The result contains 0 rows' };
const SERVER_500 = { code: 'XX000', status: 500, message: 'Internal Server Error' };

function makeFetchResponse({ ok = true, status = 200, json, rejectJson = false } = {}) {
  return {
    ok,
    status,
    json: rejectJson
      ? vi.fn().mockRejectedValue(new SyntaxError('Unexpected token < in JSON'))
      : vi.fn().mockResolvedValue(json),
  };
}

describe('Supabase Breaking Tests — Feature Services', () => {
  let consoleErrorSpy;

  beforeEach(() => {
    vi.clearAllMocks();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok-123' } } });
    global.fetch = vi.fn().mockResolvedValue(makeFetchResponse({ json: { ok: true } }));
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  // =========================================================================
  // 1. src/features/network/services/networkApi.js
  // =========================================================================
  describe('1. networkApi.js', () => {
    describe('authHeaders via apiRequest / networkApi', () => {
      it('omits Authorization header when getSession returns null session', async () => {
        mockGetSession.mockResolvedValue({ data: { session: null } });
        await apiRequest('/api/network-membership');
        expect(global.fetch).toHaveBeenCalledWith(
          '/api/network-membership',
          expect.objectContaining({ method: 'GET', headers: {} }),
        );
      });

      it('omits Authorization header when getSession returns { data: null }', async () => {
        mockGetSession.mockResolvedValue({ data: null });
        await apiRequest('/api/network-membership');
        expect(global.fetch.mock.calls[0][1].headers).toEqual({});
      });

      it('swallows getSession rejection and still calls fetch without Authorization', async () => {
        mockGetSession.mockRejectedValue(new Error('Auth storage corrupted'));
        const res = await apiRequest('/api/network-membership');
        expect(res.ok).toBe(true);
        expect(global.fetch.mock.calls[0][1].headers).toEqual({});
      });

      it('returns { ok: false, status: 0, data: { error: "network" } } when fetch rejects', async () => {
        global.fetch.mockRejectedValue(new TypeError('Failed to fetch'));
        const res = await networkApi.getMyMembership();
        expect(res).toEqual({ ok: false, status: 0, data: { error: 'network' } });
      });

      it('handles non-JSON response body gracefully', async () => {
        global.fetch.mockResolvedValue(makeFetchResponse({ ok: false, status: 500, rejectJson: true }));
        const res = await networkApi.sendContact({ message: '<script>alert(1)</script>' });
        expect(res).toEqual({ ok: false, status: 500, data: {} });
      });

      it('handles hostile string inputs in admin.applications query params', async () => {
        await networkApi.admin.applications('pending', "'; DROP TABLE users; -- &foo=bar");
        const calledUrl = global.fetch.mock.calls[0][0];
        expect(calledUrl).toContain('resource=applications');
        expect(calledUrl).toContain('status=pending');
        expect(calledUrl).toContain('q=%27%3B+DROP+TABLE+users%3B+--+%26foo%3Dbar');
      });

      it('passes adminNotes only when defined in admin.review', async () => {
        await networkApi.admin.review('id-1', 'approve', 'welcome');
        const body1 = JSON.parse(global.fetch.mock.calls[0][1].body);
        expect(body1).not.toHaveProperty('admin_notes');

        await networkApi.admin.review('id-1', 'reject', 'nope', 'internal note');
        const body2 = JSON.parse(global.fetch.mock.calls[1][1].body);
        expect(body2.admin_notes).toBe('internal note');
      });

      it('covers all remaining networkApi wrapper methods', async () => {
        await networkApi.submitApplication({ full_name: 'Test' });
        await networkApi.admin.stats();
        await networkApi.admin.messages('unread');
        await networkApi.admin.cms();
        await networkApi.admin.setMessageStatus('m-1', 'resolved');
        await networkApi.admin.saveCms({ section_key: 'hero', content_en: 'Hi' });
        expect(global.fetch).toHaveBeenCalledTimes(6);
      });
    });

    describe('fetchCmsSections', () => {
      it('returns keyed map on valid array', async () => {
        mockFrom.mockReturnValue(
          createChain({
            data: [{ section_key: 'hero', content_en: 'Hello' }, { section_key: 'about', content_ar: 'عن' }],
            error: null,
          }),
        );
        const result = await fetchCmsSections();
        expect(result).toEqual({
          hero: { section_key: 'hero', content_en: 'Hello' },
          about: { section_key: 'about', content_ar: 'عن' },
        });
      });

      it('returns {} on RLS 42501 error', async () => {
        mockFrom.mockReturnValue(createChain({ data: null, error: RLS_ERROR }));
        expect(await fetchCmsSections()).toEqual({});
      });

      it('returns {} on 500 error', async () => {
        mockFrom.mockReturnValue(createChain({ data: null, error: SERVER_500 }));
        expect(await fetchCmsSections()).toEqual({});
      });

      it('returns {} on { data: null, error: null }', async () => {
        mockFrom.mockReturnValue(createChain({ data: null, error: null }));
        expect(await fetchCmsSections()).toEqual({});
      });

      it('returns {} on malformed non-array data payload', async () => {
        mockFrom.mockReturnValue(createChain({ data: { not: 'an array' }, error: null }));
        expect(await fetchCmsSections()).toEqual({});
      });

      it('returns {} on empty array', async () => {
        mockFrom.mockReturnValue(createChain({ data: [], error: null }));
        expect(await fetchCmsSections()).toEqual({});
      });

      it('returns {} when Supabase query promise rejects', async () => {
        mockFrom.mockReturnValue(createChain(() => { throw new Error('Network down'); }));
        expect(await fetchCmsSections()).toEqual({});
      });

      it('skips null rows if Supabase returns an array containing null', async () => {
        mockFrom.mockReturnValue(createChain({ data: [null], error: null }));
        expect(await fetchCmsSections()).toEqual({});
      });
    });

    describe('fetchPublicStats', () => {
      it('returns data on success', async () => {
        mockRpc.mockResolvedValue({ data: { members: 42, countries: 7 }, error: null });
        expect(await fetchPublicStats()).toEqual({ members: 42, countries: 7 });
        expect(mockRpc).toHaveBeenCalledWith('network_public_stats');
      });

      it('returns null on RLS 42501 / PGRST116 / 500 errors', async () => {
        for (const error of [RLS_ERROR, PGRST116_ERROR, SERVER_500]) {
          mockRpc.mockResolvedValueOnce({ data: null, error });
          expect(await fetchPublicStats()).toBeNull();
        }
      });

      it('returns null on { data: null, error: null }', async () => {
        mockRpc.mockResolvedValue({ data: null, error: null });
        expect(await fetchPublicStats()).toBeNull();
      });

      // EDGE CASE: networkApi.js:72 — returns falsy data as null, but passes empty array [] straight through.
      it('returns empty array as-is (truthy) when rpc returns []', async () => {
        mockRpc.mockResolvedValue({ data: [], error: null });
        expect(await fetchPublicStats()).toEqual([]);
      });

      it('returns null when rpc promise rejects', async () => {
        mockRpc.mockRejectedValue(new Error('RPC timeout'));
        expect(await fetchPublicStats()).toBeNull();
      });
    });

    describe('fetchUpcomingEvents', () => {
      it('returns events array and respects custom limit', async () => {
        const chain = createChain({ data: [{ id: 'e1' }], error: null });
        mockFrom.mockReturnValue(chain);
        const res = await fetchUpcomingEvents(5);
        expect(res).toEqual([{ id: 'e1' }]);
        expect(chain.limit).toHaveBeenCalledWith(5);
      });

      it('returns [] on RLS 42501, 500, { data: null, error: null }, malformed payload', async () => {
        const cases = [
          { data: null, error: RLS_ERROR },
          { data: null, error: SERVER_500 },
          { data: null, error: null },
          { data: 'not-an-array', error: null },
          { data: [], error: null },
        ];
        for (const result of cases) {
          mockFrom.mockReturnValueOnce(createChain(result));
          expect(await fetchUpcomingEvents()).toEqual([]);
        }
      });

      it('returns [] when Supabase query promise rejects', async () => {
        mockFrom.mockReturnValue(createChain(() => { throw new Error('Connection reset'); }));
        expect(await fetchUpcomingEvents()).toEqual([]);
      });
    });
  });

  // =========================================================================
  // 2. src/features/people/peopleService.js
  // =========================================================================
  describe('2. peopleService.js', () => {
    it('falls back to direct Supabase public read when /api/people returns 404 and includeHidden=false', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ ok: false, status: 404 }));
      const chain = createChain({ data: [{ id: 'p1', kind: 'fellow' }], error: null });
      mockFrom.mockReturnValue(chain);

      const res = await fetchPeople({ kind: 'fellow', includeHidden: false });
      expect(res).toEqual([{ id: 'p1', kind: 'fellow' }]);
      expect(mockFrom).toHaveBeenCalledWith('people');
      expect(chain.eq).toHaveBeenCalledWith('is_visible', true);
      expect(chain.eq).toHaveBeenCalledWith('kind', 'fellow');
    });

    it('omits kind filter in fallback when kind is "all"', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ ok: false, status: 404 }));
      const chain = createChain({ data: [{ id: 'p1' }], error: null });
      mockFrom.mockReturnValue(chain);

      await fetchPeople({ kind: 'all', includeHidden: false });
      expect(chain.eq).toHaveBeenCalledTimes(1);
      expect(chain.eq).toHaveBeenCalledWith('is_visible', true);
    });

    // EDGE CASE: peopleService.js:29 — swallows Supabase RLS/500 errors on 404 fallback and returns [].
    it('swallows RLS 42501 / 500 error in 404 fallback and returns []', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ ok: false, status: 404 }));
      for (const error of [RLS_ERROR, SERVER_500, PGRST116_ERROR]) {
        mockFrom.mockReturnValueOnce(createChain({ data: null, error }));
        expect(await fetchPeople({ kind: 'all' })).toEqual([]);
      }
    });

    it('returns [] in 404 fallback on { data: null, error: null }', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ ok: false, status: 404 }));
      mockFrom.mockReturnValue(createChain({ data: null, error: null }));
      expect(await fetchPeople()).toEqual([]);
    });

    it('rejects in 404 fallback when Supabase query promise rejects', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ ok: false, status: 404 }));
      mockFrom.mockReturnValue(createChain(() => { throw new Error('Supabase offline'); }));
      await expect(fetchPeople()).rejects.toThrow('Supabase offline');
    });

    it('does NOT fall back to direct Supabase when includeHidden=true on 404', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ ok: false, status: 404, json: { error: 'Not found' } }));
      await expect(fetchPeople({ includeHidden: true })).rejects.toThrow('Not found');
      expect(mockFrom).not.toHaveBeenCalled();
    });

    // BUG: peopleService.js:4 — authHeaders() has no try/catch around supabase.auth.getSession().
    it('rejects when getSession rejects during createPerson / updatePerson / deletePerson / fetchPeople(includeHidden)', async () => {
      mockGetSession.mockRejectedValue(new Error('Session fetch failed'));
      await expect(fetchPeople({ includeHidden: true })).rejects.toThrow('Session fetch failed');
      await expect(createPerson({ name_en: 'Test' })).rejects.toThrow('Session fetch failed');
      await expect(updatePerson({ id: '1', name_en: 'Test' })).rejects.toThrow('Session fetch failed');
      await expect(deletePerson('1')).rejects.toThrow('Session fetch failed');
    });

    it('throws TypeError when getSession resolves to undefined (missing { data })', async () => {
      mockGetSession.mockResolvedValue(undefined);
      await expect(createPerson({ name_en: 'Test' })).rejects.toThrow(TypeError);
    });

    it('proceeds without Authorization header when session is null', async () => {
      mockGetSession.mockResolvedValue({ data: { session: null } });
      global.fetch.mockResolvedValue(makeFetchResponse({ json: { person: { id: 'p1' } } }));
      const person = await createPerson({ name_en: 'Anon' });
      expect(person).toEqual({ id: 'p1' });
      expect(global.fetch.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
    });

    it('encodes hostile id inputs in deletePerson', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ json: { ok: true } }));
      await deletePerson('../../admin?role=superadmin');
      expect(global.fetch.mock.calls[0][0]).toBe(
        `/api/people?id=${encodeURIComponent('../../admin?role=superadmin')}`,
      );
    });
  });

  // =========================================================================
  // 3. src/features/opportunities/services/opportunityService.js
  // =========================================================================
  describe('3. opportunityService.js', () => {
    describe('fetchOpportunities', () => {
      it('returns data from opportunities_accessible ordered by deadline asc', async () => {
        const chain = createChain({ data: [{ id: 'opp-1' }], error: null });
        mockFrom.mockReturnValue(chain);
        const res = await fetchOpportunities();
        expect(res).toEqual([{ id: 'opp-1' }]);
        expect(mockFrom).toHaveBeenCalledWith('opportunities_accessible');
        expect(chain.order).toHaveBeenCalledWith('deadline', { ascending: true });
      });

      it('throws and logs on RLS 42501, PGRST116, and 500 errors', async () => {
        for (const error of [RLS_ERROR, PGRST116_ERROR, SERVER_500]) {
          mockFrom.mockReturnValueOnce(createChain({ data: null, error }));
          await expect(fetchOpportunities()).rejects.toEqual(error);
        }
        expect(consoleErrorSpy).toHaveBeenCalledTimes(3);
      });

      it('returns null on { data: null, error: null }', async () => {
        mockFrom.mockReturnValue(createChain({ data: null, error: null }));
        expect(await fetchOpportunities()).toBeNull();
      });

      it('returns [] on { data: [], error: null }', async () => {
        mockFrom.mockReturnValue(createChain({ data: [], error: null }));
        expect(await fetchOpportunities()).toEqual([]);
      });

      it('rejects on network promise rejection', async () => {
        mockFrom.mockReturnValue(createChain(() => { throw new Error('ECONNRESET'); }));
        await expect(fetchOpportunities()).rejects.toThrow('ECONNRESET');
      });
    });

    describe('createOpportunity', () => {
      it('inserts row and returns data[0]', async () => {
        const chain = createChain({ data: [{ id: 'new-1', title: 'Grant' }], error: null });
        mockFrom.mockReturnValue(chain);
        const res = await createOpportunity({ title: 'Grant' });
        expect(res).toEqual({ id: 'new-1', title: 'Grant' });
        expect(mockFrom).toHaveBeenCalledWith('opportunities');
        expect(chain.insert).toHaveBeenCalledWith([{ title: 'Grant' }]);
      });

      it('throws on RLS 42501, unique 23505, and 500 errors', async () => {
        for (const error of [RLS_ERROR, UNIQUE_ERROR, SERVER_500]) {
          mockFrom.mockReturnValueOnce(createChain({ data: null, error }));
          await expect(createOpportunity({ title: 'Dup' })).rejects.toEqual(error);
        }
      });

      it('returns null on { data: null, error: null }', async () => {
        mockFrom.mockReturnValue(createChain({ data: null, error: null }));
        expect(await createOpportunity({ title: 'Ghost' })).toBeNull();
      });

      it('returns null on { data: [], error: null }', async () => {
        mockFrom.mockReturnValue(createChain({ data: [], error: null }));
        expect(await createOpportunity({ title: 'Empty' })).toBeNull();
      });

      it('rejects on network failure', async () => {
        mockFrom.mockReturnValue(createChain(() => { throw new Error('503 Service Unavailable'); }));
        await expect(createOpportunity({ title: 'NetFail' })).rejects.toThrow('503 Service Unavailable');
      });
    });
  });

  // =========================================================================
  // 4. src/features/news-blog/services/articleService.js
  // =========================================================================
  describe('4. articleService.js', () => {
    describe('toShortArticleId', () => {
      it('shortens valid full UUID to 7 chars', () => {
        expect(toShortArticleId('12345678-1234-1234-1234-1234567890ab')).toBe('1234567');
      });

      it('returns non-UUID / null / undefined / non-string unchanged', () => {
        expect(toShortArticleId('mock-id')).toBe('mock-id');
        expect(toShortArticleId(null)).toBeNull();
        expect(toShortArticleId(undefined)).toBeUndefined();
        expect(toShortArticleId(12345)).toBe(12345);
      });
    });

    describe('resolveArticleFilter', () => {
      it('uses UUID range filter for short hex prefix', () => {
        const qb = createChain({ data: [], error: null });
        resolveArticleFilter(qb, '1234abc');
        expect(qb.gte).toHaveBeenCalledWith('id', '1234abc0-0000-0000-0000-000000000000');
        expect(qb.lte).toHaveBeenCalledWith('id', '1234abcf-ffff-ffff-ffff-ffffffffffff');
        expect(qb.limit).toHaveBeenCalledWith(1);
        expect(qb.eq).not.toHaveBeenCalled();
      });

      it('uses exact eq for full UUID, null, empty string, and hostile SQL strings', () => {
        const fullUuid = '12345678-1234-1234-1234-1234567890ab';
        for (const id of [fullUuid, null, undefined, '', "'; DROP TABLE news_articles; --"]) {
          const qb = createChain({ data: [], error: null });
          resolveArticleFilter(qb, id);
          expect(qb.eq).toHaveBeenCalledWith('id', id);
        }
      });
    });

    describe('deleteArticleById', () => {
      it('returns early without calling Supabase when articleId is falsy', async () => {
        await deleteArticleById('');
        await deleteArticleById(null);
        await deleteArticleById(undefined);
        expect(mockFrom).not.toHaveBeenCalled();
      });

      it('deletes reactions, comments, then news_articles in order', async () => {
        mockFrom.mockImplementation(() => createChain({ data: null, error: null }));
        await deleteArticleById('art-1');
        expect(mockFrom.mock.calls.map((c) => c[0])).toEqual([
          'article_reactions',
          'article_comments',
          'news_articles',
        ]);
      });

      it('throws when reactions delete returns RLS 42501 error', async () => {
        mockFrom.mockImplementation((table) => {
          if (table === 'article_reactions') return createChain({ error: RLS_ERROR });
          if (table === 'article_comments') return createChain({ error: SERVER_500 });
          return createChain({ error: null });
        });
        await expect(deleteArticleById('art-1')).rejects.toEqual(RLS_ERROR);
      });

      it('throws when final news_articles delete returns RLS 42501 or 500', async () => {
        for (const error of [RLS_ERROR, PGRST116_ERROR, SERVER_500]) {
          mockFrom.mockImplementationOnce(() => createChain({ error: null }))
            .mockImplementationOnce(() => createChain({ error: null }))
            .mockImplementationOnce(() => createChain({ error }));
          await expect(deleteArticleById('art-1')).rejects.toEqual(error);
        }
      });

      it('rejects if reactions delete promise rejects (aborts remaining deletes)', async () => {
        mockFrom.mockImplementation((table) => {
          if (table === 'article_reactions') return createChain(() => { throw new Error('Network fail'); });
          return createChain({ error: null });
        });
        await expect(deleteArticleById('art-1')).rejects.toThrow('Network fail');
        expect(mockFrom).toHaveBeenCalledTimes(1);
      });

      it('rejects if news_articles delete returns undefined (destructuring { error } fails)', async () => {
        mockFrom.mockImplementation((table) => {
          if (table === 'news_articles') return createChain(undefined);
          return createChain({ error: null });
        });
        await expect(deleteArticleById('art-1')).rejects.toThrow(TypeError);
      });
    });
  });

  // =========================================================================
  // 5. src/features/fellowships/fellowshipsService.js
  // =========================================================================
  describe('5. fellowshipsService.js', () => {
    // BUG: fellowshipsService.js:4 — authHeaders() has no try/catch around supabase.auth.getSession().
    it('rejects when getSession rejects for authenticated calls', async () => {
      mockGetSession.mockRejectedValue(new Error('Auth unavailable'));
      await expect(fetchFellowships({ includeDrafts: true })).rejects.toThrow('Auth unavailable');
      await expect(fellowshipAction('POST', { title: 'Test' })).rejects.toThrow('Auth unavailable');
      await expect(removeCohortCourse('req-1')).rejects.toThrow('Auth unavailable');
    });

    it('throws TypeError when getSession resolves to undefined', async () => {
      mockGetSession.mockResolvedValue(undefined);
      await expect(fellowshipAction('PATCH', { id: '1' })).rejects.toThrow(TypeError);
    });

    it('does not call getSession when fetchFellowships({ includeDrafts: false })', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ json: { cohorts: [] } }));
      const data = await fetchFellowships({ includeDrafts: false });
      expect(data).toEqual({ cohorts: [] });
      expect(mockGetSession).not.toHaveBeenCalled();
    });

    it('proceeds without Authorization header when session is null', async () => {
      mockGetSession.mockResolvedValue({ data: { session: null } });
      global.fetch.mockResolvedValue(makeFetchResponse({ json: { ok: true } }));
      await fellowshipAction('POST', { title: 'NoAuth' });
      expect(global.fetch.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
    });

    it('handles non-JSON error responses in fetchFellowships, fellowshipAction, and removeCohortCourse', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ ok: false, status: 502, rejectJson: true }));
      await expect(fetchFellowships()).rejects.toThrow('Failed to load fellowships (502)');
      await expect(fellowshipAction('POST', {})).rejects.toThrow('Request failed (502)');
      await expect(removeCohortCourse('c-1')).rejects.toThrow('Delete failed (502)');
    });

    it('encodes hostile id in removeCohortCourse', async () => {
      global.fetch.mockResolvedValue(makeFetchResponse({ json: { ok: true } }));
      await removeCohortCourse('id&admin=true#<script>');
      expect(global.fetch.mock.calls[0][0]).toBe(
        `/api/fellowships?type=course_requirement&id=${encodeURIComponent('id&admin=true#<script>')}`,
      );
    });
  });
});
