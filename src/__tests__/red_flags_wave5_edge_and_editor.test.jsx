import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/preact';
import { Component } from 'preact';

const { mockUploadFileToR2, mockSubmitApplication, mockCmsContent, capturedBlots, quillInstances } = vi.hoisted(() => ({
  mockUploadFileToR2: vi.fn(),
  mockSubmitApplication: vi.fn(),
  mockCmsContent: vi.fn(),
  capturedBlots: {},
  quillInstances: [],
}));

vi.mock('../utils/s3Client', () => ({
  uploadFileToR2: mockUploadFileToR2,
}));

vi.mock('../features/network/services/networkApi', () => ({
  networkApi: {
    submitApplication: mockSubmitApplication,
  },
}));

vi.mock('../features/network/hooks/useNetworkData', () => ({
  useNetworkCms: () => mockCmsContent,
}));

vi.mock('react-quill/dist/quill.snow.css', () => ({}));

vi.mock('react-quill', async () => {
  const { Component: PComponent } = await vi.importActual('preact');
  class MockBlockEmbed {
    static create(url) {
      const node = document.createElement('div');
      node.setAttribute('src', url || '');
      return node;
    }
    static value(node) {
      return node.getAttribute('src');
    }
  }

  const mockQuill = {
    import: vi.fn((path) => (path === 'blots/block/embed' ? MockBlockEmbed : null)),
    register: vi.fn((blot) => {
      if (blot?.blotName) capturedBlots[blot.blotName] = blot;
    }),
  };

  class MockReactQuill extends PComponent {
    constructor(props) {
      super(props);
      this.editor = {
        getSelection: vi.fn(() => ({ index: 0 })),
        getLength: vi.fn(() => 1),
        insertEmbed: vi.fn(),
        setSelection: vi.fn(),
      };
      quillInstances.push(this);
    }
    getEditor() {
      return this.editor;
    }
    render() {
      return (
        <div className="quill">
          <div className="ql-toolbar">
            <button type="button" className="ql-media" />
            <button type="button" className="ql-audio" />
            <button type="button" className="ql-bold" />
          </div>
          <div className="ql-editor">{this.props.value}</div>
        </div>
      );
    }
  }

  return { default: MockReactQuill, Quill: mockQuill };
});

import * as networkLib from '../../functions/_lib/network.js';
import { MembershipForm } from '../features/network/components/MembershipForm.jsx';
import { NetworkAbout } from '../features/network/components/NetworkAbout.jsx';
import { LinkButton } from '../features/network/components/NetworkUi.jsx';
import { RichTextEditor } from '../features/shared/components/RichTextEditor.jsx';
import { Button } from '../features/shared/components/Button.jsx';
import { GlassCard } from '../features/shared/components/GlassCard.jsx';

const VALID_APPLICATION_INITIAL = {
  full_name: 'Dr. Sara Ali',
  country: 'EG',
  city: 'Cairo',
  professional_category: 'healthcare_professional',
  healthcare_specialty: 'Pulmonology',
  institution: 'Cairo Hospital',
  current_position: 'Attending Physician',
  linkedin_url: '',
  areas_of_interest: ['climate_health'],
  why_join: 'Advancing climate-resilient healthcare across MENA.',
  cv_url: '',
  consent_public_profile: true,
};

describe('Wave 5 Red Flags: functions/_lib/network.js', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => '',
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('sendNetworkEmail must NOT throw when env is null/undefined (per JSDoc "never throw")', async () => {
    await expect(
      networkLib.sendNetworkEmail(null, { to: 'a@b.com', subject: 'Hi', html: '<p>Hi</p>' })
    ).resolves.toMatchObject({ sent: false });
  });

  it('sendNetworkEmail must reject/strip CRLF characters in subject header', async () => {
    await networkLib.sendNetworkEmail(
      { RESEND_API_KEY: 're_test_key' },
      { to: 'admin@climamedix.org', subject: 'Hello\r\nBcc: evil@attacker.com', html: '<p>x</p>' }
    );
    const body = JSON.parse(globalThis.fetch.mock.calls[0][1].body);
    expect(body.subject).not.toMatch(/[\r\n]/);
  });

  it('sendNetworkEmail must NOT call Resend API when recipient "to" is missing or empty', async () => {
    const res = await networkLib.sendNetworkEmail(
      { RESEND_API_KEY: 're_test_key' },
      { to: '', subject: 'Test', html: '<p>Body</p>' }
    );
    expect(res.sent).toBe(false);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('adminEmail must NOT throw on null env and must fallback for whitespace/CRLF values', () => {
    expect(() => networkLib.adminEmail(null)).not.toThrow();
    expect(networkLib.adminEmail({ NETWORK_ADMIN_EMAIL: '   ' })).toBe('contact@climamedix.org');
    expect(networkLib.adminEmail({ NETWORK_ADMIN_EMAIL: 'a@b.com\r\nBcc:x@y.com' })).not.toMatch(/[\r\n]/);
  });

  it('siteUrl must strip multiple trailing slashes and reject non-http(s) schemes', () => {
    expect(() => networkLib.siteUrl(null)).not.toThrow();
    expect(networkLib.siteUrl({ PUBLIC_SITE_URL: 'https://climamedix.org///' })).toBe('https://climamedix.org');
    expect(networkLib.siteUrl({ PUBLIC_SITE_URL: 'javascript:alert(1)' })).not.toMatch(/^javascript:/i);
  });

  it('adminClient must throw clean config error (not TypeError) when env is null', () => {
    expect(() => networkLib.adminClient(null)).toThrow('Server is missing Supabase configuration');
  });

  it('json() must handle status 204 without throwing invalid Response body error', () => {
    expect(() => networkLib.json(null, 204)).not.toThrow();
  });

  it('hasNetworkPermission must NOT swallow Supabase errors as silent false', async () => {
    const mockSb = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: new Error('DB connection lost') }),
            eq: async () => ({ data: null, error: new Error('DB connection lost') }),
          }),
        }),
      }),
    };
    await expect(networkLib.hasNetworkPermission(mockSb, 'user-1', 'network:review')).rejects.toThrow();
  });
});

describe('Wave 5 Red Flags: MembershipForm.jsx', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cleanup();
  });

  it('handles rejected networkApi.submitApplication without unhandled rejection or permanent stuck busy state', async () => {
    mockSubmitApplication.mockRejectedValueOnce(new Error('Network offline'));
    const onSubmitted = vi.fn();

    const { container } = render(
      <MembershipForm
        lang="en"
        accountEmail="sara@example.org"
        initial={VALID_APPLICATION_INITIAL}
        onSubmitted={onSubmitted}
      />
    );

    const form = container.querySelector('form');
    const submitBtn = container.querySelector('button[type="submit"]');

    await fireEvent.submit(form);

    await waitFor(() => {
      expect(submitBtn.disabled).toBe(false);
    });
  });

  it('does NOT double-submit when two submit events fire synchronously before rerender', async () => {
    let resolveSubmit;
    mockSubmitApplication.mockImplementation(
      () => new Promise((resolve) => { resolveSubmit = resolve; })
    );

    const { container } = render(
      <MembershipForm
        lang="en"
        accountEmail="sara@example.org"
        initial={VALID_APPLICATION_INITIAL}
        onSubmitted={vi.fn()}
      />
    );

    const form = container.querySelector('form');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));

    expect(mockSubmitApplication).toHaveBeenCalledTimes(1);
    resolveSubmit({ ok: true, data: { membership: { id: 'm1' } } });
  });

  it('does NOT crash when 422 response omits res.data', async () => {
    mockSubmitApplication.mockResolvedValueOnce({ ok: false, status: 422 });
    const { container } = render(
      <MembershipForm
        lang="en"
        accountEmail="sara@example.org"
        initial={VALID_APPLICATION_INITIAL}
        onSubmitted={vi.fn()}
      />
    );

    fireEvent.submit(container.querySelector('form'));

    await waitFor(() => {
      expect(container.querySelector('[role="alert"]')).toBeTruthy();
    });
  });

  it('does NOT leak signed query token in CV filename display', () => {
    const { container } = render(
      <MembershipForm
        lang="en"
        accountEmail="sara@example.org"
        initial={{
          ...VALID_APPLICATION_INITIAL,
          cv_url: 'https://r2.climamedix.org/network-cvs/sara-cv.pdf?X-Amz-Signature=SECRET123&token=ABC',
        }}
        onSubmitted={vi.fn()}
      />
    );
    const fileNameEl = container.querySelector('.cmn-file__name');
    expect(fileNameEl?.textContent).not.toContain('SECRET123');
    expect(fileNameEl?.textContent).not.toContain('X-Amz-Signature');
  });

  it('clears previously selected valid cvFile when user subsequently picks an invalid file', () => {
    const { container } = render(
      <MembershipForm
        lang="en"
        accountEmail="sara@example.org"
        initial={VALID_APPLICATION_INITIAL}
        onSubmitted={vi.fn()}
      />
    );

    const fileInput = container.querySelector('input[type="file"]');
    const validPdf = new File(['%PDF-1.4'], 'good-cv.pdf', { type: 'application/pdf' });
    Object.defineProperty(fileInput, 'files', { value: [validPdf], configurable: true });
    fireEvent.change(fileInput);
    expect(container.querySelector('.cmn-file__name')?.textContent).toContain('good-cv.pdf');

    const badFile = new File(['not a pdf'], 'malware.exe', { type: 'application/x-msdownload' });
    Object.defineProperty(fileInput, 'files', { value: [badFile], configurable: true });
    fireEvent.change(fileInput);

    expect(container.querySelector('.cmn-file__name')).toBeNull();
  });
});

describe('Wave 5 Red Flags: NetworkAbout.jsx & NetworkUi.jsx', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cleanup();
  });

  it('NetworkAbout must NOT crash when CMS returns whoCanJoin as null/undefined', () => {
    mockCmsContent.mockReturnValue({
      title: 'About',
      whoBody: 'Body',
      visionTitle: 'Vision',
      vision: 'V',
      missionTitle: 'Mission',
      mission: 'M',
      whyTitle: 'Why',
      why: 'W',
      whoCanJoinTitle: 'Who can join',
      whoCanJoin: null,
      relationshipTitle: 'Relationship',
      relationship: 'R',
    });

    expect(() => render(<NetworkAbout lang="en" go={vi.fn()} />)).not.toThrow();
  });

  it('LinkButton must NOT throw when onClick prop is omitted', () => {
    const errors = [];
    const onError = (e) => {
      errors.push(e.error || e.message);
      e.preventDefault();
    };
    window.addEventListener('error', onError);
    try {
      const { getByRole } = render(<LinkButton href="/network/about">About</LinkButton>);
      fireEvent.click(getByRole('link'));
    } finally {
      window.removeEventListener('error', onError);
    }
    expect(errors).toEqual([]);
  });

  it('LinkButton must NOT preventDefault on Ctrl/Cmd/middle click (new tab navigation)', () => {
    const onClick = vi.fn();
    const { getByRole } = render(<LinkButton href="/network/about" onClick={onClick}>About</LinkButton>);
    const link = getByRole('link');
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('LinkButton must sanitize/block javascript: URLs in href', () => {
    const { container } = render(<LinkButton href="javascript:alert(1)" onClick={vi.fn()}>Bad</LinkButton>);
    expect(container.querySelector('a').getAttribute('href') || '').not.toMatch(/^javascript:/i);
  });
});

describe('Wave 5 Red Flags: RichTextEditor.jsx', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    quillInstances.length = 0;
    cleanup();
  });

  it('VideoBlot must reject javascript: URLs in src attribute', () => {
    const node = capturedBlots.video.create('javascript:alert(1)');
    expect(node.getAttribute('src') || '').not.toMatch(/^javascript:/i);
  });

  it('AudioBlot must reject javascript: URLs in src attribute', () => {
    const node = capturedBlots.audio.create('javascript:alert(1)');
    expect(node.getAttribute('src') || '').not.toMatch(/^javascript:/i);
  });

  it('injects custom media/audio SVG icons into ALL mounted editor instances (not just the first)', () => {
    const { container } = render(
      <div>
        <RichTextEditor value="" onChange={vi.fn()} isRtl={false} />
        <RichTextEditor value="" onChange={vi.fn()} isRtl={false} />
      </div>
    );

    const mediaBtns = container.querySelectorAll('.ql-media');
    expect(mediaBtns.length).toBe(2);
    expect(mediaBtns[0].innerHTML).toContain('<svg');
    expect(mediaBtns[1].innerHTML).toContain('<svg');
  });

  it('memoizes toolbar modules reference across re-renders with identical props', () => {
    const onChange = vi.fn();
    const { rerender } = render(<RichTextEditor value="a" onChange={onChange} isRtl={false} />);
    const firstModules = quillInstances[0].props.modules;
    rerender(<RichTextEditor value="ab" onChange={onChange} isRtl={false} />);
    const secondModules = quillInstances[0].props.modules;
    expect(secondModules).toBe(firstModules);
  });
});

describe('Wave 5 Red Flags: Button.jsx & GlassCard.jsx', () => {
  beforeEach(() => {
    cleanup();
  });

  it('Button with target="_blank" must set rel="noopener noreferrer" to prevent reverse tabnabbing', () => {
    const { getByRole } = render(
      <Button href="https://example.com" target="_blank">External</Button>
    );
    const rel = getByRole('link').getAttribute('rel') || '';
    expect(rel).toContain('noopener');
    expect(rel).toContain('noreferrer');
  });

  it('Button with href and disabled must block onClick and expose aria-disabled="true"', () => {
    const onClick = vi.fn();
    const { container } = render(
      <Button href="/dangerous" disabled onClick={onClick}>Delete</Button>
    );
    const link = container.querySelector('a');
    expect(link.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(link);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('Button must reject javascript: URLs in href', () => {
    const { container } = render(
      <Button href="javascript:alert(1)">Click</Button>
    );
    expect(container.querySelector('a').getAttribute('href') || '').not.toMatch(/^javascript:/i);
  });

  it('GlassCard must preserve figma-glass-card class even when className is null or class is passed', () => {
    const { container } = render(
      <div>
        <GlassCard className={null}>A</GlassCard>
        <GlassCard class="extra">B</GlassCard>
      </div>
    );
    expect(container.children[0].children[0].className).not.toContain('null');
    expect(container.children[0].children[1].className).toContain('figma-glass-card');
  });
});
