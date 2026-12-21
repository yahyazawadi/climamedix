import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ---------------------------------------------------------------------------
// Shared controllable Supabase mock for Cloudflare Pages Functions tests
// ---------------------------------------------------------------------------
const sbState = {
  authUser: null,
  authError: null,
  tables: {}, // tableName -> handler(op, ctx) => { data, error, count }
  queries: [], // log of { table, op, filters, payload, range }
  listUsersResult: { data: { users: [] }, error: null },
  listUsersCalls: [],
};

function resetSbState() {
  sbState.authUser = null;
  sbState.authError = null;
  sbState.tables = {};
  sbState.queries = [];
  sbState.listUsersResult = { data: { users: [] }, error: null };
  sbState.listUsersCalls = [];
}

function makeQueryBuilder(table) {
  const ctx = {
    table,
    op: 'select',
    selectCols: null,
    selectOpts: null,
    payload: null,
    filters: [],
    orders: [],
    rangeArgs: null,
    limitArg: null,
  };

  const resolve = () => {
    sbState.queries.push({
      table: ctx.table,
      op: ctx.op,
      selectCols: ctx.selectCols,
      selectOpts: ctx.selectOpts,
      payload: ctx.payload,
      filters: [...ctx.filters],
      orders: [...ctx.orders],
      rangeArgs: ctx.rangeArgs,
      limitArg: ctx.limitArg,
    });
    const handler = sbState.tables[table];
    if (typeof handler === 'function') {
      return handler(ctx);
    }
    return { data: null, error: null, count: 0 };
  };

  const builder = {
    select(cols, opts) {
      if (ctx.op === 'select') ctx.op = 'select';
      ctx.selectCols = cols;
      ctx.selectOpts = opts || null;
      return builder;
    },
    insert(payload) {
      ctx.op = 'insert';
      ctx.payload = payload;
      return builder;
    },
    update(payload) {
      ctx.op = 'update';
      ctx.payload = payload;
      return builder;
    },
    delete() {
      ctx.op = 'delete';
      return builder;
    },
    eq(col, val) {
      ctx.filters.push({ type: 'eq', col, val });
      return builder;
    },
    in(col, vals) {
      ctx.filters.push({ type: 'in', col, val: vals });
      return builder;
    },
    gte(col, val) {
      ctx.filters.push({ type: 'gte', col, val });
      return builder;
    },
    order(col, opts) {
      ctx.orders.push({ col, opts });
      return builder;
    },
    range(from, to) {
      ctx.rangeArgs = [from, to];
      return builder;
    },
    limit(n) {
      ctx.limitArg = n;
      return builder;
    },
    maybeSingle() {
      return Promise.resolve(resolve());
    },
    single() {
      return Promise.resolve(resolve());
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve(resolve()).then(onFulfilled, onRejected);
    },
  };
  return builder;
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: sbState.authUser },
        error: sbState.authError,
      })),
      admin: {
        listUsers: vi.fn(async (opts) => {
          sbState.listUsersCalls.push(opts);
          if (typeof sbState.listUsersResult === 'function') {
            return sbState.listUsersResult(opts);
          }
          return sbState.listUsersResult;
        }),
      },
    },
    from: vi.fn((table) => makeQueryBuilder(table)),
  })),
}));

// Import real Cloudflare Pages Function handlers after mock setup
import * as assignmentsFn from '../../functions/api/assignments.js';
import * as analyticsFn from '../../functions/api/admin-course-analytics.js';
import * as networkContactFn from '../../functions/api/network-contact.js';
import * as networkMembershipFn from '../../functions/api/network-membership.js';
import * as peopleFn from '../../functions/api/people.js';

const BASE_ENV = {
  VITE_SUPABASE_URL: 'https://test.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon-test-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-test-key',
  VITE_R2_PUBLIC_URL: 'https://cdn.climamedix.org',
  RESEND_API_KEY: 're_test_key',
  NETWORK_ADMIN_EMAIL: 'admin@climamedix.org',
};

const VALID_UUID_1 = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';
const VALID_UUID_3 = '33333333-3333-4333-8333-333333333333';

function makeReq(url, { method = 'GET', headers = {}, body } = {}) {
  const init = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
    if (!init.headers['Content-Type']) init.headers['Content-Type'] = 'application/json';
  }
  return new Request(url, init);
}

beforeEach(() => {
  resetSbState();
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(JSON.stringify({ id: 'email-1' }), { status: 200 })
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ===========================================================================
// 1. functions/api/assignments.js
// ===========================================================================
describe('1. functions/api/assignments.js', () => {
  it('returns 401 when Authorization header is missing on GET and POST', async () => {
    const getRes = await assignmentsFn.onRequestGet({
      request: makeReq('https://climamedix.org/api/assignments'),
      env: BASE_ENV,
    });
    const postRes = await assignmentsFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/assignments', {
        method: 'POST',
        body: { courseId: VALID_UUID_1, lessonId: VALID_UUID_2 },
      }),
      env: BASE_ENV,
    });
    expect(getRes.status).toBe(401);
    expect(postRes.status).toBe(401);
  });

  it('returns 401 when token is invalid', async () => {
    sbState.authUser = null;
    sbState.authError = { message: 'invalid jwt' };
    const res = await assignmentsFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/assignments', {
        method: 'POST',
        headers: { Authorization: 'Bearer bad-token' },
        body: { courseId: VALID_UUID_1, lessonId: VALID_UUID_2 },
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(401);
  });

  it('returns 400 on malformed JSON, null, or array body', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'student@test.com' };
    for (const raw of ['{bad', 'null', '[]']) {
      const res = await assignmentsFn.onRequestPost({
        request: makeReq('https://climamedix.org/api/assignments', {
          method: 'POST',
          headers: { Authorization: 'Bearer good' },
          body: raw,
        }),
        env: BASE_ENV,
      });
      expect(res.status).toBe(400);
    }
  });

  it('rejects javascript:, data:, and protocol-relative // URLs in fileUrl and solutionUrl', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'student@test.com' };
    const badUrls = [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      '//evil.com/payload.pdf',
      'ftp://evil.com/file',
    ];
    for (const bad of badUrls) {
      const resFile = await assignmentsFn.onRequestPost({
        request: makeReq('https://climamedix.org/api/assignments', {
          method: 'POST',
          headers: { Authorization: 'Bearer good' },
          body: { courseId: VALID_UUID_1, lessonId: VALID_UUID_2, fileUrl: bad },
        }),
        env: BASE_ENV,
      });
      expect(resFile.status).toBe(400);

      const resSol = await assignmentsFn.onRequestPost({
        request: makeReq('https://climamedix.org/api/assignments', {
          method: 'POST',
          headers: { Authorization: 'Bearer good' },
          body: { courseId: VALID_UUID_1, lessonId: VALID_UUID_2, solutionUrl: bad },
        }),
        env: BASE_ENV,
      });
      expect(resSol.status).toBe(400);
    }
  });

  it('BUG [HIGH]: POST never checks course enrollment before accepting submission', async () => {
    // Student is NOT enrolled in courseId VALID_UUID_1, yet POST inserts and returns 200
    sbState.authUser = { id: 'unenrolled-user-id', email: 'outsider@test.com' };
    sbState.tables.enrollments = () => ({ data: null, error: null });
    sbState.tables.assignment_submissions = (ctx) => {
      if (ctx.op === 'select') return { data: null, error: null };
      if (ctx.op === 'insert') return { data: { id: 'sub-1', ...ctx.payload }, error: null };
      return { data: null, error: null };
    };

    const res = await assignmentsFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/assignments', {
        method: 'POST',
        headers: { Authorization: 'Bearer good' },
        body: {
          courseId: VALID_UUID_1,
          lessonId: VALID_UUID_2,
          solutionUrl: 'https://example.com/solution',
          notes: '<img src=x onerror=alert(1)>',
        },
      }),
      env: BASE_ENV,
    });

    expect(res.status).toBe(200);
    const enrollmentQueries = sbState.queries.filter((q) => q.table === 'enrollments');
    expect(enrollmentQueries.length).toBe(0);
    const insertQuery = sbState.queries.find(
      (q) => q.table === 'assignment_submissions' && q.op === 'insert'
    );
    // Raw HTML/XSS payload in notes is stored unescaped
    expect(insertQuery.payload.notes).toBe('<img src=x onerror=alert(1)>');
  });

  it('BUG [HIGH]: POST passes invalid non-UUID lessonId straight to insert (-> 500) when fallback finds nothing', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'student@test.com' };
    sbState.tables.modules = () => ({ data: [], error: null });
    sbState.tables.assignment_submissions = (ctx) => {
      if (ctx.op === 'select') return { data: null, error: null };
      if (ctx.op === 'insert') {
        return { data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid' } };
      }
      return { data: null, error: null };
    };

    const res = await assignmentsFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/assignments', {
        method: 'POST',
        headers: { Authorization: 'Bearer good' },
        body: { courseId: 'not-a-uuid', lessonId: 'also-not-a-uuid' },
      }),
      env: BASE_ENV,
    });

    // Returns 500 instead of 400 Bad Request
    expect(res.status).toBe(500);
    const insertQ = sbState.queries.find((q) => q.table === 'assignment_submissions' && q.op === 'insert');
    expect(insertQ.payload.lesson_id).toBe('also-not-a-uuid');
    expect(insertQ.payload.course_id).toBe('not-a-uuid');
  });

  it('BUG [MEDIUM]: POST uses read-then-insert instead of upsert (race throws 500 on 23505)', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'student@test.com' };
    sbState.tables.assignment_submissions = (ctx) => {
      if (ctx.op === 'select') return { data: null, error: null }; // simulates concurrent read miss
      if (ctx.op === 'insert') return { data: null, error: { code: '23505', message: 'duplicate key' } };
      return { data: null, error: null };
    };

    const res = await assignmentsFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/assignments', {
        method: 'POST',
        headers: { Authorization: 'Bearer good' },
        body: { courseId: VALID_UUID_1, lessonId: VALID_UUID_2 },
      }),
      env: BASE_ENV,
    });

    expect(res.status).toBe(500);
  });

  it('enforces student isolation on GET and admin role check on mode=admin', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'student@test.com' };
    sbState.tables.profiles = () => ({ data: { role: 'user' }, error: null });

    const adminRes = await assignmentsFn.onRequestGet({
      request: makeReq('https://climamedix.org/api/assignments?mode=admin', {
        headers: { Authorization: 'Bearer good' },
      }),
      env: BASE_ENV,
    });
    expect(adminRes.status).toBe(403);

    sbState.tables.assignment_submissions = () => ({ data: { id: 'own-sub', user_id: VALID_UUID_1 }, error: null });
    const ownRes = await assignmentsFn.onRequestGet({
      request: makeReq(`https://climamedix.org/api/assignments?lessonId=${VALID_UUID_2}`, {
        headers: { Authorization: 'Bearer good' },
      }),
      env: BASE_ENV,
    });
    expect(ownRes.status).toBe(200);
    const subQuery = sbState.queries.find((q) => q.table === 'assignment_submissions');
    expect(subQuery.filters).toContainEqual({ type: 'eq', col: 'user_id', val: VALID_UUID_1 });
  });

  it('BUG [MEDIUM]: non-admin GET swallows PGRST116 when multiple submissions exist and returns null', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'student@test.com' };
    sbState.tables.assignment_submissions = () => ({
      data: null,
      error: { code: 'PGRST116', message: 'The result contains 2 rows' },
    });

    const res = await assignmentsFn.onRequestGet({
      request: makeReq('https://climamedix.org/api/assignments', {
        headers: { Authorization: 'Bearer good' },
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ success: true, submission: null });
  });
});

// ===========================================================================
// 2. functions/api/admin-course-analytics.js
// ===========================================================================
describe('2. functions/api/admin-course-analytics.js', () => {
  it('BUG [MEDIUM]: does NOT export onRequestOptions for CORS preflight', () => {
    expect(analyticsFn.onRequestOptions).toBeUndefined();
  });

  it('returns 401 without auth and 403 for non-superadmin (including regular admin)', async () => {
    const noAuth = await analyticsFn.onRequestGet({
      request: makeReq('https://climamedix.org/api/admin-course-analytics'),
      env: BASE_ENV,
    });
    expect(noAuth.status).toBe(401);

    sbState.authUser = { id: VALID_UUID_1, email: 'admin@test.com' };
    sbState.tables.profiles = () => ({ data: { id: VALID_UUID_1, role: 'admin' }, error: null });
    const adminRes = await analyticsFn.onRequestGet({
      request: makeReq('https://climamedix.org/api/admin-course-analytics', {
        headers: { Authorization: 'Bearer good' },
      }),
      env: BASE_ENV,
    });
    expect(adminRes.status).toBe(403);
  });

  it('BUG [HIGH]: listUsers is unpaginated (single call with perPage: 1000) and ignores errors', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'super@test.com' };
    sbState.tables.profiles = (ctx) => {
      if (ctx.filters.some((f) => f.col === 'id' && f.val === VALID_UUID_1)) {
        return { data: { id: VALID_UUID_1, role: 'superadmin' }, error: null };
      }
      return { data: [], error: { message: 'profiles db error' } };
    };
    sbState.tables.courses = () => ({ data: null, error: { message: 'course db error' } });
    sbState.tables.modules = () => ({ data: null, error: { message: 'modules db error' } });
    sbState.tables.enrollments = () => ({ data: null, error: { message: 'enrollments db error' } });
    sbState.tables.lesson_completions = () => ({ data: [], error: null });
    sbState.tables.lesson_watch_metrics = () => ({ data: [], error: null });
    // Even if 1000 users returned (indicating more pages exist), handler never fetches page 2
    sbState.listUsersResult = {
      data: { users: Array.from({ length: 1000 }, (_, i) => ({ id: `u-${i}`, created_at: '2026-01-01' })) },
      error: null,
    };

    const res = await analyticsFn.onRequestGet({
      request: makeReq(`https://climamedix.org/api/admin-course-analytics?courseId=${VALID_UUID_2}`, {
        headers: { Authorization: 'Bearer good' },
      }),
      env: BASE_ENV,
    });

    // BUG [HIGH]: unchecked course/modules/enrollments/profiles errors still return 200 OK!
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.summary.totalEnrolled).toBe(0);
    expect(body.summary.totalLessons).toBe(0);
    expect(sbState.listUsersCalls).toEqual([{ perPage: 1000 }]);
  });
});

// ===========================================================================
// 3. functions/api/network-contact.js
// ===========================================================================
describe('3. functions/api/network-contact.js', () => {
  it('returns 400 on invalid JSON, null, or array body', async () => {
    for (const raw of ['{invalid', 'null', '[]']) {
      const res = await networkContactFn.onRequestPost({
        request: makeReq('https://climamedix.org/api/network-contact', {
          method: 'POST',
          body: raw,
        }),
        env: BASE_ENV,
      });
      expect(res.status).toBe(400);
    }
  });

  it('silently accepts honeypot submissions with 200 without DB insert or email', async () => {
    const res = await networkContactFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-contact', {
        method: 'POST',
        body: { full_name: 'Bot', email: 'bot@spam.test', subject: 'hi', message: 'spam', website: 'http://spam.test' },
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(200);
    expect(sbState.queries.length).toBe(0);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('BUG [HIGH]: rate limit is keyed ONLY on email (zero IP check) — bypassable by rotating email', async () => {
    sbState.tables.network_contact_messages = (ctx) => {
      if (ctx.op === 'select') {
        const emailFilter = ctx.filters.find((f) => f.col === 'email')?.val;
        return { count: emailFilter === 'spammer+1@test.com' ? 3 : 0, error: null };
      }
      if (ctx.op === 'insert') return { data: null, error: null };
      return { data: null, error: null };
    };

    // First email is rate-limited
    const blocked = await networkContactFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-contact', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': '1.2.3.4' },
        body: {
          full_name: 'Spammer',
          email: 'spammer+1@test.com',
          subject: 'Hello',
          message: 'Test message',
        },
      }),
      env: BASE_ENV,
    });
    expect(blocked.status).toBe(429);

    // Exact same IP, rotated email -> bypasses rate limit completely!
    const bypassed = await networkContactFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-contact', {
        method: 'POST',
        headers: { 'CF-Connecting-IP': '1.2.3.4' },
        body: {
          full_name: 'Spammer',
          email: 'spammer+2@test.com',
          subject: 'Hello',
          message: 'Test message',
        },
      }),
      env: BASE_ENV,
    });
    expect(bypassed.status).toBe(201);
  });

  it('strips CRLF in email headers and escapes HTML in email body', async () => {
    sbState.tables.network_contact_messages = (ctx) => {
      if (ctx.op === 'select') return { count: 0, error: null };
      return { data: null, error: null };
    };

    const res = await networkContactFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-contact', {
        method: 'POST',
        body: {
          full_name: '<b>Evil</b>',
          email: 'evil@test.com',
          subject: 'Test\r\nBcc: victim@test.com',
          message: '<script>alert(1)</script>',
        },
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(201);
    const resendCall = globalThis.fetch.mock.calls.find(([u]) => String(u).includes('api.resend.com'));
    expect(resendCall).toBeTruthy();
    const sentBody = JSON.parse(resendCall[1].body);
    expect(sentBody.subject).not.toMatch(/[\r\n]/);
    expect(sentBody.html).not.toContain('<script>');
    expect(sentBody.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(sentBody.html).toContain('&lt;b&gt;Evil&lt;/b&gt;');
  });

  it('rejects oversized contact message with 422', async () => {
    const res = await networkContactFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-contact', {
        method: 'POST',
        body: {
          full_name: 'User',
          email: 'user@test.com',
          subject: 'Hi',
          message: 'A'.repeat(5001),
        },
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(422);
  });
});

// ===========================================================================
// 4. functions/api/network-membership.js
// ===========================================================================
describe('4. functions/api/network-membership.js', () => {
  const VALID_APP = {
    full_name: 'Dr. Test',
    country: 'JO',
    city: 'Amman',
    professional_category: 'researcher',
    healthcare_specialty: 'Epidemiology',
    institution: 'Test Univ',
    current_position: 'Lead',
    areas_of_interest: ['climate_health'],
    why_join: 'Advancing climate health research.',
  };

  it('enforces 401 before 400 body validation on GET, POST, PATCH', async () => {
    const getRes = await networkMembershipFn.onRequestGet({
      request: makeReq('https://climamedix.org/api/network-membership'),
      env: BASE_ENV,
    });
    const postRes = await networkMembershipFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-membership', { method: 'POST', body: '{bad' }),
      env: BASE_ENV,
    });
    const patchRes = await networkMembershipFn.onRequestPatch({
      request: makeReq('https://climamedix.org/api/network-membership', { method: 'PATCH', body: { action: 'invalid' } }),
      env: BASE_ENV,
    });
    expect(getRes.status).toBe(401);
    expect(postRes.status).toBe(401);
    expect(patchRes.status).toBe(401);
  });

  it('BUG [LOW]: POST accepts array JSON body as object -> returns 422 instead of 400', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'user@test.com' };
    const res = await networkMembershipFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-membership', {
        method: 'POST',
        headers: { Authorization: 'Bearer good' },
        body: '[]',
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(422);
  });

  it('returns 409 on duplicate submission when existing status is pending/approved', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'user@test.com' };
    sbState.tables.network_memberships = () => ({ data: { id: VALID_UUID_2, status: 'pending' }, error: null });

    const res = await networkMembershipFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-membership', {
        method: 'POST',
        headers: { Authorization: 'Bearer good' },
        body: VALID_APP,
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(409);
  });

  it('BUG [MEDIUM]: POST resubmit race returns 500 (PGRST116) instead of 409 when status flips concurrently', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'user@test.com' };
    sbState.tables.network_memberships = (ctx) => {
      if (ctx.op === 'select') return { data: { id: VALID_UUID_2, status: 'needs_info' }, error: null };
      if (ctx.op === 'update') {
        return { data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } };
      }
      return { data: null, error: null };
    };

    const res = await networkMembershipFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-membership', {
        method: 'POST',
        headers: { Authorization: 'Bearer good' },
        body: VALID_APP,
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(500);
  });

  it('rejects external CV URLs outside R2_PUBLIC_URL with 422', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'user@test.com' };
    const res = await networkMembershipFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/network-membership', {
        method: 'POST',
        headers: { Authorization: 'Bearer good' },
        body: { ...VALID_APP, cv_url: 'https://evil.com/cv.pdf' },
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(422);
  });
});

// ===========================================================================
// 5. functions/api/people.js
// ===========================================================================
describe('5. functions/api/people.js', () => {
  it('blocks hidden person leak on GET includeHidden=true (401 unauth, 403 non-editor)', async () => {
    const unauth = await peopleFn.onRequestGet({
      request: makeReq('https://climamedix.org/api/people?includeHidden=true'),
      env: BASE_ENV,
    });
    expect(unauth.status).toBe(401);

    sbState.authUser = { id: VALID_UUID_1, email: 'user@test.com' };
    sbState.tables.profiles = () => ({ data: { role: 'user' }, error: null });
    sbState.tables.user_permissions = () => ({ data: [], error: null });
    const forbidden = await peopleFn.onRequestGet({
      request: makeReq('https://climamedix.org/api/people?includeHidden=true', {
        headers: { Authorization: 'Bearer good' },
      }),
      env: BASE_ENV,
    });
    expect(forbidden.status).toBe(403);
  });

  it('rejects //evil.com, javascript:, and data: photo URLs on POST with 400', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'admin@test.com' };
    sbState.tables.profiles = () => ({ data: { role: 'admin' }, error: null });

    for (const bad of ['//evil.com/x.png', 'javascript:alert(1)', 'data:image/svg+xml,<svg/>']) {
      const res = await peopleFn.onRequestPost({
        request: makeReq('https://climamedix.org/api/people', {
          method: 'POST',
          headers: { Authorization: 'Bearer good' },
          body: { kind: 'team', name_en: 'Test', photo_url: bad },
        }),
        env: BASE_ENV,
      });
      expect(res.status).toBe(400);
    }
  });

  it('BUG [MEDIUM]: isSafePhotoUrl allows backslash protocol-relative URL /\\evil.com', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'admin@test.com' };
    sbState.tables.profiles = () => ({ data: { role: 'admin' }, error: null });
    sbState.tables.people = (ctx) => ({ data: { id: VALID_UUID_3, ...ctx.payload }, error: null });

    const res = await peopleFn.onRequestPost({
      request: makeReq('https://climamedix.org/api/people', {
        method: 'POST',
        headers: { Authorization: 'Bearer good' },
        body: { kind: 'team', name_en: 'Test', photo_url: '/\\evil.com/x.png' },
      }),
      env: BASE_ENV,
    });
    // Browsers normalize /\evil.com to //evil.com, yet server accepts it with 201!
    expect(res.status).toBe(201);
  });

  it('BUG [LOW]: PATCH allows wiping sole remaining name_en and coerces non-string name_ar to [object Object]', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'admin@test.com' };
    sbState.tables.profiles = () => ({ data: { role: 'admin' }, error: null });
    sbState.tables.people = (ctx) => ({ data: { id: VALID_UUID_3, ...ctx.payload }, error: null });

    const res = await peopleFn.onRequestPatch({
      request: makeReq('https://climamedix.org/api/people', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer good' },
        body: { id: VALID_UUID_3, name_ar: { bad: true } },
      }),
      env: BASE_ENV,
    });
    expect(res.status).toBe(200);
    const updateQ = sbState.queries.find((q) => q.table === 'people' && q.op === 'update');
    expect(updateQ.payload.name_ar).toBe('[object Object]');
  });

  it('returns 404 when PATCH or DELETE target does not exist, 400 when id missing', async () => {
    sbState.authUser = { id: VALID_UUID_1, email: 'admin@test.com' };
    sbState.tables.profiles = () => ({ data: { role: 'admin' }, error: null });
    sbState.tables.people = (ctx) => {
      if (ctx.op === 'update') return { data: null, error: { code: 'PGRST116' } };
      if (ctx.op === 'delete') return { data: [], error: null };
      return { data: null, error: null };
    };

    const patchMissing = await peopleFn.onRequestPatch({
      request: makeReq('https://climamedix.org/api/people', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer good' },
        body: { kind: 'team' },
      }),
      env: BASE_ENV,
    });
    expect(patchMissing.status).toBe(400);

    const patch404 = await peopleFn.onRequestPatch({
      request: makeReq('https://climamedix.org/api/people', {
        method: 'PATCH',
        headers: { Authorization: 'Bearer good' },
        body: { id: VALID_UUID_3, name_en: 'Ghost' },
      }),
      env: BASE_ENV,
    });
    expect(patch404.status).toBe(404);

    const del404 = await peopleFn.onRequestDelete({
      request: makeReq(`https://climamedix.org/api/people?id=${VALID_UUID_3}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer good' },
      }),
      env: BASE_ENV,
    });
    expect(del404.status).toBe(404);
  });
});

// ===========================================================================
// 6. supabase/functions/get-video-url/index.ts (source + exact logic harness)
// ===========================================================================
describe('6. supabase/functions/get-video-url/index.ts', () => {
  const edgePath = path.resolve(process.cwd(), 'supabase/functions/get-video-url/index.ts');
  const edgeSource = fs.readFileSync(edgePath, 'utf8');

  // Mirror of exact lines 5-22 from get-video-url/index.ts
  const ALLOWED_ORIGINS = new Set([
    'https://climamedix.org',
    'https://www.climamedix.org',
    'http://localhost:9090',
    'http://localhost:5173',
  ]);
  function buildCorsHeaders(origin) {
    const allowOrigin =
      ALLOWED_ORIGINS.has(origin) || origin.endsWith('.climamedix.pages.dev')
        ? origin
        : 'https://climamedix.org';
    return allowOrigin;
  }

  // Mirror of exact lines 138-152 from get-video-url/index.ts
  function extractAndValidateVideoKey(rawInput) {
    let rawKey = rawInput;
    if (/^https?:\/\//i.test(rawKey)) {
      try {
        rawKey = new URL(rawKey).pathname.replace(/^\/+/, '');
      } catch {
        return { ok: false, reason: 'malformed_url' };
      }
    }
    const videoKey = rawKey.replace(/^\/+/, '');
    if (!videoKey || videoKey.includes('..') || videoKey.includes('\\')) {
      return { ok: false, reason: 'traversal' };
    }
    return { ok: true, videoKey };
  }

  it('source confirms vulnerable endsWith CORS check and missing decodeURIComponent', () => {
    expect(edgeSource).toContain("origin.endsWith('.climamedix.pages.dev')");
    expect(edgeSource).not.toContain('decodeURIComponent');
    expect(edgeSource).toContain("videoKey.includes('..')");
  });

  it('BUG [CRITICAL]: CORS origin check bypassed by http://, arbitrary subdomain, and query/fragment suffix', () => {
    expect(buildCorsHeaders('http://evil.climamedix.pages.dev')).toBe('http://evil.climamedix.pages.dev');
    expect(buildCorsHeaders('https://evil.sub.climamedix.pages.dev')).toBe('https://evil.sub.climamedix.pages.dev');
    expect(buildCorsHeaders('https://attacker.com?.climamedix.pages.dev')).toBe('https://attacker.com?.climamedix.pages.dev');
    expect(buildCorsHeaders('https://attacker.com#.climamedix.pages.dev')).toBe('https://attacker.com#.climamedix.pages.dev');
    // Confirmed: climamedix.pages.dev.evil.com is properly rejected (does not end with suffix)
    expect(buildCorsHeaders('https://climamedix.pages.dev.evil.com')).toBe('https://climamedix.org');
  });

  it('BUG [HIGH]: videoKey check bypassed by URL-encoded traversal %2e%2e%2f and %5c', () => {
    // Plain traversal is blocked
    expect(extractAndValidateVideoKey('../secret.mp4').ok).toBe(false);
    expect(extractAndValidateVideoKey('videos\\..\\secret.mp4').ok).toBe(false);

    // URL-encoded traversal bypasses the check completely!
    expect(extractAndValidateVideoKey('%2e%2e%2fsecret.mp4')).toEqual({
      ok: true,
      videoKey: '%2e%2e%2fsecret.mp4',
    });
    expect(extractAndValidateVideoKey('videos/%2e%2e/other-course/private.mp4')).toEqual({
      ok: true,
      videoKey: 'videos/%2e%2e/other-course/private.mp4',
    });
    expect(extractAndValidateVideoKey('videos%5c..%5csecret.mp4').ok).toBe(false);
    expect(extractAndValidateVideoKey('videos%5c%2e%2e%5csecret.mp4')).toEqual({
      ok: true,
      videoKey: 'videos%5c%2e%2e%5csecret.mp4',
    });
  });
});

// ===========================================================================
// 7. src/features/join-us/JoinUsPage.jsx (structural check)
// ===========================================================================
describe('7. src/features/join-us/JoinUsPage.jsx', () => {
  const joinPath = path.resolve(process.cwd(), 'src/features/join-us/JoinUsPage.jsx');
  const joinSource = fs.readFileSync(joinPath, 'utf8');

  it('BUG [HIGH]: non-admin with view:join_requests triggers unfiltered raw profiles table query', () => {
    expect(joinSource).toContain("const canViewRequests = hasPermission('view:join_requests')");
    expect(joinSource).toContain("supabase.from('profiles').select('email, role, id')");
    // Confirm there is no role === 'admin' / 'superadmin' guard before querying profiles
    const effectStart = joinSource.indexOf('if (canViewRequests)');
    const effectSnippet = joinSource.slice(effectStart, effectStart + 1200);
    expect(effectSnippet).not.toContain("role === 'admin'");
    expect(effectSnippet).not.toContain("role === 'superadmin'");
  });

  it('BUG [HIGH]: Approve & Promote button stays clickable when profilesErr occurs', () => {
    const errIdx = joinSource.indexOf('if (profilesErr)');
    expect(errIdx).toBeGreaterThan(-1);
    const errBlock = joinSource.slice(errIdx, errIdx + 1000);
    // Does not return early or set a profilesError flag to disable approval
    expect(errBlock).not.toContain('return;');
    expect(errBlock).toContain('setRequests(requestsWithStatus)');

    // Approve button disabled prop only checks processingId !== null
    const approveIdx = joinSource.indexOf('handleApproveRequest(item)');
    const buttonSlice = joinSource.slice(approveIdx - 120, approveIdx + 40);
    expect(buttonSlice).toContain('disabled={processingId !== null}');
    expect(buttonSlice).not.toContain('requestsError');
    expect(buttonSlice).not.toContain('profilesErr');
  });
});
