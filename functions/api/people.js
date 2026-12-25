// /api/people
//   GET    ?kind=team|fellow|all&includeHidden=true
//   POST   { kind, cohort?, name_ar, name_en, role_ar?, role_en?, bio_ar?, bio_en?, photo_url?, sort_order?, is_visible? }  (requires manage:people)
//   PATCH  { id, ...fields }  (requires manage:people)
//   DELETE ?id=<uuid> or { id }  (requires manage:people)
import {
  json, options, adminClient, getCaller, hasNetworkPermission, readJson,
} from '../_lib/network.js';

const KINDS = ['team', 'fellow'];
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
};

function isSafePhotoUrl(value) {
  if (!value) return true;
  const trimmed = String(value).trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) return true;
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeText(value, maxLen = 500) {
  return String(value ?? '').trim().slice(0, maxLen);
}

async function authorizeEditor(request, env) {
  const user = await getCaller(request, env);
  if (!user) return { response: json({ error: 'unauthorized' }, 401) };
  const sb = adminClient(env);
  if (!(await hasNetworkPermission(sb, user.id, 'manage:people'))) {
    return { response: json({ error: 'forbidden' }, 403) };
  }
  return { user, sb };
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const kind = url.searchParams.get('kind') || 'all';
    const includeHidden = url.searchParams.get('includeHidden') === 'true';
    const sb = adminClient(env);

    let showHidden = false;
    if (includeHidden) {
      const user = await getCaller(request, env);
      if (!user) return json({ error: 'unauthorized' }, 401);
      if (!(await hasNetworkPermission(sb, user.id, 'manage:people'))) {
        return json({ error: 'forbidden' }, 403);
      }
      showHidden = true;
    }

    let query = sb
      .from('people')
      .select('id, kind, cohort, name_ar, name_en, role_ar, role_en, bio_ar, bio_en, photo_url, sort_order, is_visible, updated_at')
      .order('cohort', { ascending: false })
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (kind !== 'all') {
      if (!KINDS.includes(kind)) return json({ error: 'invalid_kind' }, 400);
      query = query.eq('kind', kind);
    }
    if (!showHidden) {
      query = query.eq('is_visible', true);
    }

    const { data, error } = await query;
    if (error) throw error;
    return new Response(JSON.stringify({ people: data || [] }), {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        'Pragma': 'no-cache',
        'X-Accel-Expires': '0',
      },
    });
  } catch (err) {
    console.error('people API error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const auth = await authorizeEditor(request, env);
    if (auth.response) return auth.response;
    const { user, sb } = auth;

    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);

    const kind = body.kind;
    if (!KINDS.includes(kind)) return json({ error: 'invalid_kind' }, 400);

    if (body.name_ar !== undefined && body.name_ar !== null && typeof body.name_ar !== 'string') {
      return json({ error: 'invalid_name' }, 400);
    }
    if (body.name_en !== undefined && body.name_en !== null && typeof body.name_en !== 'string') {
      return json({ error: 'invalid_name' }, 400);
    }
    const name_ar = normalizeText(body.name_ar, 160);
    const name_en = normalizeText(body.name_en, 160);
    if (!name_ar && !name_en) return json({ error: 'name_required' }, 400);

    const photo_url = normalizeText(body.photo_url, 1000);
    if (!isSafePhotoUrl(photo_url)) return json({ error: 'invalid_photo_url' }, 400);

    const payload = {
      kind,
      cohort: normalizeText(body.cohort, 40),
      name_ar,
      name_en,
      role_ar: normalizeText(body.role_ar, 200),
      role_en: normalizeText(body.role_en, 200),
      bio_ar: normalizeText(body.bio_ar, 1500),
      bio_en: normalizeText(body.bio_en, 1500),
      photo_url,
      sort_order: Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : 0,
      is_visible: body.is_visible !== false,
      updated_by: user.id,
    };

    const { data, error } = await sb.from('people').insert(payload).select().single();
    if (error) throw error;
    return json({ person: data }, 201);
  } catch (err) {
    console.error('people API error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const auth = await authorizeEditor(request, env);
    if (auth.response) return auth.response;
    const { user, sb } = auth;

    const body = await readJson(request);
    if (!body || !body.id) return json({ error: 'id_required' }, 400);

    const updates = { updated_by: user.id };
    if (body.kind !== undefined) {
      if (!KINDS.includes(body.kind)) return json({ error: 'invalid_kind' }, 400);
      updates.kind = body.kind;
    }
    if (body.cohort !== undefined) updates.cohort = normalizeText(body.cohort, 40);
    if (body.name_ar !== undefined) updates.name_ar = normalizeText(body.name_ar, 160);
    if (body.name_en !== undefined) updates.name_en = normalizeText(body.name_en, 160);
    if (
      body.name_ar !== undefined &&
      body.name_en !== undefined &&
      !updates.name_ar &&
      !updates.name_en
    ) {
      return json({ error: 'name_required' }, 400);
    }
    if (body.role_ar !== undefined) updates.role_ar = normalizeText(body.role_ar, 200);
    if (body.role_en !== undefined) updates.role_en = normalizeText(body.role_en, 200);
    if (body.bio_ar !== undefined) updates.bio_ar = normalizeText(body.bio_ar, 1500);
    if (body.bio_en !== undefined) updates.bio_en = normalizeText(body.bio_en, 1500);
    if (body.photo_url !== undefined) {
      const photo_url = normalizeText(body.photo_url, 1000);
      if (!isSafePhotoUrl(photo_url)) return json({ error: 'invalid_photo_url' }, 400);
      updates.photo_url = photo_url;
    }
    if (body.sort_order !== undefined && Number.isFinite(Number(body.sort_order))) {
      updates.sort_order = Number(body.sort_order);
    }
    if (body.is_visible !== undefined) updates.is_visible = Boolean(body.is_visible);

    const { data, error } = await sb
      .from('people')
      .update(updates)
      .eq('id', body.id)
      .select()
      .single();
    if (error) {
      if (error.code === 'PGRST116') return json({ error: 'not_found' }, 404);
      if (error.code === '22P02') return json({ error: 'invalid_id' }, 400);
      throw error;
    }
    return json({ person: data });
  } catch (err) {
    console.error('people API error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const auth = await authorizeEditor(request, env);
    if (auth.response) return auth.response;
    const { sb } = auth;

    const url = new URL(request.url);
    let id = url.searchParams.get('id');
    if (!id) {
      const body = await readJson(request);
      id = body?.id;
    }
    if (!id) return json({ error: 'id_required' }, 400);

    const { data, error } = await sb.from('people').delete().eq('id', id).select('id');
    if (error) {
      if (error.code === '22P02') return json({ error: 'invalid_id' }, 400);
      throw error;
    }
    if (Array.isArray(data) && data.length === 0) {
      return json({ error: 'not_found' }, 404);
    }
    return json({ deleted: true, id });
  } catch (err) {
    console.error('people API error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

