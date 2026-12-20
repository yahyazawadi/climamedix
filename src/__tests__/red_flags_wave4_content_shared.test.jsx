import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';
import '@testing-library/jest-dom';

// Cleanly mock heavy / external dependencies
vi.mock('../features/shared/components/AmbientParticles', () => ({
  AmbientParticles: () => null,
}));

vi.mock('../features/learning-hub/components/player/CustomVideoPlayer', () => ({
  CustomVideoPlayer: ({ videoUrl }) => <div data-testid="mock-video-player">{videoUrl}</div>,
}));

vi.mock('../features/shared/components/CustomAudioPlayer', () => ({
  CustomAudioPlayer: ({ src }) => <div data-testid="mock-audio-player">{src}</div>,
}));

vi.mock('../features/news-blog/components/NewsMap', () => ({
  NewsMap: () => <div data-testid="mock-news-map" />,
}));

vi.mock('gsap', () => {
  const noop = () => {};
  const ctxObj = { revert: noop };
  return {
    default: {
      fromTo: noop,
      to: noop,
      from: noop,
      set: noop,
      context: (fn) => {
        if (typeof fn === 'function') fn();
        return ctxObj;
      },
    },
  };
});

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

const mockSupabaseFrom = vi.fn();
vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: (...args) => mockSupabaseFrom(...args),
  },
}));

const mockCreateOpportunity = vi.fn(() => Promise.resolve({ id: 'opp-new' }));
vi.mock('../features/opportunities/services/opportunityService', () => ({
  createOpportunity: (...args) => mockCreateOpportunity(...args),
}));

const mockUseOpportunities = vi.fn(() => ({
  opportunities: [],
  loading: false,
  error: null,
  refreshOpportunities: vi.fn(),
}));
vi.mock('../features/opportunities/hooks/useOpportunities', () => ({
  useOpportunities: (...args) => mockUseOpportunities(...args),
}));

import { RichTextRenderer } from '../features/shared/components/RichTextRenderer';
import { ShareActionButtons } from '../features/shared/components/ShareActionButtons';
import { DatePicker } from '../features/shared/components/DatePicker';
import { CustomSelect } from '../features/shared/components/CustomSelect';
import { NewsPage } from '../features/news-blog/components/NewsPage';
import { NewsFeed } from '../features/news-blog/components/NewsFeed';
import { HomeNewsWidget } from '../features/news-blog/components/HomeNewsWidget';
import { EventsCalendar } from '../features/events/components/EventsCalendar';
import { CalendarSidebarWidget } from '../features/events/components/CalendarSidebarWidget';
import { OpportunitiesPage } from '../features/opportunities/components/OpportunitiesPage';

function makeChain(result) {
  const chain = {
    select: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => Promise.resolve(result)),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  return chain;
}

describe('Wave 4 Red Flags — Content & Shared Components (must FAIL on real bugs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.alert = vi.fn();
    window.scrollTo = vi.fn();
    mockHasPermission.mockReturnValue(false);
    mockUseAuth.mockReturnValue({
      user: null,
      userProfile: null,
      loading: false,
      hasPermission: mockHasPermission,
    });
    mockSupabaseFrom.mockReturnValue(makeChain({ data: [], error: null }));
    mockUseOpportunities.mockReturnValue({
      opportunities: [],
      loading: false,
      error: null,
      refreshOpportunities: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // 1. RichTextRenderer — XSS: <script> & inline onerror attribute rendered unsanitized
  it('RF1: RichTextRenderer must strip <script> tags and inline event handler attributes (onerror)', () => {
    const dirty = '<p>Safe text</p><script>window.__xss=1</script><img src="x" onerror="alert(1)" />';
    const { container } = render(<RichTextRenderer html={dirty} lang="en" />);

    expect(container.querySelector('script')).toBeNull();
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img.getAttribute('onerror')).toBeNull();
  });

  // 2. RichTextRenderer — XSS: javascript: URL rendered in anchor href
  it('RF2: RichTextRenderer must strip javascript: protocol URLs from anchor href', () => {
    const dirty = '<a href="javascript:alert(1)">Click me</a>';
    const { container } = render(<RichTextRenderer html={dirty} lang="en" />);

    const link = container.querySelector('a');
    expect(link).not.toBeNull();
    expect(link.getAttribute('href') || '').not.toMatch(/^\s*javascript:/i);
  });

  // 3. ShareActionButtons — synchronous crash when navigator.clipboard is unavailable
  it('RF3: ShareActionButtons copy link must not throw when navigator.clipboard is undefined', () => {
    const original = navigator.clipboard;
    const errors = [];
    const onError = (event) => {
      event.preventDefault();
      errors.push(event.error || event.message);
    };
    window.addEventListener('error', onError);
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    });
    try {
      render(<ShareActionButtons lang="en" title="Test" url="https://example.com" />);
      const copyBtn = screen.getByTitle('Copy Link');
      fireEvent.click(copyBtn);
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener('error', onError);
      Object.defineProperty(navigator, 'clipboard', {
        value: original,
        configurable: true,
      });
    }
  });

  // 4. ShareActionButtons — optimistically shows copied checkmark when writeText rejects
  it('RF4: ShareActionButtons must not mark link as copied when clipboard.writeText rejects', async () => {
    const original = navigator.clipboard;
    const writeText = vi.fn(() => Promise.reject(new Error('Permission denied')));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    try {
      const { container } = render(
        <ShareActionButtons lang="en" title="Test" url="https://example.com" />
      );
      fireEvent.click(screen.getByTitle('Copy Link'));
      await Promise.resolve();
      await Promise.resolve();

      // Green checkmark SVG (#15b47a) must NOT appear on rejection
      const checkSvg = container.querySelector('svg[stroke="#15b47a"]');
      expect(checkSvg).toBeNull();
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: original,
        configurable: true,
      });
    }
  });

  // 5. NewsPage — swallowed Supabase fetch error shows empty state instead of error UI
  it('RF5: NewsPage must display an error message when Supabase fetch fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSupabaseFrom.mockReturnValue(
      makeChain({ data: null, error: { message: 'Database unavailable' } })
    );

    render(<NewsPage lang="en" onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.queryByText('Loading...')).toBeNull();
    });

    expect(screen.getByText(/error|failed|unavailable|retry/i)).toBeInTheDocument();
  });

  // 6. NewsPage — malformed published_at renders "Invalid Date"
  it('RF6: NewsPage must not render "Invalid Date" when published_at is malformed', async () => {
    mockSupabaseFrom.mockReturnValue(
      makeChain({
        data: [
          {
            id: 'art-1',
            title_ar: 'مقال',
            title_en: 'Test Article',
            content_ar: 'محتوى',
            content_en: 'Content body',
            category: 'research',
            published_at: 'not-a-valid-date',
            author_name: 'Dr. Ali',
          },
        ],
        error: null,
      })
    );

    const { container } = render(<NewsPage lang="en" onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText('Test Article')).toBeInTheDocument();
    });

    expect(container.textContent).not.toContain('Invalid Date');
  });

  // 7. HomeNewsWidget — swallowed Supabase error silently renders null
  it('RF7: HomeNewsWidget must render an error indicator when Supabase fetch fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mockSupabaseFrom.mockReturnValue(
      makeChain({ data: null, error: { message: 'Network timeout' } })
    );

    const { container } = render(<HomeNewsWidget lang="en" onNavigate={vi.fn()} />);

    await waitFor(() => {
      expect(mockSupabaseFrom).toHaveBeenCalledWith('news_articles_accessible');
    });

    expect(container.textContent).toMatch(/error|failed|unavailable/i);
  });

  // 8. NewsFeed — undefined === undefined bug grants canEdit when user.id and art.created_by are both missing
  it('RF8: NewsFeed must not grant edit access when both user.id and article.created_by are undefined', () => {
    const articles = [
      { id: 'art-99', title: 'Anonymous Article', category: 'research' },
    ];
    render(
      <NewsFeed
        articles={articles}
        lang="en"
        user={{}}
        hasPermission={(p) => p === 'write:articles'}
        onReadArticle={vi.fn()}
        onEditArticle={vi.fn()}
      />
    );

    expect(screen.queryByTitle(/edit/i)).toBeNull();
  });

  // 9. NewsFeed — null entry in articles array crashes component
  it('RF9: NewsFeed must not crash when articles array contains null elements', () => {
    const articles = [null, { id: 'art-1', title: 'Valid Article', category: 'research' }];
    expect(() =>
      render(<NewsFeed articles={articles} lang="en" onReadArticle={vi.fn()} />)
    ).not.toThrow();
  });

  // 10. CalendarSidebarWidget — swallowed Supabase error shows no error UI
  it('RF10: CalendarSidebarWidget must show an error message when Supabase fetch fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockSupabaseFrom.mockReturnValue(
      makeChain({ data: null, error: { message: 'Supabase down' } })
    );

    render(<CalendarSidebarWidget lang="en" onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByText('Events'));

    await waitFor(() => {
      expect(mockSupabaseFrom).toHaveBeenCalledWith('events');
    });

    expect(screen.getByText(/error|failed|unavailable/i)).toBeInTheDocument();
  });

  // 11. CalendarSidebarWidget + EventsCalendar — missing onRegisterEvent throws TypeError on click
  it('RF11: EventsCalendar inside CalendarSidebarWidget must not throw TypeError when clicking Register Now', async () => {
    const errors = [];
    const onError = (event) => {
      event.preventDefault();
      errors.push(event.error || event.message);
    };
    window.addEventListener('error', onError);
    mockSupabaseFrom.mockReturnValue(
      makeChain({
        data: [
          {
            id: 'evt-1',
            title_en: 'Climate Summit',
            event_date: '2026-07-15T10:00:00Z',
            time: '10:00 AM',
            type_en: 'Summit',
            description_en: 'Annual summit',
          },
        ],
        error: null,
      })
    );

    try {
      render(<CalendarSidebarWidget lang="en" onNavigate={vi.fn()} />);
      fireEvent.click(screen.getByText('Events'));

      const registerBtn = await screen.findByRole('button', { name: /register now/i });
      fireEvent.click(registerBtn);
      expect(errors).toEqual([]);
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  // 12. EventsCalendar — hardcoded July 2026 default month/year instead of current date
  it('RF12: EventsCalendar must default calendar view to the current month and year', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));

    render(<EventsCalendar events={[]} isArabic={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Calendar View' }));

    expect(screen.getByText('December 2026')).toBeInTheDocument();
  });

  // 13. EventsCalendar — clickable event day cells are non-focusable <div> elements
  it('RF13: EventsCalendar event day cells must be keyboard accessible (button role or tabIndex)', () => {
    const events = [
      { id: 'evt-1', title: 'Workshop', date: '2026-12-15', desc: 'Details' },
    ];
    render(<EventsCalendar events={events} isArabic={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Calendar View' }));

    const day15 = screen.getByText('15');
    const isInteractive =
      day15.tagName === 'BUTTON' ||
      day15.getAttribute('role') === 'button' ||
      (day15.hasAttribute('tabindex') && Number(day15.getAttribute('tabindex')) >= 0);

    expect(isInteractive).toBe(true);
  });

  // 14. OpportunitiesPage — apply_link allows dangerous javascript: protocol URL
  it('RF14: OpportunitiesPage must reject javascript: protocol URLs in apply_link on submit', async () => {
    mockHasPermission.mockImplementation((perm) => perm === 'write:opportunities');

    render(<OpportunitiesPage lang="en" onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /post new opportunity/i }));

    fireEvent.change(screen.getByPlaceholderText('مثال: زمالة أبحاث صحة المناخ'), {
      target: { value: 'Valid Title' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://example.com/apply'), {
      target: { value: 'javascript:alert(1)' },
    });

    const form = screen.getByRole('button', { name: /publish opportunity/i }).closest('form');
    fireEvent.submit(form);

    await Promise.resolve();
    expect(mockCreateOpportunity).not.toHaveBeenCalled();
  });

  // 15. OpportunitiesPage — whitespace-only title_ar bypasses validation
  it('RF15: OpportunitiesPage must reject whitespace-only title_ar on submit', async () => {
    mockHasPermission.mockImplementation((perm) => perm === 'write:opportunities');

    render(<OpportunitiesPage lang="en" onNavigate={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /post new opportunity/i }));

    fireEvent.change(screen.getByPlaceholderText('مثال: زمالة أبحاث صحة المناخ'), {
      target: { value: '   ' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://example.com/apply'), {
      target: { value: 'https://example.com/apply' },
    });

    const form = screen.getByRole('button', { name: /publish opportunity/i }).closest('form');
    fireEvent.submit(form);

    await Promise.resolve();
    expect(mockCreateOpportunity).not.toHaveBeenCalled();
  });

  // 16. DatePicker — required prop is completely ignored
  it('RF16: DatePicker must expose required or aria-required="true" when required prop is true', () => {
    render(<DatePicker value="" onChange={vi.fn()} lang="en" required={true} id="dob" />);
    const trigger = document.getElementById('dob');
    expect(trigger).not.toBeNull();
    const isMarkedRequired =
      trigger.hasAttribute('required') || trigger.getAttribute('aria-required') === 'true';
    expect(isMarkedRequired).toBe(true);
  });

  // 17. DatePicker — "Today" button only changes viewed month, does not select today's date
  it('RF17: DatePicker "Today" button must select today\'s date via onChange', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T12:00:00Z'));

    const onChange = vi.fn();
    render(<DatePicker value="2020-01-01" onChange={onChange} lang="en" id="dob" />);

    fireEvent.click(document.getElementById('dob'));
    fireEvent.click(screen.getByRole('button', { name: 'Today' }));

    expect(onChange).toHaveBeenCalledWith('2026-12-20');
  });

  // 18. CustomSelect — Escape key does not close the open dropdown
  it('RF18: CustomSelect must close the dropdown when Escape is pressed', () => {
    render(
      <CustomSelect
        value="a"
        onChange={vi.fn()}
        options={[
          { value: 'a', label: 'Option A' },
          { value: 'b', label: 'Option B' },
        ]}
        dir="ltr"
      />
    );

    const trigger = screen.getByRole('button', { expanded: false });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(trigger, { key: 'Escape' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  // 19. CustomSelect — dropdown options lack role="listbox" and role="option"
  it('RF19: CustomSelect dropdown must expose listbox and option ARIA roles', () => {
    render(
      <CustomSelect
        value="a"
        onChange={vi.fn()}
        options={[
          { value: 'a', label: 'Option A' },
          { value: 'b', label: 'Option B' },
        ]}
        dir="ltr"
      />
    );

    fireEvent.click(screen.getByRole('button', { expanded: false }));

    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});
