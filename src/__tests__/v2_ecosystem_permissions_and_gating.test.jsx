import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/preact';
import { evaluatePermission, ROLE_PERMISSIONS, ALL_SYSTEM_PERMISSIONS } from '../features/auth/hooks/useAuth';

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

const { NetworkSection } = await import('../features/network/components/NetworkSection');
const { NetworkSubNav } = await import('../features/network/components/NetworkSubNav');
const { Header } = await import('../features/main/components/Header');
const { FellowshipProgramsSection } = await import('../features/fellowships/FellowshipProgramsSection');
const { PeopleManagerModal } = await import('../features/people/PeopleManagerModal');

const ALL_ROLES = ['user', 'subscriber', 'researcher', 'educator', 'admin', 'superadmin'];

const V2_PERMISSIONS = [
  'manage:people',
  'manage:network',
  'review:network_content',
  'manage:disciplines',
  'manage:fellowships',
  'write:research',
  'write:articles',
];

const EXPECTED_MATRIX = {
  user: {
    'manage:people': false,
    'manage:network': false,
    'review:network_content': false,
    'manage:disciplines': false,
    'manage:fellowships': false,
    'write:research': false,
    'write:articles': false,
  },
  subscriber: {
    'manage:people': false,
    'manage:network': false,
    'review:network_content': false,
    'manage:disciplines': false,
    'manage:fellowships': false,
    'write:research': false,
    'write:articles': false,
  },
  researcher: {
    'manage:people': false,
    'manage:network': false,
    'review:network_content': false,
    'manage:disciplines': false,
    'manage:fellowships': false,
    'write:research': true,
    'write:articles': true,
  },
  educator: {
    'manage:people': false,
    'manage:network': false,
    'review:network_content': false,
    'manage:disciplines': false,
    'manage:fellowships': false,
    'write:research': false,
    'write:articles': true,
  },
  admin: {
    'manage:people': true,
    'manage:network': true,
    'review:network_content': true,
    'manage:disciplines': true,
    'manage:fellowships': true,
    'write:research': true,
    'write:articles': true,
  },
  superadmin: {
    'manage:people': true,
    'manage:network': true,
    'review:network_content': true,
    'manage:disciplines': true,
    'manage:fellowships': true,
    'write:research': true,
    'write:articles': true,
  },
};

describe('1. evaluatePermission matrix across all 6 roles', () => {
  it('registers all v2 permissions in ALL_SYSTEM_PERMISSIONS', () => {
    for (const perm of V2_PERMISSIONS) {
      expect(ALL_SYSTEM_PERMISSIONS).toContain(perm);
    }
  });

  describe.each(ALL_ROLES)('role: %s', (role) => {
    it.each(V2_PERMISSIONS)('%s', (perm) => {
      const expected = EXPECTED_MATRIX[role][perm];
      expect(evaluatePermission(perm, role)).toBe(expected);
      if (expected) {
        expect(ROLE_PERMISSIONS[role]).toContain(perm);
      } else {
        expect(ROLE_PERMISSIONS[role]).not.toContain(perm);
      }
    });
  });

  it('returns false for unauthenticated (null) role on all v2 permissions', () => {
    for (const perm of V2_PERMISSIONS) {
      expect(evaluatePermission(perm, null)).toBe(false);
    }
  });

  it('disabledPermissions overrides role permissions even for superadmin', () => {
    for (const perm of V2_PERMISSIONS) {
      expect(evaluatePermission(perm, 'superadmin', [], [perm])).toBe(false);
      expect(evaluatePermission(perm, 'admin', [], [perm])).toBe(false);
    }
  });

  it('disabledPermissions overrides custom user_permissions grants', () => {
    expect(evaluatePermission('manage:fellowships', 'user', ['manage:fellowships'], ['manage:fellowships'])).toBe(false);
    expect(evaluatePermission('manage:people', 'subscriber', ['manage:people'], ['manage:people'])).toBe(false);
    expect(evaluatePermission('manage:disciplines', 'educator', ['manage:disciplines'], ['manage:disciplines'])).toBe(false);
  });

  it.each(['user', 'subscriber', 'researcher', 'educator'])(
    'custom user_permissions grants specific v2 permissions to %s without leaking others',
    (role) => {
      expect(evaluatePermission('manage:people', role, ['manage:people'])).toBe(true);
      expect(evaluatePermission('manage:fellowships', role, ['manage:people'])).toBe(false);
      expect(evaluatePermission('manage:network', role, ['manage:people'])).toBe(false);
      expect(evaluatePermission('manage:disciplines', role, ['manage:disciplines'])).toBe(true);
      expect(evaluatePermission('review:network_content', role, ['review:network_content'])).toBe(true);
      expect(evaluatePermission('manage:system', role, V2_PERMISSIONS)).toBe(false);
    }
  );
});

describe('2. NetworkSection & NetworkSubNav member-only gating', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('hides opportunities, activities, and community links in NetworkSubNav for unauthenticated guests', () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, hasPermission: () => false });
    mockUseNetworkMembership.mockReturnValue({ status: 'not_member', isMember: false });

    render(<NetworkSubNav view="network" lang="en" go={vi.fn()} />);

    const navList = within(document.querySelector('.cmn-subnav__list'));
    expect(navList.getByRole('link', { name: 'Home' })).toBeInTheDocument();
    expect(navList.getByRole('link', { name: 'About the Network' })).toBeInTheDocument();
    expect(navList.getByRole('link', { name: 'Our Focus Areas' })).toBeInTheDocument();
    expect(navList.getByRole('link', { name: 'Membership' })).toBeInTheDocument();
    expect(navList.getByRole('link', { name: 'Contact' })).toBeInTheDocument();

    expect(navList.queryByRole('link', { name: 'Opportunities' })).toBeNull();
    expect(navList.queryByRole('link', { name: 'Activities' })).toBeNull();
    expect(navList.queryByRole('link', { name: 'Our Community' })).toBeNull();
  });

  it('hides member links in NetworkSubNav for non-members (status: not_member)', () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1' }, userProfile: { role: 'subscriber' }, hasPermission: () => false });
    mockUseNetworkMembership.mockReturnValue({ status: 'not_member', isMember: false });

    render(<NetworkSubNav view="network" lang="ar" go={vi.fn()} />);

    const navList = within(document.querySelector('.cmn-subnav__list'));
    expect(navList.queryByRole('link', { name: 'الفرص' })).toBeNull();
    expect(navList.queryByRole('link', { name: 'الأنشطة' })).toBeNull();
    expect(navList.queryByRole('link', { name: 'مجتمعنا' })).toBeNull();
  });

  it.each(['pending', 'needs_info'])(
    'hides member links and shows pending state on MembersOnlyPanel for status: %s',
    (status) => {
      mockUseAuth.mockReturnValue({ user: { id: 'u2' }, userProfile: { role: 'user' }, hasPermission: () => false });
      mockUseNetworkMembership.mockReturnValue({ status, isMember: false });

      for (const view of ['network-opportunities', 'network-activities', 'network-community']) {
        const { unmount } = render(<NetworkSection view={view} lang="en" navigate={vi.fn()} />);

        const navList = within(document.querySelector('.cmn-subnav__list'));
        expect(navList.queryByRole('link', { name: 'Opportunities' })).toBeNull();
        expect(navList.queryByRole('link', { name: 'Activities' })).toBeNull();
        expect(navList.queryByRole('link', { name: 'Our Community' })).toBeNull();

        expect(screen.getByText('Members')).toBeInTheDocument();
        expect(screen.getByText('Be Part of the Community')).toBeInTheDocument();
        expect(screen.getByText(/under review/i)).toBeInTheDocument();
        // Join button is hidden when pending
        expect(screen.queryByRole('button', { name: 'Join the Network' })).toBeNull();
        unmount();
      }
    }
  );

  it('shows all 3 member links and renders NetworkCommunity for approved member', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'm1' }, userProfile: { role: 'user' }, hasPermission: () => false });
    mockUseNetworkMembership.mockReturnValue({ status: 'approved', isMember: true });

    render(<NetworkSection view="network-community" lang="en" navigate={vi.fn()} />);

    const navList = within(document.querySelector('.cmn-subnav__list'));
    expect(navList.getByRole('link', { name: 'Opportunities' })).toBeInTheDocument();
    expect(navList.getByRole('link', { name: 'Activities' })).toBeInTheDocument();
    expect(navList.getByRole('link', { name: 'Our Community' })).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 1, name: 'Our Community' })).toBeInTheDocument();
    expect(screen.getByText('Working Groups')).toBeInTheDocument();
    expect(screen.queryByText('Members')).toBeNull();
  });

  it('allows admin with manage:network to bypass gating even without a Network membership', () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'admin1' },
      userProfile: { role: 'admin' },
      hasPermission: (perm) => perm === 'manage:network',
    });
    mockUseNetworkMembership.mockReturnValue({ status: 'not_member', isMember: false });

    render(<NetworkSection view="network-community" lang="en" navigate={vi.fn()} />);

    const navList = within(document.querySelector('.cmn-subnav__list'));
    expect(navList.getByRole('link', { name: 'Opportunities' })).toBeInTheDocument();
    expect(navList.getByRole('link', { name: 'Activities' })).toBeInTheDocument();
    expect(navList.getByRole('link', { name: 'Our Community' })).toBeInTheDocument();

    expect(screen.getByRole('heading', { level: 1, name: 'Our Community' })).toBeInTheDocument();
    expect(screen.queryByText('Members')).toBeNull();
  });
});

describe('3. Header admin dropdown quick-access links', () => {
  const mockUser = { id: 'usr-1', email: 'test@climamedix.org' };

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const openProfileDropdown = (lang, role, perms = []) => {
    const profile = { id: 'usr-1', full_name: 'Test User', role };
    mockUseAuth.mockReturnValue({
      disabledPermissions: [],
      togglePermission: vi.fn(),
      hasPermission: (perm) => perms.includes(perm),
      user: mockUser,
      userProfile: profile,
    });
    render(<Header lang={lang} user={mockUser} userProfile={profile} onNavigate={vi.fn()} />);
    const profileTrigger = document.querySelector('.user-profile-dropdown-container');
    fireEvent.click(profileTrigger);
  };

  it.each(['user', 'subscriber'])('hides all 3 v2 quick-access links for plain %s (AR & EN)', (role) => {
    openProfileDropdown('ar', role, ROLE_PERMISSIONS[role]);
    expect(screen.queryAllByText('إدارة البحث')).toHaveLength(0);
    expect(screen.queryAllByText('إدارة المقالات')).toHaveLength(0);
    expect(screen.queryAllByText('إدارة الزمالات')).toHaveLength(0);
    cleanup();

    openProfileDropdown('en', role, ROLE_PERMISSIONS[role]);
    expect(screen.queryAllByText('Manage Research')).toHaveLength(0);
    expect(screen.queryAllByText('Manage Articles')).toHaveLength(0);
    expect(screen.queryAllByText('Manage Fellowships')).toHaveLength(0);
  });

  it.each(['write:research', 'manage:any_publication'])(
    'shows Manage Research link when user holds %s',
    (perm) => {
      openProfileDropdown('ar', 'user', [perm]);
      expect(screen.getAllByText('إدارة البحث').length).toBeGreaterThanOrEqual(1);
      cleanup();

      openProfileDropdown('en', 'user', [perm]);
      expect(screen.getAllByText('Manage Research').length).toBeGreaterThanOrEqual(1);
    }
  );

  it.each(['write:articles', 'manage:any_article'])(
    'shows Manage Articles link when user holds %s',
    (perm) => {
      openProfileDropdown('ar', 'user', [perm]);
      expect(screen.getAllByText('إدارة المقالات').length).toBeGreaterThanOrEqual(1);
      cleanup();

      openProfileDropdown('en', 'user', [perm]);
      expect(screen.getAllByText('Manage Articles').length).toBeGreaterThanOrEqual(1);
    }
  );

  it('shows Manage Fellowships link when user holds manage:fellowships', () => {
    openProfileDropdown('ar', 'user', ['manage:fellowships']);
    expect(screen.getAllByText('إدارة الزمالات').length).toBeGreaterThanOrEqual(1);
    cleanup();

    openProfileDropdown('en', 'user', ['manage:fellowships']);
    expect(screen.getAllByText('Manage Fellowships').length).toBeGreaterThanOrEqual(1);
  });
});

describe('4. FellowshipProgramsSection RBAC', () => {
  const sampleData = {
    fellowships: [
      {
        id: 'f-1',
        name_ar: 'زمالة الصحة المناخية',
        name_en: 'Climate Health Fellowship',
        type: 'multidisciplinary',
        description_ar: 'برنامج تدريبي متكامل',
        description_en: 'Comprehensive training programme',
        cohorts: [
          { id: 'c-1', cohort_label: '2026', status: 'open', course_requirements: [] },
        ],
      },
    ],
    disciplines: [
      { id: 'd-1', name_ar: 'الصحة العامة', name_en: 'Public Health' },
    ],
  };

  beforeEach(() => {
    mockFetchFellowships.mockResolvedValue(sampleData);
    mockFellowshipAction.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('guest / non-manager sees published fellowships, cohorts & disciplines but NO manager button', async () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, hasPermission: () => false });

    render(<FellowshipProgramsSection lang="en" />);

    expect(await screen.findByText('Climate Health Fellowship')).toBeInTheDocument();
    expect(screen.getByText('2026 Cohort')).toBeInTheDocument();
    expect(screen.getByText('Open')).toBeInTheDocument();
    expect(screen.getByText('Public Health')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Manage Fellowships' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'إدارة الزمالات والتخصصات' })).toBeNull();
  });

  it('manager with manage:fellowships can open panel, create fellowship, cohort, and dynamic discipline', async () => {
    mockUseAuth.mockReturnValue({
      user: { id: 'mgr-1' },
      userProfile: { role: 'user' },
      hasPermission: (perm) => perm === 'manage:fellowships',
    });

    render(<FellowshipProgramsSection lang="en" />);

    const toggleBtn = await screen.findByRole('button', { name: 'Manage Fellowships' });
    fireEvent.click(toggleBtn);

    // 1. Create a fellowship
    fireEvent.input(screen.getByPlaceholderText('Name (AR)'), { target: { value: 'زمالة الاستدامة' } });
    fireEvent.input(screen.getByPlaceholderText('Name (EN)'), { target: { value: 'Sustainability Fellowship' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Fellowship' }));

    await waitFor(() => {
      expect(mockFellowshipAction).toHaveBeenCalledWith('POST', expect.objectContaining({
        action: 'create_fellowship',
        name_ar: 'زمالة الاستدامة',
        name_en: 'Sustainability Fellowship',
        type: 'multidisciplinary',
      }));
    });
    expect(await screen.findByText('Fellowship created.')).toBeInTheDocument();

    // 2. Create a cohort (flush renders between field updates to avoid stale closure in setNewC)
    const selectFellowship = screen.getByDisplayValue('Select fellowship...');
    selectFellowship.value = 'f-1';
    selectFellowship.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.input(screen.getByPlaceholderText('Cohort (e.g. 2027)'), { target: { value: '2027' } });
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.input(screen.getByPlaceholderText('Seats'), { target: { value: '25' } });
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.click(screen.getByRole('button', { name: 'Add Cohort' }));

    await waitFor(() => {
      expect(mockFellowshipAction).toHaveBeenCalledWith('POST', {
        action: 'create_cohort',
        fellowship_id: 'f-1',
        cohort_label: '2027',
        status: 'upcoming',
        available_seats: 25,
      });
    });
    expect(await screen.findByText('Cohort added.')).toBeInTheDocument();

    // 3. Add a dynamic discipline
    fireEvent.input(screen.getByPlaceholderText('Discipline (AR)'), { target: { value: 'علم الأوبئة' } });
    fireEvent.input(screen.getByPlaceholderText('Discipline (EN)'), { target: { value: 'Epidemiology' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Discipline' }));

    await waitFor(() => {
      expect(mockFellowshipAction).toHaveBeenCalledWith('POST', {
        action: 'create_discipline',
        name_ar: 'علم الأوبئة',
        name_en: 'Epidemiology',
      });
    });
    expect(await screen.findByText('Discipline added.')).toBeInTheDocument();
  });
});

describe('5. PeopleManagerModal photo upload', () => {
  beforeEach(() => {
    mockFetchPeople.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  const dispatchFileChange = (input, file) => {
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };

  it('rejects non-image files with an error message', async () => {
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);

    const fileInput = document.querySelector('input[type="file"]');
    const badFile = new File(['hello'], 'resume.pdf', { type: 'application/pdf' });
    dispatchFileChange(fileInput, badFile);

    expect(await screen.findByText('Please select a JPG, PNG, WebP, GIF, or AVIF image (SVG is not allowed)')).toBeInTheDocument();
    expect(mockUploadFileToR2).not.toHaveBeenCalled();
  });

  it('rejects image files over 10 MB with an error message', async () => {
    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);

    const fileInput = document.querySelector('input[type="file"]');
    const bigFile = new File([new Uint8Array(1024)], 'huge.png', { type: 'image/png' });
    Object.defineProperty(bigFile, 'size', { value: 10 * 1024 * 1024 + 1 });

    dispatchFileChange(fileInput, bigFile);

    expect(await screen.findByText('Image size must be under 10 MB')).toBeInTheDocument();
    expect(mockUploadFileToR2).not.toHaveBeenCalled();
  });

  it('uploads a valid image via uploadFileToR2(file, "people") and updates preview + remove button', async () => {
    const uploadedUrl = 'https://cdn.climamedix.org/people/avatar-123.png';
    mockUploadFileToR2.mockResolvedValue(uploadedUrl);

    render(<PeopleManagerModal kind="team" lang="en" onClose={vi.fn()} onSaved={vi.fn()} />);

    const fileInput = document.querySelector('input[type="file"]');
    const goodFile = new File([new Uint8Array([1, 2, 3])], 'avatar.png', { type: 'image/png' });
    dispatchFileChange(fileInput, goodFile);

    await waitFor(() => {
      expect(mockUploadFileToR2).toHaveBeenCalledWith(goodFile, 'people');
    });

    await waitFor(() => {
      const preview = document.querySelector('img[src="https://cdn.climamedix.org/people/avatar-123.png"]');
      expect(preview).toBeTruthy();
    });

    const removeBtn = screen.getByRole('button', { name: 'Remove' });
    expect(removeBtn).toBeInTheDocument();

    fireEvent.click(removeBtn);
    await waitFor(() => {
      expect(document.querySelector('img[src="https://cdn.climamedix.org/people/avatar-123.png"]')).toBeNull();
    });
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });
});
