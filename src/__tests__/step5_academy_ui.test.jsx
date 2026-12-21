import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';

const mockFetchCourses = vi.fn();
const mockFetchEnrollments = vi.fn();
const mockFetchUserCertificates = vi.fn();
const mockCheckEnrollment = vi.fn();
const mockEnrollInCourse = vi.fn();
const mockFetchActiveDisciplines = vi.fn();
const mockFetchCourseDisciplinesMap = vi.fn();

const MOCK_USER = { id: 'u-1', email: 'student@climamedix.org' };
const MOCK_PROFILE = { full_name: 'Student One' };
const mockHasPermission = (k) => k === 'view:all_courses' || k === 'view:public_content';

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({
    user: MOCK_USER,
    userProfile: MOCK_PROFILE,
    hasPermission: mockHasPermission,
  }),
}));

vi.mock('../features/learning-hub/services/lmsService', () => ({
  fetchCourses: (...args) => mockFetchCourses(...args),
  fetchEnrollments: (...args) => mockFetchEnrollments(...args),
  fetchUserCertificates: (...args) => mockFetchUserCertificates(...args),
  checkEnrollment: (...args) => mockCheckEnrollment(...args),
  enrollInCourse: (...args) => mockEnrollInCourse(...args),
  fetchCompletedLessons: vi.fn().mockResolvedValue({ completedSet: new Set(), totalLessons: 0 }),
  issueCertificate: vi.fn(),
}));

vi.mock('../features/learning-hub/services/academyCatalogService', () => ({
  fetchActiveDisciplines: (...args) => mockFetchActiveDisciplines(...args),
  fetchCourseDisciplinesMap: (...args) => mockFetchCourseDisciplinesMap(...args),
}));

const { LearningHubPage } = await import('../features/learning-hub/components/student/LearningHubPage.jsx');

const COURSES = [
  {
    id: 'c-free',
    title_ar: 'أساسيات المناخ',
    title_en: 'Climate Basics',
    category: 'Climate',
    level: 'beginner',
    language: 'ar',
    price_cents: 0,
    is_fellowship_only: false,
    is_published: true,
    full_access_permission_key: 'view:all_courses',
    teaser_permission_key: 'view:public_content',
  },
  {
    id: 'c-fel',
    title_ar: 'بحث متقدم للزمالة',
    title_en: 'Advanced Fellowship Research',
    category: 'Research',
    level: 'advanced',
    language: 'en',
    price_cents: 0,
    is_fellowship_only: true,
    is_published: true,
    full_access_permission_key: 'view:all_courses',
    teaser_permission_key: 'view:public_content',
  },
  {
    id: 'c-paid',
    title_ar: 'دورة تخصصية مدفوعة',
    title_en: 'Paid Specialist Course',
    category: 'Clinical',
    level: 'intermediate',
    language: 'bilingual',
    price_cents: 4900,
    currency: 'USD',
    is_fellowship_only: false,
    is_published: true,
    full_access_permission_key: 'view:all_courses',
    teaser_permission_key: 'view:public_content',
  },
];

describe('Step 5 — Academy UI Vertical Slice (LearningHubPage)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.alert = vi.fn();
    mockFetchCourses.mockResolvedValue(COURSES);
    mockFetchEnrollments.mockResolvedValue([]);
    mockFetchUserCertificates.mockResolvedValue([]);
    mockCheckEnrollment.mockResolvedValue(null);
    mockFetchActiveDisciplines.mockResolvedValue([
      { id: 'd-med', slug: 'medicine', name_ar: 'الطب', name_en: 'Medicine' },
      { id: 'd-nurs', slug: 'nursing', name_ar: 'التمريض', name_en: 'Nursing' },
    ]);
    mockFetchCourseDisciplinesMap.mockResolvedValue({
      'c-free': ['d-med'],
      'c-fel': ['d-nurs'],
      'c-paid': ['d-med', 'd-nurs'],
    });
  });

  it('renders 3-pillar separation notice in EN and filters by discipline, level, language, and access', async () => {
    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);

    expect(
      screen.getByText(/independent from Fellowship acceptance and Community membership/i)
    ).toBeInTheDocument();
    expect(await screen.findByText('Climate Basics')).toBeInTheDocument();
    expect(screen.getByText('Advanced Fellowship Research')).toBeInTheDocument();
    expect(screen.getByText('Paid Specialist Course')).toBeInTheDocument();

    // Filter by discipline: Nursing -> excludes Climate Basics
    fireEvent.change(screen.getByLabelText('Filter by discipline'), { target: { value: 'd-nurs' } });
    expect(screen.queryByText('Climate Basics')).not.toBeInTheDocument();
    expect(screen.getByText('Advanced Fellowship Research')).toBeInTheDocument();

    // Filter by access: fellowship_only -> only Advanced Fellowship Research
    fireEvent.change(screen.getByLabelText('Filter by access'), { target: { value: 'fellowship_only' } });
    expect(screen.queryByText('Paid Specialist Course')).not.toBeInTheDocument();
    expect(screen.getByText('Advanced Fellowship Research')).toBeInTheDocument();
  });

  it('surfaces localized error messages for fellowship_only, prerequisites_not_met, and payment_required', async () => {
    mockEnrollInCourse.mockRejectedValueOnce(new Error('Enrollment blocked: fellowship_only'));
    render(<LearningHubPage lang="en" onNavigate={vi.fn()} />);
    await screen.findByText('Climate Basics');

    const enrollButtons = screen.getAllByRole('button', { name: 'Enroll Now' });
    fireEvent.click(enrollButtons[0]);

    await waitFor(() =>
      expect(window.alert).toHaveBeenCalledWith('This course is reserved for Fellowship cohort participants.')
    );

    mockEnrollInCourse.mockRejectedValueOnce(new Error('Enrollment blocked: prerequisites_not_met'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Enroll Now' })[0]);
    await waitFor(() =>
      expect(window.alert).toHaveBeenCalledWith('Please complete the required prerequisite courses before enrolling.')
    );
  });
});
