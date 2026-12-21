import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

const {
  onRequestGet: certsGet,
  onRequestPost: certsPost,
  onRequestPatch: certsPatch,
} = await import('../../functions/api/certificates-v2.js');

const {
  onRequestGet: ordersGet,
  onRequestPost: ordersPost,
  onRequestPatch: ordersPatch,
} = await import('../../functions/api/orders.js');

const USER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const OTHER_USER_ID = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const COURSE_ID = '11111111-1111-1111-1111-111111111111';
const COHORT_ID = '22222222-2222-2222-2222-222222222222';
const CERT_ID = '33333333-3333-3333-3333-333333333333';
const ORDER_ID = '44444444-4444-4444-4444-444444444444';

const USER = { id: USER_ID, email: 'user@climamedix.org' };
const ADMIN = { id: '99999999-9999-9999-9999-999999999999', email: 'admin@climamedix.org' };

function makeReq(url, { method = 'GET', body, rawBody, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = 'Bearer test-token';
  const init = { method, headers };
  if (rawBody !== undefined) {
    init.body = rawBody;
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
  }
  return new Request(url, init);
}

describe('Step 10 Red-Team — /api/certificates-v2', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue(USER);
    mockHasNetworkPermission.mockResolvedValue(true);
    sb = { from: vi.fn(), rpc: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  describe('GET ?code=... public verification', () => {
    it('returns 400 when code is missing or blank/whitespace', async () => {
      for (const qs of ['', '?code=', '?code=%20%20%20']) {
        const res = await certsGet({
          request: makeReq(`https://climamedix.org/api/certificates-v2${qs}`, { auth: false }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('code_required');
      }
      expect(sb.from).not.toHaveBeenCalled();
    });

    it('returns 404 when certificate is not found', async () => {
      const eq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      });
      sb.from.mockReturnValue({ select: () => ({ eq }) });

      const res = await certsGet({
        request: makeReq('https://climamedix.org/api/certificates-v2?code=CMX-2026-CRS-999999', { auth: false }),
        env: {},
      });
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe('not_found');
    });

    it('normalizes lowercase and surrounding whitespace before querying', async () => {
      const eq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            cert_code: 'CMX-2026-CRS-000001',
            kind: 'course',
            recipient_name_ar: 'أحمد',
            recipient_name_en: 'Ahmad',
            title_ar: 'دورة',
            title_en: 'Course',
            issued_at: '2026-12-21T00:00:00Z',
            status: 'valid',
            revoked_at: null,
            revocation_reason: '',
          },
          error: null,
        }),
      });
      const select = vi.fn().mockReturnValue({ eq });
      sb.from.mockReturnValue({ select });

      const res = await certsGet({
        request: makeReq('https://climamedix.org/api/certificates-v2?code=%20%20cmx-2026-crs-000001%20%20', { auth: false }),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(eq).toHaveBeenCalledWith('cert_code', 'CMX-2026-CRS-000001');
      expect(mockGetCaller).not.toHaveBeenCalled();
    });

    it('projects ZERO PII fields (no user_id, issued_by, revoked_by, email)', async () => {
      const selectArgHolder = { cols: '' };
      const eq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            cert_code: 'CMX-2026-FEL-000002',
            kind: 'fellowship',
            recipient_name_ar: 'سارة',
            recipient_name_en: 'Sara',
            title_ar: 'زمالة',
            title_en: 'Fellowship',
            issued_at: '2026-12-21T00:00:00Z',
            status: 'valid',
            revoked_at: null,
            revocation_reason: '',
          },
          error: null,
        }),
      });
      sb.from.mockReturnValue({
        select: (cols) => {
          selectArgHolder.cols = cols;
          return { eq };
        },
      });

      const res = await certsGet({
        request: makeReq('https://climamedix.org/api/certificates-v2?code=CMX-2026-FEL-000002', { auth: false }),
        env: {},
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(selectArgHolder.cols).not.toMatch(/user_id|issued_by|revoked_by|email|\*/);
      expect(body.certificate).not.toHaveProperty('user_id');
      expect(body.certificate).not.toHaveProperty('issued_by');
      expect(body.certificate).not.toHaveProperty('revoked_by');
      expect(body.certificate).not.toHaveProperty('email');
    });

    it('returns revoked status, revoked_at, and revocation_reason', async () => {
      const eq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({
          data: {
            cert_code: 'CMX-2026-CRS-000003',
            kind: 'course',
            recipient_name_ar: 'محمد',
            recipient_name_en: 'Mohammad',
            title_ar: 'دورة',
            title_en: 'Course',
            issued_at: '2026-12-01T00:00:00Z',
            status: 'revoked',
            revoked_at: '2026-12-15T12:00:00Z',
            revocation_reason: 'Issued in error',
          },
          error: null,
        }),
      });
      sb.from.mockReturnValue({ select: () => ({ eq }) });

      const res = await certsGet({
        request: makeReq('https://climamedix.org/api/certificates-v2?code=CMX-2026-CRS-000003', { auth: false }),
        env: {},
      });
      expect(res.status).toBe(200);
      const { certificate } = await res.json();
      expect(certificate.status).toBe('revoked');
      expect(certificate.revoked_at).toBe('2026-12-15T12:00:00Z');
      expect(certificate.revocation_reason).toBe('Issued in error');
    });

    it('returns 500 on database error without leaking error internals', async () => {
      const eq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: new Error('pg boom') }),
      });
      sb.from.mockReturnValue({ select: () => ({ eq }) });

      const res = await certsGet({
        request: makeReq('https://climamedix.org/api/certificates-v2?code=CMX-2026-CRS-000001', { auth: false }),
        env: {},
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
    });
  });

  describe('POST issue', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          auth: false,
          body: { action: 'issue', recipient_name_en: 'Test' },
        }),
        env: {},
      });
      expect(res.status).toBe(401);
      expect((await res.json()).error).toBe('unauthorized');
      expect(sb.rpc).not.toHaveBeenCalled();
    });

    it('returns 403 when caller lacks issue:certs permission', async () => {
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          body: { action: 'issue', recipient_name_en: 'Test' },
        }),
        env: {},
      });
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('forbidden');
      expect(mockHasNetworkPermission).toHaveBeenCalledWith(sb, USER_ID, 'issue:certs');
      expect(sb.rpc).not.toHaveBeenCalled();
    });

    it('returns 400 on invalid JSON', async () => {
      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          rawBody: '{not-valid-json',
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_json');
    });

    it('returns 400 on unknown action (including array body)', async () => {
      for (const body of [{ action: 'delete' }, {}, []]) {
        const res = await certsPost({
          request: makeReq('https://climamedix.org/api/certificates-v2', { method: 'POST', body }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('unknown_action');
      }
    });

    it('returns 400 when both recipient_name_ar and recipient_name_en are missing/blank', async () => {
      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          body: { action: 'issue', recipient_name_ar: '   ', recipient_name_en: '' },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('recipient_name_required');
    });

    it('adversarial: non-string recipient_name_ar ({}) bypasses empty check as "[object Object]"', async () => {
      let insertedPayload = null;
      sb.rpc.mockResolvedValue({ data: 'CMX-2026-CRS-000010', error: null });
      sb.from.mockReturnValue({
        insert: (payload) => {
          insertedPayload = payload;
          return {
            select: () => ({
              single: vi.fn().mockResolvedValue({ data: { id: CERT_ID, ...payload }, error: null }),
            }),
          };
        },
      });

      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          body: { action: 'issue', recipient_name_ar: { evil: true } },
        }),
        env: {},
      });
      // Documents current behavior: cleanText uses String(v ?? ''), so {} becomes "[object Object]"
      expect(res.status).toBe(201);
      expect(insertedPayload.recipient_name_ar).toBe('[object Object]');
    });

    it('coerces non-UUID user_id, course_id, and cohort_id to null', async () => {
      let insertedPayload = null;
      sb.rpc.mockResolvedValue({ data: 'CMX-2026-CRS-000011', error: null });
      sb.from.mockReturnValue({
        insert: (payload) => {
          insertedPayload = payload;
          return {
            select: () => ({
              single: vi.fn().mockResolvedValue({ data: { id: CERT_ID, ...payload }, error: null }),
            }),
          };
        },
      });

      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          body: {
            action: 'issue',
            kind: 'course',
            recipient_name_en: 'Dr. Jane Doe',
            user_id: 'not-a-uuid',
            course_id: 12345,
            cohort_id: 'SELECT * FROM users',
          },
        }),
        env: {},
      });
      expect(res.status).toBe(201);
      expect(insertedPayload.user_id).toBeNull();
      expect(insertedPayload.course_id).toBeNull();
      expect(insertedPayload.cohort_id).toBeNull();
    });

    it('returns 500 when next_certificate_code RPC fails and does NOT insert', async () => {
      sb.rpc.mockResolvedValue({ data: null, error: new Error('rpc failed') });
      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          body: { action: 'issue', recipient_name_en: 'Dr. Jane Doe' },
        }),
        env: {},
      });
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'server_error' });
      expect(sb.from).not.toHaveBeenCalled();
    });

    it('returns 500 when next_certificate_code returns empty/null data', async () => {
      sb.rpc.mockResolvedValue({ data: null, error: null });
      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          body: { action: 'issue', recipient_name_en: 'Dr. Jane Doe' },
        }),
        env: {},
      });
      expect(res.status).toBe(500);
      expect(sb.from).not.toHaveBeenCalled();
    });

    it('issues a valid 201 fellowship certificate with server-set issued_by and valid status', async () => {
      let insertedPayload = null;
      sb.rpc.mockResolvedValue({ data: 'CMX-2026-FEL-000042', error: null });
      sb.from.mockReturnValue({
        insert: (payload) => {
          insertedPayload = payload;
          return {
            select: () => ({
              single: vi.fn().mockResolvedValue({ data: { id: CERT_ID, ...payload }, error: null }),
            }),
          };
        },
      });

      const res = await certsPost({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'POST',
          body: {
            action: 'issue',
            kind: 'fellowship',
            recipient_name_ar: 'د. سارة',
            recipient_name_en: 'Dr. Sara',
            title_ar: 'زمالة الصحة المناخية',
            title_en: 'Climate Health Fellowship',
            user_id: OTHER_USER_ID,
            course_id: COURSE_ID,
            cohort_id: COHORT_ID,
            issued_by: OTHER_USER_ID, // attempted spoof
            status: 'revoked', // attempted spoof
            cert_code: 'CMX-FAKE-000000', // attempted spoof
          },
        }),
        env: {},
      });
      expect(res.status).toBe(201);
      expect(sb.rpc).toHaveBeenCalledWith('next_certificate_code', { p_kind: 'fellowship' });
      expect(insertedPayload.cert_code).toBe('CMX-2026-FEL-000042');
      expect(insertedPayload.issued_by).toBe(USER_ID);
      expect(insertedPayload.status).toBe('valid');
      expect(insertedPayload.user_id).toBe(OTHER_USER_ID);
      expect(insertedPayload.course_id).toBe(COURSE_ID);
      expect(insertedPayload.cohort_id).toBe(COHORT_ID);
    });
  });

  describe('PATCH revoke', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await certsPatch({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'PATCH',
          auth: false,
          body: { action: 'revoke', id: CERT_ID, reason: 'fraud' },
        }),
        env: {},
      });
      expect(res.status).toBe(401);
    });

    it('returns 403 when caller lacks issue:certs permission', async () => {
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await certsPatch({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'PATCH',
          body: { action: 'revoke', id: CERT_ID, reason: 'fraud' },
        }),
        env: {},
      });
      expect(res.status).toBe(403);
      expect(mockHasNetworkPermission).toHaveBeenCalledWith(sb, USER_ID, 'issue:certs');
    });

    it('returns 400 on invalid UUID id', async () => {
      const res = await certsPatch({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'PATCH',
          body: { action: 'revoke', id: 'bad-id', reason: 'fraud' },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_id');
    });

    it('returns 400 on missing or whitespace-only revocation reason', async () => {
      const res = await certsPatch({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'PATCH',
          body: { action: 'revoke', id: CERT_ID, reason: '   ' },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('revocation_reason_required');
    });

    it('returns 404 when certificate is not found or already revoked', async () => {
      const eqStatus = vi.fn().mockReturnValue({
        select: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
      });
      const eqId = vi.fn().mockReturnValue({ eq: eqStatus });
      sb.from.mockReturnValue({ update: () => ({ eq: eqId }) });

      const res = await certsPatch({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'PATCH',
          body: { action: 'revoke', id: CERT_ID, reason: 'duplicate issuance' },
        }),
        env: {},
      });
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe('not_found_or_already_revoked');
      expect(eqId).toHaveBeenCalledWith('id', CERT_ID);
      expect(eqStatus).toHaveBeenCalledWith('status', 'valid');
    });

    it('revokes a valid certificate with 200 and records revoked_by + reason', async () => {
      let updatedPayload = null;
      const eqStatus = vi.fn().mockReturnValue({
        select: () => ({
          maybeSingle: vi.fn().mockResolvedValue({
            data: { id: CERT_ID, status: 'revoked', revoked_by: USER_ID, revocation_reason: 'Issued in error' },
            error: null,
          }),
        }),
      });
      sb.from.mockReturnValue({
        update: (payload) => {
          updatedPayload = payload;
          return { eq: () => ({ eq: eqStatus }) };
        },
      });

      const res = await certsPatch({
        request: makeReq('https://climamedix.org/api/certificates-v2', {
          method: 'PATCH',
          body: { action: 'revoke', id: CERT_ID, reason: '  Issued in error  ' },
        }),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(updatedPayload.status).toBe('revoked');
      expect(updatedPayload.revoked_by).toBe(USER_ID);
      expect(updatedPayload.revocation_reason).toBe('Issued in error');
      expect(typeof updatedPayload.revoked_at).toBe('string');
    });
  });
});

describe('Step 10 Red-Team — /api/orders', () => {
  let sb;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue(USER);
    mockHasNetworkPermission.mockResolvedValue(false);
    sb = { from: vi.fn() };
    mockAdminClient.mockReturnValue(sb);
  });

  describe('GET own vs admin orders', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await ordersGet({
        request: makeReq('https://climamedix.org/api/orders', { auth: false }),
        env: {},
      });
      expect(res.status).toBe(401);
    });

    it('scopes default GET strictly to caller user_id', async () => {
      const orderFn = vi.fn().mockResolvedValue({ data: [{ id: ORDER_ID, user_id: USER_ID }], error: null });
      const eq = vi.fn().mockReturnValue({ order: orderFn });
      sb.from.mockReturnValue({ select: () => ({ eq }) });

      const res = await ordersGet({
        request: makeReq('https://climamedix.org/api/orders'),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(eq).toHaveBeenCalledWith('user_id', USER_ID);
      expect((await res.json()).orders).toHaveLength(1);
    });

    it('returns 403 for scope=admin when caller lacks manage:system', async () => {
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await ordersGet({
        request: makeReq('https://climamedix.org/api/orders?scope=admin'),
        env: {},
      });
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('forbidden');
      expect(mockHasNetworkPermission).toHaveBeenCalledWith(sb, USER_ID, 'manage:system');
    });

    it('returns 200 for scope=admin when caller has manage:system, filters valid status and ignores invalid status', async () => {
      mockGetCaller.mockResolvedValue(ADMIN);
      mockHasNetworkPermission.mockResolvedValue(true);

      // Valid status filter
      const eqStatus = vi.fn().mockResolvedValue({ data: [{ id: ORDER_ID, status: 'pending' }], error: null });
      const orderValid = vi.fn().mockReturnValue({ eq: eqStatus });
      sb.from.mockReturnValueOnce({ select: () => ({ order: orderValid }) });

      const res1 = await ordersGet({
        request: makeReq('https://climamedix.org/api/orders?scope=admin&status=pending'),
        env: {},
      });
      expect(res1.status).toBe(200);
      expect(eqStatus).toHaveBeenCalledWith('status', 'pending');

      // Invalid status filter ignored
      const eqIgnored = vi.fn();
      const q = {
        eq: eqIgnored,
        then: (resolve) => resolve({ data: [], error: null }),
      };
      sb.from.mockReturnValueOnce({ select: () => ({ order: () => q }) });

      const res2 = await ordersGet({
        request: makeReq('https://climamedix.org/api/orders?scope=admin&status=hacked'),
        env: {},
      });
      expect(res2.status).toBe(200);
      expect(eqIgnored).not.toHaveBeenCalled();
    });
  });

  describe('POST create order', () => {
    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await ordersPost({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'POST',
          auth: false,
          body: { course_id: COURSE_ID, method: 'bank_transfer' },
        }),
        env: {},
      });
      expect(res.status).toBe(401);
    });

    it('returns 400 on invalid JSON', async () => {
      const res = await ordersPost({
        request: makeReq('https://climamedix.org/api/orders', { method: 'POST', rawBody: '{bad' }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_json');
    });

    it('returns 400 on invalid course_id', async () => {
      const res = await ordersPost({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'POST',
          body: { course_id: 'not-a-uuid', method: 'bank_transfer' },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_course_id');
    });

    it('rejects unsafe proof_url schemes (javascript:, //evil.com, data:, vbscript:)', async () => {
      for (const badUrl of [
        'javascript:alert(1)',
        '//evil.com/receipt.png',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox(1)',
        'ftp://evil.com/file.pdf',
      ]) {
        const res = await ordersPost({
          request: makeReq('https://climamedix.org/api/orders', {
            method: 'POST',
            body: { course_id: COURSE_ID, method: 'bank_transfer', proof_url: badUrl },
          }),
          env: {},
        });
        expect(res.status).toBe(400);
        expect((await res.json()).error).toBe('invalid_proof_url');
      }
      expect(sb.from).not.toHaveBeenCalled();
    });

    it('returns 404 when course does not exist', async () => {
      sb.from.mockReturnValue({
        select: () => ({ eq: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }) }),
      });

      const res = await ordersPost({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'POST',
          body: { course_id: COURSE_ID, method: 'bank_transfer' },
        }),
        env: {},
      });
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe('course_not_found');
    });

    it('forces amount_cents: 0 for scholarship even if client sends a price', async () => {
      let insertedPayload = null;
      sb.from.mockImplementation((table) => {
        if (table === 'courses') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: COURSE_ID, price_cents: 15000, currency: 'EUR' },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'course_orders') {
          return {
            insert: (payload) => {
              insertedPayload = payload;
              return {
                select: () => ({
                  single: vi.fn().mockResolvedValue({ data: { id: ORDER_ID, ...payload }, error: null }),
                }),
              };
            },
          };
        }
        throw new Error(`unexpected table ${table}`);
      });

      const res = await ordersPost({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'POST',
          body: {
            course_id: COURSE_ID,
            method: 'scholarship',
            amount_cents: 99999,
            price_cents: 99999,
            status: 'approved',
          },
        }),
        env: {},
      });
      expect(res.status).toBe(201);
      expect(insertedPayload.amount_cents).toBe(0);
      expect(insertedPayload.currency).toBe('EUR');
      expect(insertedPayload.status).toBe('pending');
      expect(insertedPayload.user_id).toBe(USER_ID);
    });

    it('uses server-side course.price_cents for bank_transfer and ignores client price/currency/status tampering', async () => {
      let insertedPayload = null;
      sb.from.mockImplementation((table) => {
        if (table === 'courses') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: COURSE_ID, price_cents: 25000, currency: 'USD' },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'course_orders') {
          return {
            insert: (payload) => {
              insertedPayload = payload;
              return {
                select: () => ({
                  single: vi.fn().mockResolvedValue({ data: { id: ORDER_ID, ...payload }, error: null }),
                }),
              };
            },
          };
        }
        throw new Error(`unexpected table ${table}`);
      });

      const res = await ordersPost({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'POST',
          body: {
            course_id: COURSE_ID,
            method: 'bank_transfer',
            amount_cents: 1,
            price_cents: 0,
            currency: 'EGP',
            status: 'approved',
            user_id: OTHER_USER_ID,
            proof_url: 'https://example.com/receipt.pdf',
            reference_note: 'Wire #1234',
          },
        }),
        env: {},
      });
      expect(res.status).toBe(201);
      expect(insertedPayload.amount_cents).toBe(25000);
      expect(insertedPayload.currency).toBe('USD');
      expect(insertedPayload.status).toBe('pending');
      expect(insertedPayload.user_id).toBe(USER_ID);
      expect(insertedPayload.proof_url).toBe('https://example.com/receipt.pdf');
    });
  });

  describe('PATCH approve / reject', () => {
    beforeEach(() => {
      mockGetCaller.mockResolvedValue(ADMIN);
      mockHasNetworkPermission.mockResolvedValue(true);
    });

    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValue(null);
      const res = await ordersPatch({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'PATCH',
          auth: false,
          body: { action: 'approve', id: ORDER_ID },
        }),
        env: {},
      });
      expect(res.status).toBe(401);
    });

    it('returns 403 when caller lacks manage:system', async () => {
      mockHasNetworkPermission.mockResolvedValue(false);
      const res = await ordersPatch({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'PATCH',
          body: { action: 'approve', id: ORDER_ID },
        }),
        env: {},
      });
      expect(res.status).toBe(403);
      expect(mockHasNetworkPermission).toHaveBeenCalledWith(sb, ADMIN.id, 'manage:system');
    });

    it('returns 400 on invalid order id', async () => {
      const res = await ordersPatch({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'PATCH',
          body: { action: 'approve', id: 'bad-id' },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('invalid_id');
    });

    it('returns 400 on unknown action', async () => {
      const res = await ordersPatch({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'PATCH',
          body: { action: 'refund', id: ORDER_ID },
        }),
        env: {},
      });
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('unknown_action');
    });

    it('returns 404 when order is not found or already reviewed', async () => {
      sb.from.mockReturnValue({
        update: () => ({
          eq: () => ({
            eq: () => ({
              select: () => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) }),
            }),
          }),
        }),
      });

      const res = await ordersPatch({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'PATCH',
          body: { action: 'approve', id: ORDER_ID },
        }),
        env: {},
      });
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe('not_found_or_already_reviewed');
    });

    it('approve ONLY upserts enrollments — NEVER fellowship_enrollments or network_memberships', async () => {
      const touchedTables = [];
      let upsertArgs = null;
      sb.from.mockImplementation((table) => {
        touchedTables.push(table);
        if (table === 'course_orders') {
          return {
            update: () => ({
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: ORDER_ID, user_id: USER_ID, course_id: COURSE_ID, status: 'approved' },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'enrollments') {
          return {
            upsert: (payload, opts) => {
              upsertArgs = { payload, opts };
              return Promise.resolve({ error: null });
            },
          };
        }
        throw new Error(`FORBIDDEN TABLE ACCESS: ${table}`);
      });

      const res = await ordersPatch({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'PATCH',
          body: { action: 'approve', id: ORDER_ID, review_note: 'Verified receipt' },
        }),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(touchedTables).toEqual(['course_orders', 'enrollments']);
      expect(touchedTables).not.toContain('fellowship_enrollments');
      expect(touchedTables).not.toContain('network_memberships');
      expect(upsertArgs).toEqual({
        payload: { user_id: USER_ID, course_id: COURSE_ID, status: 'active' },
        opts: { onConflict: 'user_id,course_id' },
      });
    });

    it('reject does NOT touch enrollments', async () => {
      const touchedTables = [];
      sb.from.mockImplementation((table) => {
        touchedTables.push(table);
        return {
          update: () => ({
            eq: () => ({
              eq: () => ({
                select: () => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: { id: ORDER_ID, user_id: USER_ID, course_id: COURSE_ID, status: 'rejected' },
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      });

      const res = await ordersPatch({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'PATCH',
          body: { action: 'reject', id: ORDER_ID, review_note: 'Invalid proof' },
        }),
        env: {},
      });
      expect(res.status).toBe(200);
      expect(touchedTables).toEqual(['course_orders']);
    });

    it('adversarial: non-atomic approve leaves order approved when enrollment upsert fails (returns 500)', async () => {
      sb.from.mockImplementation((table) => {
        if (table === 'course_orders') {
          return {
            update: () => ({
              eq: () => ({
                eq: () => ({
                  select: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: { id: ORDER_ID, user_id: USER_ID, course_id: COURSE_ID, status: 'approved' },
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          };
        }
        if (table === 'enrollments') {
          return { upsert: vi.fn().mockResolvedValue({ error: new Error('db down') }) };
        }
        throw new Error(`unexpected table ${table}`);
      });

      const res = await ordersPatch({
        request: makeReq('https://climamedix.org/api/orders', {
          method: 'PATCH',
          body: { action: 'approve', id: ORDER_ID },
        }),
        env: {},
      });
      // Documents real finding: order status already flipped to 'approved' without rollback/transaction
      expect(res.status).toBe(500);
    });
  });
});

describe('Step 10 Read-Only SQL Audit — 20261221k_certs_orders_notifications.sql', () => {
  const sqlPath = resolve(process.cwd(), 'supabase/migrations/20261221k_certs_orders_notifications.sql');
  const sql = readFileSync(sqlPath, 'utf8');

  it('revokes next_certificate_code from public, anon, authenticated and grants only to service_role', () => {
    expect(sql).toMatch(/revoke execute on function public\.next_certificate_code\(text\) from public,\s*anon,\s*authenticated;/i);
    expect(sql).toMatch(/grant execute on function public\.next_certificate_code\(text\) to service_role;/i);
    expect(sql).toMatch(/set search_path = public/i);
  });

  it('enables RLS on certificates_v2, course_orders, and notification_log with no write/anon policies', () => {
    for (const table of ['certificates_v2', 'course_orders', 'notification_log']) {
      expect(sql).toMatch(new RegExp(`alter table public\\.${table} enable row level security;`, 'i'));
      expect(sql).not.toMatch(new RegExp(`on public\\.${table} for (insert|update|delete|all)`, 'i'));
      expect(sql).not.toMatch(new RegExp(`on public\\.${table} for select to anon`, 'i'));
    }
  });
});
