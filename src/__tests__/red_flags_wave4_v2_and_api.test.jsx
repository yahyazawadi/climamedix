import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';
import '@testing-library/jest-dom';

// --- Shared mocks ---
const mockHasPermission = vi.fn(() => false);
const mockUseAuth = vi.fn(() => ({
  user: null,
  userProfile: null,
  loading: false,
  hasPermission: mockHasPermission,
}));

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: (...args) => mockUseAuth(...args),
}));

const mockGetSession = vi.fn(() => Promise.resolve({ data: { session: null } }));
const mockSupabaseFrom = vi.fn();

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: (...args) => mockGetSession(...args),
    },
    from: (...args) => mockSupabaseFrom(...args),
  },
}));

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

vi.mock('../features/people/PeopleSection', () => ({
  PeopleSection: () => null,
}));

const mockUploadFileToR2 = vi.fn();
vi.mock('../utils/s3Client', () => ({
  uploadFileToR2: (...args) => mockUploadFileToR2(...args),
}));

const mockFetchUpcomingEvents = vi.fn(() => Promise.resolve([]));
const mockFetchPublicStats = vi.fn(() => Promise.resolve({ members: 0, countries: 0, specialties: 0 }));

vi.mock('../features/network/services/networkApi', () => ({
  fetchUpcomingEvents: (...args) => mockFetchUpcomingEvents(...args),
  fetchPublicStats: (...args) => mockFetchPublicStats(...args),
}));

const mockUseNetworkMembership = vi.fn(() => ({
  state: 'anonymous',
  status: 'not_member',
  membership: null,
  reload: vi.fn(),
  setMembership: vi.fn(),
}));

vi.mock('../features/network/hooks/useNetworkData', () => ({
  useNetworkMembership: (...args) => mockUseNetworkMembership(...args),
  useNetworkCms: () => () => ({
    heroEyebrow: 'Eyebrow',
    heroTitle: 'Title',
    heroSubtitle: 'Sub',
    whoTitle: 'Who',
    whoBody: 'Body',
    focusTitle: 'Focus',
    focusSubtitle: 'Sub',
    ctaTitle: 'CTA',
    ctaBody: 'Body',
    updatesTitle: 'Updates',
    updatesBody: 'Body',
    title: 'Focus Title',
    summary: 'Focus Summary',
  }),
}));

vi.mock('../features/network/components/WorldDotMap', () => ({
  WorldDotMap: () => null,
}));
vi.mock('../features/main/components/ArabWorldMapSVG', () => ({
  ArabWorldMapSVG: () => null,
}));
vi.mock('../features/main/components/DynamicHomeSlider', () => ({
  DynamicHomeSlider: () => null,
}));
vi.mock('../features/news-blog/components/HomeNewsWidget', () => ({
  HomeNewsWidget: () => null,
}));
vi.mock('../features/events/components/CalendarSidebarWidget', () => ({
  CalendarSidebarWidget: () => null,
}));

// Mock @supabase/supabase-js for Pages Functions tests
const mockGetUser = vi.fn();
const mockFnFrom = vi.fn();
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: (...args) => mockGetUser(...args) },
    from: (...args) => mockFnFrom(...args),
  })),
}));

import { PeopleManagerModal } from '../features/people/PeopleManagerModal';
import { FellowsPage } from '../features/people/FellowsPage';
import { FellowshipProgramsSection } from '../features/fellowships/FellowshipProgramsSection';
import { fetchFellowships, removeCohortCourse } from '../features/fellowships/fellowshipsService';
import { HomePage } from '../features/main/components/HomePage';
import { NetworkMembership } from '../features/network/components/NetworkMembership';
import { NetworkHome } from '../features/network/components/NetworkHome';
import { NetworkCommunity } from '../features/network/components/NetworkCommunity';
import {
  onRequestGet as fellowshipsGet,
  onRequestPost as fellowshipsPost,
  onRequestPatch as fellowshipsPatch,
} from '../../functions/api/fellowships.js';
import {
  onRequestGet as peopleGet,
  onRequestPost as peoplePost,
  onRequestPatch as peoplePatch,
  onRequestDelete as peopleDelete,
} from '../../functions/api/people.js';
import { onRequestPost as contactPost } from '../../functions/api/network-contact.js';

const BASE_ENV = {
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
};

function makeAdminSb({ insertedCapture, updatedCapture, deleteResult = { error: null } } = {}) {
  return (table) => {
    if (table === 'profiles') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: { role: 'admin' }, error: null }),
          }),
        }),
      };
    }
    const chain = {
      select: () => chain,
      eq: () => chain,
      gte: () => Promise.resolve({ count: 0, error: null }),
      order: () => chain,
      insert: (payload) => {
        if (insertedCapture) insertedCapture.push({ table, payload });
        return {
          select: () => ({
            single: () => Promise.resolve({ data: { id: 'new-1', ...payload }, error: null }),
          }),
          then: (resolve) => resolve({ error: null }),
        };
      },
      update: (payload) => {
        if (updatedCapture) updatedCapture.push({ table, payload });
        return {
          eq: () => ({
            select: () => ({
              single: () => Promise.resolve({ data: { id: 'upd-1', ...payload }, error: null }),
            }),
          }),
        };
      },
      delete: () => ({
        eq: () => ({
          select: () => Promise.resolve(deleteResult),
          then: (resolve, reject) => Promise.resolve(deleteResult).then(resolve, reject),
        }),
      }),
      then: (resolve) => resolve({ data: [], error: null }),
    };
    return chain;
  };
}

function makeSupabaseTableMock(rowsByTable = {}) {
  return (table) => {
    const data = rowsByTable[table] ?? [];
    const chain = {
      select: () => chain,
      order: () => chain,
      gte: () => chain,
      limit: () => Promise.resolve({ data, error: null }),
    };
    return chain;
  };
}

describe('Wave 4 Red Flags — V2 UI, Services & Pages Functions API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.confirm = vi.fn(() => false);
    window.history.replaceState({}, '', '/');
    globalThis.fetch = vi.fn();
    mockHasPermission.mockReturnValue(false);
    mockUseAuth.mockReturnValue({
      user: null,
      userProfile: null,
      loading: false,
      hasPermission: mockHasPermission,
    });
    mockFetchPeople.mockResolvedValue([]);
    mockCreatePerson.mockResolvedValue({});
    mockUpdatePerson.mockResolvedValue({});
    mockDeletePerson.mockResolvedValue({});
    mockGetUser.mockResolvedValue({ data: { user: { id: 'admin-1' } }, error: null });
    mockFnFrom.mockImplementation(makeAdminSb());
    mockSupabaseFrom.mockImplementation(makeSupabaseTableMock());
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ── 1. PeopleManagerModal.jsx ──────────────────────────────────────────────
  it('1. [PeopleManagerModal.jsx:78] Submitting edited person with null name_ar/name_en crashes with TypeError', async () => {
    mockFetchPeople.mockResolvedValue([
      { id: 'p-1', kind: 'team', name_ar: null, name_en: null, role_ar: '', role_en: '', is_visible: true },
    ]);
    const { container } = render(
      <PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />
    );
    await waitFor(() => expect(screen.getByText('Edit')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Edit'));
    fireEvent.submit(container.querySelector('form'));
    await waitFor(() => {
      expect(screen.getByText(/Name \(Arabic or English\) is required/i)).toBeInTheDocument();
    });
  });

  it('2. [PeopleManagerModal.jsx:62,305] Null response from fetchPeople crashes rendering (items.length)', async () => {
    mockFetchPeople.mockResolvedValue(null);
    const { container } = render(
      <PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />
    );
    await waitFor(() => {
      expect(container.textContent).toMatch(/No entries added yet|Error/i);
    });
  });

  it('3. [PeopleManagerModal.jsx:109] Clicking Delete immediately calls deletePerson without confirmation', async () => {
    window.confirm = vi.fn(() => false);
    mockFetchPeople.mockResolvedValue([
      { id: 'p-del', kind: 'team', name_ar: '', name_en: 'Dr. Alice', is_visible: true },
    ]);
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Delete')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Delete'));
    await waitFor(() => {
      expect(mockDeletePerson).not.toHaveBeenCalled();
    });
  });

  it('4. [PeopleManagerModal.jsx:105] handleToggleVisible crashes when updatePerson rejects with null', async () => {
    mockFetchPeople.mockResolvedValue([
      { id: 'p-vis', kind: 'team', name_ar: '', name_en: 'Dr. Bob', is_visible: true },
    ]);
    mockUpdatePerson.mockRejectedValue(null);
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);
    await waitFor(() => expect(screen.getByText('Hide')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Hide'));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeInTheDocument();
      // Should surface a fallback error banner instead of throwing unhandled rejection
      expect(screen.getByText(/error|failed/i)).toBeInTheDocument();
    });
  });

  // ── 2. FellowsPage.jsx ─────────────────────────────────────────────────────
  it('5. [FellowsPage.jsx:16] Swallows fetchPeople error with empty .catch(() => {}) and shows no error state', async () => {
    mockFetchPeople.mockRejectedValue(new Error('Network down'));
    render(<FellowsPage lang="en" />);
    await waitFor(() => {
      expect(screen.getByText(/error|failed|unable to load/i)).toBeInTheDocument();
    });
  });

  // ── 3. FellowshipProgramsSection.jsx ───────────────────────────────────────
  it('6. [FellowshipProgramsSection.jsx:39] Admin sees fake empty state instead of error when fetchFellowships fails', async () => {
    mockHasPermission.mockImplementation((p) => p === 'manage:fellowships');
    globalThis.fetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ error: 'db_down' }),
    });
    render(<FellowshipProgramsSection lang="en" />);
    await waitFor(() => {
      expect(screen.getByText(/error|failed|db_down/i)).toBeInTheDocument();
    });
  });

  it('7. [FellowshipProgramsSection.jsx:75] Cohort creation submits negative available_seats without validation', async () => {
    mockHasPermission.mockImplementation((p) => p === 'manage:fellowships');
    globalThis.fetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ fellowships: [{ id: 'f-1', name_en: 'PH', name_ar: 'PH', cohorts: [] }], disciplines: [] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: () => Promise.resolve({ cohort: { id: 'c-1' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ fellowships: [], disciplines: [] }),
      });

    const { container } = render(<FellowshipProgramsSection lang="en" />);
    await waitFor(() => expect(screen.getByText('Manage Fellowships')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Manage Fellowships'));

    const select = container.querySelector('select[required]');
    fireEvent.change(select, { target: { value: 'f-1' } });
    const seatsInput = screen.getByPlaceholderText('Seats');
    fireEvent.input(seatsInput, { target: { value: '-5' } });
    fireEvent.submit(seatsInput.closest('form'));
    await new Promise((r) => setTimeout(r, 20));

    const postCall = globalThis.fetch.mock.calls.find((c) => c[1]?.method === 'POST');
    expect(postCall).toBeUndefined();
  });

  it('8. [FellowshipProgramsSection.jsx:153] Create Fellowship form marks Name (AR) as required even in English mode', async () => {
    mockHasPermission.mockImplementation((p) => p === 'manage:fellowships');
    globalThis.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ fellowships: [], disciplines: [] }),
    });
    render(<FellowshipProgramsSection lang="en" />);
    await waitFor(() => expect(screen.getByText('Manage Fellowships')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Manage Fellowships'));
    const arInput = screen.getByPlaceholderText('Name (AR)');
    expect(arInput).not.toBeRequired();
  });

  // ── 4. fellowshipsService.js ───────────────────────────────────────────────
  it('9. [fellowshipsService.js:37] removeCohortCourse(undefined) fires DELETE with id=undefined', async () => {
    globalThis.fetch.mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve({ deleted: true }) });
    await expect(removeCohortCourse(undefined)).rejects.toThrow(/id/i);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('10. [fellowshipsService.js:22] fetchFellowships throws raw SyntaxError on non-JSON 200 OK HTML fallback', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected token < in JSON')),
    });
    await expect(fetchFellowships()).rejects.not.toBeInstanceOf(SyntaxError);
  });

  // ── 5. HomePage.jsx ────────────────────────────────────────────────────────
  it('11. [HomePage.jsx:300] Displays fabricated "+1308 Trainees" when course has no duration', async () => {
    mockSupabaseFrom.mockImplementation(
      makeSupabaseTableMock({
        courses: [{ id: 'c1', title_en: 'Climate 101', title_ar: 'مناخ 101', duration: null }],
        publications: [],
        events: [],
      })
    );
    const { container } = render(
      <HomePage lang="en" setCurrentView={vi.fn()} setOpenedModal={vi.fn()} onNavigate={vi.fn()} />
    );
    await waitFor(() => expect(screen.getByText('Climate 101')).toBeInTheDocument());
    expect(container.textContent).not.toContain('1308');
  });

  it('12. [HomePage.jsx:365] Renders literal "Invalid Date" when event_date is malformed', async () => {
    mockSupabaseFrom.mockImplementation(
      makeSupabaseTableMock({
        courses: [],
        publications: [],
        events: [{ id: 'e1', title_en: 'Summit', event_date: 'not-a-date' }],
      })
    );
    const { container } = render(
      <HomePage lang="en" setCurrentView={vi.fn()} setOpenedModal={vi.fn()} onNavigate={vi.fn()} />
    );
    await waitFor(() => expect(screen.getByText('Summit')).toBeInTheDocument());
    expect(container.textContent).not.toContain('Invalid Date');
  });

  it('13. [HomePage.jsx:220] Publication id is not encodeURIComponent-encoded in pushState URL', async () => {
    mockSupabaseFrom.mockImplementation(
      makeSupabaseTableMock({
        courses: [],
        publications: [{ id: 'a&admin=1', title_en: 'Paper A', authors: 'Dr. X', year: 2026 }],
        events: [],
      })
    );
    render(
      <HomePage lang="en" setCurrentView={vi.fn()} setOpenedModal={vi.fn()} onNavigate={vi.fn()} />
    );
    await waitFor(() => expect(screen.getByText('Paper A')).toBeInTheDocument());
    fireEvent.click(screen.getByText('More'));
    expect(window.location.search).toBe('?id=a%26admin%3D1');
  });

  // ── 6. NetworkMembership.jsx ───────────────────────────────────────────────
  it('14. [NetworkMembership.jsx:14] formatDate crashes on non-string invalid submitted_at', () => {
    mockUseNetworkMembership.mockReturnValue({
      state: 'ready',
      status: 'pending',
      membership: { submitted_at: {} },
      reload: vi.fn(),
      setMembership: vi.fn(),
    });
    expect(() => render(<NetworkMembership lang="en" go={vi.fn()} />)).not.toThrow();
  });

  // ── 7. NetworkHome.jsx ─────────────────────────────────────────────────────
  it('15. [NetworkHome.jsx:24,213] Crashes when fetchUpcomingEvents resolves to undefined', async () => {
    mockFetchUpcomingEvents.mockResolvedValue(undefined);
    const { container } = render(<NetworkHome lang="en" go={vi.fn()} />);
    await waitFor(() => {
      expect(mockFetchUpcomingEvents).toHaveBeenCalled();
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector('.cmn-empty')).toBeInTheDocument();
  });

  // ── 8. NetworkCommunity.jsx ────────────────────────────────────────────────
  it('16. [NetworkCommunity.jsx:15,29] Stuck in infinite loading skeleton when fetchPublicStats resolves to undefined', async () => {
    mockFetchPublicStats.mockResolvedValue(undefined);
    const { container } = render(<NetworkCommunity lang="en" go={vi.fn()} />);
    await waitFor(() => {
      expect(mockFetchPublicStats).toHaveBeenCalled();
    });
    expect(container.querySelector('.cmn-skeleton')).not.toBeInTheDocument();
  });

  // ── 9. functions/api/fellowships.js ────────────────────────────────────────
  it('17. [fellowships.js:55] GET ?includeDrafts=true returns 403 instead of 401 when unauthenticated', async () => {
    const req = new Request('https://climamedix.org/api/fellowships?includeDrafts=true');
    const res = await fellowshipsGet({ request: req, env: BASE_ENV });
    expect(res.status).toBe(401);
  });

  it('18. [fellowships.js:176] POST create_fellowship rejects javascript: cover_url', async () => {
    const inserted = [];
    mockFnFrom.mockImplementation(makeAdminSb({ insertedCapture: inserted }));
    const req = new Request('https://climamedix.org/api/fellowships', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_fellowship',
        name_en: 'Test',
        cover_url: 'javascript:alert(1)',
      }),
    });
    const res = await fellowshipsPost({ request: req, env: BASE_ENV });
    expect(res.status).toBe(400);
    expect(inserted).toHaveLength(0);
  });

  it('19. [fellowships.js:206] POST create_cohort rejects negative available_seats', async () => {
    const inserted = [];
    mockFnFrom.mockImplementation(makeAdminSb({ insertedCapture: inserted }));
    const req = new Request('https://climamedix.org/api/fellowships', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_cohort',
        fellowship_id: 'f-1',
        cohort_label: '2027',
        available_seats: -10,
      }),
    });
    const res = await fellowshipsPost({ request: req, env: BASE_ENV });
    expect(res.status).toBe(400);
    expect(inserted).toHaveLength(0);
  });

  it('20. [fellowships.js:264] PATCH update_fellowship rejects wiping both name_ar and name_en to empty', async () => {
    const req = new Request('https://climamedix.org/api/fellowships', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer valid', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'update_fellowship',
        id: 'f-1',
        name_ar: '   ',
        name_en: '',
      }),
    });
    const res = await fellowshipsPatch({ request: req, env: BASE_ENV });
    expect(res.status).toBe(400);
  });

  // ── 10. functions/api/people.js ────────────────────────────────────────────
  it('21. [people.js:55] GET ?includeHidden=true returns 403 instead of 401 when unauthenticated', async () => {
    const req = new Request('https://climamedix.org/api/people?includeHidden=true');
    const res = await peopleGet({ request: req, env: BASE_ENV });
    expect(res.status).toBe(401);
  });

  it('22. [people.js:20] POST rejects protocol-relative photo_url //evil.com/x.png', async () => {
    const inserted = [];
    mockFnFrom.mockImplementation(makeAdminSb({ insertedCapture: inserted }));
    const req = new Request('https://climamedix.org/api/people', {
      method: 'POST',
      headers: { Authorization: 'Bearer valid', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'team',
        name_en: 'Dr. X',
        photo_url: '//evil.com/x.png',
      }),
    });
    const res = await peoplePost({ request: req, env: BASE_ENV });
    expect(res.status).toBe(400);
    expect(inserted).toHaveLength(0);
  });

  it('23. [people.js:142] PATCH rejects wiping both name_ar and name_en to empty strings', async () => {
    const req = new Request('https://climamedix.org/api/people', {
      method: 'PATCH',
      headers: { Authorization: 'Bearer valid', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'p-1',
        name_ar: '',
        name_en: '   ',
      }),
    });
    const res = await peoplePatch({ request: req, env: BASE_ENV });
    expect(res.status).toBe(400);
  });

  it('24. [people.js:187] DELETE returns 200 { deleted: true } even when zero rows matched', async () => {
    mockFnFrom.mockImplementation(makeAdminSb({ deleteResult: { data: [], error: null } }));
    const req = new Request('https://climamedix.org/api/people?id=missing-id', {
      method: 'DELETE',
      headers: { Authorization: 'Bearer valid' },
    });
    const res = await peopleDelete({ request: req, env: BASE_ENV });
    expect(res.status).toBe(404);
  });

  // ── 11. functions/api/network-contact.js ───────────────────────────────────
  it('25. [network-contact.js:18] POST with JSON array [] returns 422 validation instead of 400 invalid_body', async () => {
    const req = new Request('https://climamedix.org/api/network-contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([]),
    });
    const res = await contactPost({ request: req, env: BASE_ENV });
    expect(res.status).toBe(400);
  });
});
