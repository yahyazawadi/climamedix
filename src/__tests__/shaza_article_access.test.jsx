import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';
import { ArticleEditorPage } from '../features/news-blog/components/ArticleEditorPage';
import { NewsFeed } from '../features/news-blog/components/NewsFeed';
import { evaluatePermission } from '../features/auth/hooks/useAuth';
import { toShortArticleId, resolveArticleFilter } from '../features/news-blog/services/articleService';

const SHAZA_USER = {
  id: '9ea2b099-4f12-4d16-8ca3-9b5b99865b7d',
  email: 'shazabusiness0@gmail.com',
};

let currentAuth = {
  user: SHAZA_USER,
  userProfile: {
    ...SHAZA_USER,
    full_name: 'Shaza Alsoufi',
    role: 'admin',
    custom_permissions: [],
  },
  hasPermission: (perm) => evaluatePermission(perm, 'admin', []),
  loading: false,
};

vi.mock('../features/auth/hooks/useAuth', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useAuth: () => currentAuth,
  };
});

vi.mock('../utils/s3Client', () => ({
  uploadFileToR2: vi.fn().mockResolvedValue('https://cdn.climamedix.org/article_thumbnails/test.webp'),
}));

vi.mock('../features/shared/components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange, placeholder }) => (
    <textarea
      data-testid="editor-textarea"
      placeholder={placeholder}
      value={value}
      onInput={(e) => onChange(e.target.value)}
    />
  ),
}));

const mockInsert = vi.fn().mockResolvedValue({ error: null });
const mockDeleteEq = vi.fn().mockResolvedValue({ error: null });
const mockSingle = vi.fn().mockResolvedValue({
  data: {
    id: 'art-existing-1',
    title_ar: 'مقال قديم',
    title_en: 'Old Article',
    content_ar: '<p>محتوى قديم</p>',
    category: 'climate_health',
    author_name: 'Other Author',
    created_by: 'other-user-id',
    published_at: '2026-09-17T12:00:00.000Z',
  },
  error: null,
});

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: vi.fn((table) => {
      if (table === 'news_articles') {
        return {
          insert: mockInsert,
          delete: vi.fn(() => ({ eq: mockDeleteEq })),
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: mockSingle,
            })),
          })),
        };
      }
      if (table === 'article_reactions' || table === 'article_comments') {
        return {
          delete: vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) })),
        };
      }
      return {};
    }),
  },
}));

describe('Shaza Alsoufi (shazabusiness0@gmail.com) Article Writing, Date & Delete Access', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', '/write-article');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    currentAuth = {
      user: SHAZA_USER,
      userProfile: {
        ...SHAZA_USER,
        full_name: 'Shaza Alsoufi',
        role: 'admin',
        custom_permissions: [],
      },
      hasPermission: (perm) => evaluatePermission(perm, 'admin', []),
      loading: false,
    };
  });

  it('grants write:articles and manage:any_article for her admin role', () => {
    expect(evaluatePermission('write:articles', 'admin', [])).toBe(true);
    expect(evaluatePermission('manage:any_article', 'admin', [])).toBe(true);
  });

  it('also grants write:articles if downgraded to user with custom_permissions: ["write:articles"]', () => {
    expect(evaluatePermission('write:articles', 'user', ['write:articles'])).toBe(true);
    expect(evaluatePermission('manage:any_article', 'user', ['write:articles'])).toBe(false);
  });

  it('opens ArticleEditorPage, sets publish date (2026-11-30), and submits an article as shazabusiness0@gmail.com', async () => {
    const onNavigate = vi.fn();
    render(<ArticleEditorPage lang="ar" onNavigate={onNavigate} />);

    expect(screen.getByText('كتابة مقال جديد')).toBeInTheDocument();
    expect(screen.queryByText('غير مصرح بالوصول')).toBeNull();

    fireEvent.input(screen.getByPlaceholderText('عنوان المقال بالعربية...'), {
      target: { value: 'مقال تجريبي لشذا' },
    });
    fireEvent.input(screen.getByTestId('editor-textarea'), {
      target: { value: '<p>محتوى المقال التجريبي</p>' },
    });

    const dateInput = document.querySelector('input[type="date"]');
    fireEvent.change(dateInput, { target: { value: '2026-11-30' } });

    fireEvent.click(screen.getByRole('button', { name: /نشر المقال/i }));

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledWith([
        expect.objectContaining({
          title_ar: 'مقال تجريبي لشذا',
          content_ar: '<p>محتوى المقال التجريبي</p>',
          published_at: '2026-11-30T12:00:00.000Z',
          created_by: SHAZA_USER.id,
        }),
      ]);
    });
  });

  it('allows Shaza (admin / manage:any_article) to delete an existing article from ArticleEditorPage', async () => {
    window.history.pushState({}, '', '/write-article?id=art-existing-1');
    const onNavigate = vi.fn();
    render(<ArticleEditorPage lang="ar" onNavigate={onNavigate} />);

    const deleteBtn = await screen.findByRole('button', { name: /حذف المقال/i });
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(mockDeleteEq).toHaveBeenCalledWith('id', 'art-existing-1');
      expect(onNavigate).toHaveBeenCalledWith('news');
    });
  });

  it('shows Write New Article & Delete buttons in NewsFeed only to authorized users', () => {
    const sampleArticles = [
      { id: 'a1', title: 'Own Article', category: 'المناخ والصحة', created_by: SHAZA_USER.id },
      { id: 'a2', title: 'Other Article', category: 'المناخ والصحة', created_by: 'other-user-id' },
    ];
    const onCreate = vi.fn();
    const onDelete = vi.fn();

    // 1. Admin (Shaza): sees Write New Article + Delete on both articles
    const { rerender } = render(
      <NewsFeed
        articles={sampleArticles}
        lang="ar"
        user={SHAZA_USER}
        hasPermission={(perm) => evaluatePermission(perm, 'admin', [])}
        onReadArticle={vi.fn()}
        onEditArticle={vi.fn()}
        onCreateArticle={onCreate}
        onDeleteArticle={onDelete}
      />
    );
    expect(screen.getByRole('button', { name: /كتابة مقال جديد/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /حذف المقال/i })).toHaveLength(2);

    // 2. Author with only write:articles: sees Write New Article + Delete ONLY on own article
    rerender(
      <NewsFeed
        articles={sampleArticles}
        lang="ar"
        user={SHAZA_USER}
        hasPermission={(perm) => evaluatePermission(perm, 'user', ['write:articles'])}
        onReadArticle={vi.fn()}
        onEditArticle={vi.fn()}
        onCreateArticle={onCreate}
        onDeleteArticle={onDelete}
      />
    );
    expect(screen.getByRole('button', { name: /كتابة مقال جديد/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /حذف المقال/i })).toHaveLength(1);

    // 3. Regular user (no article permissions): sees NEITHER Write New Article NOR Delete
    rerender(
      <NewsFeed
        articles={sampleArticles}
        lang="ar"
        user={SHAZA_USER}
        hasPermission={(perm) => evaluatePermission(perm, 'user', [])}
        onReadArticle={vi.fn()}
        onEditArticle={vi.fn()}
        onCreateArticle={onCreate}
        onDeleteArticle={onDelete}
      />
    );
    expect(screen.queryByRole('button', { name: /كتابة مقال جديد/i })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /حذف المقال/i })).toHaveLength(0);
  });

  it('shortens UUIDs to 7 chars and resolves 7-char hex prefixes to UUID range queries', () => {
    expect(toShortArticleId('95ce5bad-8ef0-407d-9b7f-4011d61d3573')).toBe('95ce5ba');
    expect(toShortArticleId('art-123')).toBe('art-123');

    const mockChain = {
      gte: vi.fn().mockReturnThis(),
      lte: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
    };

    resolveArticleFilter(mockChain, '95ce5ba');
    expect(mockChain.gte).toHaveBeenCalledWith('id', '95ce5ba0-0000-0000-0000-000000000000');
    expect(mockChain.lte).toHaveBeenCalledWith('id', '95ce5baf-ffff-ffff-ffff-ffffffffffff');
    expect(mockChain.limit).toHaveBeenCalledWith(1);

    resolveArticleFilter(mockChain, '95ce5bad-8ef0-407d-9b7f-4011d61d3573');
    expect(mockChain.eq).toHaveBeenCalledWith('id', '95ce5bad-8ef0-407d-9b7f-4011d61d3573');
  });
});
