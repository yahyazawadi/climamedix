import { supabase } from '../../utils/supabaseClient';

async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchFellowships({ includeDrafts = false } = {}) {
  const params = new URLSearchParams();
  if (includeDrafts) params.set('includeDrafts', 'true');
  const headers = includeDrafts ? await authHeaders() : {};
  const qs = params.toString();
  const res = await fetch(`/api/fellowships${qs ? `?${qs}` : ''}`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load fellowships (${res.status})`);
  }
  try {
    return await res.json();
  } catch {
    throw new Error('Invalid fellowships response format');
  }
}

export async function fellowshipAction(method, payload) {
  const headers = await authHeaders();
  const res = await fetch('/api/fellowships', {
    method,
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function removeCohortCourse(id) {
  if (!id || typeof id !== 'string') {
    throw new Error('id_required');
  }
  const headers = await authHeaders();
  const res = await fetch(`/api/fellowships?type=course_requirement&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Delete failed (${res.status})`);
  return data;
}

export async function fetchMyApplications() {
  const headers = await authHeaders();
  const res = await fetch('/api/fellowship-applications', { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed to load applications (${res.status})`);
  return data.applications || [];
}

export async function fetchCohortApplications(cohortId, status = '') {
  if (!cohortId) throw new Error('cohort_id_required');
  const params = new URLSearchParams({ cohort_id: cohortId });
  if (status && status !== 'all') params.set('status', status);
  const headers = await authHeaders();
  const res = await fetch(`/api/fellowship-applications?${params.toString()}`, { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed to load cohort applications (${res.status})`);
  return data.applications || [];
}

export async function submitFellowshipApplication(payload) {
  const headers = await authHeaders();
  const res = await fetch('/api/fellowship-applications', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Application failed (${res.status})`);
  return data.application;
}

export async function updateFellowshipApplication(payload) {
  const headers = await authHeaders();
  const res = await fetch('/api/fellowship-applications', {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Update failed (${res.status})`);
  return data;
}

export async function downloadCohortApplicationsCsv(cohortId, status = '') {
  if (!cohortId) throw new Error('cohort_id_required');
  const params = new URLSearchParams({ cohort_id: cohortId, format: 'csv' });
  if (status && status !== 'all') params.set('status', status);
  const headers = await authHeaders();
  const res = await fetch(`/api/fellowship-applications?${params.toString()}`, { headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `CSV export failed (${res.status})`);
  }
  return res.text();
}

export async function fetchMyFellowshipEnrollments() {
  const headers = await authHeaders();
  const res = await fetch('/api/fellowship-enrollments', { headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed to load enrollments (${res.status})`);
  return data.enrollments || [];
}

export async function selectFellowshipTrack(enrollmentId, track) {
  const headers = await authHeaders();
  const res = await fetch('/api/fellowship-enrollments', {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ action: 'select_track', id: enrollmentId, track }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Track update failed (${res.status})`);
  return data.enrollment;
}
