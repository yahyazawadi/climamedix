import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';

// ─── Shared Mocks ────────────────────────────────────────────────────────────

const mockGetSession = vi.fn();

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: (...args) => mockGetSession(...args),
    },
  },
}));

let mockAuthState = {
  user: { id: 'u-1', email: 'applicant@climamedix.org' },
  hasPermission: vi.fn(() => true),
};

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}));

const mockFetchPeople = vi.fn();
vi.mock('../features/people/peopleService', () => ({
  fetchPeople: (...args) => mockFetchPeople(...args),
}));

vi.mock('../features/people/PeopleSection', () => ({
  PeopleSection: ({ kind, cohortFilter }) => (
    <div data-testid="people-section" data-kind={kind} data-cohort={cohortFilter} />
  ),
}));

// Keep FellowshipProgramsSection lightweight for dashboard/FellowsPage tests
vi.mock('../features/fellowships/FellowshipProgramsSection', () => ({
  FellowshipProgramsSection: ({ lang }) => (
    <div data-testid="programs-section" data-lang={lang} />
  ),
}));

// Import real service & components (service uses mocked global.fetch & supabase)
const service = await import('../features/fellowships/fellowshipsService.js');
const { ApplicationFormModal } = await import('../features/fellowships/ApplicationFormModal.jsx');
const { ApplicationFormBuilder } = await import('../features/fellowships/ApplicationFormBuilder.jsx');
const { ApplicantReviewPanel } = await import('../features/fellowships/ApplicantReviewPanel.jsx');
const { FellowshipAdminDashboard } = await import('../features/fellowships/FellowshipAdminDashboard.jsx');
const { FellowshipsPage } = await import('../features/fellowships/FellowshipsPage.jsx');
const { FellowsPage } = await import('../features/people/FellowsPage.jsx');

function mockJsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: vi.fn().mockResolvedValue(body),
    text: vi.fn().mockResolvedValue(typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

function mockInvalidJsonResponse({ ok = true, status = 200, text = '<html>error</html>' } = {}) {
  return {
    ok,
    status,
    json: vi.fn().mockRejectedValue(new SyntaxError('Unexpected token <')),
    text: vi.fn().mockResolvedValue(text),
  };
}

const SAMPLE_COHORT_A = {
  id: 'cohort-a',
  cohort_label: '2027-A',
  status: 'open',
  available_seats: 20,
  application_deadline: '2027-03-15T00:00:00Z',
  application_schema: [
    { key: 'motivation', label_ar: 'الدافع', label_en: 'Motivation', type: 'textarea', required: true },
    { key: 'track', label_ar: 'المسار', label_en: 'Track', type: 'select', required: true, options: ['Research', 'Education'] },
  ],
};

const SAMPLE_COHORT_B = {
  id: 'cohort-b',
  cohort_label: '2027-B',
  status: 'open',
  available_seats: 15,
  application_deadline: '2027-06-01T00:00:00Z',
  application_schema: [],
};

const SAMPLE_FELLOWSHIP = {
  id: 'f-1',
  name_ar: 'زمالة الصحة المناخية',
  name_en: 'Climate Health Fellowship',
  description_ar: 'وصف البرنامج',
  description_en: 'Programme description',
  is_published: true,
  cohorts: [SAMPLE_COHORT_A],
};

const SAMPLE_DISCIPLINES = [
  { id: 'd-1', name_ar: 'الطب', name_en: 'Medicine' },
  { id: 'd-2', name_ar: 'الصحة العامة', name_en: 'Public Health' },
];

describe('Step 7 Adversarial Audit — fellowshipsService.js', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok-123' } } });
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('fetchMyApplications attaches Bearer token and returns applications list', async () => {
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ applications: [{ id: 'a1' }] }));
    const res = await service.fetchMyApplications();
    expect(res).toEqual([{ id: 'a1' }]);
    expect(global.fetch).toHaveBeenCalledWith('/api/fellowship-applications', {
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-123',
      },
    });
  });

  it('fetchMyApplications works without session token and surfaces server error message', async () => {
    mockGetSession.mockResolvedValueOnce({ data: { session: null } });
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ error: 'unauthorized_user' }, { ok: false, status: 401 }));
    await expect(service.fetchMyApplications()).rejects.toThrow('unauthorized_user');
    expect(global.fetch).toHaveBeenCalledWith('/api/fellowship-applications', {
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('fetchMyApplications throws fallback status error on non-JSON error response', async () => {
    global.fetch.mockResolvedValueOnce(mockInvalidJsonResponse({ ok: false, status: 502 }));
    await expect(service.fetchMyApplications()).rejects.toThrow('Failed to load applications (502)');
  });

  it('[BUG DOC] fetchMyApplications silently returns [] on malformed 200 JSON instead of throwing', async () => {
    global.fetch.mockResolvedValueOnce(mockInvalidJsonResponse({ ok: true, status: 200 }));
    const res = await service.fetchMyApplications();
    expect(res).toEqual([]);
  });

  it('fetchCohortApplications validates cohortId and omits status param for empty/"all"', async () => {
    await expect(service.fetchCohortApplications('')).rejects.toThrow('cohort_id_required');
    await expect(service.fetchCohortApplications(null)).rejects.toThrow('cohort_id_required');

    global.fetch.mockResolvedValueOnce(mockJsonResponse({ applications: [] }));
    await service.fetchCohortApplications('cohort-1', 'all');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/fellowship-applications?cohort_id=cohort-1',
      expect.any(Object)
    );

    global.fetch.mockResolvedValueOnce(mockJsonResponse({ applications: [{ id: 'a2' }] }));
    const list = await service.fetchCohortApplications('cohort-1', 'accepted');
    expect(list).toEqual([{ id: 'a2' }]);
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/fellowship-applications?cohort_id=cohort-1&status=accepted',
      expect.any(Object)
    );
  });

  it('fetchCohortApplications throws fallback error on non-JSON 500', async () => {
    global.fetch.mockResolvedValueOnce(mockInvalidJsonResponse({ ok: false, status: 500 }));
    await expect(service.fetchCohortApplications('c-1')).rejects.toThrow('Failed to load cohort applications (500)');
  });

  it('submitFellowshipApplication POSTs JSON and returns application or throws server error', async () => {
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ application: { id: 'app-9', status: 'draft' } }));
    const saved = await service.submitFellowshipApplication({ cohort_id: 'c-1', status: 'draft', responses: {} });
    expect(saved).toEqual({ id: 'app-9', status: 'draft' });
    expect(global.fetch).toHaveBeenCalledWith('/api/fellowship-applications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok-123' },
      body: JSON.stringify({ cohort_id: 'c-1', status: 'draft', responses: {} }),
    });

    global.fetch.mockResolvedValueOnce(mockJsonResponse({ error: 'cohort_closed' }, { ok: false, status: 409 }));
    await expect(service.submitFellowshipApplication({ cohort_id: 'c-1' })).rejects.toThrow('cohort_closed');
  });

  it('updateFellowshipApplication PATCHes JSON and throws fallback on non-JSON failure', async () => {
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ count: 2 }));
    const res = await service.updateFellowshipApplication({ action: 'bulk_status', ids: ['1', '2'], status: 'accepted' });
    expect(res).toEqual({ count: 2 });

    global.fetch.mockResolvedValueOnce(mockInvalidJsonResponse({ ok: false, status: 503 }));
    await expect(service.updateFellowshipApplication({ action: 'review' })).rejects.toThrow('Update failed (503)');
  });

  it('downloadCohortApplicationsCsv enforces cohortId, handles status filter, returns text, and surfaces errors', async () => {
    await expect(service.downloadCohortApplicationsCsv('')).rejects.toThrow('cohort_id_required');

    global.fetch.mockResolvedValueOnce(mockJsonResponse('"id","status"\r\n"1","accepted"'));
    const csv = await service.downloadCohortApplicationsCsv('c-1', 'accepted');
    expect(csv).toBe('"id","status"\r\n"1","accepted"');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/fellowship-applications?cohort_id=c-1&format=csv&status=accepted',
      expect.any(Object)
    );

    global.fetch.mockResolvedValueOnce(mockJsonResponse({ error: 'forbidden' }, { ok: false, status: 403 }));
    await expect(service.downloadCohortApplicationsCsv('c-1', 'all')).rejects.toThrow('forbidden');
    expect(global.fetch).toHaveBeenLastCalledWith(
      '/api/fellowship-applications?cohort_id=c-1&format=csv',
      expect.any(Object)
    );
  });
});

describe('Step 7 Adversarial Audit — ApplicationFormModal.jsx', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok-modal' } } });
    global.fetch = vi.fn().mockResolvedValue(mockJsonResponse({ application: { id: 'app-1', status: 'submitted' } }));
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns null when cohort is null', () => {
    const { container } = render(<ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('uses DEFAULT_FIELDS when application_schema is empty and blocks whitespace-only required submit', async () => {
    render(<ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={SAMPLE_COHORT_B} lang="en" />);
    expect(screen.getByLabelText(/Why would you like to join this fellowship/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Relevant experience/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/CV \/ Portfolio URL/i)).toBeInTheDocument();

    fireEvent.input(screen.getByLabelText(/Why would you like to join this fellowship/i), {
      target: { value: '    ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Required field: Why would you like to join this fellowship?'
    );
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('allows Save Draft even when required fields are completely empty', async () => {
    const onSaved = vi.fn();
    render(<ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={SAMPLE_COHORT_A} lang="en" onSaved={onSaved} />);

    fireEvent.click(screen.getByRole('button', { name: 'Save Draft' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body.status).toBe('draft');
    expect(body.cohort_id).toBe('cohort-a');
  });

  it('renders select options and enforces required select on submit', async () => {
    render(
      <ApplicationFormModal
        fellowship={SAMPLE_FELLOWSHIP}
        cohort={SAMPLE_COHORT_A}
        disciplines={SAMPLE_DISCIPLINES}
        lang="en"
      />
    );

    fireEvent.input(screen.getByLabelText(/Motivation/i), { target: { value: 'Impact' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Required field: Track');

    fireEvent.change(screen.getByLabelText(/Healthcare Discipline/i), { target: { value: 'd-2' } });
    fireEvent.change(screen.getByLabelText(/Track/i), { target: { value: 'Research' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    const body = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(body).toEqual({
      cohort_id: 'cohort-a',
      discipline_id: 'd-2',
      responses: { motivation: 'Impact', track: 'Research' },
      status: 'submitted',
    });
  });

  it('[BUG DOC] select field with non-array options silently falls back to text input', () => {
    const brokenCohort = {
      ...SAMPLE_COHORT_A,
      application_schema: [{ key: 'broken', label_en: 'Broken Select', type: 'select', required: false }],
    };
    render(<ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={brokenCohort} lang="en" />);
    const el = screen.getByLabelText('Broken Select');
    expect(el.tagName).toBe('INPUT');
    expect(el.type).toBe('text');
  });

  it('displays server error message in alert and re-enables buttons', async () => {
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ error: 'deadline_passed' }, { ok: false, status: 400 }));
    render(<ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={SAMPLE_COHORT_B} lang="en" />);

    fireEvent.input(screen.getByLabelText(/Why would you like to join/i), { target: { value: 'Ready' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('deadline_passed');
    expect(screen.getByRole('button', { name: 'Submit Application' })).not.toBeDisabled();
  });

  it('disables submit buttons while saving, and [BUG DOC] close X button stays enabled mid-flight', async () => {
    let resolveFetch;
    global.fetch.mockImplementationOnce(
      () => new Promise((resolve) => { resolveFetch = resolve; })
    );
    const onClose = vi.fn();
    render(<ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={SAMPLE_COHORT_B} lang="en" onClose={onClose} />);

    fireEvent.input(screen.getByLabelText(/Why would you like to join/i), { target: { value: 'Ready' } });
    const submitBtn = screen.getByRole('button', { name: 'Submit Application' });
    fireEvent.click(submitBtn);

    await waitFor(() => expect(submitBtn).toBeDisabled());
    expect(screen.getByRole('button', { name: 'Save Draft' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    // BUG: top-right Close (X) button is NOT disabled while saving
    const closeBtn = screen.getByRole('button', { name: 'Close' });
    expect(closeBtn).not.toBeDisabled();

    resolveFetch(mockJsonResponse({ application: { id: 'app-1' } }));
    await waitFor(() => expect(submitBtn).not.toBeDisabled());
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('resets responses, discipline, and error when cohort changes', async () => {
    const { rerender } = render(
      <ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={SAMPLE_COHORT_A} lang="en" />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();

    rerender(<ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={SAMPLE_COHORT_B} lang="en" />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Why would you like to join/i).value).toBe('');
  });

  it('supports AR RTL mode and localized required error', async () => {
    render(<ApplicationFormModal fellowship={SAMPLE_FELLOWSHIP} cohort={SAMPLE_COHORT_A} lang="ar" />);
    expect(screen.getByRole('dialog')).toHaveAttribute('dir', 'rtl');
    fireEvent.click(screen.getByRole('button', { name: 'إرسال الطلب' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('الحقل مطلوب: الدافع');
  });
});

describe('Step 7 Adversarial Audit — ApplicationFormBuilder.jsx', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok-builder' } } });
    global.fetch = vi.fn().mockResolvedValue(mockJsonResponse({ cohort: SAMPLE_COHORT_A }));
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns null when cohort is null', () => {
    const { container } = render(<ApplicationFormBuilder cohort={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('deduplicates duplicate keys and parses comma-separated select options cleanly', async () => {
    const dupCohort = {
      ...SAMPLE_COHORT_A,
      application_schema: [
        { key: 'Same Key!', label_ar: 'أ', label_en: 'First', type: 'text', required: true },
        { key: 'same_key', label_ar: 'ب', label_en: 'Second', type: 'select', required: false, options: ['One', 'Two'] },
        { key: '   ', label_ar: '', label_en: 'Same Key', type: 'text', required: false },
      ],
    };
    const onSaved = vi.fn();
    render(<ApplicationFormBuilder cohort={dupCohort} lang="en" onSaved={onSaved} />);

    fireEvent.input(screen.getByLabelText('Options 2'), { target: { value: ' Alpha , , Beta ,   , Gamma, ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Form' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    const payload = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(payload.application_schema).toEqual([
      { key: 'same_key', label_ar: 'أ', label_en: 'First', type: 'text', required: true },
      { key: 'same_key_2', label_ar: 'ب', label_en: 'Second', type: 'select', required: false, options: ['Alpha', 'Beta', 'Gamma'] },
      // BUG: whitespace-only f.key ('   ') is truthy, so it skips label_en fallback and becomes 'field_3'
      { key: 'field_3', label_ar: '', label_en: 'Same Key', type: 'text', required: false },
    ]);
  });

  it('supports add, reorder, and remove — and [BUG DOC] add after remove generates duplicate key pre-save', async () => {
    render(<ApplicationFormBuilder cohort={SAMPLE_COHORT_B} lang="en" />);
    fireEvent.click(screen.getByRole('button', { name: '+ Add Field' }));
    fireEvent.click(screen.getByRole('button', { name: '+ Add Field' }));

    expect(screen.getByLabelText('Field key 1').value).toBe('field_1');
    expect(screen.getByLabelText('Field key 2').value).toBe('field_2');

    // Move second item up
    const upButtons = screen.getAllByRole('button', { name: '↑' });
    expect(upButtons[0]).toBeDisabled();
    fireEvent.click(upButtons[1]);
    expect(screen.getByLabelText('Field key 1').value).toBe('field_2');
    expect(screen.getByLabelText('Field key 2').value).toBe('field_1');

    // Remove second item (field_1), then add again -> generates duplicate 'field_2'
    const removeButtons = screen.getAllByRole('button', { name: '✕' });
    fireEvent.click(removeButtons[1]);
    fireEvent.click(screen.getByRole('button', { name: '+ Add Field' }));
    expect(screen.getByLabelText('Field key 1').value).toBe('field_2');
    expect(screen.getByLabelText('Field key 2').value).toBe('field_2');

    // Save still dedupes them
    fireEvent.click(screen.getByRole('button', { name: 'Save Form' }));
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    const payload = JSON.parse(global.fetch.mock.calls[0][1].body);
    expect(payload.application_schema.map((f) => f.key)).toEqual(['field_2', 'field_2_2']);
  });

  it('displays save error in role="alert" and resets state on cohort swap', async () => {
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ error: 'schema_invalid' }, { ok: false, status: 400 }));
    const { rerender } = render(<ApplicationFormBuilder cohort={SAMPLE_COHORT_A} lang="en" />);

    fireEvent.click(screen.getByRole('button', { name: 'Save Form' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('schema_invalid');

    rerender(<ApplicationFormBuilder cohort={SAMPLE_COHORT_B} lang="en" />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText(/No custom fields yet/i)).toBeInTheDocument();
  });

  it('renders RTL when lang="ar"', () => {
    const { container } = render(<ApplicationFormBuilder cohort={SAMPLE_COHORT_A} lang="ar" />);
    expect(container.firstChild).toHaveAttribute('dir', 'rtl');
  });
});

describe('Step 7 Adversarial Audit — ApplicantReviewPanel.jsx', () => {
  const originalFetch = global.fetch;
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok-review' } } });
    URL.createObjectURL = vi.fn(() => 'blob:mock-url');
    URL.revokeObjectURL = vi.fn();
    global.fetch = vi.fn().mockResolvedValue(
      mockJsonResponse({
        applications: [
          { id: 'a1', user_id: 'user-1', status: 'submitted', score: 80, internal_notes: 'Strong', responses: { motivation: 'Clinician' } },
          { id: 'a2', user_id: 'user-2', status: 'submitted', score: null, internal_notes: '', responses: { motivation: 'Researcher' } },
        ],
      })
    );
  });

  afterEach(() => {
    global.fetch = originalFetch;
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('returns null when cohort is null', () => {
    const { container } = render(<ApplicantReviewPanel cohort={null} />);
    expect(container.firstChild).toBeNull();
  });

  it('reloads with status filter and resets checkbox selections on reload', async () => {
    render(<ApplicantReviewPanel cohort={SAMPLE_COHORT_A} lang="en" />);
    expect(await screen.findByText('user-1')).toBeInTheDocument();

    const boxes = screen.getAllByRole('checkbox');
    fireEvent.click(boxes[0]);
    expect(screen.getByRole('button', { name: 'Apply to (1)' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'accepted' } });
    await waitFor(() =>
      expect(global.fetch).toHaveBeenLastCalledWith(
        '/api/fellowship-applications?cohort_id=cohort-a&status=accepted',
        expect.any(Object)
      )
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: /Apply to/i })).not.toBeInTheDocument());
  });

  it('[BUG DOC] stale rows and selections persist if reload fails after cohort swap', async () => {
    const { rerender } = render(<ApplicantReviewPanel cohort={SAMPLE_COHORT_A} lang="en" />);
    expect(await screen.findByText('user-1')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('checkbox')[0]);
    expect(screen.getByRole('button', { name: 'Apply to (1)' })).toBeInTheDocument();

    global.fetch.mockResolvedValueOnce(mockJsonResponse({ error: 'network_down' }, { ok: false, status: 500 }));
    rerender(<ApplicantReviewPanel cohort={SAMPLE_COHORT_B} lang="en" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('network_down');
    // Stale cohort-a data and selection are still shown!
    expect(screen.getByText('user-1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply to (1)' })).toBeInTheDocument();
  });

  it('bulk updates selected applications and handles bulk failure', async () => {
    render(<ApplicantReviewPanel cohort={SAMPLE_COHORT_A} lang="en" />);
    expect(await screen.findByText('user-1')).toBeInTheDocument();

    const boxes = screen.getAllByRole('checkbox');
    fireEvent.click(boxes[0]);
    fireEvent.click(boxes[1]);
    fireEvent.change(screen.getByLabelText('Bulk decision'), { target: { value: 'waitlisted' } });

    global.fetch.mockResolvedValueOnce(mockJsonResponse({ count: 2 }));
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ applications: [] }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply to (2)' }));

    await waitFor(() => expect(screen.getByText('Updated 2 applications.')).toBeInTheDocument());
    const patchCall = global.fetch.mock.calls.find((c) => c[1]?.method === 'PATCH');
    expect(JSON.parse(patchCall[1].body)).toEqual({
      action: 'bulk_status',
      ids: ['a1', 'a2'],
      status: 'waitlisted',
    });
  });

  it('[BUG DOC] single review lacks JS score bounds check and sends out-of-range scores (-50 / 999)', async () => {
    render(<ApplicantReviewPanel cohort={SAMPLE_COHORT_A} lang="en" />);
    expect(await screen.findByText('user-1')).toBeInTheDocument();

    const scoreInputs = screen.getAllByPlaceholderText('Score (0-100)');
    fireEvent.input(scoreInputs[0], { target: { value: '999' } });
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ ok: true }));
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ applications: [] }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Save Review' })[0]);

    await waitFor(() => expect(screen.getByText('Review saved.')).toBeInTheDocument());
    const patchCall = global.fetch.mock.calls.find((c) => c[1]?.method === 'PATCH');
    expect(JSON.parse(patchCall[1].body).score).toBe(999);
  });

  it('exports CSV blob cleanly and surfaces API or blob errors in alert', async () => {
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    render(<ApplicantReviewPanel cohort={SAMPLE_COHORT_A} lang="en" />);
    expect(await screen.findByText('user-1')).toBeInTheDocument();

    global.fetch.mockResolvedValueOnce(mockJsonResponse('"id"\n"a1"'));
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() => expect(URL.createObjectURL).toHaveBeenCalled());
    expect(clickSpy).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');

    // API error during CSV export
    global.fetch.mockResolvedValueOnce(mockJsonResponse({ error: 'export_denied' }, { ok: false, status: 403 }));
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('export_denied');

    // Blob / createObjectURL failure
    global.fetch.mockResolvedValueOnce(mockJsonResponse('"id"\n"a1"'));
    URL.createObjectURL.mockImplementationOnce(() => { throw new Error('blob_boom'); });
    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('blob_boom');

    clickSpy.mockRestore();
  });
});

describe('Step 7 Adversarial Audit — Admin Dashboard, FellowshipsPage & FellowsPage', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      user: { id: 'u-1', email: 'applicant@climamedix.org' },
      hasPermission: vi.fn(() => true),
    };
    mockGetSession.mockResolvedValue({ data: { session: { access_token: 'tok-page' } } });
    mockFetchPeople.mockResolvedValue([]);
    global.fetch = vi.fn().mockImplementation((url) => {
      if (String(url).startsWith('/api/fellowships')) {
        return Promise.resolve(mockJsonResponse({ fellowships: [SAMPLE_FELLOWSHIP], disciplines: SAMPLE_DISCIPLINES }));
      }
      if (String(url).startsWith('/api/fellowship-applications')) {
        return Promise.resolve(mockJsonResponse({ applications: [] }));
      }
      return Promise.resolve(mockJsonResponse({}));
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('FellowshipAdminDashboard loads with includeDrafts=true, handles error, and supports AR RTL', async () => {
    global.fetch.mockImplementationOnce(() => Promise.resolve(mockJsonResponse({ error: 'admin_load_failed' }, { ok: false, status: 500 })));
    render(<FellowshipAdminDashboard lang="ar" onNavigate={vi.fn()} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('admin_load_failed');
    expect(screen.getByRole('main')).toHaveAttribute('dir', 'rtl');
    expect(global.fetch).toHaveBeenCalledWith(
      '/api/fellowships?includeDrafts=true',
      expect.any(Object)
    );
  });

  it('FellowshipAdminDashboard shows empty cohort guidance on Form Builder & Applications tabs', async () => {
    global.fetch.mockImplementationOnce(() => Promise.resolve(mockJsonResponse({ fellowships: [], disciplines: [] })));
    render(<FellowshipAdminDashboard lang="en" onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Form Builder' }));
    expect(await screen.findByText(/Create a cohort first/i)).toBeInTheDocument();
  });

  it('FellowshipsPage redirects unauthenticated Apply click to "auth" without opening modal', async () => {
    mockAuthState = { user: null, hasPermission: vi.fn(() => false) };
    const onNavigate = vi.fn();
    render(<FellowshipsPage lang="en" onNavigate={onNavigate} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Apply Now' }));
    expect(onNavigate).toHaveBeenCalledWith('auth');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('FellowshipsPage displays error on fetchFellowships failure and [BUG DOC] swallows fetchMyApplications error', async () => {
    global.fetch.mockImplementationOnce(() => Promise.resolve(mockJsonResponse({ error: 'catalog_down' }, { ok: false, status: 500 })));
    const { unmount } = render(<FellowshipsPage lang="en" onNavigate={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('catalog_down');
    unmount();

    // Now fellowships succeeds, but /api/fellowship-applications fails -> silently swallowed!
    global.fetch.mockImplementation((url) => {
      if (String(url).startsWith('/api/fellowships')) {
        return Promise.resolve(mockJsonResponse({ fellowships: [SAMPLE_FELLOWSHIP], disciplines: SAMPLE_DISCIPLINES }));
      }
      return Promise.resolve(mockJsonResponse({ error: 'my_apps_error' }, { ok: false, status: 500 }));
    });
    render(<FellowshipsPage lang="en" onNavigate={vi.fn()} />);
    expect(await screen.findByText('Climate Health Fellowship')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('FellowshipsPage renders AR RTL and [BUG DOC] shows raw unlocalized application status badge', async () => {
    global.fetch.mockImplementation((url) => {
      if (String(url).startsWith('/api/fellowships')) {
        return Promise.resolve(mockJsonResponse({ fellowships: [SAMPLE_FELLOWSHIP], disciplines: SAMPLE_DISCIPLINES }));
      }
      return Promise.resolve(mockJsonResponse({ applications: [{ id: 'app-x', cohort_id: 'cohort-a', status: 'under_review' }] }));
    });
    render(<FellowshipsPage lang="ar" onNavigate={vi.fn()} />);
    expect(await screen.findByText('زمالة الصحة المناخية')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('under_review')).toBeInTheDocument();
  });

  it('FellowsPage has zero hardcoded cards, surfaces fetchPeople error, and navigates to fellowships', async () => {
    mockFetchPeople.mockRejectedValueOnce(new Error('people_fail'));
    const onNavigate = vi.fn();
    render(<FellowsPage lang="en" onNavigate={onNavigate} />);

    expect(screen.queryByText(/Vital Signs for Climate/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Public Health Fellowship/i)).not.toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load fellows list.');

    fireEvent.click(screen.getByRole('button', { name: /Explore Open Fellowships & Apply/i }));
    expect(onNavigate).toHaveBeenCalledWith('fellowships');
  });
});
