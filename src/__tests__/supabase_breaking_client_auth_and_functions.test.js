// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, waitFor, act } from '@testing-library/preact';
import { h } from 'preact';

// ─── SHARED MOCKS FOR @supabase/supabase-js ──────────────────────────────────
const { mockCreateClient, defaultSharedHolder } = vi.hoisted(() => {
  const holder = {
    current: {
      auth: {},
      from: () => { throw new Error('mock client not initialized'); },
      _calls: [],
    },
  };
  const fn = vi.fn((..._args) => holder.current);
  return { mockCreateClient: fn, defaultSharedHolder: holder };
});
vi.mock('@supabase/supabase-js', () => ({
  createClient: (...args) => mockCreateClient(...args),
}));

// Reusable chainable query builder factory
function createQueryBuilder(resolveFn) {
  const state = {
    op: 'select',
    payload: undefined,
    selectArgs: undefined,
    selectOpts: undefined,
    filters: [],
    orders: [],
    limitVal: undefined,
    rangeArgs: undefined,
    upsertOpts: undefined,
    isSingle: false,
    isMaybeSingle: false,
  };

  const builder = {
    _state: state,
    select(cols, opts) {
      state.selectArgs = cols;
      state.selectOpts = opts;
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
    upsert(payload, opts) {
      state.op = 'upsert';
      state.payload = payload;
      state.upsertOpts = opts;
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
    gte(col, val) {
      state.filters.push({ op: 'gte', col, val });
      return builder;
    },
    in(col, vals) {
      state.filters.push({ op: 'in', col, vals });
      return builder;
    },
    is(col, val) {
      state.filters.push({ op: 'is', col, val });
      return builder;
    },
    or(expr) {
      state.filters.push({ op: 'or', expr });
      return builder;
    },
    order(col, opts) {
      state.orders.push({ col, opts });
      return builder;
    },
    limit(n) {
      state.limitVal = n;
      return builder;
    },
    range(from, to) {
      state.rangeArgs = [from, to];
      return builder;
    },
    single() {
      state.isSingle = true;
      return Promise.resolve().then(() => resolveFn(state));
    },
    maybeSingle() {
      state.isMaybeSingle = true;
      return Promise.resolve().then(() => resolveFn(state));
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve().then(() => resolveFn(state)).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

function createMockClient({
  handlers = {},
  auth = {},
} = {}) {
  const calls = [];
  const defaultAuth = {
    getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'u-1', email: 'user@example.com' } }, error: null }),
    getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
    onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    signUp: vi.fn().mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null }),
    signInWithPassword: vi.fn().mockResolvedValue({ data: { user: { id: 'u-1' }, session: {} }, error: null }),
    signInWithOAuth: vi.fn().mockResolvedValue({ data: { url: 'https://oauth.example' }, error: null }),
    signOut: vi.fn().mockResolvedValue({ error: null }),
    admin: {
      listUsers: vi.fn().mockResolvedValue({ data: { users: [] }, error: null }),
    },
  };

  const client = {
    _calls: calls,
    auth: { ...defaultAuth, ...auth, admin: { ...defaultAuth.admin, ...(auth.admin || {}) } },
    from(table) {
      return createQueryBuilder((state) => {
        const entry = { table, ...state };
        calls.push(entry);
        const handler = handlers[table];
        if (typeof handler === 'function') return handler(entry);
        if (handler !== undefined) return handler;
        return { data: state.isSingle || state.isMaybeSingle ? null : [], error: null };
      });
    },
  };
  return client;
}

const PG_ERRORS = {
  rls: { code: '42501', message: 'permission denied for table' },
  unique: { code: '23505', message: 'duplicate key value violates unique constraint' },
  fk: { code: '23503', message: 'violates foreign key constraint' },
  noRows: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' },
  customRaise: { code: 'P0001', message: 'custom business rule violation' },
  missingTable: { code: '42P01', message: 'relation does not exist' },
  timeout: { code: '57014', message: 'canceling statement due to statement timeout' },
  internal: { code: '500', message: 'Internal server error' },
};

const ENV_NET = {
  SUPABASE_URL: 'https://test.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
};

const ENV_VITE = {
  VITE_SUPABASE_URL: 'https://test.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
};

function makeRequest(url, { method = 'GET', body, rawBody, headers = {} } = {}) {
  const init = { method, headers: { ...headers } };
  if (rawBody !== undefined) {
    init.body = rawBody;
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    if (!init.headers['Content-Type']) init.headers['Content-Type'] = 'application/json';
  }
  return new Request(url, init);
}

// Bind to the hoisted client object that supabaseClient.js captured at import time
const sharedClient = defaultSharedHolder.current;
function resetShared(config) {
  const next = createMockClient(config);
  sharedClient.auth = next.auth;
  sharedClient.from = next.from;
  sharedClient._calls = next._calls;
  return next;
}
resetShared();

import { authService } from '../features/auth/services/authService.js';
import { AuthProvider, useAuth, evaluatePermission } from '../features/auth/hooks/useAuth.jsx';
import {
  adminClient,
  getCaller,
  hasNetworkPermission,
  isApprovedMember,
  readJson,
} from '../../functions/_lib/network.js';
import {
  onRequestPost as assignmentsPost,
  onRequestGet as assignmentsGet,
  onRequestOptions as assignmentsOptions,
} from '../../functions/api/assignments.js';
import { onRequestGet as analyticsGet } from '../../functions/api/admin-course-analytics.js';
import {
  onRequestGet as fellowshipsGet,
  onRequestPost as fellowshipsPost,
  onRequestPatch as fellowshipsPatch,
  onRequestDelete as fellowshipsDelete,
  onRequestOptions as fellowshipsOptions,
} from '../../functions/api/fellowships.js';
import {
  onRequestGet as networkAdminGet,
  onRequestPatch as networkAdminPatch,
  onRequestPut as networkAdminPut,
  onRequestOptions as networkAdminOptions,
} from '../../functions/api/network-admin.js';
import {
  onRequestGet as membershipGet,
  onRequestPost as membershipPost,
  onRequestPatch as membershipPatch,
  onRequestOptions as membershipOptions,
} from '../../functions/api/network-membership.js';
import {
  onRequestGet as peopleGet,
  onRequestPost as peoplePost,
  onRequestPatch as peoplePatch,
  onRequestDelete as peopleDelete,
  onRequestOptions as peopleOptions,
} from '../../functions/api/people.js';
import {
  onRequestPost as contactPost,
  onRequestOptions as contactOptions,
} from '../../functions/api/network-contact.js';

// Helper to route user client vs admin client in Cloudflare Pages Functions
function routeClients({ userClient, adminClientObj }) {
  mockCreateClient.mockImplementation((_url, key) => {
    if (key === 'service-key') return adminClientObj;
    return userClient;
  });
}

function makeUserClient(user = { id: 'u-1', email: 'u1@example.com' }, error = null) {
  return createMockClient({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user }, error }),
    },
  });
}

const VALID_UUID = '11111111-1111-1111-1111-111111111111';
const VALID_UUID_2 = '22222222-2222-2222-2222-222222222222';

beforeEach(() => {
  vi.clearAllMocks();
  authService.clearProfileCache();
  localStorage.clear();
  resetShared();
  mockCreateClient.mockImplementation(() => sharedClient);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

// ═════════════════════════════════════════════════════════════════════════════
// 1. src/utils/supabaseClient.js
// ═════════════════════════════════════════════════════════════════════════════
describe('1. supabaseClient.js', () => {
  it('warns and uses placeholder URL/key when env vars are missing', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fakeCreate = vi.fn().mockReturnValue({ auth: {} });
    vi.doMock('@supabase/supabase-js', () => ({ createClient: fakeCreate }));

    await import('../utils/supabaseClient.js?case=missing');

    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('Supabase URL or Anon Key is missing')
    );
    expect(fakeCreate).toHaveBeenCalledWith(
      'https://placeholder-project.supabase.co',
      expect.stringContaining('.placeholder'),
      {
        auth: {
          detectSessionInUrl: true,
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
        },
      }
    );
  });

  it('uses configured VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY without warning', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://real.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'real-anon-key');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fakeCreate = vi.fn().mockReturnValue({ auth: {} });
    vi.doMock('@supabase/supabase-js', () => ({ createClient: fakeCreate }));

    await import('../utils/supabaseClient.js?case=configured');

    expect(warnSpy).not.toHaveBeenCalled();
    expect(fakeCreate).toHaveBeenCalledWith(
      'https://real.supabase.co',
      'real-anon-key',
      expect.objectContaining({
        auth: expect.objectContaining({ flowType: 'pkce', persistSession: true }),
      })
    );
  });

  it('propagates createClient throw if malformed config crashes SDK', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'not-a-url');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'bad');
    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => {
        throw new Error('Invalid supabaseUrl: Must be a valid HTTP or HTTPS URL.');
      },
    }));

    await expect(import('../utils/supabaseClient.js?case=throw')).rejects.toThrow(
      'Invalid supabaseUrl'
    );
  });

  it('warns when only one of URL or Anon Key is missing', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://only-url.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fakeCreate = vi.fn().mockReturnValue({ auth: {} });
    vi.doMock('@supabase/supabase-js', () => ({ createClient: fakeCreate }));

    await import('../utils/supabaseClient.js?case=partial');

    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(fakeCreate.mock.calls[0][1]).toContain('.placeholder');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. src/features/auth/services/authService.js
// ═════════════════════════════════════════════════════════════════════════════
describe('2. authService.js', () => {
  // Replace methods on the already-bound sharedClient cleanly via its mutable properties
  function bindShared(config) {
    const next = createMockClient(config);
    sharedClient.auth = next.auth;
    sharedClient.from = next.from;
    sharedClient._calls = next._calls;
    return next;
  }

  describe('cache helpers', () => {
    it('returns null for missing/empty/expired cache entries', () => {
      vi.useFakeTimers();
      expect(authService.getCachedProfile(null)).toBeNull();
      expect(authService.getCachedProfile('')).toBeNull();
      authService.setCachedProfile('u-1', { id: 'u-1' }, 1000);
      expect(authService.getCachedProfile('u-1')).toEqual({ id: 'u-1' });
      vi.advanceTimersByTime(1001);
      expect(authService.getCachedProfile('u-1')).toBeNull();
    });

    it('ignores setCachedProfile when userId or profile is falsy', () => {
      authService.setCachedProfile('', { id: 'x' });
      authService.setCachedProfile('u-1', null);
      expect(authService._profileCache.size).toBe(0);
    });
  });

  describe('signUp / signIn / signInWithOAuth / signOut', () => {
    it('signUp throws Supabase error (e.g. unique/42501/500)', async () => {
      bindShared({
        auth: {
          signUp: vi.fn().mockResolvedValue({ data: null, error: PG_ERRORS.unique }),
        },
      });
      await expect(authService.signUp('a@b.com', 'pw')).rejects.toEqual(PG_ERRORS.unique);
    });

    it('signUp propagates network rejection', async () => {
      bindShared({
        auth: {
          signUp: vi.fn().mockRejectedValue(new Error('Failed to fetch')),
        },
      });
      await expect(authService.signUp('a@b.com', 'pw')).rejects.toThrow('Failed to fetch');
    });

    it('signIn throws when auth returns error', async () => {
      bindShared({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({ data: null, error: { message: 'Invalid login credentials' } }),
        },
      });
      await expect(authService.signIn('a@b.com', 'wrong')).rejects.toThrow('Invalid login credentials');
    });

    it('signIn resolves even when non-critical post-login updateOnlineStatus fails with 42501', async () => {
      bindShared({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null }),
        },
        handlers: {
          profiles: { data: null, error: PG_ERRORS.rls },
        },
      });
      const res = await authService.signIn('a@b.com', 'pw');
      expect(res.user.id).toBe('u-1');
    });

    it('signIn handles malformed response { data: null, error: null } gracefully', async () => {
      bindShared({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({ data: null, error: null }),
        },
      });
      const res = await authService.signIn('a@b.com', 'pw');
      expect(res).toBeNull();
    });

    it('signInWithOAuth throws Supabase error and network rejection', async () => {
      bindShared({
        auth: {
          signInWithOAuth: vi.fn().mockResolvedValue({ data: null, error: PG_ERRORS.internal }),
        },
      });
      await expect(authService.signInWithOAuth('google')).rejects.toEqual(PG_ERRORS.internal);

      bindShared({
        auth: {
          signInWithOAuth: vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError')),
        },
      });
      await expect(authService.signInWithOAuth('google')).rejects.toThrow('Aborted');
    });

    it('signOut swallows updateOnlineStatus failure but still calls auth.signOut', async () => {
      const signOutSpy = vi.fn().mockResolvedValue({ error: null });
      authService.setCachedProfile('u-1', { id: 'u-1' });
      bindShared({
        auth: { signOut: signOutSpy },
        handlers: { profiles: { data: null, error: PG_ERRORS.rls } },
      });

      await expect(authService.signOut('u-1')).resolves.toBeUndefined();
      expect(authService.getCachedProfile('u-1')).toBeNull();
      expect(signOutSpy).toHaveBeenCalledTimes(1);
    });

    it('signOut clears all cache when userId is omitted and throws if auth.signOut errors', async () => {
      authService.setCachedProfile('u-1', { id: 'u-1' });
      authService.setCachedProfile('u-2', { id: 'u-2' });
      bindShared({
        auth: { signOut: vi.fn().mockResolvedValue({ error: PG_ERRORS.timeout }) },
      });

      await expect(authService.signOut()).rejects.toEqual(PG_ERRORS.timeout);
      expect(authService._profileCache.size).toBe(0);
    });
  });

  describe('updateOnlineStatus', () => {
    it('returns undefined without hitting DB when userId is null/empty', async () => {
      const client = bindShared({});
      expect(await authService.updateOnlineStatus(null, true)).toBeUndefined();
      expect(await authService.updateOnlineStatus('', false)).toBeUndefined();
      expect(client._calls).toHaveLength(0);
    });

    it.each([
      ['42501 RLS', PG_ERRORS.rls],
      ['23503 FK', PG_ERRORS.fk],
      ['42P01 missing table', PG_ERRORS.missingTable],
      ['57014 timeout', PG_ERRORS.timeout],
    ])('throws on %s', async (_label, err) => {
      bindShared({ handlers: { profiles: { data: null, error: err } } });
      await expect(authService.updateOnlineStatus('u-1', true)).rejects.toEqual(err);
    });

    it('propagates network rejection', async () => {
      bindShared({
        handlers: {
          profiles: () => Promise.reject(new Error('Failed to fetch')),
        },
      });
      await expect(authService.updateOnlineStatus('u-1', false)).rejects.toThrow('Failed to fetch');
    });
  });

  describe('getUserProfile', () => {
    it('returns null for falsy userId without querying DB', async () => {
      const client = bindShared({});
      expect(await authService.getUserProfile(null)).toBeNull();
      expect(await authService.getUserProfile('')).toBeNull();
      expect(client._calls).toHaveLength(0);
    });

    it('throws PGRST116 / 42501 / 500 from profiles query', async () => {
      for (const err of [PG_ERRORS.noRows, PG_ERRORS.rls, PG_ERRORS.internal]) {
        bindShared({ handlers: { profiles: { data: null, error: err } } });
        await expect(authService.getUserProfile('u-1', { forceRefresh: true })).rejects.toEqual(err);
      }
    });

    it('returns null when profiles returns { data: null, error: null }', async () => {
      bindShared({
        handlers: {
          profiles: { data: null, error: null },
          user_permissions: { data: [], error: null },
        },
      });
      await expect(authService.getUserProfile('u-1')).resolves.toBeNull();
    });

    it('falls back to [] without poisoning cache when user_permissions returns { error: 42501 }', async () => {
      bindShared({
        handlers: {
          profiles: { data: { id: 'u-1', role: 'user' }, error: null },
          user_permissions: { data: null, error: PG_ERRORS.rls },
        },
      });
      const profile = await authService.getUserProfile('u-1');
      expect(profile.custom_permissions).toEqual([]);
      expect(authService.getCachedProfile('u-1')).toBeNull();
    });

    it('swallows thrown network error on user_permissions and falls back to []', async () => {
      bindShared({
        handlers: {
          profiles: { data: { id: 'u-1', role: 'user' }, error: null },
          user_permissions: () => Promise.reject(new Error('Failed to fetch')),
        },
      });
      const profile = await authService.getUserProfile('u-1');
      expect(profile.custom_permissions).toEqual([]);
    });

    it('filters out null/missing nested permissions(perm_key) safely', async () => {
      bindShared({
        handlers: {
          profiles: { data: { id: 'u-1', role: 'user' }, error: null },
          user_permissions: {
            data: [
              { permissions: { perm_key: 'manage:network' } },
              { permissions: null },
              {},
              { permissions: { perm_key: '' } },
            ],
            error: null,
          },
        },
      });
      const profile = await authService.getUserProfile('u-1');
      expect(profile.custom_permissions).toEqual(['manage:network']);
    });

    it('returns cached profile unless forceRefresh is true', async () => {
      const client = bindShared({
        handlers: {
          profiles: { data: { id: 'u-1', role: 'user', full_name: 'Cached' }, error: null },
          user_permissions: { data: [], error: null },
        },
      });
      await authService.getUserProfile('u-1');
      const countAfterFirst = client._calls.length;
      const cached = await authService.getUserProfile('u-1');
      expect(cached.full_name).toBe('Cached');
      expect(client._calls.length).toBe(countAfterFirst);

      await authService.getUserProfile('u-1', { forceRefresh: true });
      expect(client._calls.length).toBeGreaterThan(countAfterFirst);
    });

    it('accepts hostile/SQLi-like userId strings without client-side crash', async () => {
      const client = bindShared({
        handlers: {
          profiles: { data: null, error: PG_ERRORS.noRows },
        },
      });
      const hostile = "' OR 1=1; -- <script>alert(1)</script>";
      await expect(authService.getUserProfile(hostile)).rejects.toEqual(PG_ERRORS.noRows);
      expect(client._calls[0].filters).toEqual([{ op: 'eq', col: 'id', val: hostile }]);
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. src/features/auth/hooks/useAuth.jsx
// ═════════════════════════════════════════════════════════════════════════════
describe('3. useAuth.jsx', () => {
  function bindShared(config) {
    const next = createMockClient(config);
    sharedClient.auth = next.auth;
    sharedClient.from = next.from;
    sharedClient._calls = next._calls;
    return next;
  }

  function AuthProbe({ onState }) {
    const ctx = useAuth();
    onState(ctx);
    return h('div', { 'data-testid': 'loading' }, String(ctx.loading));
  }

  it('evaluatePermission handles null/unknown roles, non-arrays, aliases, and disabled perms', () => {
    expect(evaluatePermission(null, null)).toBe(true);
    expect(evaluatePermission('view:public_content', null)).toBe(true);
    expect(evaluatePermission('manage:system', null)).toBe(false);
    expect(evaluatePermission('manage:courses', 'user', ['manage:any_course'], [])).toBe(true);
    expect(evaluatePermission('manage:courses', 'admin', [], ['manage:any_course'])).toBe(false);
    expect(evaluatePermission('view:free_content', 'unknown_role', 'bad', 'bad')).toBe(true);
    expect(evaluatePermission('toString', 'user')).toBe(false);
  });

  it('sets error and finishes loading when supabase.auth.getSession rejects', async () => {
    bindShared({
      auth: {
        getSession: vi.fn().mockRejectedValue(new Error('Network offline')),
      },
    });
    let latest;
    render(h(AuthProvider, null, h(AuthProbe, { onState: (s) => { latest = s; } })));

    await waitFor(() => expect(latest.loading).toBe(false));
    expect(latest.error).toBe('Network offline');
    expect(latest.user).toBeNull();
  });

  it('handles malformed getSession response { data: null, error: null } by setting error', async () => {
    bindShared({
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: null, error: null }),
      },
    });
    let latest;
    render(h(AuthProvider, null, h(AuthProbe, { onState: (s) => { latest = s; } })));

    await waitFor(() => expect(latest.loading).toBe(false));
    expect(latest.error).toBeTruthy();
  });

  it('handles onAuthStateChange SIGNED_OUT cleanly (NOTE: stale closure user?.id)', async () => {
    let authCb;
    const unsubscribe = vi.fn();
    const client = bindShared({
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: 'u-1', email: 'a@b.com' }, access_token: 'tok-1' } },
          error: null,
        }),
        onAuthStateChange: vi.fn((cb) => {
          authCb = cb;
          return { data: { subscription: { unsubscribe } } };
        }),
      },
      handlers: {
        profiles: { data: { id: 'u-1', role: 'user' }, error: null },
        user_permissions: { data: [], error: null },
      },
    });

    let latest;
    const { unmount } = render(h(AuthProvider, null, h(AuthProbe, { onState: (s) => { latest = s; } })));
    await waitFor(() => expect(authCb).toBeDefined());
    await waitFor(() => expect(latest.userProfile?.id).toBe('u-1'));

    const callsBefore = client._calls.filter((c) => c.table === 'profiles' && c.op === 'update').length;
    await act(async () => {
      await authCb('SIGNED_OUT', null);
    });

    // BUG: onAuthStateChange closes over initial `user` (null), so prevUserId is undefined
    // and updateOnlineStatus(prevUserId, false) is NEVER called on SIGNED_OUT!
    const callsAfter = client._calls.filter((c) => c.table === 'profiles' && c.op === 'update').length;
    expect(latest.userProfile).toBeNull();
    expect(callsAfter).toBe(callsBefore);

    unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('verifyAndSetDevAdmin is disabled and never grants superadmin role client-side', async () => {
    bindShared({
      auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) },
    });
    let latest;
    render(h(AuthProvider, null, h(AuthProbe, { onState: (s) => { latest = s; } })));
    await waitFor(() => expect(latest.loading).toBe(false));

    await act(async () => {
      const ok = await latest.verifyAndSetDevAdmin('anything');
      expect(ok).toBe(false);
    });
    expect(latest.userProfile?.role).not.toBe('superadmin');
    expect(latest.hasPermission('manage:system')).toBe(false);
  });

  it('recovers from corrupt disabled_permissions JSON in localStorage', async () => {
    localStorage.setItem('disabled_permissions', '{not valid json');
    bindShared({
      auth: { getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }) },
    });
    let latest;
    render(h(AuthProvider, null, h(AuthProbe, { onState: (s) => { latest = s; } })));
    await waitFor(() => expect(latest.loading).toBe(false));
    expect(latest.disabledPermissions).toEqual([]);
  });

  it('signOut swallows backend signOut rejection and clears local state immediately', async () => {
    bindShared({
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signOut: vi.fn().mockRejectedValue(new Error('Backend down')),
      },
    });
    let latest;
    render(h(AuthProvider, { initialProfile: { id: 'u-1', email: 'a@b.com', role: 'user' } },
      h(AuthProbe, { onState: (s) => { latest = s; } })
    ));

    await act(async () => {
      await latest.signOut();
    });
    expect(latest.user).toBeNull();
    expect(latest.userProfile).toBeNull();
  });

  it('signIn / signUp / signInWithOAuth store error message and rethrow', async () => {
    bindShared({
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
        signInWithPassword: vi.fn().mockResolvedValue({ data: null, error: { message: 'Bad creds' } }),
        signUp: vi.fn().mockResolvedValue({ data: null, error: { message: 'Email exists' } }),
        signInWithOAuth: vi.fn().mockResolvedValue({ data: null, error: { message: 'OAuth fail' } }),
      },
    });
    let latest;
    render(h(AuthProvider, null, h(AuthProbe, { onState: (s) => { latest = s; } })));
    await waitFor(() => expect(latest.loading).toBe(false));

    await act(async () => {
      await expect(latest.signIn('a@b.com', 'x')).rejects.toThrow('Bad creds');
    });
    expect(latest.error).toBe('Bad creds');

    await act(async () => {
      await expect(latest.signUp('a@b.com', 'x')).rejects.toThrow('Email exists');
    });
    expect(latest.error).toBe('Email exists');

    await act(async () => {
      await expect(latest.signInWithOAuth('google')).rejects.toThrow('OAuth fail');
    });
    expect(latest.error).toBe('OAuth fail');
  });

  it('visibilitychange hidden sends keepalive PATCH to Supabase REST endpoint and survives fetch failure', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://test.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unload fetch failed'));

    bindShared({
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: 'u-1', email: 'a@b.com' }, access_token: 'tok-xyz' } },
          error: null,
        }),
      },
      handlers: {
        profiles: { data: { id: 'u-1', role: 'user' }, error: null },
        user_permissions: { data: [], error: null },
      },
    });

    let latest;
    render(h(AuthProvider, null, h(AuthProbe, { onState: (s) => { latest = s; } })));
    await waitFor(() => expect(latest.userProfile?.id).toBe('u-1'));

    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://test.supabase.co/rest/v1/profiles?id=eq.u-1',
      expect.objectContaining({
        method: 'PATCH',
        keepalive: true,
        headers: expect.objectContaining({
          Authorization: 'Bearer tok-xyz',
          apikey: 'anon-key',
        }),
      })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. functions/_lib/network.js
// ═════════════════════════════════════════════════════════════════════════════
describe('4. functions/_lib/network.js', () => {
  it('adminClient throws when any Supabase env var is missing', () => {
    expect(() => adminClient({})).toThrow('Server is missing Supabase configuration');
    expect(() => adminClient({ SUPABASE_URL: 'https://x.co', SUPABASE_ANON_KEY: 'a' })).toThrow(
      'Server is missing Supabase configuration'
    );
  });

  it('getCaller returns null for missing/empty/bare-Bearer Authorization header without creating a client', async () => {
    const req1 = makeRequest('https://app.test/api/x');
    const req2 = makeRequest('https://app.test/api/x', { headers: { Authorization: '' } });
    const req3 = makeRequest('https://app.test/api/x', { headers: { Authorization: 'Bearer   ' } });
    expect(await getCaller(req1, ENV_NET)).toBeNull();
    expect(await getCaller(req2, ENV_NET)).toBeNull();
    expect(await getCaller(req3, ENV_NET)).toBeNull();
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  // EDGE CASE: getCaller calls supabaseConfig(env), requiring SUPABASE_SERVICE_ROLE_KEY even though it only needs URL + anonKey
  it('getCaller throws if SUPABASE_SERVICE_ROLE_KEY is missing when token is present (EDGE CASE)', async () => {
    const req = makeRequest('https://app.test/api/x', { headers: { Authorization: 'Bearer tok' } });
    await expect(
      getCaller(req, { SUPABASE_URL: 'https://x.co', SUPABASE_ANON_KEY: 'anon' })
    ).rejects.toThrow('Server is missing Supabase configuration');
  });

  it('getCaller returns null on auth.getUser error or null user', async () => {
    mockCreateClient.mockReturnValue(makeUserClient(null, { message: 'JWT expired' }));
    const req = makeRequest('https://app.test/api/x', { headers: { Authorization: 'Bearer expired' } });
    expect(await getCaller(req, ENV_NET)).toBeNull();

    mockCreateClient.mockReturnValue(makeUserClient(null, null));
    expect(await getCaller(req, ENV_NET)).toBeNull();
  });

  it('hasNetworkPermission returns false for missing userId or DB errors (swallowed)', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: null, error: PG_ERRORS.rls },
        user_permissions: { data: null, error: PG_ERRORS.timeout },
      },
    });
    expect(await hasNetworkPermission(sb, null, 'manage:network')).toBe(false);
    // EDGE CASE: DB errors are ignored and treated identically to "permission denied"
    expect(await hasNetworkPermission(sb, 'u-1', 'manage:network')).toBe(false);
  });

  it('hasNetworkPermission handles admin role, explicit grant, and is_granted=false', async () => {
    const adminSb = createMockClient({
      handlers: { profiles: { data: { role: 'superadmin' }, error: null } },
    });
    expect(await hasNetworkPermission(adminSb, 'u-1', 'manage:network')).toBe(true);

    const revokedSb = createMockClient({
      handlers: {
        profiles: { data: { role: 'user' }, error: null },
        user_permissions: { data: [{ is_granted: false }], error: null },
      },
    });
    expect(await hasNetworkPermission(revokedSb, 'u-1', 'manage:network')).toBe(false);

    const grantedSb = createMockClient({
      handlers: {
        profiles: { data: { role: 'user' }, error: null },
        user_permissions: { data: [{ is_granted: true }], error: null },
      },
    });
    expect(await hasNetworkPermission(grantedSb, 'u-1', 'manage:network')).toBe(true);
  });

  it('isApprovedMember returns false on missing userId, DB error, or non-approved status', async () => {
    const sbErr = createMockClient({
      handlers: { network_memberships: { data: null, error: PG_ERRORS.internal } },
    });
    expect(await isApprovedMember(sbErr, null)).toBe(false);
    expect(await isApprovedMember(sbErr, 'u-1')).toBe(false);

    const sbPending = createMockClient({
      handlers: { network_memberships: { data: { status: 'pending' }, error: null } },
    });
    expect(await isApprovedMember(sbPending, 'u-1')).toBe(false);
  });

  it('readJson returns null on malformed JSON body', async () => {
    const req = makeRequest('https://app.test/api/x', { method: 'POST', rawBody: '{broken' });
    expect(await readJson(req)).toBeNull();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. functions/api/assignments.js
// ═════════════════════════════════════════════════════════════════════════════
describe('5. functions/api/assignments.js', () => {
  it('OPTIONS returns 204', async () => {
    const res = await assignmentsOptions();
    expect(res.status).toBe(204);
  });

  it('POST returns 401 when Authorization header missing or token invalid', async () => {
    const r1 = await assignmentsPost({ request: makeRequest('https://a.test/api/assignments', { method: 'POST' }), env: ENV_VITE });
    expect(r1.status).toBe(401);

    routeClients({ userClient: makeUserClient(null, { message: 'Invalid JWT' }), adminClientObj: createMockClient() });
    const r2 = await assignmentsPost({
      request: makeRequest('https://a.test/api/assignments', { method: 'POST', headers: { Authorization: 'Bearer bad' }, body: {} }),
      env: ENV_VITE,
    });
    expect(r2.status).toBe(401);
  });

  it('POST returns 500 on malformed JSON body or missing env vars', async () => {
    routeClients({ userClient: makeUserClient(), adminClientObj: createMockClient() });
    const r1 = await assignmentsPost({
      request: makeRequest('https://a.test/api/assignments', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        rawBody: 'not-json',
      }),
      env: ENV_VITE,
    });
    expect(r1.status).toBe(500);

    mockCreateClient.mockImplementation(() => { throw new Error('supabaseUrl is required'); });
    const r2 = await assignmentsPost({
      request: makeRequest('https://a.test/api/assignments', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: {},
      }),
      env: {},
    });
    expect(r2.status).toBe(500);
  });

  it('POST resolves non-UUID lessonId via modules/lessons fallback and returns 500 on insert/update DB errors', async () => {
    const adminSb = createMockClient({
      handlers: {
        modules: { data: [{ id: 'mod-1' }], error: null },
        lessons: { data: [{ id: VALID_UUID }], error: null },
        assignment_submissions: (state) => {
          if (state.op === 'select') return { data: null, error: null };
          return { data: null, error: PG_ERRORS.fk };
        },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminSb });

    const res = await assignmentsPost({
      request: makeRequest('https://a.test/api/assignments', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { courseId: 'c-1', lessonId: 'live_session_1', notes: '<script>x</script>' },
      }),
      env: ENV_VITE,
    });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('foreign key');
  });

  it('POST updates existing submission and surfaces 42501 RLS error', async () => {
    const adminSb = createMockClient({
      handlers: {
        assignment_submissions: (state) => {
          if (state.op === 'select') return { data: { id: 'sub-1' }, error: null };
          return { data: null, error: PG_ERRORS.rls };
        },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminSb });

    const res = await assignmentsPost({
      request: makeRequest('https://a.test/api/assignments', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { courseId: 'c-1', lessonId: VALID_UUID },
      }),
      env: ENV_VITE,
    });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('permission denied');
  });

  it('GET returns 401 without auth and 403 for non-admin in mode=admin', async () => {
    const r1 = await assignmentsGet({ request: makeRequest('https://a.test/api/assignments'), env: ENV_VITE });
    expect(r1.status).toBe(401);

    const adminSb = createMockClient({
      handlers: { profiles: { data: { role: 'user' }, error: null } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminSb });
    const r2 = await assignmentsGet({
      request: makeRequest('https://a.test/api/assignments?mode=admin', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(r2.status).toBe(403);
  });

  it('GET mode=admin returns 500 on submissions error and gracefully handles profiles enrichment error', async () => {
    const adminErr = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        assignment_submissions: { data: null, error: PG_ERRORS.timeout },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminErr });
    const r1 = await assignmentsGet({
      request: makeRequest('https://a.test/api/assignments?mode=admin', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(r1.status).toBe(500);

    const adminPartial = createMockClient({
      handlers: {
        profiles: (state) => {
          if (state.isSingle) return { data: { role: 'superadmin' }, error: null };
          return { data: null, error: PG_ERRORS.rls };
        },
        assignment_submissions: { data: [{ id: 's-1', user_id: 'u-9' }], error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminPartial });
    const r2 = await assignmentsGet({
      request: makeRequest('https://a.test/api/assignments?mode=admin&courseId=c-1', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(r2.status).toBe(200);
    const body = await r2.json();
    expect(body.submissions[0].user_name).toBe('Student');
    expect(body.submissions[0].user_email).toBe('N/A');
  });

  it('GET student mode ignores PGRST116 and throws other DB errors as 500', async () => {
    const adminNoRows = createMockClient({
      handlers: { assignment_submissions: { data: null, error: PG_ERRORS.noRows } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminNoRows });
    const r1 = await assignmentsGet({
      request: makeRequest(`https://a.test/api/assignments?lessonId=${VALID_UUID}`, { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(r1.status).toBe(200);
    expect((await r1.json()).submission).toBeNull();

    const adminErr = createMockClient({
      handlers: { assignment_submissions: { data: null, error: PG_ERRORS.missingTable } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminErr });
    const r2 = await assignmentsGet({
      request: makeRequest('https://a.test/api/assignments', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(r2.status).toBe(500);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. functions/api/admin-course-analytics.js
// ═════════════════════════════════════════════════════════════════════════════
describe('6. functions/api/admin-course-analytics.js', () => {
  it('returns 401 when missing header or invalid token', async () => {
    const r1 = await analyticsGet({ request: makeRequest('https://a.test/api/admin-course-analytics'), env: ENV_VITE });
    expect(r1.status).toBe(401);

    routeClients({ userClient: makeUserClient(null, { message: 'expired' }), adminClientObj: createMockClient() });
    const r2 = await analyticsGet({
      request: makeRequest('https://a.test/api/admin-course-analytics', { headers: { Authorization: 'Bearer bad' } }),
      env: ENV_VITE,
    });
    expect(r2.status).toBe(401);
  });

  it('returns 403 for admin (not superadmin) and for profile query error', async () => {
    const adminNotSuper = createMockClient({
      handlers: { profiles: { data: { id: 'u-1', role: 'admin' }, error: null } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminNotSuper });
    const r1 = await analyticsGet({
      request: makeRequest('https://a.test/api/admin-course-analytics', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(r1.status).toBe(403);

    const adminProfErr = createMockClient({
      handlers: { profiles: { data: null, error: PG_ERRORS.rls } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminProfErr });
    const r2 = await analyticsGet({
      request: makeRequest('https://a.test/api/admin-course-analytics', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(r2.status).toBe(403);
  });

  it('returns 500 when fetchAllRows fails on lesson_completions or lesson_watch_metrics', async () => {
    const adminSb = createMockClient({
      handlers: {
        profiles: { data: { id: 'u-1', role: 'superadmin' }, error: null },
        courses: { data: { id: 'c-1', title_ar: 'دورة' }, error: null },
        modules: { data: [{ id: 'm-1', lessons: [{ id: 'l-1' }] }], error: null },
        enrollments: { data: [{ user_id: 'u-2', enrolled_at: '2026-01-01T00:00:00Z' }], error: null },
        lesson_completions: { data: null, error: PG_ERRORS.timeout },
        lesson_watch_metrics: { data: [], error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminSb });
    const res = await analyticsGet({
      request: makeRequest('https://a.test/api/admin-course-analytics?courseId=c-1', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('timeout');
  });

  it('handles empty course, auth.admin.listUsers failure, and watch normalization >= 85%', async () => {
    const adminSb = createMockClient({
      auth: {
        admin: {
          listUsers: vi.fn().mockRejectedValue(new Error('Auth admin down')),
        },
      },
      handlers: {
        profiles: (state) => {
          if (state.isSingle) return { data: { id: 'u-1', role: 'superadmin' }, error: null };
          return { data: [{ id: 'u-2', full_name: 'Student A', email: 's@a.com', country: 'Gaza' }], error: null };
        },
        courses: { data: null, error: PG_ERRORS.noRows }, // swallowed
        modules: { data: [{ id: 'm-1', lessons: [{ id: 'l-1' }, { id: 'l-2' }] }], error: null },
        enrollments: { data: [{ user_id: 'u-2', enrolled_at: '2026-01-01T00:00:00Z' }], error: null },
        lesson_completions: { data: [{ user_id: 'u-2', lesson_id: 'l-1', completed_at: '2026-01-02T00:00:00Z' }], error: null },
        lesson_watch_metrics: {
          data: [{ user_id: 'u-2', lesson_id: 'l-2', max_percentage_watched: 90, actual_play_duration_seconds: 120, updated_at: '2026-01-03T00:00:00Z' }],
          error: null,
        },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: adminSb });
    const res = await analyticsGet({
      request: makeRequest('https://a.test/api/admin-course-analytics', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_VITE,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary.fullyCompleted).toBe(1);
    expect(body.summary.totalNormalizedViaTelemetry).toBe(1);
    expect(body.students[0].country).toBe('فلسطين');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. functions/api/fellowships.js
// ═════════════════════════════════════════════════════════════════════════════
describe('7. functions/api/fellowships.js', () => {
  it('OPTIONS returns 204', async () => {
    expect((await fellowshipsOptions()).status).toBe(204);
  });

  it('GET includeDrafts=true rejects unauthenticated/unauthorized with 403', async () => {
    routeClients({ userClient: makeUserClient(null, { message: 'bad' }), adminClientObj: createMockClient() });
    const res = await fellowshipsGet({
      request: makeRequest('https://a.test/api/fellowships?includeDrafts=true'),
      env: ENV_NET,
    });
    expect(res.status).toBe(403);
  });

  it('GET returns 500 when disciplines or fellowships query fails', async () => {
    const sbD = createMockClient({
      handlers: {
        disciplines: { data: null, error: PG_ERRORS.missingTable },
        fellowships: { data: [], error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbD });
    const r1 = await fellowshipsGet({ request: makeRequest('https://a.test/api/fellowships'), env: ENV_NET });
    expect(r1.status).toBe(500);

    const sbF = createMockClient({
      handlers: {
        disciplines: { data: [], error: null },
        fellowships: { data: null, error: PG_ERRORS.timeout },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbF });
    const r2 = await fellowshipsGet({ request: makeRequest('https://a.test/api/fellowships'), env: ENV_NET });
    expect(r2.status).toBe(500);
  });

  it('POST create_discipline checks manage:disciplines and surfaces 23505 unique error', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: { role: 'superadmin' }, error: null },
        disciplines: { data: null, error: PG_ERRORS.unique },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });
    const res = await fellowshipsPost({
      request: makeRequest('https://a.test/api/fellowships', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { action: 'create_discipline', name_ar: 'طب', name_en: 'Medicine' },
      }),
      env: ENV_NET,
    });
    expect(res.status).toBe(500);
    expect((await res.json()).error).toContain('duplicate key');
  });

  it('POST create_fellowship / create_cohort / link_course return 500 on DB errors and 400 on bad JSON/action', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        fellowships: { data: null, error: PG_ERRORS.rls },
        fellowship_cohorts: { data: null, error: PG_ERRORS.fk },
        fellowship_course_requirements: { data: null, error: PG_ERRORS.unique },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });

    const rBad = await fellowshipsPost({
      request: makeRequest('https://a.test/api/fellowships', { method: 'POST', rawBody: '{bad' }),
      env: ENV_NET,
    });
    expect(rBad.status).toBe(401);

    const rF = await fellowshipsPost({
      request: makeRequest('https://a.test/api/fellowships', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { action: 'create_fellowship', name_en: 'Climate 1' },
      }),
      env: ENV_NET,
    });
    expect(rF.status).toBe(500);

    const rC = await fellowshipsPost({
      request: makeRequest('https://a.test/api/fellowships', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { action: 'create_cohort', fellowship_id: VALID_UUID, cohort_label: 'C1' },
      }),
      env: ENV_NET,
    });
    expect(rC.status).toBe(500);

    const rL = await fellowshipsPost({
      request: makeRequest('https://a.test/api/fellowships', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { action: 'link_course', cohort_id: VALID_UUID, course_id: VALID_UUID_2 },
      }),
      env: ENV_NET,
    });
    expect(rL.status).toBe(500);
  });

  it('PATCH and DELETE surface PGRST116 / 42501 as 500 (NOTE: raw DB message leaked)', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        fellowships: { data: null, error: PG_ERRORS.noRows },
        fellowship_cohorts: { data: null, error: PG_ERRORS.noRows },
        fellowship_course_requirements: { data: null, error: PG_ERRORS.rls },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });

    const r1 = await fellowshipsPatch({
      request: makeRequest('https://a.test/api/fellowships', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ok' },
        body: { action: 'update_fellowship', id: VALID_UUID, is_published: true },
      }),
      env: ENV_NET,
    });
    expect(r1.status).toBe(500);

    const r2 = await fellowshipsPatch({
      request: makeRequest('https://a.test/api/fellowships', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ok' },
        body: { action: 'update_cohort', id: VALID_UUID, status: 'open' },
      }),
      env: ENV_NET,
    });
    expect(r2.status).toBe(500);

    const r3 = await fellowshipsDelete({
      request: makeRequest(`https://a.test/api/fellowships?type=course_requirement&id=${VALID_UUID}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ok' },
      }),
      env: ENV_NET,
    });
    expect(r3.status).toBe(500);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. functions/api/network-admin.js
// ═════════════════════════════════════════════════════════════════════════════
describe('8. functions/api/network-admin.js', () => {
  it('OPTIONS returns 204', async () => {
    expect((await networkAdminOptions()).status).toBe(204);
  });

  it('rejects missing auth (401) and missing manage:network (403)', async () => {
    const r1 = await networkAdminGet({ request: makeRequest('https://a.test/api/network-admin'), env: ENV_NET });
    expect(r1.status).toBe(401);

    const sbNoPerm = createMockClient({
      handlers: {
        profiles: { data: { role: 'user' }, error: null },
        user_permissions: { data: [], error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbNoPerm });
    const r2 = await networkAdminGet({
      request: makeRequest('https://a.test/api/network-admin?resource=stats', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_NET,
    });
    expect(r2.status).toBe(403);
  });

  it('GET stats returns generic 500 on memberships or unread count error', async () => {
    const sb1 = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_memberships: { data: null, error: PG_ERRORS.timeout },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb1 });
    const r1 = await networkAdminGet({
      request: makeRequest('https://a.test/api/network-admin?resource=stats', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_NET,
    });
    expect(r1.status).toBe(500);
    expect(await r1.json()).toEqual({ error: 'server_error' });

    const sb2 = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_memberships: { data: [], error: null },
        network_contact_messages: { count: null, error: PG_ERRORS.rls },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb2 });
    const r2 = await networkAdminGet({
      request: makeRequest('https://a.test/api/network-admin?resource=stats', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_NET,
    });
    expect(r2.status).toBe(500);
  });

  it('GET applications sanitizes PostgREST filter metacharacters in q and handles DB error', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_memberships: { data: [], error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });
    const hostileQ = 'a,b.eq.c(d)%*\\';
    const res = await networkAdminGet({
      request: makeRequest(`https://a.test/api/network-admin?resource=applications&status=all&q=${encodeURIComponent(hostileQ)}`, {
        headers: { Authorization: 'Bearer ok' },
      }),
      env: ENV_NET,
    });
    expect(res.status).toBe(200);
    const orFilter = sb._calls.find((c) => c.table === 'network_memberships').filters.find((f) => f.op === 'or');
    expect(orFilter.expr).not.toContain('(');
    expect(orFilter.expr).not.toContain(')');
    expect(orFilter.expr).not.toContain('*');
    expect(orFilter.expr).not.toContain('\\');
  });

  it('GET messages / cms return 500 on DB errors and 400 on unknown resource', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_contact_messages: { data: null, error: PG_ERRORS.internal },
        network_cms_content: { data: null, error: PG_ERRORS.missingTable },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });
    expect((await networkAdminGet({
      request: makeRequest('https://a.test/api/network-admin?resource=messages', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_NET,
    })).status).toBe(500);
    expect((await networkAdminGet({
      request: makeRequest('https://a.test/api/network-admin?resource=cms', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_NET,
    })).status).toBe(500);
    expect((await networkAdminGet({
      request: makeRequest('https://a.test/api/network-admin?resource=bogus', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_NET,
    })).status).toBe(400);
  });

  it('PATCH message returns 404 when not found and 500 on DB error', async () => {
    const sb404 = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_contact_messages: { data: null, error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb404 });
    expect((await networkAdminPatch({
      request: makeRequest('https://a.test/api/network-admin', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ok' },
        body: { resource: 'message', id: 'm-1', status: 'read' },
      }),
      env: ENV_NET,
    })).status).toBe(404);

    const sb500 = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_contact_messages: { data: null, error: PG_ERRORS.rls },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb500 });
    expect((await networkAdminPatch({
      request: makeRequest('https://a.test/api/network-admin', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ok' },
        body: { resource: 'message', id: 'm-1', status: 'read' },
      }),
      env: ENV_NET,
    })).status).toBe(500);
  });

  it('PUT cms rejects invalid section, oversized body, unsafe media_url, and returns 500 on upsert error', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_cms_content: { data: null, error: PG_ERRORS.unique },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });

    const rInvalid = await networkAdminPut({
      request: makeRequest('https://a.test/api/network-admin', {
        method: 'PUT',
        headers: { Authorization: 'Bearer ok' },
        body: { resource: 'cms', section_key: 'bad', content_ar: {}, content_en: {} },
      }),
      env: ENV_NET,
    });
    expect(rInvalid.status).toBe(400);

    const rBig = await networkAdminPut({
      request: makeRequest('https://a.test/api/network-admin', {
        method: 'PUT',
        headers: { Authorization: 'Bearer ok' },
        body: { resource: 'cms', section_key: 'home', content_ar: { t: 'x'.repeat(70000) }, content_en: {} },
      }),
      env: ENV_NET,
    });
    expect(rBig.status).toBe(413);

    const rUnsafe = await networkAdminPut({
      request: makeRequest('https://a.test/api/network-admin', {
        method: 'PUT',
        headers: { Authorization: 'Bearer ok' },
        body: { resource: 'cms', section_key: 'home', content_ar: {}, content_en: {}, media_url: 'javascript:alert(1)' },
      }),
      env: ENV_NET,
    });
    expect(rUnsafe.status).toBe(400);

    const rErr = await networkAdminPut({
      request: makeRequest('https://a.test/api/network-admin', {
        method: 'PUT',
        headers: { Authorization: 'Bearer ok' },
        body: { resource: 'cms', section_key: 'home', content_ar: { a: 1 }, content_en: { b: 2 } },
      }),
      env: ENV_NET,
    });
    expect(rErr.status).toBe(500);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 9. functions/api/network-membership.js
// ═════════════════════════════════════════════════════════════════════════════
describe('9. functions/api/network-membership.js', () => {
  const validApp = {
    full_name: 'Dr. Jane Doe',
    country: 'JO',
    city: 'Amman',
    professional_category: 'healthcare_professional',
    healthcare_specialty: 'Cardiology',
    institution: 'Jordan Hospital',
    current_position: 'Physician',
    areas_of_interest: ['climate_health'],
    why_join: 'Passionate about climate health and building resilient hospitals in MENA.',
    consent_public_profile: true,
    consent_code_of_conduct: true,
  };

  it('OPTIONS returns 204', async () => {
    expect((await membershipOptions()).status).toBe(204);
  });

  it('GET returns 401 without auth, not_member on null, and 500 on DB error', async () => {
    expect((await membershipGet({ request: makeRequest('https://a.test/api/network-membership'), env: ENV_NET })).status).toBe(401);

    const sbOk = createMockClient({
      handlers: { network_memberships: { data: null, error: null } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbOk });
    const rOk = await membershipGet({
      request: makeRequest('https://a.test/api/network-membership', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_NET,
    });
    expect(await rOk.json()).toEqual({ membership: null, status: 'not_member' });

    const sbErr = createMockClient({
      handlers: { network_memberships: { data: null, error: PG_ERRORS.rls } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbErr });
    expect((await membershipGet({
      request: makeRequest('https://a.test/api/network-membership', { headers: { Authorization: 'Bearer ok' } }),
      env: ENV_NET,
    })).status).toBe(500);
  });

  it('POST returns 409 for already approved/pending, 500 on readErr or saveErr', async () => {
    const sbDup = createMockClient({
      handlers: { network_memberships: { data: { id: 'm-1', status: 'pending' }, error: null } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbDup });
    const rDup = await membershipPost({
      request: makeRequest('https://a.test/api/network-membership', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: validApp,
      }),
      env: ENV_NET,
    });
    expect(rDup.status).toBe(409);

    const sbReadErr = createMockClient({
      handlers: { network_memberships: { data: null, error: PG_ERRORS.timeout } },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbReadErr });
    expect((await membershipPost({
      request: makeRequest('https://a.test/api/network-membership', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: validApp,
      }),
      env: ENV_NET,
    })).status).toBe(500);

    const sbSaveErr = createMockClient({
      handlers: {
        network_memberships: (state) => {
          if (state.op === 'select') return { data: null, error: null };
          return { data: null, error: PG_ERRORS.unique };
        },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbSaveErr });
    expect((await membershipPost({
      request: makeRequest('https://a.test/api/network-membership', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: validApp,
      }),
      env: ENV_NET,
    })).status).toBe(500);
  });

  it('POST rejects foreign cv_url outside configured R2 base with 422', async () => {
    routeClients({ userClient: makeUserClient(), adminClientObj: createMockClient() });
    const res = await membershipPost({
      request: makeRequest('https://a.test/api/network-membership', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { ...validApp, cv_url: 'https://evil.example/cv.pdf' },
      }),
      env: { ...ENV_NET, R2_PUBLIC_URL: 'https://r2.climamedix.org' },
    });
    expect(res.status).toBe(422);
  });

  it('PATCH handles 404, 409 optimistic concurrency conflict, and 500 on save error', async () => {
    const sb404 = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_memberships: { data: null, error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb404 });
    expect((await membershipPatch({
      request: makeRequest('https://a.test/api/network-membership', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ok' },
        body: { id: 'm-1', action: 'accept' },
      }),
      env: ENV_NET,
    })).status).toBe(404);

    const sbRace = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_memberships: (state) => {
          if (state.op === 'select') return { data: { id: 'm-1', status: 'pending', full_name: 'A', email: 'a@b.com' }, error: null };
          return { data: null, error: null }; // another reviewer changed status first
        },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbRace });
    expect((await membershipPatch({
      request: makeRequest('https://a.test/api/network-membership', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ok' },
        body: { id: 'm-1', action: 'accept' },
      }),
      env: ENV_NET,
    })).status).toBe(409);

    const sbErr = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        network_memberships: (state) => {
          if (state.op === 'select') return { data: { id: 'm-1', status: 'pending', full_name: 'A', email: 'a@b.com' }, error: null };
          return { data: null, error: PG_ERRORS.customRaise };
        },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbErr });
    expect((await membershipPatch({
      request: makeRequest('https://a.test/api/network-membership', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ok' },
        body: { id: 'm-1', action: 'accept' },
      }),
      env: ENV_NET,
    })).status).toBe(500);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 10. functions/api/people.js
// ═════════════════════════════════════════════════════════════════════════════
describe('10. functions/api/people.js', () => {
  it('OPTIONS returns 204', async () => {
    expect((await peopleOptions()).status).toBe(204);
  });

  it('GET returns 403 for includeHidden without manage:people, 400 on bad kind, 500 on DB error', async () => {
    routeClients({
      userClient: makeUserClient(null, { message: 'no auth' }),
      adminClientObj: createMockClient(),
    });
    expect((await peopleGet({
      request: makeRequest('https://a.test/api/people?includeHidden=true'),
      env: ENV_NET,
    })).status).toBe(403);

    expect((await peopleGet({
      request: makeRequest('https://a.test/api/people?kind=alien'),
      env: ENV_NET,
    })).status).toBe(400);

    routeClients({
      userClient: makeUserClient(),
      adminClientObj: createMockClient({ handlers: { people: { data: null, error: PG_ERRORS.missingTable } } }),
    });
    expect((await peopleGet({
      request: makeRequest('https://a.test/api/people'),
      env: ENV_NET,
    })).status).toBe(500);
  });

  it('POST / PATCH / DELETE enforce auth and surface DB errors (500)', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        people: { data: null, error: PG_ERRORS.rls },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });

    const rPost = await peoplePost({
      request: makeRequest('https://a.test/api/people', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { kind: 'team', name_en: 'Dr. Test', photo_url: 'https://cdn.test/p.jpg' },
      }),
      env: ENV_NET,
    });
    expect(rPost.status).toBe(500);

    const rBadPhoto = await peoplePost({
      request: makeRequest('https://a.test/api/people', {
        method: 'POST',
        headers: { Authorization: 'Bearer ok' },
        body: { kind: 'team', name_en: 'Dr. Test', photo_url: 'javascript:alert(1)' },
      }),
      env: ENV_NET,
    });
    expect(rBadPhoto.status).toBe(400);

    const rPatch = await peoplePatch({
      request: makeRequest('https://a.test/api/people', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ok' },
        body: { id: VALID_UUID, name_en: 'Updated' },
      }),
      env: ENV_NET,
    });
    expect(rPatch.status).toBe(500);

    const rDelete = await peopleDelete({
      request: makeRequest(`https://a.test/api/people?id=${VALID_UUID}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ok' },
      }),
      env: ENV_NET,
    });
    expect(rDelete.status).toBe(500);
  });

  it('DELETE returns 200 even if no row existed when DB returns no error (EDGE CASE)', async () => {
    const sb = createMockClient({
      handlers: {
        profiles: { data: { role: 'admin' }, error: null },
        people: { data: null, error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });
    const res = await peopleDelete({
      request: makeRequest('https://a.test/api/people', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ok' },
        body: { id: VALID_UUID },
      }),
      env: ENV_NET,
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true, id: VALID_UUID });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 11. functions/api/network-contact.js
// ═════════════════════════════════════════════════════════════════════════════
describe('11. functions/api/network-contact.js', () => {
  const validContact = {
    full_name: 'Jane Smith',
    email: 'jane@example.com',
    subject: 'Partnership inquiry',
    message: 'Hello, I would like to learn more about collaborating with the network.',
  };

  it('OPTIONS returns 204', async () => {
    expect((await contactOptions()).status).toBe(204);
  });

  it('honeypot field short-circuits with 200 without touching Supabase', async () => {
    const sb = createMockClient();
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });
    const res = await contactPost({
      request: makeRequest('https://a.test/api/network-contact', {
        method: 'POST',
        body: { ...validContact, website: 'http://spam.example' },
      }),
      env: ENV_NET,
    });
    expect(res.status).toBe(200);
    expect(sb._calls).toHaveLength(0);
  });

  it('returns 429 when rate limited (>= 3 messages in past hour)', async () => {
    const sb = createMockClient({
      handlers: {
        network_contact_messages: { count: 3, error: null },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sb });
    const res = await contactPost({
      request: makeRequest('https://a.test/api/network-contact', {
        method: 'POST',
        body: validContact,
      }),
      env: ENV_NET,
    });
    expect(res.status).toBe(429);
  });

  it('returns generic 500 when count query or insert fails', async () => {
    const sbCountErr = createMockClient({
      handlers: {
        network_contact_messages: { count: null, error: PG_ERRORS.timeout },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbCountErr });
    const r1 = await contactPost({
      request: makeRequest('https://a.test/api/network-contact', { method: 'POST', body: validContact }),
      env: ENV_NET,
    });
    expect(r1.status).toBe(500);
    expect(await r1.json()).toEqual({ error: 'server_error' });

    const sbInsErr = createMockClient({
      handlers: {
        network_contact_messages: (state) => {
          if (state.op === 'select') return { count: 0, error: null };
          return { data: null, error: PG_ERRORS.rls };
        },
      },
    });
    routeClients({ userClient: makeUserClient(), adminClientObj: sbInsErr });
    const r2 = await contactPost({
      request: makeRequest('https://a.test/api/network-contact', { method: 'POST', body: validContact }),
      env: ENV_NET,
    });
    expect(r2.status).toBe(500);
    expect(await r2.json()).toEqual({ error: 'server_error' });
  });

  it('swallows getCaller throw and still inserts anonymous message with user_id=null', async () => {
    const sb = createMockClient({
      handlers: {
        network_contact_messages: (state) => {
          if (state.op === 'select') return { count: 0, error: null };
          return { data: null, error: null };
        },
      },
    });
    mockCreateClient.mockImplementation((_url, key) => {
      if (key === 'service-key') return sb;
      return {
        auth: {
          getUser: vi.fn().mockRejectedValue(new Error('Auth service down')),
        },
      };
    });
    const res = await contactPost({
      request: makeRequest('https://a.test/api/network-contact', {
        method: 'POST',
        headers: { Authorization: 'Bearer bad' },
        body: validContact,
      }),
      env: ENV_NET,
    });
    expect(res.status).toBe(201);
    const insCall = sb._calls.find((c) => c.op === 'insert');
    expect(insCall.payload.user_id).toBeNull();
  });
});
