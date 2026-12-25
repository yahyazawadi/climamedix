import { supabase } from '../../utils/supabaseClient';

async function authHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' };
}

export async function fetchPeople({ kind = 'all', includeHidden = false } = {}) {
  const params = new URLSearchParams({ kind, _t: String(Date.now()) });
  if (includeHidden) params.set('includeHidden', 'true');

  const headers = includeHidden ? await authHeaders() : {};
  const res = await fetch(`/api/people?${params.toString()}`, {
    headers,
    cache: 'no-store',
  });
  if (!res.ok) {
    // Graceful fallback to direct Supabase public read when local Vite dev
    // is running without Cloudflare Pages Functions.
    if (res.status === 404 && !includeHidden) {
      let query = supabase
        .from('people')
        .select('id, kind, cohort, name_ar, name_en, role_ar, role_en, bio_ar, bio_en, photo_url, sort_order, is_visible, updated_at')
        .eq('is_visible', true)
        .order('cohort', { ascending: false })
        .order('sort_order', { ascending: true });
      if (kind !== 'all') query = query.eq('kind', kind);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    }
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load people (${res.status})`);
  }
  const data = await res.json();
  return data.people || [];
}

export async function createPerson(payload) {
  const headers = await authHeaders();
  const res = await fetch('/api/people', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed to create (${res.status})`);
  return data.person;
}

export async function updatePerson(payload) {
  const headers = await authHeaders();
  const res = await fetch('/api/people', {
    method: 'PATCH',
    headers,
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed to update (${res.status})`);
  return data.person;
}

export async function deletePerson(id) {
  const headers = await authHeaders();
  const res = await fetch(`/api/people?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Failed to delete (${res.status})`);
  return true;
}

