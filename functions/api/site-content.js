// /api/site-content
//   GET    -> public flat map { items: { [key]: { key, value_ar, value_en, media_url, updated_at } }, updated_at }
//             Cached at Cloudflare edge (max-age=30, stale-while-revalidate=300) with ETag / 304 support.
//   PUT    { key, value_ar?, value_en?, media_url? }  -> EXPLICIT 'edit:site_content' permission ONLY (no role bypass!)
//   DELETE ?key=<key> or { key }                      -> EXPLICIT 'edit:site_content' permission ONLY (no role bypass!)
import { json, adminClient, getCaller, readJson } from '../_lib/network.js';

const KEY_RE = /^[a-z0-9][a-z0-9._-]{0,119}$/;
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
};

function isSafeMediaUrl(value) {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

async function hasExplicitSiteContentPermission(sb, userId) {
  if (!userId) return false;
  const { data: perm, error: permErr } = await sb
    .from('permissions')
    .select('id')
    .eq('perm_key', 'edit:site_content')
    .maybeSingle();
  if (permErr || !perm?.id) return false;

  const { data: grant, error: grantErr } = await sb
    .from('user_permissions')
    .select('id')
    .eq('user_id', userId)
    .eq('permission_id', perm.id)
    .eq('is_granted', true)
    .is('resource_type', null)
    .is('resource_id', null)
    .maybeSingle();
  if (grantErr) return false;
  return Boolean(grant?.id);
}

async function authorizeEditor(request, env) {
  const user = await getCaller(request, env);
  if (!user) return { response: json({ error: 'unauthorized' }, 401) };
  const sb = adminClient(env);
  if (!(await hasExplicitSiteContentPermission(sb, user.id))) {
    return { response: json({ error: 'forbidden' }, 403) };
  }
  return { user, sb };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ request, env }) {
  try {
    const sb = adminClient(env);
    const { data, error } = await sb
      .from('site_content')
      .select('key, value_ar, value_en, media_url, updated_at')
      .order('key', { ascending: true });
    if (error) throw error;

    const rows = Array.isArray(data) ? data : [];
    const items = {};
    let latestUpdatedAt = '';
    for (const row of rows) {
      if (!row?.key) continue;
      items[row.key] = {
        key: row.key,
        value_ar: row.value_ar ?? null,
        value_en: row.value_en ?? null,
        media_url: row.media_url ?? null,
        updated_at: row.updated_at || null,
      };
      if (row.updated_at && row.updated_at > latestUpdatedAt) {
        latestUpdatedAt = row.updated_at;
      }
    }

    const etag = `"sc-${rows.length}-${latestUpdatedAt || 'empty'}"`;
    const cacheHeaders = {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=30, stale-while-revalidate=300',
      ETag: etag,
    };

    const ifNoneMatch = request.headers.get('if-none-match');
    if (ifNoneMatch && ifNoneMatch === etag) {
      return new Response(null, { status: 304, headers: cacheHeaders });
    }

    return new Response(JSON.stringify({ items, updated_at: latestUpdatedAt || null }), {
      status: 200,
      headers: cacheHeaders,
    });
  } catch (err) {
    console.error('[site-content] GET error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  try {
    const auth = await authorizeEditor(request, env);
    if (auth.response) return auth.response;
    const { user, sb } = auth;

    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);

    const key = typeof body.key === 'string' ? body.key.trim() : '';
    if (!KEY_RE.test(key)) return json({ error: 'invalid_key' }, 400);

    const payload = { key, updated_by: user.id };
    if (body.value_ar !== undefined) {
      if (body.value_ar !== null && typeof body.value_ar !== 'string') {
        return json({ error: 'invalid_value' }, 400);
      }
      payload.value_ar = body.value_ar === null ? null : body.value_ar.slice(0, 8000);
    }
    if (body.value_en !== undefined) {
      if (body.value_en !== null && typeof body.value_en !== 'string') {
        return json({ error: 'invalid_value' }, 400);
      }
      payload.value_en = body.value_en === null ? null : body.value_en.slice(0, 8000);
    }
    if (body.media_url !== undefined) {
      const urlVal = body.media_url === null ? null : String(body.media_url).trim().slice(0, 1500);
      if (!isSafeMediaUrl(urlVal)) return json({ error: 'invalid_media_url' }, 400);
      payload.media_url = urlVal || null;
    }

    const { data, error } = await sb
      .from('site_content')
      .upsert(payload, { onConflict: 'key' })
      .select('key, value_ar, value_en, media_url, updated_at')
      .single();
    if (error) throw error;

    return new Response(JSON.stringify({ item: data }), {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[site-content] PUT error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const auth = await authorizeEditor(request, env);
    if (auth.response) return auth.response;
    const { sb } = auth;

    const url = new URL(request.url);
    let key = url.searchParams.get('key');
    if (!key) {
      const body = await readJson(request);
      key = typeof body?.key === 'string' ? body.key : '';
    }
    key = String(key || '').trim();
    if (!KEY_RE.test(key)) return json({ error: 'invalid_key' }, 400);

    const { error } = await sb.from('site_content').delete().eq('key', key);
    if (error) throw error;

    return new Response(JSON.stringify({ deleted: true, key }), {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[site-content] DELETE error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

