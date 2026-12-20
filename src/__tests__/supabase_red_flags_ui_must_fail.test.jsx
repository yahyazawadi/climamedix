import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, waitFor } from '@testing-library/preact';
import { h } from 'preact';

/**
 * INTENTIONALLY RED-FLAG UI CONTRACT TESTS
 * ----------------------------------------
 * Every test here asserts the CORRECT, SAFE UI behavior against current
 * production components when Supabase returns RLS 42501 / network errors.
 *
 * When a test FAILS, it is exposing a real UI bug (phantom optimistic update,
 * swallowed RLS error with no error banner, or unhandled promise rejection).
 */

const { mockSupabase } = vi.hoisted(() => ({
  mockSupabase: {
    auth: {
      getUser: vi.fn(),
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    from: vi.fn(),
    rpc: vi.fn(),
  },
}));

vi.mock('../utils/supabaseClient', () => ({ supabase: mockSupabase }));
vi.mock('../features/shared/components/AmbientParticles', () => ({ AmbientParticles: () => null }));
vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'u-1', email: 'admin@climamedix.org' },
    userProfile: { id: 'u-1', role: 'admin', full_name: 'Admin' },
    hasPermission: () => true,
    loading: false,
  }),
}));

import { ArticleReaderPage } from '../features/news-blog/components/ArticleReaderPage';
import { CertificateAuditDashboard } from '../features/admin/components/CertificateAuditDashboard';
import { JoinUsPage } from '../features/join-us/JoinUsPage';
import { SliderManagerPage } from '../features/admin/components/SliderManagerPage';

function makeChain(result) {
  const chain = {
    select: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    delete: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    lte: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    single: vi.fn(() => Promise.resolve(result)),
    maybeSingle: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('RED FLAGS — UI Supabase Bugs (expected to FAIL right now)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('alert', vi.fn());
    vi.stubGlobal('confirm', vi.fn(() => true));
    window.scrollTo = vi.fn();
    window.history.replaceState({}, '', '/article?id=11111111-1111-4111-8111-111111111111');
  });

  // 23. ArticleReaderPage.jsx:140-149 — Optimistic like never checks { error } or rolls back
  it('RED FLAG 23 [PHANTOM LIKE]: ArticleReaderPage must NOT increment likes_count when article_reactions insert fails with RLS 42501', async () => {
    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: { id: 'u-1' } }, error: null });
    mockSupabase.rpc.mockResolvedValue({ data: null, error: null });
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'news_articles_accessible') {
        return makeChain({
          data: {
            id: '11111111-1111-4111-8111-111111111111',
            title_en: 'Test Article',
            title_ar: 'مقال تجريبي',
            content_en: '<p>Body</p>',
            published_at: '2026-01-01T00:00:00Z',
            likes_count: 5,
            views_count: 10,
            created_by: 'author-1',
          },
          error: null,
        });
      }
      if (table === 'article_reactions') {
        return {
          select: vi.fn(() => makeChain({ data: null, error: null })),
          insert: vi.fn(() => Promise.resolve({ data: null, error: { code: '42501', message: 'permission denied' } })),
          delete: vi.fn(() => makeChain({ data: null, error: { code: '42501', message: 'permission denied' } })),
        };
      }
      return makeChain({ data: null, error: null });
    });

    const { container } = render(<ArticleReaderPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.textContent).toContain('Test Article'));

    const likeBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent.includes('5'));
    expect(likeBtn).toBeTruthy();
    fireEvent.click(likeBtn);
    // Let handleToggleLike's async getUser() + insert() settle
    await new Promise((r) => setTimeout(r, 40));

    expect(likeBtn.textContent).toContain('5');
    expect(likeBtn.textContent).not.toContain('6');
  });

  // 24. ArticleReaderPage.jsx:69 — increment_article_view RPC has no .catch()
  it('RED FLAG 24 [UNHANDLED REJECT]: ArticleReaderPage must catch rejected increment_article_view RPC calls', async () => {
    const unhandled = [];
    const onUnhandled = (reason) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    mockSupabase.auth.getUser.mockResolvedValue({ data: { user: null }, error: null });
    mockSupabase.rpc.mockRejectedValue(new Error('rpc failed'));
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'news_articles_accessible') {
        return makeChain({
          data: {
            id: '11111111-1111-4111-8111-111111111111',
            title_en: 'RPC Article',
            title_ar: 'مقال',
            content_en: '<p>Hi</p>',
            published_at: '2026-01-01T00:00:00Z',
            likes_count: 1,
            views_count: 1,
          },
          error: null,
        });
      }
      return makeChain({ data: null, error: null });
    });

    try {
      const { container } = render(<ArticleReaderPage lang="en" onNavigate={vi.fn()} />);
      await waitFor(() => expect(container.textContent).toContain('RPC Article'));
      await new Promise((r) => setTimeout(r, 30));
      expect(unhandled).toHaveLength(0);
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });

  // 25. CertificateAuditDashboard.jsx:113 — loadRequests swallows RLS 42501 error silently
  it('RED FLAG 25 [SWALLOWED ERROR]: CertificateAuditDashboard must display an error message when certificate_requests fails with RLS 42501', async () => {
    mockSupabase.from.mockReturnValue(
      makeChain({ data: null, error: { code: '42501', message: 'permission denied for certificate_requests' } })
    );

    const { container } = render(<CertificateAuditDashboard lang="en" />);
    await waitFor(() => expect(mockSupabase.from).toHaveBeenCalledWith('certificate_requests'));
    await new Promise((r) => setTimeout(r, 30));

    expect(container.textContent).toMatch(/error|failed|denied|خطأ/i);
  });

  // 26. JoinUsPage.jsx:122 — fetchRequests swallows RLS 42501 error silently
  it('RED FLAG 26 [SWALLOWED ERROR]: JoinUsPage must display an error message when join_requests fails with RLS 42501', async () => {
    mockSupabase.from.mockReturnValue(
      makeChain({ data: null, error: { code: '42501', message: 'permission denied for join_requests' } })
    );

    const { container } = render(<JoinUsPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(mockSupabase.from).toHaveBeenCalledWith('join_requests'));
    await new Promise((r) => setTimeout(r, 30));

    expect(container.textContent).toMatch(/error|failed|denied|permission|خطأ/i);
  });

  // 27. SliderManagerPage.jsx:120-130 — optimistic add never rolls back on DB insert failure
  it('RED FLAG 27 [NO ROLLBACK]: SliderManagerPage must roll back optimistic slide when home_slider.insert() fails with RLS 42501', async () => {
    mockSupabase.from.mockImplementation((table) => {
      if (table === 'courses') {
        return makeChain({
          data: [{ id: 'c-1', title_en: 'Climate Course', title_ar: 'دورة', cover_image: 'https://img/c.jpg', created_at: '2026-01-01' }],
          error: null,
        });
      }
      if (table === 'home_slider') {
        return {
          select: vi.fn(() => makeChain({ data: [], error: null })),
          insert: vi.fn(() => Promise.resolve({ data: null, error: { code: '42501', message: 'permission denied for home_slider' } })),
        };
      }
      return makeChain({ data: [], error: null });
    });

    const { container, getAllByRole } = render(<SliderManagerPage lang="en" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.textContent).toContain('Climate Course'));

    const addButtons = getAllByRole('button').filter((b) => /add|slider|إضافة/i.test(b.textContent));
    expect(addButtons.length).toBeGreaterThan(0);
    fireEvent.click(addButtons[0]);

    await waitFor(() => {
      const confirmBtns = Array.from(document.querySelectorAll('button')).filter((b) =>
        /save|confirm|add to slider|إضافة|حفظ/i.test(b.textContent)
      );
      expect(confirmBtns.length).toBeGreaterThan(0);
      fireEvent.click(confirmBtns[confirmBtns.length - 1]);
    });

    await waitFor(() => expect(window.alert).toHaveBeenCalled());
    // Must NOT leave phantom slide in the Active Slider panel after insert failed
    // Count occurrences of 'Climate Course' — 1 is the source library card, 2+ means phantom slide stayed!
    const occurrences = (container.textContent.match(/Climate Course/g) || []).length;
    expect(occurrences).toBe(1);
  });
});
