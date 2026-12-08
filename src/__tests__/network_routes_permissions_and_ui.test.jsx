import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/preact';
import { getViewFromPath, getPathFromView, isKnownPath } from '../AppRouter';
import { evaluatePermission, ROLE_PERMISSIONS } from '../features/auth/hooks/useAuth';
import { validateApplication, REVIEW_ACTIONS } from '../features/network/networkSchema';
import { mergeSection, NETWORK_DEFAULTS } from '../features/network/networkContent';
import { NETWORK_I18N } from '../features/network/networkI18n';

describe('Network routing', () => {
  it.each([
    ['/network', 'network'],
    ['/network/', 'network'],
    ['/network/about', 'network-about'],
    ['/network/focus-areas', 'network-focus'],
    ['/network/focus-areas/research', 'network-focus:research'],
    ['/network/focus-areas/sustainability', 'network-focus:sustainability'],
    ['/network/membership', 'network-membership'],
    ['/network/opportunities', 'network-opportunities'],
    ['/network/activities', 'network-activities'],
    ['/network/community', 'network-community'],
    ['/network/contact', 'network-contact'],
    ['/admin/network', 'admin-network'],
  ])('%s -> %s', (path, view) => {
    expect(getViewFromPath(path)).toBe(view);
    expect(isKnownPath(path)).toBe(true);
  });

  it('unknown focus slugs are not routed', () => {
    expect(isKnownPath('/network/focus-areas/hacking')).toBe(false);
    expect(getViewFromPath('/network/focus-areas/hacking')).toBe('newhome');
  });

  it('existing routes keep their meaning', () => {
    expect(getViewFromPath('/membership')).toBe('join');
    expect(getViewFromPath('/activities')).toBe('events');
    expect(getViewFromPath('/courses')).toBe('courses');
    expect(getViewFromPath('/opportunities')).toBe('opportunities');
  });

  it('view -> path round-trips, including focus detail pages', () => {
    for (const view of ['network', 'network-about', 'network-membership', 'network-contact', 'admin-network', 'network-focus:education']) {
      expect(getViewFromPath(getPathFromView(view))).toBe(view);
    }
  });
});

describe('Network permissions are separate from course access', () => {
  it.each(['user', 'subscriber', 'researcher', 'educator'])('%s role has no Network admin/editor permission', (role) => {
    expect(evaluatePermission('manage:network', role)).toBe(false);
    expect(evaluatePermission('review:network_content', role)).toBe(false);
  });

  it.each(['admin', 'superadmin'])('%s holds both Network permissions', (role) => {
    expect(evaluatePermission('manage:network', role)).toBe(true);
    expect(evaluatePermission('review:network_content', role)).toBe(true);
  });

  it('a per-user grant gives a subscriber Network Manager without touching course permissions', () => {
    expect(evaluatePermission('manage:network', 'subscriber', ['manage:network'])).toBe(true);
    expect(evaluatePermission('manage:any_course', 'subscriber', ['manage:network'])).toBe(false);
  });

  it('Network permissions never grant course management', () => {
    expect(ROLE_PERMISSIONS.subscriber).not.toContain('manage:network');
    expect(evaluatePermission('manage:courses', 'user', ['manage:network', 'review:network_content'])).toBe(false);
  });

  it('the superadmin toggle can disable manage:network', () => {
    expect(evaluatePermission('manage:network', 'superadmin', [], ['manage:network'])).toBe(false);
  });
});

describe('Application validation (shared by client and server)', () => {
  const ok = {
    full_name: 'A', email: 'a@b.co', country: 'PS', city: 'Hebron', professional_category: 'student',
    healthcare_specialty: 'Nursing', institution: 'HU', current_position: 'Student',
    areas_of_interest: ['public_health'], why_join: 'Because.',
  };
  it('accepts a complete application', () => {
    expect(validateApplication(ok).errors).toEqual({});
  });
  it('accepts applicants from outside the Arab region', () => {
    expect(validateApplication({ ...ok, country: 'OTHER' }).errors).toEqual({});
  });
  it('rejects unknown categories, countries and interests', () => {
    const { errors } = validateApplication({ ...ok, professional_category: 'admin', country: 'XX', areas_of_interest: ['crypto'] });
    expect(errors).toMatchObject({ professional_category: 'invalid', country: 'invalid', areas_of_interest: 'invalid' });
  });
  it('requires https for links', () => {
    expect(validateApplication({ ...ok, linkedin_url: 'javascript:alert(1)' }).errors.linkedin_url).toBe('invalid');
    expect(validateApplication({ ...ok, linkedin_url: 'http://linkedin.com/in/x' }).errors.linkedin_url).toBe('invalid');
  });
  it('never lets a review move an application straight from rejected to inactive', () => {
    expect(REVIEW_ACTIONS.deactivate.from).toEqual(['approved']);
  });
});

describe('CMS content', () => {
  it('every section has the same keys in Arabic and English', () => {
    for (const [key, section] of Object.entries(NETWORK_DEFAULTS)) {
      expect(Object.keys(section.ar).sort(), key).toEqual(Object.keys(section.en).sort());
    }
  });
  it('merges overrides field by field and ignores unknown or empty values', () => {
    const merged = mergeSection('home', 'en', { content_en: { heroTitle: 'New title', heroSubtitle: '  ', injected: 'x' } });
    expect(merged.heroTitle).toBe('New title');
    expect(merged.heroSubtitle).toBe(NETWORK_DEFAULTS.home.en.heroSubtitle);
    expect(merged.injected).toBeUndefined();
  });
  it('UI strings exist in both languages', () => {
    const keys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
    expect(keys(NETWORK_I18N.ar).sort()).toEqual(keys(NETWORK_I18N.en).sort());
  });
});

// ---------------- UI ----------------
const mockUseAuth = vi.fn();
vi.mock('../features/auth/hooks/useAuth', async (orig) => {
  const actual = await orig();
  return { ...actual, useAuth: () => mockUseAuth() };
});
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
const { Header } = await import('../features/main/components/Header');

function mockFetchMembership(status) {
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve({ status, membership: status === 'not_member' ? null : { status, submitted_at: '2026-12-01T10:00:00Z' } }),
  });
}

describe('Network pages', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/network');
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders the home page with both hero CTAs and all five focus areas (EN)', () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, loading: false, hasPermission: () => false });
    render(<NetworkSection view="network" lang="en" navigate={vi.fn()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'ClimaMedix Professionals Network' })).toBeInTheDocument();
    expect(screen.getByText('Discover the Network')).toBeInTheDocument();
    for (const label of ['Explore Research', 'Explore Education', 'Explore Sustainability', 'Explore Initiatives', 'Explore Opportunities']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByRole('navigation', { name: 'Professionals Network navigation' })).toBeInTheDocument();
  });

  it('renders RTL in Arabic', () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, loading: false, hasPermission: () => false });
    const { container } = render(<NetworkSection view="network-about" lang="ar" navigate={vi.fn()} />);
    expect(container.querySelector('.cmn-root').getAttribute('dir')).toBe('rtl');
    expect(screen.getByText(/مبادرة تعمل تحت مظلة ClimaMedix/)).toBeInTheDocument();
  });

  it('asks guests to sign in before applying and remembers where to return', () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, loading: false, hasPermission: () => false });
    const navigate = vi.fn();
    render(<NetworkSection view="network-membership" lang="en" navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in to apply' }));
    expect(sessionStorage.getItem('cm_auth_redirect')).toBe('/network/membership?apply=1');
    expect(navigate).toHaveBeenCalledWith('auth');
  });

  it('shows the form to a signed-in non-member and blocks an incomplete submit', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1', email: 'u1@example.org' }, userProfile: { full_name: 'U One' }, loading: false, hasPermission: () => false });
    mockFetchMembership('not_member');
    render(<NetworkSection view="network-membership" lang="en" navigate={vi.fn()} />);
    const submit = await screen.findByRole('button', { name: 'Submit application' });
    expect(screen.getByDisplayValue('u1@example.org')).toHaveAttribute('readonly');
    global.fetch.mockClear();
    fireEvent.click(submit);
    expect(await screen.findAllByText('This field is required.')).not.toHaveLength(0);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('shows the pending status instead of the form', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'u1', email: 'u1@example.org' }, userProfile: {}, loading: false, hasPermission: () => false });
    mockFetchMembership('pending');
    render(<NetworkSection view="network-membership" lang="en" navigate={vi.fn()} />);
    expect(await screen.findByText('Your application is under review')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit application' })).toBeNull();
  });

  it('opens the "Be Part of the Community" gate for a course-enrolled non-member', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'stu', email: 's@example.org' }, userProfile: { role: 'subscriber' }, loading: false, hasPermission: () => true });
    mockFetchMembership('not_member');
    const navigate = vi.fn();
    render(<NetworkSection view="network-focus:research" lang="en" navigate={navigate} />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: /Join a Research Group/ }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Be Part of the Community');
    fireEvent.click(screen.getByRole('button', { name: 'Join the Network' }));
    expect(navigate).toHaveBeenCalledWith('network-membership', null, 'apply=1');
  });

  it('does not show the gate to an approved member', async () => {
    mockUseAuth.mockReturnValue({ user: { id: 'm', email: 'm@example.org' }, userProfile: {}, loading: false, hasPermission: () => false });
    mockFetchMembership('approved');
    render(<NetworkSection view="network-focus:research" lang="en" navigate={vi.fn()} />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    fireEvent.click(screen.getByRole('button', { name: /Join a Research Group/ }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/opens soon/)).toBeInTheDocument();
  });

  it('public focus actions navigate without a gate', () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, loading: false, hasPermission: () => false });
    const navigate = vi.fn();
    render(<NetworkSection view="network-focus:education" lang="en" navigate={navigate} />);
    fireEvent.click(screen.getByRole('button', { name: /Become a Trainer/ }));
    expect(navigate).toHaveBeenCalledWith('network-contact', null, 'topic=trainer');
  });

  it('prefills the contact subject from ?topic=', () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, loading: false, hasPermission: () => false });
    window.history.replaceState({}, '', '/network/contact?topic=volunteer');
    render(<NetworkSection view="network-contact" lang="en" navigate={vi.fn()} />);
    expect(screen.getByDisplayValue('I would like to volunteer with the Network')).toBeInTheDocument();
  });
});

describe('Main header entry', () => {
  afterEach(() => cleanup());

  it('shows "Professionals Network" with a NEW badge to guests and navigates to /network', () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, hasPermission: () => false, disabledPermissions: [], togglePermission: vi.fn() });
    const onNavigate = vi.fn();
    render(<Header lang="en" currentView="newhome" onNavigate={onNavigate} user={null} userProfile={null} />);
    const link = document.querySelector('a.cmn-header-item');
    expect(link).toBeTruthy();
    expect(link).toHaveTextContent('Professionals');
    expect(link).toHaveTextContent('NEW');
    fireEvent.click(link);
    expect(onNavigate).toHaveBeenCalledWith('network');
    expect(document.querySelector('.cmn-drawer-link')).toBeTruthy();
  });

  it('marks the entry active on any network view', () => {
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, hasPermission: () => false, disabledPermissions: [], togglePermission: vi.fn() });
    render(<Header lang="ar" currentView="network-focus:research" onNavigate={vi.fn()} user={null} userProfile={null} />);
    expect(document.querySelector('a.cmn-header-item').classList.contains('active')).toBe(true);
  });
});

describe('Research Hub members-only actions', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows "Be Part of the Research Community" to a signed-in researcher who is not a Network member', async () => {
    const { ResearchMembersBar } = await import('../features/network/components/ResearchMembersBar');
    // A researcher role with write:research is still not a Network member.
    mockUseAuth.mockReturnValue({ user: { id: 'r1', email: 'r@x.org' }, userProfile: { role: 'researcher' }, loading: false, hasPermission: () => true });
    mockFetchMembership('not_member');
    const onNavigate = vi.fn();
    render(<ResearchMembersBar lang="en" onNavigate={onNavigate} />);
    await waitFor(() => expect(global.fetch).toHaveBeenCalled());
    for (const label of ['Submit a Research Project', 'Join a Research Group', 'Propose a Research Collaboration', 'Submit a Research Paper']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Submit a Research Paper' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('Be Part of the Research Community');
    fireEvent.click(screen.getByRole('button', { name: 'Join the Network' }));
    expect(onNavigate).toHaveBeenCalledWith('network-membership');
  });

  it('shows the gate to guests too (no fetch without a session)', async () => {
    const { ResearchMembersBar } = await import('../features/network/components/ResearchMembersBar');
    mockUseAuth.mockReturnValue({ user: null, userProfile: null, loading: false, hasPermission: () => false });
    global.fetch = vi.fn();
    render(<ResearchMembersBar lang="ar" onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'انضم إلى مجموعة بحثية' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('كن جزءاً من مجتمع البحث');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
