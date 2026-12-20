// /api/network-admin  (requires manage:network for every method)
//   GET   ?resource=stats
//   GET   ?resource=applications&status=pending|needs_info|approved|rejected|inactive|all&q=text
//   GET   ?resource=messages&status=unread|read|replied|all
//   GET   ?resource=cms
//   PATCH { resource: 'message', id, status }
//   PUT   { resource: 'cms', section_key, content_ar, content_en, media_url }
import {
  json, options, adminClient, getCaller, hasNetworkPermission, readJson,
} from '../_lib/network.js';
import { CMS_SECTION_KEYS, MEMBERSHIP_STATUSES, isHttpsUrl } from '../../src/features/network/networkSchema.js';

const MESSAGE_STATUSES = ['unread', 'read', 'replied'];
const MAX_CMS_BYTES = 64 * 1024;

async function authorize(request, env) {
  const user = await getCaller(request, env);
  if (!user) return { response: json({ error: 'unauthorized' }, 401) };
  const sb = adminClient(env);
  if (!(await hasNetworkPermission(sb, user.id, 'manage:network'))) {
    return { response: json({ error: 'forbidden' }, 403) };
  }
  return { user, sb };
}

export async function onRequestOptions() {
  return options();
}

export async function onRequestGet({ request, env }) {
  try {
    const auth = await authorize(request, env);
    if (auth.response) return auth.response;
    const { sb } = auth;
    const url = new URL(request.url);
    const resource = url.searchParams.get('resource') || 'stats';

    if (resource === 'stats') {
      const { data: rows, error } = await sb
        .from('network_memberships')
        .select('status, country, professional_category');
      if (error) throw error;
      const byStatus = Object.fromEntries(MEMBERSHIP_STATUSES.map((s) => [s, 0]));
      const byCountry = {};
      const byCategory = {};
      for (const r of rows || []) {
        byStatus[r.status] = (byStatus[r.status] || 0) + 1;
        if (r.status === 'approved') {
          if (r.country) byCountry[r.country] = (byCountry[r.country] || 0) + 1;
          if (r.professional_category) byCategory[r.professional_category] = (byCategory[r.professional_category] || 0) + 1;
        }
      }
      const { count: unread, error: msgErr } = await sb
        .from('network_contact_messages')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'unread');
      if (msgErr) throw msgErr;
      return json({ stats: { byStatus, byCountry, byCategory, unreadMessages: unread || 0, total: (rows || []).length } });
    }

    if (resource === 'applications') {
      const status = url.searchParams.get('status') || 'pending';
      const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
      let query = sb
        .from('network_memberships')
        .select('*')
        .order('submitted_at', { ascending: false })
        .limit(500);
      if (status !== 'all') {
        if (!MEMBERSHIP_STATUSES.includes(status)) return json({ error: 'invalid_status' }, 400);
        query = query.eq('status', status);
      }
      if (q) {
        // Strip characters that have meaning in PostgREST filter syntax.
        const safe = q.replace(/[%,()*\\]/g, ' ');
        query = query.or(`full_name.ilike.%${safe}%,email.ilike.%${safe}%,institution.ilike.%${safe}%`);
      }
      const { data, error } = await query;
      if (error) throw error;
      return json({ applications: data || [] });
    }

    if (resource === 'messages') {
      const status = url.searchParams.get('status') || 'all';
      let query = sb
        .from('network_contact_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (status !== 'all') {
        if (!MESSAGE_STATUSES.includes(status)) return json({ error: 'invalid_status' }, 400);
        query = query.eq('status', status);
      }
      const { data, error } = await query;
      if (error) throw error;
      return json({ messages: data || [] });
    }

    if (resource === 'cms') {
      const { data, error } = await sb.from('network_cms_content').select('*');
      if (error) throw error;
      return json({ sections: data || [] });
    }

    return json({ error: 'unknown_resource' }, 400);
  } catch (err) {
    console.error('[network-admin] GET', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const auth = await authorize(request, env);
    if (auth.response) return auth.response;
    const body = await readJson(request);

    if (body?.resource === 'message') {
      if (typeof body.id !== 'string' || !body.id.trim() || !MESSAGE_STATUSES.includes(body.status)) {
        return json({ error: 'invalid_body' }, 400);
      }
      const { data, error } = await auth.sb
        .from('network_contact_messages')
        .update({ status: body.status })
        .eq('id', body.id)
        .select('*')
        .maybeSingle();
      if (error) throw error;
      if (!data) return json({ error: 'not_found' }, 404);
      return json({ message: data });
    }

    return json({ error: 'unknown_resource' }, 400);
  } catch (err) {
    console.error('[network-admin] PATCH', err);
    return json({ error: 'server_error' }, 500);
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export async function onRequestPut({ request, env }) {
  try {
    const auth = await authorize(request, env);
    if (auth.response) return auth.response;
    const body = await readJson(request);

    if (body?.resource === 'cms') {
      const key = body.section_key;
      if (!CMS_SECTION_KEYS.includes(key)) return json({ error: 'invalid_section' }, 400);
      if (!isPlainObject(body.content_ar) || !isPlainObject(body.content_en)) {
        return json({ error: 'invalid_body' }, 400);
      }
      const enc = new TextEncoder();
      const size = enc.encode(JSON.stringify(body.content_ar)).byteLength + enc.encode(JSON.stringify(body.content_en)).byteLength;
      if (size > MAX_CMS_BYTES) return json({ error: 'too_large' }, 413);
      const mediaUrl = typeof body.media_url === 'string' && body.media_url.trim() ? body.media_url.trim() : null;
      if (mediaUrl && !isHttpsUrl(mediaUrl)) return json({ error: 'invalid_media_url' }, 400);

      const { data, error } = await auth.sb
        .from('network_cms_content')
        .upsert({
          section_key: key,
          content_ar: body.content_ar,
          content_en: body.content_en,
          media_url: mediaUrl,
          updated_by: auth.user.id,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'section_key' })
        .select('*')
        .single();
      if (error) throw error;
      return json({ section: data });
    }

    return json({ error: 'unknown_resource' }, 400);
  } catch (err) {
    console.error('[network-admin] PUT', err);
    return json({ error: 'server_error' }, 500);
  }
}
