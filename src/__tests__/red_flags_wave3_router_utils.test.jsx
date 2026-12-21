import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/preact';
import React from 'preact/compat';

// --- Mocks for AppRouter & AuthPage ---
const mockAuthState = {
  user: null,
  hasPermission: vi.fn(() => false),
  loading: false,
  signInWithOAuth: vi.fn(),
};

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('gsap', () => ({
  default: {
    fromTo: vi.fn(),
    from: vi.fn(),
  },
}));

vi.mock('../features/auth/InteractiveParticles', () => ({
  InteractiveParticles: () => <div data-testid="particles" />,
}));

vi.mock('../features/shared/components/GlassCard', () => ({
  GlassCard: ({ children, ...props }) => <div {...props}>{children}</div>,
}));

vi.mock('../features/main/components/NewHomePage', () => ({
  HomePage: () => <div data-testid="home-page">Home</div>,
  NewHomePage: () => <div data-testid="new-home-page">NewHome</div>,
}));

vi.mock('../features/admin/components/UserManagementDashboard', () => ({
  UserManagementDashboard: () => <div data-testid="admin-users-page">SECRET ADMIN USERS</div>,
}));

// Mock Supabase client for Pages Functions (hoisted for vi.mock factory)
const { mockSupabaseFrom, mockGetUser } = vi.hoisted(() => ({
  mockSupabaseFrom: vi.fn(),
  mockGetUser: vi.fn(),
}));
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: mockGetUser },
    from: mockSupabaseFrom,
  })),
}));

// Mock S3 SDK for s3Client.js
const mockS3Send = vi.fn().mockResolvedValue({});
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send(...args) {
      return mockS3Send(...args);
    }
  },
  PutObjectCommand: class {
    constructor(input) {
      this.input = input;
    }
  },
}));
vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn().mockResolvedValue('https://r2.example.com/signed'),
}));

import { AppRouter, getViewFromPath, isKnownPath, getPathFromView } from '../AppRouter';
import { AuthPage } from '../features/auth/AuthPage';
import { formatArticleContent, extractSnippet } from '../utils/contentFormatter';
import { uploadFileToR2 } from '../utils/s3Client';
import { parseTimestamp, splitCueIntoBroadcastLines, getActiveCue } from '../utils/subtitleParser';
import { matchEntityByShortOrFullId } from '../utils/shortId';
import { normalizeCountryName } from '../utils/geoUtils';
import { onRequest as middlewareOnRequest } from '../../functions/_middleware';
import { applicationAdminNoticeEmail, contactAdminEmail } from '../../functions/_lib/networkEmails';
import { onRequestPost as membershipPost } from '../../functions/api/network-membership';

describe('Wave 3 Red Flags — Router, Auth, Utils, and Functions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.user = null;
    mockAuthState.loading = false;
    mockAuthState.hasPermission.mockReturnValue(false);
    window.history.replaceState({}, '', '/');
    sessionStorage.clear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // 1. AppRouter.jsx — RBAC bypass via ?mock=1
  it('AppRouter: ProtectedRoute must NOT allow ?mock=1 query param to bypass RBAC on admin-users', async () => {
    window.history.replaceState({}, '', '/admin/users?mock=1');
    mockAuthState.hasPermission.mockReturnValue(false);

    render(
      <AppRouter
        currentView="admin-users"
        setCurrentView={vi.fn()}
        lang="en"
        setOpenedModal={vi.fn()}
        navigate={vi.fn()}
      />
    );

    // Wait briefly for lazy mock resolution
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('admin-users-page')).toBeNull();
  });

  // 2. AppRouter.jsx — getViewFromPath crashes on null/undefined
  it('AppRouter: getViewFromPath should not throw on null/undefined input', () => {
    expect(() => getViewFromPath(null)).not.toThrow();
    expect(() => isKnownPath(undefined)).not.toThrow();
  });

  // 3. AppRouter.jsx — getPathFromView allows path traversal / arbitrary slugs for network-focus
  it('AppRouter: getPathFromView must reject invalid or traversal network-focus slugs', () => {
    const path = getPathFromView('network-focus:../../etc/passwd');
    expect(path).not.toContain('..');
  });

  // 4. AppRouter.jsx — open redirect / cross-origin URL handling in AuthPage onAuthSuccess
  it('AppRouter: onAuthSuccess must reject protocol-relative //evil.com and cross-origin https://evil.com redirects', async () => {
    const pushSpy = vi.spyOn(window.history, 'pushState');
    sessionStorage.setItem('cm_auth_redirect', 'https://evil.com/admin/users?mock=1');

    mockAuthState.signInWithOAuth.mockResolvedValueOnce({ user: { id: 'u1' } });
    const setCurrentView = vi.fn();

    render(
      <AppRouter
        currentView="auth"
        setCurrentView={setCurrentView}
        lang="en"
        setOpenedModal={vi.fn()}
        navigate={vi.fn()}
      />
    );

    const btn = await screen.findByTestId('google-signin-btn');
    fireEvent.click(btn);
    await new Promise((r) => setTimeout(r, 30));

    // Must NOT navigate to the attacker-supplied path /admin/users?mock=1
    const pushedUrls = pushSpy.mock.calls.map((c) => String(c[2] || ''));
    expect(pushedUrls.some((u) => u.includes('/admin/users'))).toBe(false);
    expect(setCurrentView).not.toHaveBeenCalledWith('admin-users');
  });

  // 5. AuthPage.jsx — crash when OAuth rejects with null/undefined
  it('AuthPage: handleOAuth must not throw unhandled TypeError if signInWithOAuth rejects with null', async () => {
    mockAuthState.signInWithOAuth.mockRejectedValueOnce(null);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    let unhandledRejection = null;
    const handler = (err) => { unhandledRejection = err; };
    process.on('unhandledRejection', handler);

    render(<AuthPage lang="en" onAuthSuccess={vi.fn()} />);
    fireEvent.click(screen.getByTestId('google-signin-btn'));
    await new Promise((r) => setTimeout(r, 30));

    process.off('unhandledRejection', handler);
    consoleErrorSpy.mockRestore();

    expect(unhandledRejection).toBeNull();
  });

  // 6. contentFormatter.js — Stored XSS in HTML block input
  it('contentFormatter: formatArticleContent must sanitize dangerous HTML tags and event handlers in block HTML', () => {
    const html = formatArticleContent('<p><img src="x" onerror="alert(1)"><script>alert(2)</script>Hello</p>');
    expect(html.toLowerCase()).not.toContain('onerror');
    expect(html.toLowerCase()).not.toContain('<script');
  });

  // 7. contentFormatter.js — Stored XSS via javascript: markdown link
  it('contentFormatter: formatArticleContent must block javascript: URLs in markdown links', () => {
    const html = formatArticleContent('[Click me](javascript:alert(1))');
    expect(html.toLowerCase()).not.toContain('javascript:');
  });

  // 8. contentFormatter.js — Stored XSS via raw HTML inside markdown text
  it('contentFormatter: formatArticleContent must escape raw HTML inside plain markdown lines', () => {
    const html = formatArticleContent('Hello <img src=x onerror=alert(1)>');
    expect(html.toLowerCase()).not.toContain('<img');
  });

  // 9. contentFormatter.js — extractSnippet appends ellipsis to short text and leaks <script> body
  it('contentFormatter: extractSnippet must not append "..." when text fits within maxLength and must strip script content', () => {
    expect(extractSnippet('Short text', 120)).toBe('Short text');
    expect(extractSnippet('<script>alert(1)</script>Clean summary', 120)).not.toContain('alert(1)');
  });

  // 10. s3Client.js — Path traversal in folder parameter (now signed server-side via /api/r2-upload-url)
  it('s3Client: uploadFileToR2 must reject path traversal or require server-side signing without S3Client keys', async () => {
    const file = {
      name: 'cv.pdf',
      type: 'application/pdf',
      size: 1024,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    };

    await expect(uploadFileToR2(file, '../admin-secrets')).rejects.toThrow();
    expect(mockS3Send).not.toHaveBeenCalled();
  });

  // 11. s3Client.js — Missing file.name throws a clean validation Error (never a TypeError)
  it('s3Client: uploadFileToR2 rejects file without name cleanly instead of throwing TypeError', async () => {
    const file = {
      type: 'application/pdf',
      size: 1024,
      arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
    };

    await expect(uploadFileToR2(file, 'cvs')).rejects.toThrow('File type is not allowed for upload.');
  });

  // 12. subtitleParser.js — parseTimestamp turns '-00:01:00,000' into +60
  it('subtitleParser: parseTimestamp must not parse negative timestamp "-00:01:00,000" as positive +60s', () => {
    expect(parseTimestamp('-00:01:00,000')).toBeLessThanOrEqual(0);
  });

  // 13. subtitleParser.js — splitCueIntoBroadcastLines corrupts leading punctuation boundaries
  it('subtitleParser: splitCueIntoBroadcastLines must preserve sentence order when text starts with punctuation', () => {
    const cue = {
      id: '1',
      start: 0,
      end: 10,
      text: '. First sentence is moderately long to force splitting here. Second sentence follows right after.',
      isRtl: false,
    };
    const parts = splitCueIntoBroadcastLines(cue, 50, 5);
    expect(parts[parts.length - 1].text).not.toBe('.');
  });

  // 14. subtitleParser.js — getActiveCue binary search misses active overlapping cue
  it('subtitleParser: getActiveCue must find an active cue even when cues overlap', () => {
    const cues = [
      { id: '1', start: 0, end: 10, text: 'Long background cue' },
      { id: '2', start: 2, end: 4, text: 'Short overlay cue' },
      { id: '3', start: 12, end: 14, text: 'Later cue' },
    ];
    const active = getActiveCue(cues, 5);
    expect(active).not.toBeNull();
    expect(active.id).toBe('1');
  });

  // 15. shortId.js — hyphen-only or whitespace-only ID matches the first record in list
  it('shortId: matchEntityByShortOrFullId must return null for whitespace or hyphen-only ids', () => {
    const items = [{ id: 'abcdef12-3456-7890-abcd-ef1234567890', name: 'Secret Record' }];
    expect(matchEntityByShortOrFullId(items, '---')).toBeNull();
    expect(matchEntityByShortOrFullId(items, '   ')).toBeNull();
  });

  // 16. geoUtils.js — Arabic spelling without hamza ('اسرائيل') not normalized
  it('geoUtils: normalizeCountryName should normalize Arabic spelling without hamza ("اسرائيل")', () => {
    expect(normalizeCountryName('اسرائيل', true)).toBe('فلسطين');
  });

  // 17. functions/_middleware.js — Hostname substring spoofing via .includes()
  it('middleware: must NOT redirect unrelated hostnames that merely contain "climateaction.site"', async () => {
    const next = vi.fn().mockResolvedValue(new Response('ok', { status: 200 }));
    const res = await middlewareOnRequest({
      request: new Request('https://climateaction.site.attacker.example/login'),
      next,
    });

    expect(next).toHaveBeenCalled();
    expect(res.status).toBe(200);
  });

  // 18. functions/_lib/networkEmails.js — CRLF header injection in email subjects
  it('networkEmails: email subjects must strip CR/LF characters to prevent header injection', () => {
    const env = { PUBLIC_SITE_URL: 'https://climamedix.org' };
    const adminNotice = applicationAdminNoticeEmail(env, {
      full_name: 'Alice\r\nBcc: attacker@evil.com',
      email: 'alice@example.com',
      country: 'JO',
      city: 'Amman',
      professional_category: 'researcher',
      healthcare_specialty: 'Epidemiology',
      institution: 'Org',
      current_position: 'Lead',
      areas_of_interest: ['climate_health'],
    });
    const contactNotice = contactAdminEmail(env, {
      full_name: 'Bob',
      email: 'bob@example.com',
      subject: 'Hello\r\nBcc: attacker@evil.com',
      message: 'Test',
    });

    expect(adminNotice.subject).not.toMatch(/[\r\n]/);
    expect(contactNotice.subject).not.toMatch(/[\r\n]/);
  });

  // 19. functions/api/network-membership.js — cv_url origin check skipped when R2 URL env var is unset
  it('network-membership POST: must reject arbitrary external cv_url even when R2_PUBLIC_URL env var is unset', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'user@example.com' } },
      error: null,
    });

    const queryChain = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      insert: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: { id: 'm1', status: 'pending', email: 'user@example.com', full_name: 'Test' }, error: null }),
    };
    mockSupabaseFrom.mockReturnValue(queryChain);

    const request = new Request('https://climamedix.org/api/network-membership', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer valid-token',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        full_name: 'Test Applicant',
        country: 'JO',
        city: 'Amman',
        professional_category: 'researcher',
        healthcare_specialty: 'Climate Health',
        institution: 'University',
        current_position: 'Researcher',
        areas_of_interest: ['climate_health'],
        why_join: 'Interested in climate action.',
        cv_url: 'https://evil-attacker.example/malware.pdf',
      }),
    });

    const res = await membershipPost({
      request,
      env: {
        VITE_SUPABASE_URL: 'https://example.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service',
        // VITE_R2_PUBLIC_URL and R2_PUBLIC_URL intentionally omitted
      },
    });

    expect(res.status).toBe(422);
  });
});
