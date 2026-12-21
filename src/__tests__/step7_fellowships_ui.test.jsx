import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/preact';

const MOCK_USER = { id: 'u-1', email: 'applicant@climamedix.org' };
const mockHasPermission = vi.fn(() => true);

vi.mock('../features/auth/hooks/useAuth', () => ({
  useAuth: () => ({
    user: MOCK_USER,
    hasPermission: mockHasPermission,
  }),
}));

const mockFetchFellowships = vi.fn();
const mockFetchMyApplications = vi.fn();
const mockSubmitFellowshipApplication = vi.fn();
const mockFetchCohortApplications = vi.fn();
const mockUpdateFellowshipApplication = vi.fn();
const mockDownloadCohortApplicationsCsv = vi.fn();
const mockFellowshipAction = vi.fn();

vi.mock('../features/fellowships/fellowshipsService', () => ({
  fetchFellowships: (...args) => mockFetchFellowships(...args),
  fetchMyApplications: (...args) => mockFetchMyApplications(...args),
  submitFellowshipApplication: (...args) => mockSubmitFellowshipApplication(...args),
  fetchCohortApplications: (...args) => mockFetchCohortApplications(...args),
  updateFellowshipApplication: (...args) => mockUpdateFellowshipApplication(...args),
  downloadCohortApplicationsCsv: (...args) => mockDownloadCohortApplicationsCsv(...args),
  fellowshipAction: (...args) => mockFellowshipAction(...args),
}));

vi.mock('../features/people/peopleService', () => ({
  fetchPeople: vi.fn().mockResolvedValue([]),
}));

vi.mock('../features/people/PeopleSection', () => ({
  PeopleSection: () => <div data-testid="people-section" />,
}));

const { FellowshipsPage } = await import('../features/fellowships/FellowshipsPage.jsx');
const { FellowshipAdminDashboard } = await import('../features/fellowships/FellowshipAdminDashboard.jsx');
const { FellowsPage } = await import('../features/people/FellowsPage.jsx');

const SAMPLE_DATA = {
  disciplines: [{ id: 'd-1', name_ar: 'الطب', name_en: 'Medicine' }],
  fellowships: [
    {
      id: 'f-1',
      name_ar: 'زمالة الصحة المناخية',
      name_en: 'Climate Health Fellowship',
      description_en: 'Cross-disciplinary programme',
      is_published: true,
      cohorts: [
        {
          id: 'c-1',
          cohort_label: '2027',
          status: 'open',
          available_seats: 25,
          application_deadline: '2027-02-01T00:00:00Z',
          application_schema: [
            { key: 'motivation', label_ar: 'الدافع', label_en: 'Motivation', type: 'textarea', required: true },
          ],
        },
      ],
    },
  ],
};

describe('Step 7 — Fellowships Core MVP UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFetchFellowships.mockResolvedValue(SAMPLE_DATA);
    mockFetchMyApplications.mockResolvedValue([]);
    mockSubmitFellowshipApplication.mockResolvedValue({ id: 'app-1', status: 'submitted' });
    mockFetchCohortApplications.mockResolvedValue([
      { id: 'app-1', user_id: 'u-1', status: 'submitted', score: null, internal_notes: '', responses: { motivation: 'Help communities' } },
    ]);
    mockUpdateFellowshipApplication.mockResolvedValue({ count: 1 });
    mockDownloadCohortApplicationsCsv.mockResolvedValue('"id","status"\r\n"app-1","submitted"');
    mockFellowshipAction.mockResolvedValue({ cohort: SAMPLE_DATA.fellowships[0].cohorts[0] });
  });

  it('FellowsPage contains zero hardcoded announcement or archive cards', async () => {
    render(<FellowsPage lang="en" onNavigate={vi.fn()} />);
    expect(screen.queryByText(/Vital Signs for Climate/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Public Health Fellowship/i)).not.toBeInTheDocument();
  });

  it('FellowshipsPage opens Apply modal, validates required field, and submits application', async () => {
    render(<FellowshipsPage lang="en" onNavigate={vi.fn()} />);
    expect(await screen.findByText('Climate Health Fellowship')).toBeInTheDocument();
    expect(screen.getByText(/independent from Academy course purchases and Community membership/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Apply Now' }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    // Required validation blocks empty submit
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Required field: Motivation/i);

    fireEvent.input(screen.getByLabelText(/Motivation/i), { target: { value: 'Passionate about climate health' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    await waitFor(() =>
      expect(mockSubmitFellowshipApplication).toHaveBeenCalledWith({
        cohort_id: 'c-1',
        discipline_id: null,
        responses: { motivation: 'Passionate about climate health' },
        status: 'submitted',
      })
    );
  });

  it('FellowshipAdminDashboard supports form builder save and applicant review bulk decision', async () => {
    render(<FellowshipAdminDashboard lang="en" onNavigate={vi.fn()} />);

    // Form Builder tab
    fireEvent.click(await screen.findByRole('button', { name: 'Form Builder' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Save Form' }));
    await waitFor(() =>
      expect(mockFellowshipAction).toHaveBeenCalledWith('PATCH', {
        action: 'update_cohort',
        id: 'c-1',
        application_schema: [
          { key: 'motivation', label_ar: 'الدافع', label_en: 'Motivation', type: 'textarea', required: true },
        ],
      })
    );

    // Applications & Review tab
    fireEvent.click(screen.getByRole('button', { name: 'Applications & Review' }));
    expect(await screen.findByText('Help communities')).toBeInTheDocument();

    const checkboxes = screen.getAllByRole('checkbox');
    fireEvent.click(checkboxes[0]);
    fireEvent.change(screen.getByLabelText('Bulk decision'), { target: { value: 'accepted' } });
    fireEvent.click(screen.getByRole('button', { name: /Apply to \(1\)/i }));
    await waitFor(() =>
      expect(mockUpdateFellowshipApplication).toHaveBeenCalledWith({
        action: 'bulk_status',
        ids: ['app-1'],
        status: 'accepted',
      })
    );
  });
});

