import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';
import fs from 'node:fs';
import path from 'node:path';

// ── Mocks for ArticleEditorPage ──────────────────────────────────────────────
const mockUpdate = vi.fn(() => ({ eq: vi.fn().mockResolvedValue({ error: null }) }));
const mockInsert = vi.fn().mockResolvedValue({ error: null });
const mockSelectSingle = vi.fn();

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({
    user: { id: 'author-1', email: 'author@climamedix.org' },
    userProfile: { role: 'admin', full_name: 'Author' },
    hasPermission: (p) => p === 'write:articles' || p === 'manage:any_article',
    authLoading: false,
  }),
}));

vi.mock('../utils/s3Client', () => ({
  uploadFileToR2: vi.fn().mockResolvedValue('https://cdn.climamedix.org/article_thumbnails/x.webp'),
}));

vi.mock('../utils/supabaseClient', () => ({
  supabase: {
    from: vi.fn((table) => {
      if (table === 'news_articles') {
        return {
          select: () => ({
            eq: () => ({ single: mockSelectSingle }),
            or: () => ({ single: mockSelectSingle }),
          }),
          update: mockUpdate,
          insert: mockInsert,
        };
      }
      return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
      };
    }),
  },
}));

vi.mock('../features/shared/components/RichTextEditor', () => ({
  RichTextEditor: ({ value, onChange }) => (
    <textarea
      data-testid="mock-editor"
      value={value}
      onInput={(e) => onChange(e.target.value)}
    />
  ),
}));

// Mock @supabase/supabase-js for assignments.js 400 XSS test
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'student-1' } }, error: null }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
          limit: async () => ({ data: [], error: null }),
        }),
      }),
    }),
  }),
}));

import { ArticleEditorPage } from '../features/news-blog/components/ArticleEditorPage';
import { onRequestPost as assignmentsPost } from '../../functions/api/assignments.js';

describe('Regression Suite — 5 HIGH Bug Fixes & Assignments XSS (2026-12-21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/write-article');
  });

  // ── 1. ArticleEditorPage: Cancel route must be 'news', not 'news-blog' ─────
  it('ArticleEditorPage Cancel button navigates to "news" (not broken "news-blog")', () => {
    const onNavigate = vi.fn();
    render(<ArticleEditorPage lang="en" onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onNavigate).toHaveBeenCalledWith('news');
    expect(onNavigate).not.toHaveBeenCalledWith('news-blog');
  });

  // ── 2. ArticleEditorPage: Creating in AR must NOT overwrite content_en ─────
  it('ArticleEditorPage saves only content_ar when creating in Arabic (leaves content_en empty)', async () => {
    const onNavigate = vi.fn();
    render(<ArticleEditorPage lang="ar" onNavigate={onNavigate} />);

    const titleInput = screen.getByPlaceholderText('عنوان المقال بالعربية...');
    fireEvent.input(titleInput, { target: { value: 'عنوان عربي تجريبي' } });

    const editor = screen.getByTestId('mock-editor');
    fireEvent.input(editor, { target: { value: '<p>محتوى عربي فقط</p>' } });

    fireEvent.click(screen.getByRole('button', { name: /نشر المقال/ }));

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledTimes(1);
    });

    const payload = mockInsert.mock.calls[0][0][0];
    expect(payload.content_ar).toBe('<p>محتوى عربي فقط</p>');
    expect(payload.content_en).toBe('');
  });

  // ── 3. ArticleEditorPage: Creating in EN preserves empty content_ar ────────
  it('ArticleEditorPage saves only content_en when creating in English (leaves content_ar empty)', async () => {
    const onNavigate = vi.fn();
    render(<ArticleEditorPage lang="en" onNavigate={onNavigate} />);

    const titleInput = screen.getByPlaceholderText('عنوان المقال بالعربية...');
    fireEvent.input(titleInput, { target: { value: 'عنوان عربي' } });

    const editor = screen.getByTestId('mock-editor');
    fireEvent.input(editor, { target: { value: '<p>English only content</p>' } });

    fireEvent.click(screen.getByRole('button', { name: /Publish Article/ }));

    await waitFor(() => {
      expect(mockInsert).toHaveBeenCalledTimes(1);
    });

    const payload = mockInsert.mock.calls[0][0][0];
    expect(payload.content_en).toBe('<p>English only content</p>');
    expect(payload.content_ar).toBe('');
  });

  // ── 4. assignments.js rejects javascript: & data: URLs with 400 ────────────
  it.each([
    ['solutionUrl', 'javascript:alert(1)'],
    ['solutionUrl', 'data:text/html,<script>alert(1)</script>'],
    ['fileUrl', 'javascript:alert(2)'],
    ['fileUrl', '//evil.example/shell.pdf'],
  ])('POST /api/assignments rejects %s=%s with 400', async (field, badUrl) => {
    const req = new Request('https://climamedix.org/api/assignments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid-token',
      },
      body: JSON.stringify({
        courseId: '11111111-1111-1111-1111-111111111111',
        lessonId: '22222222-2222-2222-2222-222222222222',
        [field]: badUrl,
      }),
    });
    const res = await assignmentsPost({
      request: req,
      env: {
        VITE_SUPABASE_URL: 'https://proj.supabase.co',
        VITE_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service',
      },
    });
    expect(res.status).toBe(400);
  });

  // ── 5. Structural regression guards for async race / null-blob / unmount ───
  it('CustomVideoPlayer and CustomAudioPlayer snapshot/zero actualPlayDuration before await and lock flushingRef', () => {
    const videoSrc = fs.readFileSync(path.resolve('src/features/learning-hub/components/player/CustomVideoPlayer.jsx'), 'utf8');
    const audioSrc = fs.readFileSync(path.resolve('src/features/shared/components/CustomAudioPlayer.jsx'), 'utf8');

    for (const src of [videoSrc, audioSrc]) {
      const flushIdx = src.indexOf('const flushTelemetry');
      const zeroIdx = src.indexOf('telemetry.current.actualPlayDuration = 0;', flushIdx);
      const awaitIdx = src.indexOf('await supabase', flushIdx);
      expect(flushIdx).toBeGreaterThan(-1);
      expect(src.slice(flushIdx, awaitIdx)).toContain('flushingRef.current = true');
      expect(zeroIdx).toBeGreaterThan(flushIdx);
      expect(zeroIdx).toBeLessThan(awaitIdx);
    }
  });

  it('ArticleEditorPage and RichTextEditor guard null canvas.toBlob results', () => {
    const editorPageSrc = fs.readFileSync(path.resolve('src/features/news-blog/components/ArticleEditorPage.jsx'), 'utf8').replace(/\r\n/g, '\n');
    const rteSrc = fs.readFileSync(path.resolve('src/features/shared/components/RichTextEditor.jsx'), 'utf8').replace(/\r\n/g, '\n');

    expect(editorPageSrc).toContain("if (!blob) {\n          reject(new Error('WebP conversion failed'));");
    expect(rteSrc).toContain("if (!blob) {\n          reject(new Error('WebP conversion failed'));");
    expect(rteSrc).not.toContain('quillRef.current.getEditor()');
  });
});
