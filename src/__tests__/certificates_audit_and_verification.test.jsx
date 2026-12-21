import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';
import { CertificateVerificationPage } from '../features/learning-hub/components/certificates/CertificateVerificationPage';
import { CertificateGenerator } from '../features/learning-hub/components/certificates/CertificateGenerator';
import { CertificateAuditDashboard } from '../features/admin/components/CertificateAuditDashboard';
import { supabase } from '../utils/supabaseClient';

// Mock useAuth
const mockUser = { id: 'usr-admin-1', email: 'admin@climamedix.org' };
let mockPermissions = ['issue:certs', 'manage:system'];
let mockAuthLoading = false;

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mockUser,
    userProfile: { role: 'admin', full_name: 'Dr. Admin' },
    hasPermission: vi.fn((perm) => mockPermissions.includes(perm)),
    loading: mockAuthLoading
  })
}));

// Setup Canvas 2D Context Mock
let mockCtx;

function setupCanvasMock() {
  mockCtx = {
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    fillText: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    font: '',
    textAlign: ''
  };

  HTMLCanvasElement.prototype.getContext = vi.fn(() => mockCtx);
  HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/png;base64,mockCertificateData');
}

const sampleCertRequests = [
  {
    id: 'cert-1',
    user_id: 'usr-student-1',
    course_id: 'crs-101',
    requested_name_ar: 'د. مريم العتيبي',
    requested_name_en: 'Dr. Maryam Al-Otaibi',
    status: 'approved',
    requested_at: '2026-09-10T08:00:00Z',
    courses: {
      title_ar: 'زمالة طب المناخ والكوارث',
      title_en: 'Climate & Disaster Medicine Fellowship',
      duration: 3600
    }
  },
  {
    id: 'cert-pending-1',
    user_id: 'usr-student-2',
    course_id: 'crs-102',
    requested_name_ar: 'د. فاطمة الزهراء',
    requested_name_en: 'Dr. Fatima Zahra',
    status: 'pending',
    requested_at: '2026-09-20T10:00:00Z',
    courses: {
      title_ar: 'مقدمة في صحة المناخ',
      title_en: 'Intro to Climate Health',
      duration: 5400
    }
  },
  {
    id: 'cert-pending-2',
    user_id: 'usr-student-3',
    course_id: 'crs-103',
    requested_name_ar: 'د. طارق السعيد',
    requested_name_en: 'Dr. Tariq Saeed',
    status: 'pending',
    requested_at: '2026-09-21T12:00:00Z',
    courses: {
      title_ar: 'إدارة الكوارث الصحية',
      title_en: 'Health Disaster Management',
      duration: 7200
    }
  }
];

function setupSupabaseMock({ certReqs = sampleCertRequests, metrics = [], quizzes = [] } = {}) {
  supabase.rpc = vi.fn(async (fnName, params) => {
    if (fnName === 'verify_certificate') {
      const match = certReqs.find(c => c.id === params?.p_cert_id && c.status === 'approved');
      if (match) {
        return {
          data: [{
            id: match.id,
            recipient_name_ar: match.requested_name_ar,
            recipient_name_en: match.requested_name_en,
            course_title_ar: match.courses?.title_ar,
            course_title_en: match.courses?.title_en,
            issued_at: match.requested_at,
            status: match.status,
            source: 'certificate_requests',
          }],
          error: null,
        };
      }
      return { data: [], error: null };
    }
    return { data: null, error: null };
  });

  supabase.from = vi.fn((table) => {
    if (table === 'certificate_requests') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn((field, val) => {
            if (field === 'id') {
              return {
                eq: vi.fn((statusField, statusVal) => ({
                  single: vi.fn().mockImplementation(async () => {
                    const match = certReqs.find(c => c.id === val && c.status === statusVal);
                    if (match) return { data: match, error: null };
                    return { data: null, error: new Error('Not found') };
                  })
                }))
              };
            }
            // For pending list query: .eq('status', 'pending').order(...)
            return {
              order: vi.fn().mockResolvedValue({
                data: certReqs.filter(c => c.status === val),
                error: null
              })
            };
          })
        })),
        update: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ error: null })
        }))
      };
    }
    if (table === 'lesson_watch_metrics') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({ data: metrics, error: null })
        }))
      };
    }
    if (table === 'quiz_attempts') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn().mockResolvedValue({ data: quizzes, error: null })
          }))
        }))
      };
    }
    return {
      select: vi.fn(() => ({
        eq: vi.fn().mockResolvedValue({ data: [], error: null })
      }))
    };
  });
}

describe('Certificate Verification, Generation & Audit Suite', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    setupCanvasMock();
    mockPermissions = ['issue:certs', 'manage:system'];
    mockAuthLoading = false;
    window.alert = vi.fn();
    setupSupabaseMock();
  });

  // =========================================================================
  // 1. CERTIFICATE VERIFICATION PAGE (15 tests)
  // =========================================================================
  describe('CertificateVerificationPage Component', () => {
    it('displays loading message while verifying in Arabic', () => {
      supabase.rpc = vi.fn().mockReturnValue(new Promise(() => {}));

      render(<CertificateVerificationPage lang="ar" certId="cert-1" />);
      expect(screen.getByText('جاري التحقق من صحة الشهادة...')).toBeInTheDocument();
    });

    it('displays loading message while verifying in English', () => {
      supabase.rpc = vi.fn().mockReturnValue(new Promise(() => {}));

      render(<CertificateVerificationPage lang="en" certId="cert-1" />);
      expect(screen.getByText('Verifying certificate...')).toBeInTheDocument();
    });

    it('calls verify_certificate RPC for cert matching certId', async () => {
      render(<CertificateVerificationPage lang="ar" certId="cert-1" />);

      await waitFor(() => {
        expect(supabase.rpc).toHaveBeenCalledWith('verify_certificate', { p_cert_id: 'cert-1' });
      });
    });

    it('shows "شهادة غير صالحة" in Arabic when certificate is not found', async () => {
      render(<CertificateVerificationPage lang="ar" certId="non-existent-id" />);
      expect(await screen.findByText('شهادة غير صالحة')).toBeInTheDocument();
      expect(screen.getByText('لم يتم العثور على شهادة معتمدة بهذا المعرف')).toBeInTheDocument();
    });

    it('shows "Invalid Certificate" in English when certificate is not found', async () => {
      render(<CertificateVerificationPage lang="en" certId="non-existent-id" />);
      expect(await screen.findByText('Invalid Certificate')).toBeInTheDocument();
      expect(screen.getByText('No approved certificate found with this ID')).toBeInTheDocument();
    });

    it('shows invalid certificate when cert exists but status is pending', async () => {
      render(<CertificateVerificationPage lang="ar" certId="cert-pending-1" />);
      expect(await screen.findByText('شهادة غير صالحة')).toBeInTheDocument();
    });

    it('shows revoked message when verify_certificate returns status="revoked"', async () => {
      supabase.rpc = vi.fn().mockResolvedValue({ data: [{ id: 'revoked-1', status: 'revoked' }], error: null });
      render(<CertificateVerificationPage lang="en" certId="revoked-1" />);
      expect(await screen.findByText('This certificate has been revoked and is no longer valid')).toBeInTheDocument();
    });

    it('handles unexpected database exception during verification in Arabic', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      supabase.rpc = vi.fn().mockImplementation(() => {
        throw new Error('Connection refused');
      });

      render(<CertificateVerificationPage lang="ar" certId="broken-id" />);
      expect(await screen.findByText('حدث خطأ أثناء التحقق')).toBeInTheDocument();
      expect(consoleSpy).toHaveBeenCalledWith('Verification error:', expect.any(Error));
      consoleSpy.mockRestore();
    });

    it('handles unexpected database exception in English mode', async () => {
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      supabase.rpc = vi.fn().mockImplementation(() => {
        throw new Error('Database down');
      });

      render(<CertificateVerificationPage lang="en" certId="broken-id" />);
      expect(await screen.findByText('Error during verification')).toBeInTheDocument();
      consoleSpy.mockRestore();
    });

    it('renders CertificateGenerator when certificate is successfully verified', async () => {
      render(<CertificateVerificationPage lang="ar" certId="cert-1" />);
      expect(await screen.findByText('PNG')).toBeInTheDocument();
      expect(screen.getByText('مولد الشهادات الرقمي')).toBeInTheDocument();
      expect(screen.getByText('×')).toBeInTheDocument();
    });

    it('draws recipient Arabic name on canvas when verified', async () => {
      render(<CertificateVerificationPage lang="ar" certId="cert-1" />);
      await screen.findByText('PNG');
      expect(screen.getByText('د. مريم العتيبي')).toBeInTheDocument();
    });

    it('draws course title in Arabic when verified', async () => {
      render(<CertificateVerificationPage lang="ar" certId="cert-1" />);
      await screen.findByText('PNG');
      expect(screen.getByText('زمالة طب المناخ والكوارث')).toBeInTheDocument();
    });

    it('draws course title in English when lang is en', async () => {
      render(<CertificateVerificationPage lang="en" certId="cert-1" />);
      await screen.findByText('PNG');
      expect(screen.getByText('Climate & Disaster Medicine Fellowship')).toBeInTheDocument();
    });

    it('does not trigger verifyCert if certId is not provided', () => {
      supabase.rpc = vi.fn();
      render(<CertificateVerificationPage lang="ar" certId={null} />);
      expect(supabase.rpc).not.toHaveBeenCalled();
    });

    it('closes modal and navigates to root "/" when clicking close', async () => {
      delete window.location;
      window.location = { href: 'https://climamedix.org/verify-cert?id=cert-1' };

      render(<CertificateVerificationPage lang="ar" certId="cert-1" />);
      const closeBtn = await screen.findByText('×');
      fireEvent.click(closeBtn);
      expect(window.location.href).toBe('/');
    });

    it('sets RTL direction on error container when lang is ar', async () => {
      const { container } = render(<CertificateVerificationPage lang="ar" certId="bad-id" />);
      const errBox = await screen.findByText('شهادة غير صالحة');
      expect(errBox.closest('div[style*="direction"]')).toHaveStyle({ direction: 'rtl' });
    });
  });

  // =========================================================================
  // 2. CERTIFICATE GENERATOR (CANVAS ENGINE) (16 tests)
  // =========================================================================
  describe('CertificateGenerator Component: Canvas Rendering & Export', () => {
    it('sets canvas dimensions to 800x560 for high-res print', () => {
      const { container } = render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      const svg = container.querySelector('svg[viewBox="0 0 800 560"]');
      expect(svg).not.toBeNull();
      expect(svg.getAttribute('width')).toBe('800');
      expect(svg.getAttribute('height')).toBe('560');
    });

    it('draws linear gradient background on canvas', () => {
      const { container } = render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      expect(container.querySelector('linearGradient#bg-grad')).not.toBeNull();
      expect(container.querySelector('rect[fill="url(#bg-grad)"]')).not.toBeNull();
    });

    it('draws double decorative outer and inner borders', () => {
      const { container } = render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      // Outer border: (10, 10, 780, 540)
      expect(container.querySelector('rect[x="10"][y="10"][width="780"][height="540"]')).not.toBeNull();
      // Inner border: (25, 25, 750, 510)
      expect(container.querySelector('rect[x="25"][y="25"][width="750"][height="510"]')).not.toBeNull();
    });

    it('draws 4 corner accent rectangles', () => {
      const { container } = render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      const corners = container.querySelectorAll('rect[width="40"][height="40"]');
      expect(corners.length).toBe(4);
    });

    it('draws Climamedix Academy Arabic and English headers', () => {
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      expect(screen.getByText('أكاديمية كلايما ميدكس للمناخ والصحة')).toBeInTheDocument();
      expect(screen.getByText('CLIMAMEDIX ACADEMY FOR CLIMATE & HEALTH')).toBeInTheDocument();
    });

    it('draws certificate main title "شهادة إتمام معتمدة"', () => {
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      expect(screen.getByText('شهادة إتمام معتمدة')).toBeInTheDocument();
    });

    it('draws certificate body intro text', () => {
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      expect(screen.getByText('تشهد الأكاديمية بأن الباحث / الممارس الصحي')).toBeInTheDocument();
    });

    it('draws recipient name centered with bold 28px font', () => {
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      const nameEl = screen.getByText('د. ريم الناصر');
      expect(nameEl).toBeInTheDocument();
      expect(nameEl.getAttribute('fontWeight') || nameEl.getAttribute('font-weight')).toBe('bold');
      expect(nameEl.getAttribute('textAnchor') || nameEl.getAttribute('text-anchor')).toBe('middle');
    });

    it('draws course title centered with bold 20px font', () => {
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      const courseEl = screen.getByText('طب الطوارئ المناخي');
      expect(courseEl).toBeInTheDocument();
      expect(courseEl.getAttribute('fontWeight') || courseEl.getAttribute('font-weight')).toBe('bold');
      expect(courseEl.getAttribute('textAnchor') || courseEl.getAttribute('text-anchor')).toBe('middle');
    });

    it('draws issue date text', () => {
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      expect(screen.getByText(/تاريخ الإصدار:/)).toBeInTheDocument();
    });

    it('draws academic signature line and title', () => {
      const { container } = render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      expect(container.querySelector('line[x1="145"][y1="480"][x2="280"][y2="480"]')).not.toBeNull();
      expect(screen.getByText('مدير التدريب الأكاديمي')).toBeInTheDocument();
    });

    it('draws circular gold seal with "SEAL" text', () => {
      const { container } = render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      expect(container.querySelector('circle[cx="580"][cy="474"][r="30"]')).not.toBeNull();
      expect(screen.getByText('SEAL')).toBeInTheDocument();
    });

    it('draws reference verification ID when certId is provided', () => {
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="REF-HASH-9988"
          onClose={vi.fn()}
        />
      );

      expect(screen.getByText('رقم التوثيق المرجعي: REF-HASH-9988')).toBeInTheDocument();
    });

    it('does not draw verification ID when certId is null', () => {
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId={null}
          onClose={vi.fn()}
        />
      );

      expect(screen.queryByText(/رقم التوثيق المرجعي:/)).toBeNull();
    });

    it('triggers PNG download with sanitized recipient name in filename', async () => {
      const clickMock = vi.fn();
      let downloadedFilename = '';
      const origCreateElement = document.createElement.bind(document);
      const createSpy = vi.spyOn(document, 'createElement').mockImplementation((tag) => {
        const el = origCreateElement(tag);
        if (tag === 'a') {
          el.click = () => {
            downloadedFilename = el.download;
            clickMock();
          };
        }
        return el;
      });

      const origCreateObjectURL = URL.createObjectURL;
      const origRevokeObjectURL = URL.revokeObjectURL;
      const origImage = globalThis.Image;
      URL.createObjectURL = vi.fn(() => 'blob:mock-svg');
      URL.revokeObjectURL = vi.fn();
      globalThis.Image = class MockImage {
        set src(_val) {
          setTimeout(() => this.onload?.(), 0);
        }
      };

      try {
        render(
          <CertificateGenerator
            recipientName="د. ريم الناصر"
            courseTitle="طب الطوارئ المناخي"
            certId="CERT-9900"
            onClose={vi.fn()}
          />
        );

        const downloadBtn = screen.getByText('PNG');
        fireEvent.click(downloadBtn);

        await waitFor(() => {
          expect(clickMock).toHaveBeenCalled();
        });
        expect(downloadedFilename).toContain('د._ريم_الناصر.png');
      } finally {
        createSpy.mockRestore();
        URL.createObjectURL = origCreateObjectURL;
        URL.revokeObjectURL = origRevokeObjectURL;
        globalThis.Image = origImage;
      }
    });

    it('calls onClose callback when clicking "إغلاق النافذة" button', () => {
      const closeMock = vi.fn();
      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={closeMock}
        />
      );

      const closeBtn = screen.getByText('×');
      fireEvent.click(closeBtn);

      expect(closeMock).toHaveBeenCalled();
    });

    it('copies verification URL to clipboard when "نسخ الرابط" is clicked', () => {
      const writeTextMock = vi.fn().mockResolvedValue();
      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock
        }
      });

      render(
        <CertificateGenerator
          recipientName="د. ريم الناصر"
          courseTitle="طب الطوارئ المناخي"
          certId="CERT-9900"
          onClose={vi.fn()}
        />
      );

      const copyBtn = screen.getByText('نسخ الرابط');
      fireEvent.click(copyBtn);

      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('/verify/CERT-9900'));
    });
  });

  // =========================================================================
  // 3. CERTIFICATE AUDIT DASHBOARD (19 tests)
  // =========================================================================
  describe('CertificateAuditDashboard Component: Admin Review, Telemetry & Approval', () => {
    it('shows checking permissions state when authLoading is true', () => {
      mockAuthLoading = true;
      render(<CertificateAuditDashboard lang="ar" />);
      expect(screen.getByText('جاري التحقق من الصلاحيات...')).toBeInTheDocument();
    });

    it('shows checking permissions state in English when authLoading is true', () => {
      mockAuthLoading = true;
      render(<CertificateAuditDashboard lang="en" />);
      expect(screen.getByText('Checking Permissions...')).toBeInTheDocument();
    });

    it('denies access if user lacks both "issue:certs" and "manage:system" in Arabic', () => {
      mockPermissions = [];
      render(<CertificateAuditDashboard lang="ar" />);
      expect(screen.getByText('غير مصرح بالدخول')).toBeInTheDocument();
      expect(screen.getByText('ليس لديك صلاحيات لتدقيق الشهادات.')).toBeInTheDocument();
    });

    it('denies access if user lacks permissions in English', () => {
      mockPermissions = [];
      render(<CertificateAuditDashboard lang="en" />);
      expect(screen.getByText('Access Denied')).toBeInTheDocument();
      expect(screen.getByText('You do not have permissions to audit certificates.')).toBeInTheDocument();
    });

    it('permits access if user has only "issue:certs"', async () => {
      mockPermissions = ['issue:certs'];
      render(<CertificateAuditDashboard lang="ar" />);
      expect(await screen.findByText('تدقيق طلبات الشهادات')).toBeInTheDocument();
    });

    it('permits access if user has only "manage:system"', async () => {
      mockPermissions = ['manage:system'];
      render(<CertificateAuditDashboard lang="ar" />);
      expect(await screen.findByText('تدقيق طلبات الشهادات')).toBeInTheDocument();
    });

    it('fetches pending certificate requests on mount', async () => {
      render(<CertificateAuditDashboard lang="ar" />);

      await waitFor(() => {
        expect(supabase.from).toHaveBeenCalledWith('certificate_requests');
      });
    });

    it('renders list of pending student certificate requests in Arabic', async () => {
      render(<CertificateAuditDashboard lang="ar" />);
      expect(await screen.findByText(/د\. فاطمة الزهراء/)).toBeInTheDocument();
      expect(screen.getByText(/د\. طارق السعيد/)).toBeInTheDocument();
      expect(screen.getByText('مقدمة في صحة المناخ')).toBeInTheDocument();
    });

    it('shows empty state when there are 0 pending requests in Arabic', async () => {
      setupSupabaseMock({ certReqs: [] });
      render(<CertificateAuditDashboard lang="ar" />);
      expect(await screen.findByText('لا توجد طلبات.')).toBeInTheDocument();
    });

    it('shows empty state when there are 0 pending requests in English', async () => {
      setupSupabaseMock({ certReqs: [] });
      render(<CertificateAuditDashboard lang="en" />);
      expect(await screen.findByText('No requests found.')).toBeInTheDocument();
    });

    it('renders banner title and pending status badge in English', async () => {
      render(<CertificateAuditDashboard lang="en" />);
      expect(await screen.findByText('Certificate Audit Dashboard')).toBeInTheDocument();
      const pendingBadges = screen.getAllByText('Pending');
      expect(pendingBadges.length).toBeGreaterThan(0);
    });

    it('selecting a request opens audit details panel', async () => {
      render(<CertificateAuditDashboard lang="ar" />);
      const card = await screen.findByText(/د\. فاطمة الزهراء/);
      fireEvent.click(card);

      expect(await screen.findByText('تفاصيل التدقيق')).toBeInTheDocument();
      expect(screen.getByText('المساق')).toBeInTheDocument();
      expect(screen.getByText('نتائج الاختبارات')).toBeInTheDocument();
      expect(screen.getByText('سجل تتبع النزاهة')).toBeInTheDocument();
    });

    it('displays audit details panel in English', async () => {
      render(<CertificateAuditDashboard lang="en" />);
      const card = await screen.findByText(/Dr\. Fatima Zahra/);
      fireEvent.click(card);

      expect(await screen.findByText('Audit Details')).toBeInTheDocument();
      expect(screen.getByText('Course')).toBeInTheDocument();
      expect(screen.getByText('Quiz Results')).toBeInTheDocument();
      expect(screen.getByText('Integrity Telemetry')).toBeInTheDocument();
    });

    it('displays "لا يوجد أي اختبار مجتاز مسجل." when user has 0 passed quizzes', async () => {
      setupSupabaseMock({ quizzes: [] });
      render(<CertificateAuditDashboard lang="ar" />);
      const card = await screen.findByText(/د\. فاطمة الزهراء/);
      fireEvent.click(card);

      expect(await screen.findByText('لا يوجد أي اختبار مجتاز مسجل.')).toBeInTheDocument();
    });

    it('displays passed quiz results when user has completed quiz', async () => {
      const mockQuizzes = [
        { score: 92, passed: true, quizzes: { course_id: 'crs-102', title_ar: 'اختبار المناخ والصحة' } }
      ];
      setupSupabaseMock({ quizzes: mockQuizzes });

      render(<CertificateAuditDashboard lang="ar" />);
      const card = await screen.findByText(/د\. فاطمة الزهراء/);
      fireEvent.click(card);

      expect(await screen.findByText('اختبار المناخ والصحة')).toBeInTheDocument();
      expect(screen.getByText('92% ✓')).toBeInTheDocument();
    });

    it('displays "لا يوجد أي سجل نشاط لهذا المستخدم." when watch metrics are empty', async () => {
      setupSupabaseMock({ metrics: [] });
      render(<CertificateAuditDashboard lang="ar" />);
      const card = await screen.findByText(/د\. فاطمة الزهراء/);
      fireEvent.click(card);

      expect(await screen.findByText(/لا يوجد أي سجل نشاط/)).toBeInTheDocument();
    });

    it('flags suspicious video scrubbing telemetry with warning alert', async () => {
      const mockMetrics = [
        { max_percentage_watched: 95, actual_play_duration_seconds: 4 } // skipped!
      ];
      setupSupabaseMock({ metrics: mockMetrics });

      render(<CertificateAuditDashboard lang="ar" />);
      const card = await screen.findByText(/د\. فاطمة الزهراء/);
      fireEvent.click(card);

      expect(await screen.findByText('⚠️ نشاط مشبوه (تخطي الفيديو)')).toBeInTheDocument();
      expect(screen.getByText(/أقصى مشاهدة:/)).toBeInTheDocument();
      expect(screen.getByText('95%')).toBeInTheDocument();
      expect(screen.getByText(/وقت التشغيل:/)).toBeInTheDocument();
      expect(screen.getByText('4s')).toBeInTheDocument();
    });

    it('approves certificate request and removes it from pending list', async () => {
      render(<CertificateAuditDashboard lang="ar" />);
      const card = await screen.findByText(/د\. فاطمة الزهراء/);
      fireEvent.click(card);

      const approveBtn = await screen.findByText(/اعتماد الشهادة/);
      fireEvent.click(approveBtn);

      await waitFor(() => {
        expect(screen.queryByText('تفاصيل التدقيق')).not.toBeInTheDocument();
        expect(screen.queryByText(/د\. فاطمة الزهراء/)).not.toBeInTheDocument();
      });
    });

    it('rejects certificate request when rejection reason is provided', async () => {
      render(<CertificateAuditDashboard lang="ar" />);
      const card = await screen.findByText(/د\. فاطمة الزهراء/);
      fireEvent.click(card);

      const reasonInput = screen.getByPlaceholderText('سبب الرفض (إلزامي)');
      fireEvent.input(reasonInput, { target: { value: 'عدم اكتمال المشاهدة' } });

      const rejectBtn = screen.getByText('رفض الطلب');
      fireEvent.click(rejectBtn);

      await waitFor(() => {
        expect(screen.queryByText('تفاصيل التدقيق')).not.toBeInTheDocument();
        expect(screen.queryByText(/د\. فاطمة الزهراء/)).not.toBeInTheDocument();
      });
    });
  });
});
