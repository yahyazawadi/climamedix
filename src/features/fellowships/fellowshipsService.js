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
