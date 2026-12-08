// @vitest-environment node
// Server-side enforcement for the Professionals Network Pages Functions.
// Uses an in-memory fake of the Supabase client.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const db = {};
const tokens = {}; // token -> user

function resetDb() {
  for (const k of Object.keys(db)) delete db[k];
  Object.assign(db, {
    profiles: [],
    permissions: [
      { id: 'p-manage', perm_key: 'manage:network' },
      { id: 'p-review', perm_key: 'review:network_content' },
    ],
    user_permissions: [],
    network_memberships: [],
    network_contact_messages: [],
    network_cms_content: [],
    enrollments: [],
  });
  for (const k of Object.keys(tokens)) delete tokens[k];
}

let idSeq = 0;

class Query {
  constructor(table) {
    this.table = table;
    this.filters = [];
    this.op = 'select';
    this.payload = null;
    this.countMode = false;
    this.headOnly = false;
    this._limit = null;
  }
  select(_cols, opts) {
    if (this.op === 'select' && opts?.count) {
      this.countMode = true;
      this.headOnly = Boolean(opts.head);
    }
    this.returning = true;
    return this;
  }
  insert(rec) { this.op = 'insert'; this.payload = rec; return this; }
  update(rec) { this.op = 'update'; this.payload = rec; return this; }
  upsert(rec) { this.op = 'upsert'; this.payload = rec; return this; }
  eq(col, val) { this.filters.push((r) => this.get(r, col) === val); return this; }
  gte(col, val) { this.filters.push((r) => String(r[col]) >= String(val)); return this; }
  in(col, vals) { this.filters.push((r) => vals.includes(r[col])); return this; }
  or() { return this; }
  order() { return this; }
  limit(n) { this._limit = n; return this; }
  get(row, col) {
    if (this.table === 'user_permissions' && col === 'permissions.perm_key') {
      return db.permissions.find((p) => p.id === row.permission_id)?.perm_key;
    }
    return row[col];
  }
  rows() { return db[this.table].filter((r) => this.filters.every((f) => f(r))); }
  decorate(row) {
    if (this.table === 'user_permissions') {
      return { ...row, permissions: db.permissions.find((p) => p.id === row.permission_id) };
    }
    return { ...row };
  }
  run() {
    if (this.op === 'insert') {
      const now = new Date().toISOString();
      const row = { id: `id-${++idSeq}`, created_at: now, ...this.payload };
      if (this.table === 'network_memberships' && db.network_memberships.some((r) => r.user_id === row.user_id)) {
        return { data: null, error: { message: 'duplicate key' } };
      }
      db[this.table].push(row);
      return { data: [{ ...row }], error: null };
    }
    if (this.op === 'update') {
      const hits = this.rows();
      hits.forEach((r) => Object.assign(r, this.payload));
      return { data: hits.map((r) => ({ ...r })), error: null };
    }
    if (this.op === 'upsert') {
      const existing = db[this.table].find((r) => r.section_key === this.payload.section_key);
      if (existing) Object.assign(existing, this.payload);
      else db[this.table].push({ ...this.payload });
      return { data: [{ ...this.payload }], error: null };
    }
    let rows = this.rows().map((r) => this.decorate(r));
    if (this._limit) rows = rows.slice(0, this._limit);
    if (this.countMode) return { data: this.headOnly ? null : rows, count: rows.length, error: null };
    return { data: rows, error: null };
  }
  single() {
    const { data, error } = this.run();
    if (error) return Promise.resolve({ data: null, error });
    if (!data || data.length !== 1) return Promise.resolve({ data: null, error: { code: 'PGRST116' } });
    return Promise.resolve({ data: data[0], error: null });
  }
  maybeSingle() {
    const { data, error } = this.run();
    if (error) return Promise.resolve({ data: null, error });
    return Promise.resolve({ data: data?.[0] || null, error: null });
  }
  then(resolve, reject) {
    return Promise.resolve(this.run()).then(resolve, reject);
  }
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: (_url, _key, opts) => {
    const header = opts?.global?.headers?.Authorization || '';
    const token = header.replace(/^Bearer\s+/i, '');
    return {
      from: (table) => new Query(table),
      auth: {
        getUser: async () => (tokens[token]
          ? { data: { user: tokens[token] }, error: null }
          : { data: { user: null }, error: { message: 'invalid token' } }),
      },
    };
  },
}));

const membershipFn = await import('../../functions/api/network-membership.js');
const adminFn = await import('../../functions/api/network-admin.js');
const contactFn = await import('../../functions/api/network-contact.js');

const ENV = {
  VITE_SUPABASE_URL: 'https://example.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  VITE_R2_PUBLIC_URL: 'https://files.climamedix.org',
};

function addUser(id, role = 'user', email = `${id}@example.org`) {
  db.profiles.push({ id, role, email });
  tokens[`tok-${id}`] = { id, email };
  return `tok-${id}`;
}

function req(method, { token, body, query = '' } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new Request(`https://climamedix.org/api/x${query}`, {
    method,
    headers,
    body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
  });
}

const VALID_APP = {
  full_name: 'Lina Haddad',
  email: 'someone-else@attacker.test',
  country: 'JO',
  city: 'Amman',
  professional_category: 'healthcare_professional',
  healthcare_specialty: 'Public health',
  institution: 'University of Jordan',
  current_position: 'Resident',
  areas_of_interest: ['climate_health', 'public_health'],
  why_join: 'To collaborate on heat and health research.',
};

const call = async (fn, method, opts) => {
  const handler = { GET: fn.onRequestGet, POST: fn.onRequestPost, PATCH: fn.onRequestPatch, PUT: fn.onRequestPut }[method];
  const res = await handler({ request: req(method, opts), env: ENV });
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  resetDb();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('network-membership: applying', () => {
  it('rejects anonymous applications (login required)', async () => {
    const r = await call(membershipFn, 'POST', { body: VALID_APP });
    expect(r.status).toBe(401);
    expect(db.network_memberships).toHaveLength(0);
  });

  it('rejects an invalid token', async () => {
    const r = await call(membershipFn, 'POST', { token: 'forged', body: VALID_APP });
    expect(r.status).toBe(401);
  });

  it('creates a pending application tied to the account email, ignoring client-sent status', async () => {
    const token = addUser('u1');
    const r = await call(membershipFn, 'POST', { token, body: { ...VALID_APP, status: 'approved', user_id: 'someone-else' } });
    expect(r.status).toBe(201);
    expect(db.network_memberships).toHaveLength(1);
    const row = db.network_memberships[0];
    expect(row.status).toBe('pending');
    expect(row.user_id).toBe('u1');
    expect(row.email).toBe('u1@example.org');
  });

  it('returns field errors for missing required fields', async () => {
    const token = addUser('u1');
    const r = await call(membershipFn, 'POST', { token, body: { full_name: 'X' } });
    expect(r.status).toBe(422);
    expect(r.body.fields).toMatchObject({ country: 'required', city: 'required', why_join: 'required', areas_of_interest: 'required' });
  });

  it('rejects a CV link that is not on our R2 bucket', async () => {
    const token = addUser('u1');
    const r = await call(membershipFn, 'POST', { token, body: { ...VALID_APP, cv_url: 'https://evil.example/cv.pdf' } });
    expect(r.status).toBe(422);
    expect(r.body.fields.cv_url).toBe('invalid');
  });

  it('refuses a second application while one is pending', async () => {
    const token = addUser('u1');
    await call(membershipFn, 'POST', { token, body: VALID_APP });
    const r = await call(membershipFn, 'POST', { token, body: VALID_APP });
    expect(r.status).toBe(409);
    expect(db.network_memberships).toHaveLength(1);
  });

  it('lets an applicant resubmit after a needs_info request', async () => {
    const token = addUser('u1');
    await call(membershipFn, 'POST', { token, body: VALID_APP });
    db.network_memberships[0].status = 'needs_info';
    const r = await call(membershipFn, 'POST', { token, body: { ...VALID_APP, city: 'Irbid' } });
    expect(r.status).toBe(200);
    expect(db.network_memberships[0]).toMatchObject({ status: 'pending', city: 'Irbid' });
  });
});

describe('network-membership: isolation from courses and roles', () => {
  it('a course-enrolled subscriber with no application is not a member', async () => {
    const token = addUser('student', 'subscriber');
    db.enrollments.push({ user_id: 'student', course_id: 'c1' });
    const r = await call(membershipFn, 'GET', { token });
    expect(r.status).toBe(200);
    expect(r.body.status).toBe('not_member');
  });

  it('researcher and educator roles cannot review applications', async () => {
    for (const role of ['subscriber', 'researcher', 'educator', 'user']) {
      resetDb();
      const applicant = addUser('a1');
      await call(membershipFn, 'POST', { token: applicant, body: VALID_APP });
      const token = addUser(`r-${role}`, role);
      const r = await call(membershipFn, 'PATCH', { token, body: { id: db.network_memberships[0].id, action: 'accept' } });
      expect(r.status).toBe(403);
      expect(db.network_memberships[0].status).toBe('pending');
    }
  });

  it('an applicant cannot approve their own application', async () => {
    const token = addUser('u1');
    await call(membershipFn, 'POST', { token, body: VALID_APP });
    const r = await call(membershipFn, 'PATCH', { token, body: { id: db.network_memberships[0].id, action: 'accept' } });
    expect(r.status).toBe(403);
  });
});

describe('network-membership: review', () => {
  async function setup() {
    const applicant = addUser('a1');
    await call(membershipFn, 'POST', { token: applicant, body: VALID_APP });
    return db.network_memberships[0].id;
  }

  it('an admin can accept a pending application', async () => {
    const id = await setup();
    const admin = addUser('admin1', 'admin');
    const r = await call(membershipFn, 'PATCH', { token: admin, body: { id, action: 'accept' } });
    expect(r.status).toBe(200);
    expect(db.network_memberships[0]).toMatchObject({ status: 'approved', reviewed_by: 'admin1' });
    expect(r.body.email).toMatchObject({ skipped: true });
  });

  it('a user granted manage:network (no admin role) can review', async () => {
    const id = await setup();
    const mgr = addUser('mgr', 'user');
    db.user_permissions.push({ user_id: 'mgr', permission_id: 'p-manage', is_granted: true });
    const r = await call(membershipFn, 'PATCH', { token: mgr, body: { id, action: 'reject' } });
    expect(r.status).toBe(200);
    expect(db.network_memberships[0].status).toBe('rejected');
  });

  it('review:network_content alone does not allow membership review', async () => {
    const id = await setup();
    const editor = addUser('ed', 'user');
    db.user_permissions.push({ user_id: 'ed', permission_id: 'p-review', is_granted: true });
    const r = await call(membershipFn, 'PATCH', { token: editor, body: { id, action: 'accept' } });
    expect(r.status).toBe(403);
  });

  it('a revoked grant (is_granted=false) does not allow review', async () => {
    const id = await setup();
    const mgr = addUser('mgr', 'user');
    db.user_permissions.push({ user_id: 'mgr', permission_id: 'p-manage', is_granted: false });
    const r = await call(membershipFn, 'PATCH', { token: mgr, body: { id, action: 'accept' } });
    expect(r.status).toBe(403);
  });

  it('needs_info requires a message and stores it for the applicant', async () => {
    const id = await setup();
    const admin = addUser('admin1', 'superadmin');
    let r = await call(membershipFn, 'PATCH', { token: admin, body: { id, action: 'needs_info' } });
    expect(r.status).toBe(422);
    r = await call(membershipFn, 'PATCH', { token: admin, body: { id, action: 'needs_info', message: 'Please add your CV.' } });
    expect(r.status).toBe(200);
    expect(db.network_memberships[0]).toMatchObject({ status: 'needs_info', info_request_message: 'Please add your CV.' });
  });

  it('refuses invalid transitions', async () => {
    const id = await setup();
    const admin = addUser('admin1', 'admin');
    const r = await call(membershipFn, 'PATCH', { token: admin, body: { id, action: 'reactivate' } });
    expect(r.status).toBe(409);
  });

  it('refuses unknown actions', async () => {
    const id = await setup();
    const admin = addUser('admin1', 'admin');
    const r = await call(membershipFn, 'PATCH', { token: admin, body: { id, action: 'approve_everyone' } });
    expect(r.status).toBe(400);
  });

  it('the applicant view never selects internal admin notes', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(new URL('../../functions/api/network-membership.js', import.meta.url), 'utf8');
    const own = src.slice(src.indexOf('const OWN_COLUMNS'), src.indexOf(';', src.indexOf('const OWN_COLUMNS')));
    expect(own).toContain('status');
    expect(own).not.toContain('admin_notes');
    expect(own).not.toContain('reviewed_by');
  });
});

describe('network-admin', () => {
  it('blocks anonymous and non-manager callers', async () => {
    expect((await call(adminFn, 'GET', { query: '?resource=stats' })).status).toBe(401);
    const token = addUser('u1', 'researcher');
    expect((await call(adminFn, 'GET', { token, query: '?resource=stats' })).status).toBe(403);
    expect((await call(adminFn, 'PUT', { token, body: { resource: 'cms', section_key: 'home', content_ar: {}, content_en: {} } })).status).toBe(403);
  });

  it('returns stats for an admin', async () => {
    const token = addUser('admin1', 'admin');
    db.network_memberships.push(
      { id: 'm1', status: 'approved', country: 'JO', professional_category: 'student' },
      { id: 'm2', status: 'pending', country: 'EG', professional_category: 'researcher' },
    );
    const r = await call(adminFn, 'GET', { token, query: '?resource=stats' });
    expect(r.status).toBe(200);
    expect(r.body.stats.byStatus).toMatchObject({ approved: 1, pending: 1 });
    expect(r.body.stats.byCountry).toEqual({ JO: 1 });
  });

  it('only accepts known CMS sections', async () => {
    const token = addUser('admin1', 'admin');
    const bad = await call(adminFn, 'PUT', { token, body: { resource: 'cms', section_key: 'profiles', content_ar: {}, content_en: {} } });
    expect(bad.status).toBe(400);
    const ok = await call(adminFn, 'PUT', { token, body: { resource: 'cms', section_key: 'focus:research', content_ar: { title: 'ب' }, content_en: { title: 'R' } } });
    expect(ok.status).toBe(200);
    expect(db.network_cms_content[0]).toMatchObject({ section_key: 'focus:research', updated_by: 'admin1' });
  });

  it('rejects an invalid applications status filter', async () => {
    const token = addUser('admin1', 'admin');
    const r = await call(adminFn, 'GET', { token, query: '?resource=applications&status=hacked' });
    expect(r.status).toBe(400);
  });
});

describe('network-contact', () => {
  const MSG = { full_name: 'Omar', email: 'omar@example.org', subject: 'Hello', message: 'I want to collaborate.' };

  it('accepts a public message without login', async () => {
    const r = await call(contactFn, 'POST', { body: MSG });
    expect(r.status).toBe(201);
    expect(db.network_contact_messages).toHaveLength(1);
    expect(db.network_contact_messages[0].status ?? 'unread').toBe('unread');
  });

  it('silently drops honeypot submissions', async () => {
    const r = await call(contactFn, 'POST', { body: { ...MSG, website: 'spam.example' } });
    expect(r.status).toBe(200);
    expect(db.network_contact_messages).toHaveLength(0);
  });

  it('validates fields', async () => {
    const r = await call(contactFn, 'POST', { body: { ...MSG, email: 'nope' } });
    expect(r.status).toBe(422);
    expect(r.body.fields.email).toBe('invalid');
  });

  it('rate-limits repeated messages from one address', async () => {
    for (let i = 0; i < 3; i++) expect((await call(contactFn, 'POST', { body: MSG })).status).toBe(201);
    expect((await call(contactFn, 'POST', { body: MSG })).status).toBe(429);
  });

  it('rejects a malformed body', async () => {
    const r = await call(contactFn, 'POST', { body: 'not json' });
    expect(r.status).toBe(400);
  });
});
