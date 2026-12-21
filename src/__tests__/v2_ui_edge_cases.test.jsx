import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/preact';

// ---------------- Module Mocks ----------------
const mockUseAuth = vi.fn();
vi.mock('../features/auth/hooks/useAuth', async (orig) => {
  const actual = await orig();
  return { ...actual, useAuth: () => mockUseAuth() };
});

const mockUseNetworkMembership = vi.fn();
vi.mock('../features/network/hooks/useNetworkData', async (orig) => {
  const actual = await orig();
  return { ...actual, useNetworkMembership: () => mockUseNetworkMembership() };
});

const mockFetchFellowships = vi.fn();
const mockFellowshipAction = vi.fn();
vi.mock('../features/fellowships/fellowshipsService', () => ({
  fetchFellowships: (...args) => mockFetchFellowships(...args),
  fellowshipAction: (...args) => mockFellowshipAction(...args),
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

const mockUploadFileToR2 = vi.fn();
vi.mock('../utils/s3Client', () => ({
  uploadFileToR2: (...args) => mockUploadFileToR2(...args),
}));

vi.mock('../features/opportunities/components/OpportunitiesPage', () => ({
  OpportunitiesPage: ({ lang }) => (
    <div data-testid="opportunities-page">OpportunitiesPage ({lang})</div>
  ),
}));

vi.mock('../features/events/EventsPage', () => ({
  EventsPage: ({ lang }) => (
    <div data-testid="events-page">EventsPage ({lang})</div>
  ),
}));

vi.mock('../utils/supabaseClient', () => {
  const chain = () => {
    const q = {
      select: () => q, gte: () => q, order: () => q, limit: () => q, eq: () => q,
      then: (res) => Promise.resolve({ data: [], error: null }).then(res),
    };
    return q;
  };
  return {
    supabase: {
      from: () => chain(),
      rpc: () => Promise.resolve({ data: { members: 0, countries: 0, specialties: 0 }, error: null }),
      auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 'tok' } } }) },
    },
  };
});

const { FellowshipProgramsSection } = await import('../features/fellowships/FellowshipProgramsSection');
const { PeopleManagerModal } = await import('../features/people/PeopleManagerModal');
const { AboutUsPage } = await import('../features/about-us/AboutUsPage');
const { NetworkSection } = await import('../features/network/components/NetworkSection');

// =====================================================================
// 1. FellowshipProgramsSection edge cases
// =====================================================================
describe('1. FellowshipProgramsSection edge cases', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, hasPermission: () => false });
    mockFellowshipAction.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('gracefully renders null when API fetch fails on mount for non-manager', async () => {
    mockFetchFellowships.mockRejectedValue(new Error('Network down'));

    const { container } = render(<FellowshipProgramsSection lang="en" />);

    await waitFor(() => {
      expect(mockFetchFellowships).toHaveBeenCalledWith({ includeDrafts: false });
    });
    expect(container.firstChild).toBeNull();
  });

  it('renders empty-state card with manager button when fetch fails for manager', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'admin-1' },
      userProfile: { role: 'admin' },
      hasPermission: (p) => p === 'manage:fellowships',
    });
    mockFetchFellowships.mockRejectedValue(new Error('Migration missing'));

    render(<FellowshipProgramsSection lang="en" />);

    expect(await screen.findByText('No fellowship programmes added yet.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage Fellowships' })).toBeInTheDocument();
  });

  it('displays admin error messages when create_fellowship, create_cohort, and create_discipline throw', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'mgr-1' },
      userProfile: { role: 'admin' },
      hasPermission: (p) => p === 'manage:fellowships',
    });
    mockFetchFellowships.mockResolvedValue({
      fellowships: [
        {
          id: 'f-1',
          name_ar: 'زمالة المناخ',
          name_en: 'Climate Fellowship',
          type: 'multidisciplinary',
          cohorts: [],
        },
      ],
      disciplines: [],
    });

    render(<FellowshipProgramsSection lang="en" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Manage Fellowships' }));

    // create_fellowship error
    mockFellowshipAction.mockRejectedValueOnce(new Error('Fellowship creation failed'));
    fireEvent.input(screen.getByPlaceholderText('Name (AR)'), { target: { value: 'زمالة اختبار' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Fellowship' }));
    expect(await screen.findByText('Fellowship creation failed')).toBeInTheDocument();

    // create_cohort error
    mockFellowshipAction.mockRejectedValueOnce(new Error('Cohort creation failed'));
    const selectFellowship = screen.getByDisplayValue('Select fellowship...');
    selectFellowship.value = 'f-1';
    selectFellowship.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.input(screen.getByPlaceholderText('Cohort (e.g. 2027)'), { target: { value: '2028' } });
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.click(screen.getByRole('button', { name: 'Add Cohort' }));
    expect(await screen.findByText('Cohort creation failed')).toBeInTheDocument();

    // create_discipline error
    mockFellowshipAction.mockRejectedValueOnce(new Error('Discipline creation failed'));
    fireEvent.input(screen.getByPlaceholderText('Discipline (AR)'), { target: { value: 'الطب البيئي' } });
    fireEvent.input(screen.getByPlaceholderText('Discipline (EN)'), { target: { value: 'Environmental Medicine' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Discipline' }));
    expect(await screen.findByText('Discipline creation failed')).toBeInTheDocument();
  });

  it('renders cohort status badges for ALL 6 statuses and course requirements count (EN & AR)', async () => {
    const allStatusData = {
      fellowships: [
        {
          id: 'f-all',
          name_ar: 'برنامج شامل',
          name_en: 'Comprehensive Programme',
          type: 'multidisciplinary',
          cohorts: [
            { id: 'c1', cohort_label: '2024', status: 'draft', course_requirements: [{ id: 'r1' }] },
            { id: 'c2', cohort_label: '2025', status: 'upcoming', course_requirements: [{ id: 'r1' }, { id: 'r2' }] },
            { id: 'c3', cohort_label: '2026', status: 'open', course_requirements: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }] },
            { id: 'c4', cohort_label: '2027', status: 'active', course_requirements: [] },
            { id: 'c5', cohort_label: '2028', status: 'completed', course_requirements: [] },
            { id: 'c6', cohort_label: '2029', status: 'archived', course_requirements: [] },
          ],
        },
      ],
      disciplines: [],
    };
    mockFetchFellowships.mockResolvedValue(allStatusData);

    const { unmount } = render(<FellowshipProgramsSection lang="en" />);
    expect(await screen.findByText('Draft')).toBeInTheDocument();
    expect(screen.getByText('Upcoming')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('Archived')).toBeInTheDocument();

    expect(screen.getByText('1 course')).toBeInTheDocument();
    expect(screen.getByText('2 courses')).toBeInTheDocument();
    expect(screen.getByText('3 courses')).toBeInTheDocument();
    unmount();

    render(<FellowshipProgramsSection lang="ar" />);
    expect(await screen.findByText('مسودة')).toBeInTheDocument();
    expect(screen.getByText('قريباً')).toBeInTheDocument();
    expect(screen.getByText('التقديم مفتوح')).toBeInTheDocument();
    expect(screen.getByText('نشطة')).toBeInTheDocument();
    expect(screen.getByText('مكتملة')).toBeInTheDocument();
    expect(screen.getByText('مؤرشفة')).toBeInTheDocument();

    expect(screen.getByText('كورس واحد')).toBeInTheDocument();
    expect(screen.getByText('2 كورسات')).toBeInTheDocument();
    expect(screen.getByText('3 كورسات')).toBeInTheDocument();
  });

  it('renders fellowship type labels in BOTH Arabic and English', async () => {
    const typesData = {
      fellowships: [
        { id: 't1', name_ar: 'أولى', name_en: 'First', type: 'multidisciplinary', cohorts: [] },
        { id: 't2', name_ar: 'ثانية', name_en: 'Second', type: 'discipline_specific', cohorts: [] },
        { id: 't3', name_ar: 'ثالثة', name_en: 'Third', type: 'thematic', cohorts: [] },
      ],
      disciplines: [],
    };
    mockFetchFellowships.mockResolvedValue(typesData);

    const { unmount } = render(<FellowshipProgramsSection lang="en" />);
    expect(await screen.findByText('Multidisciplinary')).toBeInTheDocument();
    expect(screen.getByText('Discipline-Specific')).toBeInTheDocument();
    expect(screen.getByText('Thematic')).toBeInTheDocument();
    unmount();

    render(<FellowshipProgramsSection lang="ar" />);
    expect(await screen.findByText('متعدد التخصصات')).toBeInTheDocument();
    expect(screen.getByText('تخصصي')).toBeInTheDocument();
    expect(screen.getByText('موضوعي')).toBeInTheDocument();
  });

  it('toggles admin manager panel open and closed cleanly in EN and AR', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'mgr-1' },
      userProfile: { role: 'admin' },
      hasPermission: (p) => p === 'manage:fellowships',
    });
    mockFetchFellowships.mockResolvedValue({ fellowships: [], disciplines: [] });

    const { unmount } = render(<FellowshipProgramsSection lang="en" />);

    const openBtn = await screen.findByRole('button', { name: 'Manage Fellowships' });
    fireEvent.click(openBtn);
    expect(screen.getByText('Create Fellowship')).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: 'Close Manager' });
    fireEvent.click(closeBtn);
    expect(screen.queryByText('Create Fellowship')).toBeNull();
    expect(screen.getByRole('button', { name: 'Manage Fellowships' })).toBeInTheDocument();
    unmount();

    render(<FellowshipProgramsSection lang="ar" />);
    fireEvent.click(await screen.findByRole('button', { name: 'إدارة الزمالات والتخصصات' }));
    expect(screen.getByText('إنشاء زمالة جديدة')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق لوحة الزمالات' }));
    expect(screen.queryByText('إنشاء زمالة جديدة')).toBeNull();
  });
});

// =====================================================================
// 2. PeopleManagerModal edge cases
// =====================================================================
describe('2. PeopleManagerModal edge cases', () => {
  const samplePeople = [
    {
      id: 'p-1',
      kind: 'team',
      cohort: '',
      name_ar: 'د. سارة أحمد',
      name_en: 'Dr. Sara Ahmed',
      role_ar: 'باحثة رئيسية',
      role_en: 'Lead Researcher',
      bio_ar: 'نبذة',
      bio_en: 'Short bio',
      photo_url: '',
      sort_order: 1,
      is_visible: true,
    },
    {
      id: 'p-2',
      kind: 'team',
      cohort: '',
      name_ar: 'د. عمر حسن',
      name_en: 'Dr. Omar Hassan',
      role_ar: 'محلل بيانات',
      role_en: 'Data Analyst',
      bio_ar: '',
      bio_en: '',
      photo_url: '',
      sort_order: 2,
      is_visible: false,
    },
  ];

  const dispatchFileChange = (input, file) => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  beforeEach(() => {
    mockFetchPeople.mockResolvedValue(samplePeople);
    mockCreatePerson.mockResolvedValue({ id: 'p-new' });
    mockUpdatePerson.mockResolvedValue({ ok: true });
    mockDeletePerson.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows validation error when neither Arabic nor English name is provided', async () => {
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByText('Dr. Sara Ahmed');

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Name (Arabic or English) is required')).toBeInTheDocument();
    expect(mockCreatePerson).not.toHaveBeenCalled();
  });

  it('allows creating a person with Arabic-only name', async () => {
    const onSaved = vi.fn();
    render(<PeopleManagerModal kind="team" lang="ar" onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByText('د. سارة أحمد');

    fireEvent.input(screen.getByPlaceholderText('د. ...'), { target: { value: 'د. ليلى خالد' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => {
      expect(mockCreatePerson).toHaveBeenCalledWith(expect.objectContaining({
        name_ar: 'د. ليلى خالد',
        name_en: '',
        kind: 'team',
      }));
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it('allows creating a person with English-only name', async () => {
    const onSaved = vi.fn();
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByText('Dr. Sara Ahmed');

    fireEvent.input(screen.getByPlaceholderText('Dr. ...'), { target: { value: 'Dr. Jane Doe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => {
      expect(mockCreatePerson).toHaveBeenCalledWith(expect.objectContaining({
        name_ar: '',
        name_en: 'Dr. Jane Doe',
        kind: 'team',
      }));
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it('edits an existing person and saves changes via updatePerson', async () => {
    const onSaved = vi.fn();
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByText('Dr. Sara Ahmed');

    const editButtons = screen.getAllByRole('button', { name: 'Edit' });
    fireEvent.click(editButtons[0]);

    const nameEnInput = screen.getByPlaceholderText('Dr. ...');
    expect(nameEnInput.value).toBe('Dr. Sara Ahmed');

    fireEvent.input(nameEnInput, { target: { value: 'Dr. Sara A. Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => {
      expect(mockUpdatePerson).toHaveBeenCalledWith(expect.objectContaining({
        id: 'p-1',
        name_en: 'Dr. Sara A. Updated',
      }));
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it('Cancel Edit resets the form back to Add mode', async () => {
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByText('Dr. Sara Ahmed');

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Dr. ...').value).toBe('Dr. Sara Ahmed');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Edit' }));
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel Edit' })).toBeNull();
    expect(screen.getByPlaceholderText('Dr. ...').value).toBe('');
  });

  it('toggles visibility in EN (Hide/Show) and AR (إخفاء/إظهار) calling updatePerson', async () => {
    const onSaved = vi.fn();
    const { unmount } = render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByText('Dr. Sara Ahmed');

    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    await waitFor(() => {
      expect(mockUpdatePerson).toHaveBeenCalledWith({ id: 'p-1', is_visible: false });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    await waitFor(() => {
      expect(mockUpdatePerson).toHaveBeenCalledWith({ id: 'p-2', is_visible: true });
    });
    unmount();

    mockUpdatePerson.mockClear();
    render(<PeopleManagerModal kind="team" lang="ar" onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByText('د. سارة أحمد');

    fireEvent.click(screen.getByRole('button', { name: 'إخفاء' }));
    await waitFor(() => {
      expect(mockUpdatePerson).toHaveBeenCalledWith({ id: 'p-1', is_visible: false });
    });

    fireEvent.click(screen.getByRole('button', { name: 'إظهار' }));
    await waitFor(() => {
      expect(mockUpdatePerson).toHaveBeenCalledWith({ id: 'p-2', is_visible: true });
    });
  });

  it('deletes a person and resets form if the deleted item is currently being edited', async () => {
    const onSaved = vi.fn();
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={onSaved} />);
    await screen.findByText('Dr. Sara Ahmed');

    // Start editing p-1
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Dr. ...').value).toBe('Dr. Sara Ahmed');

    // Delete p-1 while editing it (confirm dialog enabled)
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);

    await waitFor(() => {
      expect(mockDeletePerson).toHaveBeenCalledWith('p-1');
    });
    confirmSpy.mockRestore();
    expect(onSaved).toHaveBeenCalled();

    // Form should be reset to Add mode with empty fields
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText('Dr. ...').value).toBe('');
  });

  it('shows error message and clears uploading state when photo upload fails', async () => {
    mockUploadFileToR2.mockRejectedValue(new Error('R2 upload error'));

    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByText('Dr. Sara Ahmed');

    const fileInput = document.querySelector('input[type="file"]');
    const file = new File([new Uint8Array([1, 2, 3])], 'pic.png', { type: 'image/png' });
    dispatchFileChange(fileInput, file);

    expect(await screen.findByText('R2 upload error')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload Photo' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add' })).not.toBeDisabled();
  });

  it('disables submit button while photo upload is in progress', async () => {
    let resolveUpload;
    mockUploadFileToR2.mockReturnValue(new Promise((res) => { resolveUpload = res; }));

    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);
    await screen.findByText('Dr. Sara Ahmed');

    const fileInput = document.querySelector('input[type="file"]');
    const file = new File([new Uint8Array([1, 2, 3])], 'pic.png', { type: 'image/png' });
    dispatchFileChange(fileInput, file);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Uploading...' })).toBeDisabled();
    });
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();

    resolveUpload('https://cdn.climamedix.org/people/ok.png');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Upload Photo' })).not.toBeDisabled();
      expect(screen.getByRole('button', { name: 'Add' })).not.toBeDisabled();
    });
  });
});

// =====================================================================
// 3. AboutUsPage partnership & join buttons
// =====================================================================
describe('3. AboutUsPage partnership and join buttons', () => {
  beforeEach(() => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, hasPermission: () => false });
    mockFetchPeople.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders partnership mailto link and join button in Arabic', () => {
    const onJoinClick = vi.fn();
    render(<AboutUsPage lang="ar" onJoinClick={onJoinClick} />);

    const partnerLink = screen.getByRole('link', { name: 'تواصل للشراكات' });
    expect(partnerLink.getAttribute('href')).toContain('mailto:contact@climamedix.org');

    const joinBtn = screen.getByRole('button', { name: 'انضم لفريق كلايماميدكس' });
    fireEvent.click(joinBtn);
    expect(onJoinClick).toHaveBeenCalledTimes(1);
  });

  it('renders partnership mailto link and join button in English', () => {
    const onJoinClick = vi.fn();
    render(<AboutUsPage lang="en" onJoinClick={onJoinClick} />);

    const partnerLink = screen.getByRole('link', { name: 'Partner With Us' });
    expect(partnerLink.getAttribute('href')).toContain('mailto:contact@climamedix.org');

    const joinBtn = screen.getByRole('button', { name: 'Join the ClimaMedix Team' });
    fireEvent.click(joinBtn);
    expect(onJoinClick).toHaveBeenCalledTimes(1);
  });
});

// =====================================================================
// 4. NetworkSection routing & access gating edge cases
// =====================================================================
describe('4. NetworkSection routing and access gating edge cases', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, hasPermission: () => false });
    mockUseNetworkMembership.mockReturnValue({ status: 'not_member', isMember: false });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('falls back to NetworkHome for unknown view', () => {
    render(<NetworkSection view="network-does-not-exist" lang="en" navigate={vi.fn()} />);
    expect(document.querySelector('.cmn-hero')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Join the Network' })).toBeInTheDocument();
  });

  it('renders focus area detail route network-focus:research cleanly', () => {
    render(<NetworkSection view="network-focus:research" lang="en" navigate={vi.fn()} />);
    expect(screen.getByText('What we work on')).toBeInTheDocument();
    expect(screen.getByText('Get involved')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /All focus areas/i })).toBeInTheDocument();
  });

  it.each(['network-opportunities', 'network-activities', 'network-community'])(
    'blocks direct access to %s for not_member',
    (view) => {
      mockUseAuth.mockReturnValue({ user: { id: 'u1' }, userProfile: { role: 'user' }, hasPermission: () => false });
      mockUseNetworkMembership.mockReturnValue({ status: 'not_member', isMember: false });

      render(<NetworkSection view={view} lang="en" navigate={vi.fn()} />);
      expect(screen.getByText('Be Part of the Community')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Join the Network' })).toBeInTheDocument();
      expect(screen.queryByTestId('opportunities-page')).toBeNull();
      expect(screen.queryByTestId('events-page')).toBeNull();
    }
  );

  it('allows direct access to network-opportunities, network-activities, and network-community for approved member', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'm1' }, userProfile: { role: 'user' }, hasPermission: () => false });
    mockUseNetworkMembership.mockReturnValue({ status: 'approved', isMember: true });

    const r1 = render(<NetworkSection view="network-opportunities" lang="en" navigate={vi.fn()} />);
    expect(await screen.findByTestId('opportunities-page')).toBeInTheDocument();
    r1.unmount();

    const r2 = render(<NetworkSection view="network-activities" lang="en" navigate={vi.fn()} />);
    expect(await screen.findByTestId('events-page')).toBeInTheDocument();
    r2.unmount();

    render(<NetworkSection view="network-community" lang="en" navigate={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Our Community' })).toBeInTheDocument();
  });

  it('allows direct access to network-opportunities, network-activities, and network-community for manage:network', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'a1' },
      userProfile: { role: 'admin' },
      hasPermission: (p) => p === 'manage:network',
    });
    mockUseNetworkMembership.mockReturnValue({ status: 'not_member', isMember: false });

    const r1 = render(<NetworkSection view="network-opportunities" lang="en" navigate={vi.fn()} />);
    expect(await screen.findByTestId('opportunities-page')).toBeInTheDocument();
    r1.unmount();

    const r2 = render(<NetworkSection view="network-activities" lang="en" navigate={vi.fn()} />);
    expect(await screen.findByTestId('events-page')).toBeInTheDocument();
    r2.unmount();

    render(<NetworkSection view="network-community" lang="en" navigate={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Our Community' })).toBeInTheDocument();
  });
});
