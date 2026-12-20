// Shared by the browser (form) and the Cloudflare Pages Functions (server
// validation), so both sides always agree on what a valid application is.
// Keep this file dependency-free.

export const MEMBERSHIP_STATUSES = ['not_member', 'pending', 'approved', 'rejected', 'inactive', 'needs_info'];

export const PROFESSIONAL_CATEGORIES = ['student', 'healthcare_professional', 'researcher', 'other'];

export const AREAS_OF_INTEREST = [
  'public_health',
  'climate_health',
  'environmental_health',
  'sustainable_healthcare',
  'scientific_research',
  'health_education',
  'advocacy',
];

// The 22 Arab League member states (ISO 3166-1 alpha-2).
export const ARAB_COUNTRIES = [
  'DZ', 'BH', 'KM', 'DJ', 'EG', 'IQ', 'JO', 'KW', 'LB', 'LY', 'MR',
  'MA', 'OM', 'PS', 'QA', 'SA', 'SO', 'SD', 'SY', 'TN', 'AE', 'YE',
];
// Applicants from outside the region can still apply.
export const OTHER_COUNTRY = 'OTHER';

export const FOCUS_AREA_SLUGS = ['research', 'education', 'sustainability', 'advocacy', 'opportunities'];

// CMS sections an admin may edit.
export const CMS_SECTION_KEYS = ['home', 'about', 'contact', ...FOCUS_AREA_SLUGS.map((s) => `focus:${s}`)];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const LIMITS = {
  short: 120,
  url: 500,
  whyJoin: 3000,
  contactSubject: 200,
  contactMessage: 5000,
};

const str = (v) => (typeof v === 'string' ? v.trim() : '');

export function isValidEmail(v) {
  return EMAIL_RE.test(str(v)) && str(v).length <= 254;
}

export function isHttpsUrl(v) {
  try {
    const u = new URL(str(v));
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Validate a membership application.
 * Returns { errors: {field: code}, value: cleanRecord }.
 * Error codes are translated on the client: 'required', 'invalid', 'too_long'.
 */
export function validateApplication(input) {
  const safeInput = input && typeof input === 'object' ? input : {};
  const errors = {};
  const v = {
    full_name: str(safeInput.full_name),
    email: str(safeInput.email).toLowerCase(),
    country: str(safeInput.country).toUpperCase(),
    city: str(safeInput.city),
    professional_category: str(safeInput.professional_category),
    healthcare_specialty: str(safeInput.healthcare_specialty),
    institution: str(safeInput.institution),
    current_position: str(safeInput.current_position),
    linkedin_url: str(safeInput.linkedin_url) || null,
    areas_of_interest: Array.isArray(safeInput.areas_of_interest)
      ? [...new Set(safeInput.areas_of_interest.map(str))]
      : [],
    why_join: str(safeInput.why_join),
    cv_url: str(safeInput.cv_url) || null,
    consent_public_profile: safeInput.consent_public_profile === true,
  };

  const requiredShort = ['full_name', 'city', 'healthcare_specialty', 'institution', 'current_position'];
  for (const f of requiredShort) {
    if (!v[f]) errors[f] = 'required';
    else if (v[f].length > LIMITS.short) errors[f] = 'too_long';
  }

  if (!v.email) errors.email = 'required';
  else if (!isValidEmail(v.email)) errors.email = 'invalid';

  if (!v.country) errors.country = 'required';
  else if (!ARAB_COUNTRIES.includes(v.country) && v.country !== OTHER_COUNTRY) errors.country = 'invalid';

  if (!v.professional_category) errors.professional_category = 'required';
  else if (!PROFESSIONAL_CATEGORIES.includes(v.professional_category)) errors.professional_category = 'invalid';

  if (v.areas_of_interest.length === 0) errors.areas_of_interest = 'required';
  else if (v.areas_of_interest.some((a) => !AREAS_OF_INTEREST.includes(a))) errors.areas_of_interest = 'invalid';

  if (!v.why_join) errors.why_join = 'required';
  else if (v.why_join.length > LIMITS.whyJoin) errors.why_join = 'too_long';

  if (v.linkedin_url) {
    if (v.linkedin_url.length > LIMITS.url || !isHttpsUrl(v.linkedin_url)) errors.linkedin_url = 'invalid';
  }
  if (v.cv_url) {
    if (v.cv_url.length > LIMITS.url || !isHttpsUrl(v.cv_url)) errors.cv_url = 'invalid';
  }

  return { errors, value: v };
}

export function validateContact(input) {
  const safeInput = input && typeof input === 'object' ? input : {};
  const errors = {};
  const v = {
    full_name: str(safeInput.full_name),
    email: str(safeInput.email).toLowerCase(),
    subject: str(safeInput.subject),
    message: str(safeInput.message),
  };
  if (!v.full_name) errors.full_name = 'required';
  else if (v.full_name.length > LIMITS.short) errors.full_name = 'too_long';
  if (!v.email) errors.email = 'required';
  else if (!isValidEmail(v.email)) errors.email = 'invalid';
  if (!v.subject) errors.subject = 'required';
  else if (v.subject.length > LIMITS.contactSubject) errors.subject = 'too_long';
  if (!v.message) errors.message = 'required';
  else if (v.message.length > LIMITS.contactMessage) errors.message = 'too_long';
  return { errors, value: v };
}

/**
 * Review transitions an admin can apply to an application.
 * action -> { from: allowed current statuses, to: new status }
 */
export const REVIEW_ACTIONS = {
  accept:     { from: ['pending', 'needs_info', 'rejected'], to: 'approved' },
  reject:     { from: ['pending', 'needs_info'],             to: 'rejected' },
  needs_info: { from: ['pending'],                           to: 'needs_info' },
  deactivate: { from: ['approved'],                          to: 'inactive' },
  reactivate: { from: ['inactive'],                          to: 'approved' },
};

// Statuses from which the applicant may (re)submit the form.
export const RESUBMITTABLE_STATUSES = ['needs_info', 'rejected'];
