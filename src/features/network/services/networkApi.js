import { supabase } from '../../../utils/supabaseClient';

async function authHeaders() {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/**
 * Call a Network Pages Function. Never throws for HTTP errors:
 * resolves to { ok, status, data } so callers can show field errors.
 */
export async function apiRequest(path, { method = 'GET', body } = {}) {
  const headers = { ...(await authHeaders()) };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  try {
    const res = await fetch(path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data: data || {} };
  } catch {
    return { ok: false, status: 0, data: { error: 'network' } };
  }
}

const qs = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')).toString();

export const networkApi = {
  getMyMembership: () => apiRequest('/api/network-membership'),
  submitApplication: (payload) => apiRequest('/api/network-membership', { method: 'POST', body: payload }),
  sendContact: (payload) => apiRequest('/api/network-contact', { method: 'POST', body: payload }),

  admin: {
    stats: () => apiRequest(`/api/network-admin?${qs({ resource: 'stats' })}`),
    applications: (status, q) => apiRequest(`/api/network-admin?${qs({ resource: 'applications', status, q })}`),
    messages: (status) => apiRequest(`/api/network-admin?${qs({ resource: 'messages', status })}`),
    cms: () => apiRequest(`/api/network-admin?${qs({ resource: 'cms' })}`),
    review: (id, action, message, adminNotes) =>
      apiRequest('/api/network-membership', {
        method: 'PATCH',
        body: { id, action, message, ...(adminNotes !== undefined ? { admin_notes: adminNotes } : {}) },
      }),
    setMessageStatus: (id, status) =>
      apiRequest('/api/network-admin', { method: 'PATCH', body: { resource: 'message', id, status } }),
    saveCms: (section) => apiRequest('/api/network-admin', { method: 'PUT', body: { resource: 'cms', ...section } }),
  },
};

/** Public CMS overrides (RLS allows anonymous read). Returns { [section_key]: row }. */
export async function fetchCmsSections() {
  try {
    const { data, error } = await supabase
      .from('network_cms_content')
      .select('section_key, content_ar, content_en, media_url, updated_at');
    if (error || !Array.isArray(data)) return {};
    return Object.fromEntries(
      data.filter((row) => row && row.section_key).map((row) => [row.section_key, row])
    );
  } catch {
    return {};
  }
}

/** Aggregate, non-personal member stats. Returns null when unavailable. */
export async function fetchPublicStats() {
  try {
    const { data, error } = await supabase.rpc('network_public_stats');
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}

export async function fetchUpcomingEvents(limit = 3) {
  try {
    const { data, error } = await supabase
      .from('events')
      .select('id, title_ar, title_en, description_ar, description_en, event_date, type_ar, type_en, registration_link')
      .gte('event_date', new Date().toISOString())
      .order('event_date', { ascending: true })
      .limit(limit);
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch {
    return [];
  }
}
