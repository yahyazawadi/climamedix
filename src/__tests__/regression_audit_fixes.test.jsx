import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';

const mockGetCaller = vi.fn();
const mockHasNetworkPermission = vi.fn();
const mockAdminClient = vi.fn();

vi.mock('../../functions/_lib/network.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    getCaller: (...args) => mockGetCaller(...args),
    hasNetworkPermission: (...args) => mockHasNetworkPermission(...args),
    adminClient: (...args) => mockAdminClient(...args),
  };
});

const { onRequestPost: r2Post } = await import('../../functions/api/r2-upload-url.js');
const { formatArticleContent } = await import('../utils/contentFormatter.js');
const { QuizWidget } = await import('../features/learning-hub/components/quizzes/QuizWidget.jsx');
const { RichTextRenderer } = await import('../features/shared/components/RichTextRenderer.jsx');

describe('Adversarial Audit Knee-Breaking Regression Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCaller.mockResolvedValue({ id: 'student-1', email: 'student@climamedix.org' });
    mockHasNetworkPermission.mockResolvedValue(false);
    mockAdminClient.mockReturnValue({});
  });

  // #1 R2 underscore folder auth bypass
  it.each([
    'course_audio',
    'course_covers',
    'article_thumbnails',
    'article_images',
    'editor_images',
    'research_publications',
    'certificates',
    'fellowships',
    'backups',
    'news_media',
  ])('R2 upload rejects plain student on admin/editor or arbitrary folder "%s" with 403', async (folder) => {
    const req = new Request('https://climamedix.org/api/r2-upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
      body: JSON.stringify({
        folder,
        fileName: 'pwn.png',
        contentType: 'image/png',
        fileSize: 1024,
      }),
    });
    const res = await r2Post({ request: req, env: {} });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toBe('forbidden');
  });

  // #2 R2 strict MIME-matched extension allowlist
  it.each([
    ['shell.phtml', 'image/png'],
    ['macro.vbs', 'image/jpeg'],
    ['doc.pdf', 'image/png'],
    ['script.py', 'text/plain'],
    ['payload.dll', 'application/pdf'],
  ])('R2 upload rejects mismatched extension "%s" for MIME "%s" with 400', async (fileName, contentType) => {
    const req = new Request('https://climamedix.org/api/r2-upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
      body: JSON.stringify({
        folder: 'avatars',
        fileName,
        contentType,
        fileSize: 1024,
      }),
    });
    const res = await r2Post({ request: req, env: {} });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('invalid_file_extension');
  });

  // #4 QuizWidget server-graded 85% pass & single-select
  it('QuizWidget server-graded mode enforces single selection and does not display 0 correct on 85% pass', async () => {
    const onSubmitAnswers = vi.fn().mockResolvedValue({ score: 85, passed: true });
    const quizData = {
      id: 'q-1',
      title_en: 'Safety Quiz',
      passing_score: 80,
      quiz_questions: [
        {
          id: 'qn-1',
          question_text_en: 'Question 1?',
          quiz_options: [
            { id: 'opt-1', option_text_en: 'Option A' },
            { id: 'opt-2', option_text_en: 'Option B' },
          ],
        },
      ],
    };

    render(<QuizWidget quizData={quizData} onSubmitAnswers={onSubmitAnswers} lang="en" />);
    fireEvent.click(screen.getByText('Option A'));
    fireEvent.click(screen.getByText('Option B'));
    fireEvent.click(screen.getByRole('button', { name: /finish/i }));

    await waitFor(() => expect(onSubmitAnswers).toHaveBeenCalledTimes(1));
    // Single-select in server mode replaces Option A with Option B
    expect(onSubmitAnswers).toHaveBeenCalledWith('q-1', [{ question_id: 'qn-1', option_id: 'opt-2' }]);
    expect(await screen.findByText(/Verified score: 85%/i)).toBeInTheDocument();
    expect(screen.queryByText(/0 correct/i)).not.toBeInTheDocument();
  });

  // #6 contentFormatter protocol-relative URLs, single-escaped query strings, bold labels, no placeholder collision
  it('contentFormatter blocks protocol-relative //evil.com, avoids double-escaping &, formats bold link labels, and resists placeholder collision', () => {
    const out = formatArticleContent('[bad](//evil.com/phish) [**bold**](https://example.com/?a=1&b=2) \\u0000LINK0\\u0000');
    expect(out).not.toContain('href="//evil.com');
    expect(out).toContain('href="#"');
    expect(out).toContain('href="https://example.com/?a=1&amp;b=2"');
    expect(out).toContain('<strong>bold</strong>');
    expect(out).not.toContain('&amp;amp;');
  });

  // #11 RichTextRenderer adds rel="noopener noreferrer" on target="_blank"
  it('RichTextRenderer enforces rel="noopener noreferrer" on target="_blank" links', () => {
    const { container } = render(
      <RichTextRenderer
        html='<a href="https://example.com" target="_blank">Read</a>'
        lang="en"
      />
    );
    const link = container.querySelector('a');
    expect(link).toBeTruthy();
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });
});
