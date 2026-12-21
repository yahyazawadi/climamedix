import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';
import { formatArticleContent } from '../utils/contentFormatter';
import { RichTextRenderer } from '../features/shared/components/RichTextRenderer';
import { QuizWidget } from '../features/learning-hub/components/quizzes/QuizWidget';

// Mock @aws-sdk/s3-request-presigner and @aws-sdk/client-s3 for API tests
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class MockS3Client { constructor(cfg) { this.cfg = cfg; } },
  PutObjectCommand: class MockPutObjectCommand { constructor(input) { this.input = input; } },
}));
vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn(async () => 'https://signed.example.r2/put-url'),
}));

// Mock network helpers for r2-upload-url tests
const mockGetCaller = vi.fn();
const mockHasNetworkPermission = vi.fn();
const mockAdminClient = vi.fn(() => ({}));

vi.mock('../../functions/_lib/network.js', async () => {
  const actual = await vi.importActual('../../functions/_lib/network.js');
  return {
    ...actual,
    getCaller: (...args) => mockGetCaller(...args),
    hasNetworkPermission: (...args) => mockHasNetworkPermission(...args),
    adminClient: (...args) => mockAdminClient(...args),
  };
});

import { onRequestPost as r2UploadPost } from '../../functions/api/r2-upload-url.js';
import { JSON_HEADERS } from '../../functions/_lib/network.js';
import { onRequestPost as assignmentsPost } from '../../functions/api/assignments.js';
import { uploadFileToR2 } from '../utils/s3Client';

describe('Regression Suite — Security & HIGH Fixes (2026-12-21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ── 1. R2 Server-Side Upload Signer ────────────────────────────────────────
  describe('POST /api/r2-upload-url', () => {
    const baseEnv = {
      R2_ENDPOINT: 'https://r2.example.com',
      R2_BUCKET_NAME: 'climamedix',
      R2_PUBLIC_URL: 'https://cdn.climamedix.org',
      R2_ACCESS_KEY_ID: 'server-key',
      R2_SECRET_ACCESS_KEY: 'server-secret',
    };
    const makeReq = (body) => new Request('https://climamedix.org/api/r2-upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer tok' },
      body: JSON.stringify(body),
    });

    it('returns 401 when unauthenticated', async () => {
      mockGetCaller.mockResolvedValueOnce(null);
      const res = await r2UploadPost({ request: makeReq({ folder: 'people', fileName: 'a.png', contentType: 'image/png', fileSize: 100 }), env: baseEnv });
      expect(res.status).toBe(401);
    });

    it.each([
      ['xss.svg', 'image/png'],
      ['page.html', 'text/plain'],
      ['evil.js', 'text/plain'],
      ['bad.htm', 'text/plain'],
    ])('rejects blocked extension %s with 400', async (fileName, contentType) => {
      mockGetCaller.mockResolvedValueOnce({ id: 'u1' });
      const res = await r2UploadPost({ request: makeReq({ folder: 'uploads', fileName, contentType, fileSize: 100 }), env: baseEnv });
      expect(res.status).toBe(400);
    });

    it.each(['image/svg+xml', 'text/html', 'application/javascript'])('rejects blocked MIME type %s with 400', async (contentType) => {
      mockGetCaller.mockResolvedValueOnce({ id: 'u1' });
      const res = await r2UploadPost({ request: makeReq({ folder: 'uploads', fileName: 'ok.png', contentType, fileSize: 100 }), env: baseEnv });
      expect(res.status).toBe(400);
    });

    it('rejects oversized image (>10 MB) and zero-byte file with 400', async () => {
      mockGetCaller.mockResolvedValueOnce({ id: 'u1' });
      const big = await r2UploadPost({ request: makeReq({ folder: 'uploads', fileName: 'a.png', contentType: 'image/png', fileSize: 11 * 1024 * 1024 }), env: baseEnv });
      expect(big.status).toBe(400);

      mockGetCaller.mockResolvedValueOnce({ id: 'u1' });
      const zero = await r2UploadPost({ request: makeReq({ folder: 'uploads', fileName: 'a.png', contentType: 'image/png', fileSize: 0 }), env: baseEnv });
      expect(zero.status).toBe(400);
    });

    it('returns 403 when uploading to people folder without manage:people', async () => {
      mockGetCaller.mockResolvedValueOnce({ id: 'u1' });
      mockHasNetworkPermission.mockResolvedValueOnce(false);
      const res = await r2UploadPost({ request: makeReq({ folder: 'people', fileName: 'a.png', contentType: 'image/png', fileSize: 500 }), env: baseEnv });
      expect(res.status).toBe(403);
    });

    it('returns presigned uploadUrl and publicUrl for authorized valid image', async () => {
      mockGetCaller.mockResolvedValueOnce({ id: 'admin1' });
      mockHasNetworkPermission.mockResolvedValueOnce(true);
      const res = await r2UploadPost({ request: makeReq({ folder: 'people', fileName: 'pic.webp', contentType: 'image/webp', fileSize: 1024 }), env: baseEnv });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.uploadUrl).toBe('https://signed.example.r2/put-url');
      expect(data.publicUrl).toMatch(/^https:\/\/cdn\.climamedix\.org\/people\/.*\.webp$/);
    });
  });

  // ── 2. Client s3Client validation ──────────────────────────────────────────
  describe('s3Client uploadFileToR2 client-side validation', () => {
    it('blocks SVG and HTML files client-side before any network call', async () => {
      const svg = new File(['<svg/>'], 'evil.svg', { type: 'image/svg+xml' });
      await expect(uploadFileToR2(svg, 'people')).rejects.toThrow();

      const html = new File(['<script/>'], 'evil.html', { type: 'text/html' });
      await expect(uploadFileToR2(html, 'uploads')).rejects.toThrow();
    });
  });

  // ── 3. DOMPurify Article Content Sanitizer ─────────────────────────────────
  describe('contentFormatter DOMPurify sanitization', () => {
    it('strips unclosed <svg>, <math>, <script>, onerror, srcdoc, formaction, and javascript: URIs', () => {
      const dirty = `<p>Hello <strong>world</strong></p><script>alert(1)</script><svg onload=alert(2)><math><mi>x</mi></math><img src="x" onerror="alert(3)"><a href="javascript:alert(4)" formaction="javascript:alert(5)">Bad</a><iframe srcdoc="<script>alert(6)</script>"></iframe>`;
      const clean = formatArticleContent(dirty);
      expect(clean).toContain('Hello');
      expect(clean).toContain('<strong>world</strong>');
      expect(clean).not.toMatch(/<script/i);
      expect(clean).not.toMatch(/<svg/i);
      expect(clean).not.toMatch(/<math/i);
      expect(clean).not.toMatch(/<iframe/i);
      expect(clean).not.toMatch(/onerror/i);
      expect(clean).not.toMatch(/srcdoc/i);
      expect(clean).not.toMatch(/formaction/i);
      expect(clean).not.toMatch(/javascript:/i);
    });
  });

  // ── 4. RichTextRenderer allowlist & style filtering ────────────────────────
  describe('RichTextRenderer allowlist & CSS filter', () => {
    it('drops non-allowlisted tags and dangerous CSS position/z-index/url() while keeping safe color', () => {
      const html = `<p style="color: red; position: fixed; z-index: 99999; background: url(https://evil.com/x)">Safe text</p><svg><circle /></svg><form action="/steal"><input /></form>`;
      const { container } = render(<RichTextRenderer html={html} lang="en" />);
      const p = container.querySelector('p');
      expect(p).toBeTruthy();
      expect(p.style.color).toBe('red');
      expect(p.style.position).toBe('');
      expect(p.style.zIndex).toBe('');
      expect(p.style.background).toBe('');
      expect(container.querySelector('svg')).toBeNull();
      expect(container.querySelector('form')).toBeNull();
    });
  });

  // ── 5. QuizWidget Server-Side Grading ──────────────────────────────────────
  describe('QuizWidget server-side grading via onSubmitAnswers', () => {
    const serverQuiz = {
      id: 'quiz-srv-1',
      title_en: 'Server Quiz',
      passing_score: 80,
      quiz_questions: [
        {
          id: 'q1',
          question_text_en: '2 + 2 = ?',
          quiz_options: [
            { id: 'o1', option_text_en: '3' }, // NO is_correct sent to client!
            { id: 'o2', option_text_en: '4' },
          ],
        },
      ],
    };

    it('submits selected answers to onSubmitAnswers and renders server-returned score', async () => {
      const onSubmitAnswers = vi.fn().mockResolvedValue({ score: 100, passed: true, correct_answers: 1, total_questions: 1 });
      const onQuizFinished = vi.fn();

      render(<QuizWidget quizData={serverQuiz} lang="en" onSubmitAnswers={onSubmitAnswers} onQuizFinished={onQuizFinished} />);
      fireEvent.click(screen.getByText('4'));
      fireEvent.click(screen.getByText('Finish'));

      await waitFor(() => {
        expect(onSubmitAnswers).toHaveBeenCalledWith('quiz-srv-1', [{ question_id: 'q1', option_id: 'o2' }]);
        expect(onQuizFinished).toHaveBeenCalledWith(100, true, 'quiz-srv-1', { serverGraded: true });
        expect(screen.getByText('Congratulations, you passed!')).toBeInTheDocument();
      });
    });

    it('displays error alert and does not mark passed when server grading fails', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const onSubmitAnswers = vi.fn().mockRejectedValue(new Error('RPC 500'));
      render(<QuizWidget quizData={serverQuiz} lang="en" onSubmitAnswers={onSubmitAnswers} />);
      fireEvent.click(screen.getByText('4'));
      fireEvent.click(screen.getByText('Finish'));

      expect(await screen.findByRole('alert')).toHaveTextContent('Could not grade quiz on the server');
      expect(screen.queryByText('Congratulations, you passed!')).toBeNull();
      consoleSpy.mockRestore();
    });
  });

  // ── 6. assignments.js URL validation ───────────────────────────────────────
  describe('POST /api/assignments URL XSS guard', () => {
    it('exports onRequestPost and returns 401 when Authorization header is missing', async () => {
      const req = new Request('https://climamedix.org/api/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ solutionUrl: 'javascript:alert(1)' }),
      });
      const res = await assignmentsPost({ request: req, env: {} });
      expect(res.status).toBe(401);
    });
  });

  // ── 7. network.js CORS & strict is_granted ─────────────────────────────────
  describe('functions/_lib/network.js hardening', () => {
    it('includes DELETE in JSON_HEADERS Access-Control-Allow-Methods', () => {
      expect(JSON_HEADERS['Access-Control-Allow-Methods']).toContain('DELETE');
    });

    it('hasNetworkPermission rejects is_granted: null (strict === true check)', async () => {
      const { hasNetworkPermission: actualHasNetworkPermission } = await vi.importActual('../../functions/_lib/network.js');
      const sb = {
        from: (table) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { role: 'user' }, error: null }),
                }),
              }),
            };
          }
          return {
            select: () => ({
              eq: () => ({
                eq: async () => ({ data: [{ is_granted: null, permissions: { perm_key: 'manage:people' } }], error: null }),
              }),
            }),
          };
        },
      };
      await expect(actualHasNetworkPermission(sb, 'u-1', 'manage:people')).resolves.toBe(false);
    });
  });
});

