import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';
import '@testing-library/jest-dom';

// Mock heavy/external modules cleanly
vi.mock('../features/shared/components/AmbientParticles', () => ({
  AmbientParticles: () => null,
}));

const mockHasPermission = vi.fn(() => false);
const mockTogglePermission = vi.fn();
const mockUseAuth = vi.fn(() => ({
  user: null,
  userProfile: null,
  loading: false,
  disabledPermissions: [],
  togglePermission: mockTogglePermission,
  hasPermission: mockHasPermission,
}));

vi.mock('../features/auth/hooks/useAuth', async (importOriginal) => {
  const actual = await importOriginal().catch(() => ({}));
  return {
    ...actual,
    useAuth: (...args) => mockUseAuth(...args),
    ROLE_PERMISSIONS: actual.ROLE_PERMISSIONS || {
      superadmin: ['manage:system', 'manage:network', 'manage:people', 'manage:fellowships'],
    },
  };
});

const mockSupabaseFrom = vi.fn();
const mockSupabaseRpc = vi.fn();
const mockGetSession = vi.fn(() => Promise.resolve({ data: { session: null } }));

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: (...args) => mockGetSession(...args),
    },
    from: (...args) => mockSupabaseFrom(...args),
    rpc: (...args) => mockSupabaseRpc(...args),
  },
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

import { Header } from '../features/main/components/Header';
import { NetworkAdminDashboard } from '../features/network/components/admin/NetworkAdminDashboard';
import { NetworkContact } from '../features/network/components/NetworkContact';
import { NetworkSection } from '../features/network/components/NetworkSection';
import { useNetworkCms, invalidateNetworkCms } from '../features/network/hooks/useNetworkData';
import { PeopleSection } from '../features/people/PeopleSection';
import { fetchPeople } from '../features/people/peopleService';
import { validateApplication, validateContact } from '../features/network/networkSchema';

describe('Wave 3 Red Flags — Network, People, Fellowships, Header, Home, About', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    invalidateNetworkCms();
    window.alert = vi.fn();
    window.confirm = vi.fn(() => true);
    window.history.replaceState({}, '', '/');
    mockHasPermission.mockReturnValue(false);
    mockUseAuth.mockReturnValue({
      user: null,
      userProfile: null,
      loading: false,
      disabledPermissions: [],
      togglePermission: mockTogglePermission,
      hasPermission: mockHasPermission,
    });
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. [Header.jsx:253] Header must NOT crash when authenticated user has no email and no full_name', () => {
    expect(() => {
      const { container } = render(
        <Header
          activeSection="home"
          currentView="home"
          onNavigate={vi.fn()}
          user={{ id: 'u-no-email', email: null }}
          userProfile={{ role: 'student' }}
          onLogout={vi.fn()}
          lang="en"
          toggleLanguage={vi.fn()}
        />
      );
      fireEvent.click(container.querySelector('.user-profile-dropdown-container'));
    }).not.toThrow();
  });

  it('2. [Header.jsx:664] User with "manage:fellowships" (not "manage:people") should see Manage Fellowships link', () => {
    mockHasPermission.mockImplementation((p) => p === 'manage:fellowships');
    const { container } = render(
      <Header
        activeSection="home"
        currentView="home"
        onNavigate={vi.fn()}
        user={{ id: 'u2', email: 'fellowmgr@climamedix.org' }}
        userProfile={{ full_name: 'Fellowship Manager', role: 'admin' }}
        onLogout={vi.fn()}
        lang="en"
        toggleLanguage={vi.fn()}
      />
    );

    fireEvent.click(container.querySelector('.user-profile-dropdown-container'));
    const links = screen.queryAllByText('Manage Fellowships');
    expect(links.length).toBeGreaterThan(0);
  });

  it('3. [NetworkAdminDashboard.jsx:93] Overview tab must NOT crash when API returns 200 with missing stats fields', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    });

    const { container } = render(<NetworkAdminDashboard lang="en" />);
    await waitFor(() => {
      // Should render gracefully (error notice or fallback zeros), never crash or stay blank
      expect(container.textContent).not.toBe('');
      expect(screen.queryByRole('alert') || screen.queryByText(/Total|Pending|Could not load/i)).toBeTruthy();
    });
  });

  it('4. [NetworkAdminDashboard.jsx:186] Application linkedin_url and cv_url must reject javascript: URIs', async () => {
    window.history.replaceState({}, '', '/admin/network?tab=applications');
    globalThis.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        applications: [
          {
            id: 'app-xss-1',
            full_name: 'Attacker',
            email: 'attacker@example.com',
            country: 'EG',
            city: 'Cairo',
            professional_category: 'researcher',
            healthcare_specialty: 'Public Health',
            institution: 'Test Uni',
            current_position: 'Researcher',
            areas_of_interest: ['climate_health'],
            why_join: 'Testing XSS',
            linkedin_url: 'javascript:alert(1)',
            cv_url: 'javascript:alert(2)',
            status: 'pending',
            submitted_at: '2026-01-01T00:00:00Z',
          },
        ],
      }),
    });

    render(<NetworkAdminDashboard lang="en" />);
    const detailsBtn = await screen.findByText('Details');
    fireEvent.click(detailsBtn);

    const openLinks = screen.queryAllByRole('link', { name: 'Open' });
    for (const a of openLinks) {
      expect((a.getAttribute('href') || '').trim().toLowerCase()).not.toMatch(/^javascript:/);
    }
  });

  it('5. [NetworkAdminDashboard.jsx:394] Message status update failure must display an error to the admin', async () => {
    window.history.replaceState({}, '', '/admin/network?tab=messages');
    globalThis.fetch
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          messages: [
            {
              id: 'msg-1',
              subject: 'Hello',
              full_name: 'Sender',
              email: 'sender@example.com',
              message: 'Test body',
              status: 'unread',
              created_at: '2026-01-01T00:00:00Z',
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        json: async () => ({ error: 'DB write failed' }),
      });

    render(<NetworkAdminDashboard lang="en" />);
    const markReadBtn = await screen.findByRole('button', { name: 'Mark read' });
    fireEvent.click(markReadBtn);

    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeInTheDocument();
    });
  });

  it('6. [NetworkContact.jsx:148] CMS linkedinUrl and instagramUrl must reject javascript: URIs', async () => {
    mockSupabaseFrom.mockReturnValue({
      select: vi.fn().mockResolvedValue({
        data: [
          {
            section_key: 'contact',
            content_en: {
              title: 'Contact',
              intro: 'Intro',
              email: 'info@climamedix.org',
              linkedinUrl: 'javascript:alert(1)',
              instagramUrl: 'javascript:alert(2)',
            },
            content_ar: {},
          },
        ],
        error: null,
      }),
    });

    const { container } = render(<NetworkContact lang="en" />);
    await waitFor(() => {
      expect(container.querySelector('a[href^="mailto:"]')).toBeTruthy();
    });

    const anchors = Array.from(container.querySelectorAll('a[href]'));
    for (const a of anchors) {
      expect((a.getAttribute('href') || '').trim().toLowerCase()).not.toMatch(/^javascript:/);
    }
  });

  it('7. [useNetworkData.js:20] Transient CMS fetch failure must NOT permanently poison module cache with empty object', async () => {
    let callCount = 0;
    mockSupabaseFrom.mockImplementation(() => ({
      select: vi.fn().mockImplementation(() => {
        callCount += 1;
        if (callCount === 1) {
          return Promise.resolve({ data: null, error: { message: 'Temporary outage' } });
        }
        return Promise.resolve({
          data: [{ section_key: 'home', content_en: { heroTitle: 'Recovered Title' }, content_ar: {} }],
          error: null,
        });
      }),
    }));

    function Probe() {
      const content = useNetworkCms();
      return <div data-testid="hero">{content('home', 'en').heroTitle}</div>;
    }

    const first = render(<Probe />);
    await waitFor(() => expect(callCount).toBe(1));
    first.unmount();

    // Remount after backend recovers: cache should NOT have poisoned itself with {}
    render(<Probe />);
    await waitFor(() => {
      expect(callCount).toBeGreaterThanOrEqual(2);
    });
  });

  it('8. [PeopleSection.jsx:21] Network failure when loading people must show an error, not the empty-list message', async () => {
    globalThis.fetch.mockRejectedValue(new Error('Network down'));

    render(
      <PeopleSection
        kind="team"
        lang="en"
        title="Our Team"
        emptyText="No team members added yet."
      />
    );

    await waitFor(() => {
      expect(screen.queryByText('Loading...')).not.toBeInTheDocument();
    });
    expect(screen.queryByText('No team members added yet.')).not.toBeInTheDocument();
  });

  it('9. [peopleService.js:29] Supabase 404 fallback error must reject instead of silently returning []', async () => {
    globalThis.fetch.mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({}),
    });

    const chain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockImplementation(() => chain),
      then: (resolve) => resolve({ data: null, error: { message: 'DB error' } }),
    };
    mockSupabaseFrom.mockReturnValue(chain);

    await expect(fetchPeople({ kind: 'team' })).rejects.toThrow();
  });

  it('10. [NetworkSection.jsx:77] Rendering NetworkSection with null/undefined view must NOT throw', () => {
    expect(() => {
      render(<NetworkSection view={null} lang="en" navigate={vi.fn()} />);
    }).not.toThrow();
  });

  it('11. [networkSchema.js:62,110] validateApplication(null) and validateContact(null) must NOT throw', () => {
    expect(() => validateApplication(null)).not.toThrow();
    expect(() => validateContact(null)).not.toThrow();
  });
});
