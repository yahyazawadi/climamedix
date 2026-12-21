import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/preact';
import '@testing-library/jest-dom';

// --- Mocked Supabase client for authService + useAuth ---
const mockGetSession = vi.fn();
const mockOnAuthStateChange = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockSupabaseSignOut = vi.fn();
const mockSupabaseFrom = vi.fn();

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: (...args) => mockGetSession(...args),
      onAuthStateChange: (...args) => mockOnAuthStateChange(...args),
      signInWithPassword: (...args) => mockSignInWithPassword(...args),
      signOut: (...args) => mockSupabaseSignOut(...args),
    },
    from: (...args) => mockSupabaseFrom(...args),
  },
}));

// --- Mocked peopleService & s3Client for PeopleManagerModal ---
const mockFetchPeople = vi.fn();
const mockCreatePerson = vi.fn();
const mockUpdatePerson = vi.fn();
const mockDeletePerson = vi.fn();

vi.mock('../features/people/peopleService', () => ({
  fetchPeople: (...args) => mockFetchPeople(...args),
  createPerson: (...args) => mockCreatePerson(...args),
  updatePerson: (...args) => mockUpdatePerson(...args),
  deletePerson: (...args) => mockDeletePerson(...args),
}));

const mockUploadFileToR2 = vi.fn();
vi.mock('../utils/s3Client', () => ({
  uploadFileToR2: (...args) => mockUploadFileToR2(...args),
}));

// --- Mocked network helper for Cloudflare Pages Functions ---
const mockAdminClient = vi.fn();
const mockGetCaller = vi.fn();
const mockHasNetworkPermission = vi.fn();
const mockSendNetworkEmail = vi.fn(() => Promise.resolve({ sent: true }));

vi.mock('../../functions/_lib/network.js', async () => {
  const actual = await vi.importActual('../../functions/_lib/network.js');
  return {
    ...actual,
    adminClient: (...args) => mockAdminClient(...args),
    getCaller: (...args) => mockGetCaller(...args),
    hasNetworkPermission: (...args) => mockHasNetworkPermission(...args),
    sendNetworkEmail: (...args) => mockSendNetworkEmail(...args),
  };
});

// --- Imports under test ---
import { AuthProvider, useAuth } from '../features/auth/hooks/useAuth.jsx';
import { authService } from '../features/auth/services/authService.js';
import { PeopleManagerModal } from '../features/people/PeopleManagerModal.jsx';
import { onRequestPost as membershipPost } from '../../functions/api/network-membership.js';
import {
  onRequestGet as adminGet,
  onRequestPut as adminPut,
} from '../../functions/api/network-admin.js';
import {
  onRequestGet as fellowshipsGet,
  onRequestPost as fellowshipsPost,
  onRequestPatch as fellowshipsPatch,
  onRequestDelete as fellowshipsDelete,
} from '../../functions/api/fellowships.js';
import {
  onRequestPost as peoplePost,
  onRequestPatch as peoplePatch,
} from '../../functions/api/people.js';

const BASE_ENV = {
  VITE_SUPABASE_URL: 'https://test.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  VITE_R2_PUBLIC_URL: 'https://r2.climamedix.org',
};

const VALID_APPLICATION = {
  full_name: 'Dr. Jane Doe',
  country: 'JO',
  city: 'Amman',
  professional_category: 'healthcare_professional',
  healthcare_specialty: 'Cardiology',
  institution: 'Jordan Hospital',
  current_position: 'Attending Physician',
  areas_of_interest: ['climate_health'],
  why_join: 'Advancing sustainable healthcare across the region.',
  consent_public_profile: true,
};

function makeJsonReq(url, method, body) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mockProfileQueries(profileMap = {}, permsMap = {}) {
  mockSupabaseFrom.mockImplementation((table) => {
    if (table === 'profiles') {
      let targetId = null;
      const chain = {
        select: () => chain,
        update: () => chain,
        eq: (col, val) => {
          if (col === 'id') targetId = val;
          return chain;
        },
        single: () => {
          const p = profileMap[targetId];
          return Promise.resolve(p ? { data: { ...p }, error: null } : { data: null, error: new Error('not found') });
        },
        then: (resolve) => resolve({ data: null, error: null }),
      };
      return chain;
    }
    if (table === 'user_permissions') {
      let targetId = null;
      const chain = {
        select: () => chain,
        eq: (col, val) => {
          if (col === 'user_id') targetId = val;
          return chain;
        },
        then: (resolve) => {
          const keys = permsMap[targetId] || [];
          resolve({ data: keys.map((k) => ({ permissions: { perm_key: k } })), error: null });
        },
      };
      return chain;
    }
    return {
      select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
    };
  });
}

describe('Wave 6 Deep Red Flags — Auth, PeopleManagerModal & Network/V2 APIs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authService.clearProfileCache();
    localStorage.clear();
    mockGetCaller.mockResolvedValue({ id: 'admin-1', email: 'admin@climamedix.org' });
    mockHasNetworkPermission.mockResolvedValue(true);
    mockGetSession.mockResolvedValue({ data: { session: null } });
    mockOnAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    mockSupabaseSignOut.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // 1. useAuth.jsx
  // =========================================================================
  describe('useAuth.jsx', () => {
    it('1. [useAuth.jsx:194] onAuthStateChange SIGNED_OUT must mark the previously signed-in user offline (stale closure)', async () => {
      let authCallback = null;
      mockOnAuthStateChange.mockImplementation((cb) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });
      mockGetSession.mockResolvedValue({
        data: { session: { user: { id: 'u1', email: 'u1@example.com' }, access_token: 'tok-1' } },
      });
      mockProfileQueries({ u1: { id: 'u1', role: 'user', email: 'u1@example.com' } });
      const offlineSpy = vi.spyOn(authService, 'updateOnlineStatus').mockResolvedValue(null);

      let latestAuth = null;
      function Probe() {
        latestAuth = useAuth();
        return null;
      }

      render(<AuthProvider><Probe /></AuthProvider>);
      await waitFor(() => expect(latestAuth.user?.id).toBe('u1'));
      offlineSpy.mockClear();

      await act(async () => {
        await authCallback('SIGNED_OUT', null);
      });

      expect(offlineSpy).toHaveBeenCalledWith('u1', false);
    });

    it('2. [useAuth.jsx:206] Unmounting AuthProvider before getSession resolves must NOT register an auth listener leak', async () => {
      const sessionDef = deferred();
      const unsubscribe = vi.fn();
      mockGetSession.mockReturnValue(sessionDef.promise);
      mockOnAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });

      const { unmount } = render(<AuthProvider><div /></AuthProvider>);
      unmount();

      await act(async () => {
        sessionDef.resolve({ data: { session: null } });
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(mockOnAuthStateChange).not.toHaveBeenCalled();
    });

    it('3. [useAuth.jsx:142] Slow profile fetch for User A must NOT overwrite User B profile after switching users', async () => {
      let authCallback = null;
      mockOnAuthStateChange.mockImplementation((cb) => {
        authCallback = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });
      mockGetSession.mockResolvedValue({ data: { session: null } });

      const profileA = deferred();
      const profileB = deferred();
      vi.spyOn(authService, 'getUserProfile').mockImplementation((id) => {
        if (id === 'user-a') return profileA.promise;
        return profileB.promise;
      });
      vi.spyOn(authService, 'updateOnlineStatus').mockResolvedValue(null);

      let latestAuth = null;
      function Probe() {
        latestAuth = useAuth();
        return null;
      }

      render(<AuthProvider><Probe /></AuthProvider>);
      await waitFor(() => expect(authCallback).not.toBeNull());

      // Start User A sign-in (slow), then User B sign-in (fast)
      act(() => {
        authCallback('SIGNED_IN', { user: { id: 'user-a', email: 'a@x.com' }, access_token: 'ta' });
        authCallback('SIGNED_IN', { user: { id: 'user-b', email: 'b@x.com' }, access_token: 'tb' });
      });

      await act(async () => {
        profileB.resolve({ id: 'user-b', role: 'admin', email: 'b@x.com', custom_permissions: [] });
        await Promise.resolve();
      });
      await waitFor(() => expect(latestAuth.userProfile?.id).toBe('user-b'));

      // Now stale User A response arrives
      await act(async () => {
        profileA.resolve({ id: 'user-a', role: 'user', email: 'a@x.com', custom_permissions: [] });
        await Promise.resolve();
      });

      expect(latestAuth.userProfile?.id).toBe('user-b');
    });

    it('4. [useAuth.jsx:127] togglePermission must NOT throw when localStorage.setItem fails', async () => {
      mockGetSession.mockResolvedValue({ data: { session: null } });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('QuotaExceededError', 'QuotaExceededError');
      });

      let latestAuth = null;
      function Probe() {
        latestAuth = useAuth();
        return null;
      }

      render(<AuthProvider><Probe /></AuthProvider>);
      await waitFor(() => expect(latestAuth.loading).toBe(false));

      expect(() => {
        act(() => latestAuth.togglePermission('manage:courses'));
      }).not.toThrow();
    });
  });

  // =========================================================================
  // 2. authService.js
  // =========================================================================
  describe('authService.js', () => {
    it('5. [authService.js:65] signIn must invalidate stale cached profile for the newly signed-in user', async () => {
      authService.setCachedProfile('u1', { id: 'u1', role: 'user', custom_permissions: [] });
      mockSignInWithPassword.mockResolvedValue({
        data: { user: { id: 'u1', email: 'u1@x.com' } },
        error: null,
      });
      mockProfileQueries(
        { u1: { id: 'u1', role: 'admin', email: 'u1@x.com' } },
        { u1: ['manage:network'] }
      );

      await authService.signIn('u1@x.com', 'secret');
      const profile = await authService.getUserProfile('u1');

      expect(profile.role).toBe('admin');
      expect(profile.custom_permissions).toContain('manage:network');
    });

    it('6. [authService.js:12] Mutating returned profile.custom_permissions must NOT poison _profileCache', async () => {
      mockProfileQueries(
        { u2: { id: 'u2', role: 'user', email: 'u2@x.com' } },
        { u2: ['view:free_content'] }
      );

      const first = await authService.getUserProfile('u2');
      first.custom_permissions.push('manage:system');

      const second = await authService.getUserProfile('u2');
      expect(second.custom_permissions).not.toContain('manage:system');
    });
  });

  // =========================================================================
  // 3. PeopleManagerModal.jsx
  // =========================================================================
  describe('PeopleManagerModal.jsx', () => {
    it('7. [PeopleManagerModal.jsx:72] Changing kind prop from "team" to "fellow" must reset form state and kind', async () => {
      mockFetchPeople.mockResolvedValue([
        { id: 't1', kind: 'team', cohort: '', name_ar: 'عضو', name_en: 'Team Member', role_ar: '', role_en: '', bio_ar: '', bio_en: '', photo_url: '', sort_order: 0, is_visible: true },
      ]);
      mockCreatePerson.mockResolvedValue({ id: 'f-new' });

      const { rerender } = render(
        <PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />
      );
      await waitFor(() => expect(screen.getByText('Team Member')).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: 'Edit' }));

      // Switch modal to manage fellows without unmounting
      mockFetchPeople.mockResolvedValue([]);
      rerender(<PeopleManagerModal kind="fellow" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);
      await waitFor(() => expect(screen.getByText('No entries added yet.')).toBeInTheDocument());

      fireEvent.click(screen.getByRole('button', { name: /Save Changes|Add/i }));

      // Must NOT submit stale team record while in fellow mode
      expect(mockUpdatePerson).not.toHaveBeenCalled();
    });

    it('8. [PeopleManagerModal.jsx:58] Stale fetchPeople response for previous kind must NOT overwrite current kind list', async () => {
      const teamDef = deferred();
      const fellowDef = deferred();
      mockFetchPeople.mockImplementation(({ kind }) => (kind === 'team' ? teamDef.promise : fellowDef.promise));

      const { rerender } = render(
        <PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />
      );
      rerender(<PeopleManagerModal kind="fellow" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);

      await act(async () => {
        fellowDef.resolve([{ id: 'f1', kind: 'fellow', cohort: '2026', name_en: 'Active Fellow', is_visible: true }]);
        await Promise.resolve();
      });
      await waitFor(() => expect(screen.getByText('Active Fellow')).toBeInTheDocument());

      await act(async () => {
        teamDef.resolve([{ id: 't1', kind: 'team', cohort: '', name_en: 'Stale Team Member', is_visible: true }]);
        await Promise.resolve();
      });

      expect(screen.queryByText('Stale Team Member')).not.toBeInTheDocument();
      expect(screen.getByText('Active Fellow')).toBeInTheDocument();
    });

    it('9. [PeopleManagerModal.jsx:189] Typing in form input during async photo upload must NOT wipe uploaded photo_url', async () => {
      mockFetchPeople.mockResolvedValue([]);
      mockCreatePerson.mockResolvedValue({ id: 'p1' });
      const uploadDef = deferred();
      mockUploadFileToR2.mockReturnValue(uploadDef.promise);

      render(
        <PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />
      );
      await waitFor(() => expect(screen.getByText('No entries added yet.')).toBeInTheDocument());

      // PeopleManagerModal renders via createPortal into document.body
      const fileInput = document.body.querySelector('input[type="file"]');
      const file = new File([new Uint8Array([1, 2, 3])], 'avatar.png', { type: 'image/png' });
      Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => expect(mockUploadFileToR2).toHaveBeenCalled());

      // Simulate user typing into Name (English) input AND upload finishing in the same tick
      const nameInput = screen.getByPlaceholderText('Dr. ...');
      await act(async () => {
        uploadDef.resolve('https://r2.climamedix.org/people/avatar.png');
        fireEvent.input(nameInput, { target: { value: 'Dr. Sara' } });
        await Promise.resolve();
      });

      const urlInput = screen.getByPlaceholderText(/paste an image URL/i);
      await waitFor(() => {
        expect(urlInput.value).toBe('https://r2.climamedix.org/people/avatar.png');
      });
    });
  });

  // =========================================================================
  // 4. functions/api/network-membership.js
  // =========================================================================
  describe('functions/api/network-membership.js', () => {
    it('10. [network-membership.js:87] Resubmission POST must guard .eq("status", existing.status) against concurrent approval', async () => {
      const updateEqCalls = [];
      mockAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: { id: 'app-1', status: 'needs_info' }, error: null }),
            }),
          }),
          update: () => {
            const chain = {
              eq: (col, val) => {
                updateEqCalls.push([col, val]);
                return chain;
              },
              select: () => ({
                single: () => Promise.resolve({ data: { id: 'app-1', status: 'pending', email: 'admin@climamedix.org', full_name: 'Dr. Jane Doe' }, error: null }),
                maybeSingle: () => Promise.resolve({ data: null, error: null }),
              }),
            };
            return chain;
          },
        }),
      });

      await membershipPost({
        request: makeJsonReq('https://climamedix.org/api/network-membership', 'POST', VALID_APPLICATION),
        env: BASE_ENV,
      });

      expect(updateEqCalls).toContainEqual(['status', 'needs_info']);
    });

    it('11. [network-membership.js:90] Duplicate concurrent POST hitting Postgres 23505 must return 409, not 500', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
          insert: () => ({
            select: () => ({
              single: () => Promise.resolve({
                data: null,
                error: { code: '23505', message: 'duplicate key value violates unique constraint' },
              }),
              maybeSingle: () => Promise.resolve({
                data: null,
                error: { code: '23505', message: 'duplicate key value violates unique constraint' },
              }),
            }),
          }),
        }),
      });

      const res = await membershipPost({
        request: makeJsonReq('https://climamedix.org/api/network-membership', 'POST', VALID_APPLICATION),
        env: BASE_ENV,
      });

      expect(res.status).toBe(409);
    });
  });

  // =========================================================================
  // 5. functions/api/network-admin.js
  // =========================================================================
  describe('functions/api/network-admin.js', () => {
    it('12. [network-admin.js:154] PUT CMS must enforce 64 KB MAX_CMS_BYTES in UTF-8 bytes, not UTF-16 chars (Arabic bypass)', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          upsert: () => ({
            select: () => ({
              single: () => Promise.resolve({ data: { section_key: 'home' }, error: null }),
            }),
          }),
        }),
      });

      // 45,000 Arabic chars => ~45 KB UTF-16 .length, but ~90 KB in UTF-8 bytes (> 64 KB)
      const arabicText = 'ع'.repeat(45000);
      const res = await adminPut({
        request: makeJsonReq('https://climamedix.org/api/network-admin', 'PUT', {
          resource: 'cms',
          section_key: 'home',
          content_ar: { title: arabicText },
          content_en: {},
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(413);
    });

    it('13. [network-admin.js:46] GET stats must NOT create literal "null" buckets in byCountry/byCategory', async () => {
      mockAdminClient.mockReturnValue({
        from: (table) => {
          if (table === 'network_memberships') {
            return {
              select: () => Promise.resolve({
                data: [{ status: 'approved', country: null, professional_category: null }],
                error: null,
              }),
            };
          }
          return {
            select: () => ({
              eq: () => Promise.resolve({ count: 0, error: null }),
            }),
          };
        },
      });

      const res = await adminGet({
        request: new Request('https://climamedix.org/api/network-admin?resource=stats', {
          headers: { Authorization: 'Bearer tok' },
        }),
        env: BASE_ENV,
      });
      const json = await res.json();

      expect(json.stats.byCountry).not.toHaveProperty('null');
      expect(json.stats.byCategory).not.toHaveProperty('null');
    });
  });

  // =========================================================================
  // 6. functions/api/fellowships.js
  // =========================================================================
  describe('functions/api/fellowships.js', () => {
    it('14. [fellowships.js:103] GET catch block must NOT leak raw internal database error message in 500 JSON', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({
            order: () => {
              const q = Promise.resolve({
                data: null,
                error: new Error('relation "public.secret_disciplines" does not exist at postgres://internal:5432'),
              });
              q.eq = () => Promise.resolve({ data: [], error: null });
              return q;
            },
          }),
        }),
      });

      const res = await fellowshipsGet({
        request: new Request('https://climamedix.org/api/fellowships'),
        env: BASE_ENV,
      });
      const body = await res.json();

      expect(res.status).toBe(500);
      expect(body.error).toBe('server_error');
    });

    it('15. [fellowships.js:308] PATCH update_cohort must reject negative available_seats with 400', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          update: () => ({
            eq: () => ({
              select: () => ({
                single: () => Promise.resolve({ data: { id: 'c1', available_seats: -5 }, error: null }),
              }),
            }),
          }),
        }),
      });

      const res = await fellowshipsPatch({
        request: makeJsonReq('https://climamedix.org/api/fellowships', 'PATCH', {
          action: 'update_cohort',
          id: 'c1',
          available_seats: -5,
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(400);
    });

    it('16. [fellowships.js:307] PATCH update_cohort must reject wiping cohort_label to empty string', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          update: () => ({
            eq: () => ({
              select: () => ({
                single: () => Promise.resolve({ data: { id: 'c1', cohort_label: '' }, error: null }),
              }),
            }),
          }),
        }),
      });

      const res = await fellowshipsPatch({
        request: makeJsonReq('https://climamedix.org/api/fellowships', 'PATCH', {
          action: 'update_cohort',
          id: 'c1',
          cohort_label: '   ',
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(400);
    });

    it('17. [fellowships.js:334] DELETE non-existent course_requirement must return 404, not 200 { deleted: true }', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          delete: () => ({
            eq: () => ({
              select: () => Promise.resolve({ data: [], error: null }),
              then: (resolve, reject) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
            }),
          }),
        }),
      });

      const res = await fellowshipsDelete({
        request: new Request('https://climamedix.org/api/fellowships?type=course_requirement&id=nonexistent-id', {
          method: 'DELETE',
          headers: { Authorization: 'Bearer tok' },
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(404);
    });

    it('18. [fellowships.js:298] PATCH update_fellowship for non-existent ID must return 404, not 500', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          update: () => ({
            eq: () => ({
              select: () => ({
                single: () => Promise.resolve({
                  data: null,
                  error: { code: 'PGRST116', message: 'The result contains 0 rows' },
                }),
              }),
            }),
          }),
        }),
      });

      const res = await fellowshipsPatch({
        request: makeJsonReq('https://climamedix.org/api/fellowships', 'PATCH', {
          action: 'update_fellowship',
          id: 'missing-id',
          is_published: true,
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(404);
    });

    it('19. [fellowships.js:167] POST create_fellowship with punctuation-only slug "---" must return 400, not insert empty slug', async () => {
      let inserted = null;
      mockAdminClient.mockReturnValue({
        from: () => ({
          insert: (row) => {
            inserted = row;
            return {
              select: () => ({
                single: () => Promise.resolve({ data: { id: 'f1', ...row }, error: null }),
              }),
            };
          },
        }),
      });

      const res = await fellowshipsPost({
        request: makeJsonReq('https://climamedix.org/api/fellowships', 'POST', {
          action: 'create_fellowship',
          name_en: 'Climate Fellowship',
          slug: '---',
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(400);
      expect(inserted?.slug).not.toBe('');
    });
  });

  // =========================================================================
  // 7. functions/api/people.js
  // =========================================================================
  describe('functions/api/people.js', () => {
    it('20. [people.js:169] PATCH non-existent person ID must return 404, not 500 server_error', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          update: () => ({
            eq: () => ({
              select: () => ({
                single: () => Promise.resolve({
                  data: null,
                  error: { code: 'PGRST116', message: 'The result contains 0 rows' },
                }),
              }),
            }),
          }),
        }),
      });

      const res = await peoplePatch({
        request: makeJsonReq('https://climamedix.org/api/people', 'PATCH', {
          id: 'missing-person',
          is_visible: false,
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(404);
    });

    it('21. [people.js:100] POST with non-string name_en object must return 400, not save "[object Object]"', async () => {
      let inserted = null;
      mockAdminClient.mockReturnValue({
        from: () => ({
          insert: (row) => {
            inserted = row;
            return {
              select: () => ({
                single: () => Promise.resolve({ data: { id: 'p1', ...row }, error: null }),
              }),
            };
          },
        }),
      });

      const res = await peoplePost({
        request: makeJsonReq('https://climamedix.org/api/people', 'POST', {
          kind: 'team',
          name_en: { injected: true },
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(400);
      expect(inserted?.name_en).not.toBe('[object Object]');
    });

    it('22. [people.js:146] PATCH clearing only name_ar on a record that still has name_en must NOT falsely return 400 name_required', async () => {
      mockAdminClient.mockReturnValue({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: { id: 'p1', name_ar: 'اسم', name_en: 'Valid Name' }, error: null }),
            }),
          }),
          update: (upd) => ({
            eq: () => ({
              select: () => ({
                single: () => Promise.resolve({ data: { id: 'p1', name_en: 'Valid Name', ...upd }, error: null }),
              }),
            }),
          }),
        }),
      });

      const res = await peoplePatch({
        request: makeJsonReq('https://climamedix.org/api/people', 'PATCH', {
          id: 'p1',
          name_ar: '',
        }),
        env: BASE_ENV,
      });

      expect(res.status).toBe(200);
    });
  });
});
