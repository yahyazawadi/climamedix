// /api/fellowships
//   GET    ?includeDrafts=true
//   POST   { action: 'create_fellowship' | 'create_cohort' | 'link_course' | 'create_discipline', ... }
//   PATCH  { action: 'update_fellowship' | 'update_cohort' | 'update_discipline', id, ... }
//   DELETE ?type=course_requirement&id=<uuid>
import {
  json, options, adminClient, getCaller, hasNetworkPermission, readJson,
} from '../_lib/network.js';

const FELLOWSHIP_TYPES = ['multidisciplinary', 'discipline_specific', 'thematic'];
const COHORT_STATUSES = ['draft', 'upcoming', 'open', 'active', 'completed', 'archived'];
const REQUIREMENT_TYPES = ['general_required', 'discipline_required', 'elective', 'fellowship_only'];
const ALLOWED_TRACKS = ['research', 'health_education'];

function mapPgError(error) {
  if (!error) return null;
  if (error.code === 'PGRST116') return json({ error: 'not_found' }, 404);
  if (error.code === '23505') return json({ error: 'conflict' }, 409);
  if (error.code === '23503') return json({ error: 'invalid_reference' }, 404);
  if (error.code === '22P02') return json({ error: 'invalid_input' }, 400);
  return null;
}

function slugify(value) {
  return String(value ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function cleanText(value, maxLen = 1000) {
  return String(value ?? '').trim().slice(0, maxLen);
}

async function authorize(request, env, permKey) {
  const user = await getCaller(request, env);
  if (!user) return { response: json({ error: 'unauthorized' }, 401) };
  const sb = adminClient(env);
  if (!(await hasNetworkPermission(sb, user.id, permKey))) {
    return { response: json({ error: 'forbidden' }, 403) };
  }
  return { user, sb };
}

export async function onRequestOptions() {
  return options();
}

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const includeDrafts = url.searchParams.get('includeDrafts') === 'true';
    const sb = adminClient(env);

    let canSeeDrafts = false;
    if (includeDrafts) {
      const user = await getCaller(request, env);
      if (!user) return json({ error: 'unauthorized' }, 401);
      if (!(await hasNetworkPermission(sb, user.id, 'manage:fellowships'))) {
        return json({ error: 'forbidden' }, 403);
      }
      canSeeDrafts = true;
    }

    const [{ data: disciplines, error: dErr }, fQuery] = await Promise.all([
      sb
        .from('disciplines')
        .select('id, slug, name_ar, name_en, is_active, sort_order')
        .order('sort_order', { ascending: true }),
      (() => {
        let q = sb
          .from('fellowships')
          .select(`
            id, slug, name_ar, name_en, type, description_ar, description_en,
            objectives_ar, objectives_en, eligibility_ar, eligibility_en,
            cover_url, funding_note_ar, funding_note_en, is_published, updated_at,
            cohorts:fellowship_cohorts(
              id, cohort_label, name_ar, name_en, status,
              application_open_at, application_deadline, start_date, end_date,
              available_seats, available_tracks, track_deadline_at,
              course_requirements:fellowship_course_requirements(
                id, course_id, requirement_type, discipline_id, recognize_prior, sort_order
              )
            )
          `)
          .order('created_at', { ascending: false });
        if (!canSeeDrafts) q = q.eq('is_published', true);
        return q;
      })(),
    ]);

    if (dErr) throw dErr;
    const { data: fellowships, error: fErr } = await fQuery;
    if (fErr) throw fErr;

    const filtered = (fellowships || []).map((f) => ({
      ...f,
      cohorts: (f.cohorts || []).filter((c) => canSeeDrafts || c.status !== 'draft'),
    }));

    return json({
      disciplines: (disciplines || []).filter((d) => canSeeDrafts || d.is_active),
      fellowships: filtered,
    });
  } catch (err) {
    console.error('fellowships API error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const sb = adminClient(env);

    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);

    if (body.action === 'create_discipline') {
      if (!(await hasNetworkPermission(sb, user.id, 'manage:disciplines'))) {
        return json({ error: 'forbidden' }, 403);
      }
      const name_ar = typeof body.name_ar === 'string' ? cleanText(body.name_ar, 120) : '';
      const name_en = typeof body.name_en === 'string' ? cleanText(body.name_en, 120) : '';
      const slug = slugify(body.slug || name_en || name_ar);
      if (!name_ar || !name_en || !slug) return json({ error: 'discipline_fields_required' }, 400);
      const { data, error } = await sb
        .from('disciplines')
        .insert({
          slug,
          name_ar,
          name_en,
          sort_order: Number.isFinite(Number(body.sort_order)) ? Math.trunc(Number(body.sort_order)) : 0,
        })
        .select()
        .single();
      if (error) {
        const mapped = mapPgError(error);
        if (mapped) return mapped;
        throw error;
      }
      return json({ discipline: data }, 201);
    }

    if (!(await hasNetworkPermission(sb, user.id, 'manage:fellowships'))) {
      return json({ error: 'forbidden' }, 403);
    }

    if (body.action === 'create_fellowship') {
      const name_ar = cleanText(body.name_ar, 200);
      const name_en = cleanText(body.name_en, 200);
      const slug = slugify(body.slug || name_en || `fellowship-${Date.now()}`);
      if (!slug) return json({ error: 'invalid_slug' }, 400);
      if (!name_ar && !name_en) return json({ error: 'name_required' }, 400);
      const type = FELLOWSHIP_TYPES.includes(body.type) ? body.type : 'multidisciplinary';
      const cover_url = cleanText(body.cover_url, 1000);
      if (cover_url) {
        const isSafeCover =
          (cover_url.startsWith('/') && !cover_url.startsWith('//')) ||
          (() => {
            try {
              const u = new URL(cover_url);
              return u.protocol === 'https:' || u.protocol === 'http:';
            } catch {
              return false;
            }
          })();
        if (!isSafeCover) return json({ error: 'invalid_cover_url' }, 400);
      }
      const { data, error } = await sb
        .from('fellowships')
        .insert({
          slug,
          name_ar,
          name_en,
          type,
          description_ar: cleanText(body.description_ar, 3000),
          description_en: cleanText(body.description_en, 3000),
          objectives_ar: cleanText(body.objectives_ar, 3000),
          objectives_en: cleanText(body.objectives_en, 3000),
          eligibility_ar: cleanText(body.eligibility_ar, 2000),
          eligibility_en: cleanText(body.eligibility_en, 2000),
          cover_url,
          funding_note_ar: cleanText(body.funding_note_ar, 500),
          funding_note_en: cleanText(body.funding_note_en, 500),
          is_published: Boolean(body.is_published),
          created_by: user.id,
        })
        .select()
        .single();
      if (error) {
        const mapped = mapPgError(error);
        if (mapped) return mapped;
        throw error;
      }
      return json({ fellowship: data }, 201);
    }

    if (body.action === 'create_cohort') {
      if (!body.fellowship_id) return json({ error: 'fellowship_id_required' }, 400);
      const cohort_label = cleanText(body.cohort_label, 60);
      if (!cohort_label) return json({ error: 'cohort_label_required' }, 400);
      const status = COHORT_STATUSES.includes(body.status) ? body.status : 'draft';
      const rawSeats = body.available_seats;
      let available_seats = null;
      if (rawSeats !== '' && rawSeats !== null && rawSeats !== undefined) {
        const parsedSeats = Number(rawSeats);
        if (!Number.isInteger(parsedSeats) || parsedSeats < 0) {
          return json({ error: 'invalid_available_seats' }, 400);
        }
        available_seats = parsedSeats;
      }
      const { data, error } = await sb
        .from('fellowship_cohorts')
        .insert({
          fellowship_id: body.fellowship_id,
          cohort_label,
          name_ar: cleanText(body.name_ar, 200),
          name_en: cleanText(body.name_en, 200),
          status,
          application_open_at: body.application_open_at || null,
          application_deadline: body.application_deadline || null,
          start_date: body.start_date || null,
          end_date: body.end_date || null,
          available_seats,
          available_tracks: Array.isArray(body.available_tracks) && body.available_tracks.length
            ? body.available_tracks.filter((t) => t === 'research' || t === 'health_education')
            : ['research', 'health_education'],
        })
        .select()
        .single();
      if (error) throw error;
      return json({ cohort: data }, 201);
    }

    if (body.action === 'link_course') {
      if (!body.cohort_id || !body.course_id) {
        return json({ error: 'cohort_and_course_required' }, 400);
      }
      const requirement_type = REQUIREMENT_TYPES.includes(body.requirement_type)
        ? body.requirement_type
        : 'general_required';
      const { data, error } = await sb
        .from('fellowship_course_requirements')
        .insert({
          cohort_id: body.cohort_id,
          course_id: body.course_id,
          requirement_type,
          discipline_id: body.discipline_id || null,
          recognize_prior: body.recognize_prior !== false,
          sort_order: Number.isFinite(Number(body.sort_order)) ? Number(body.sort_order) : 0,
        })
        .select()
        .single();
      if (error) throw error;
      return json({ requirement: data }, 201);
    }

    return json({ error: 'unknown_action' }, 400);
  } catch (err) {
    console.error('fellowships API error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const sb = adminClient(env);

    const body = await readJson(request);
    if (!body || !body.id) return json({ error: 'id_required' }, 400);

    if (body.action === 'update_discipline') {
      if (!(await hasNetworkPermission(sb, user.id, 'manage:disciplines'))) {
        return json({ error: 'forbidden' }, 403);
      }
      const updates = {};
      if (body.name_ar !== undefined) {
        if (typeof body.name_ar !== 'string') return json({ error: 'discipline_fields_required' }, 400);
        const name_ar = cleanText(body.name_ar, 120);
        if (!name_ar) return json({ error: 'discipline_fields_required' }, 400);
        updates.name_ar = name_ar;
      }
      if (body.name_en !== undefined) {
        if (typeof body.name_en !== 'string') return json({ error: 'discipline_fields_required' }, 400);
        const name_en = cleanText(body.name_en, 120);
        if (!name_en) return json({ error: 'discipline_fields_required' }, 400);
        updates.name_en = name_en;
      }
      if (body.slug !== undefined) {
        if (typeof body.slug !== 'string') return json({ error: 'invalid_slug' }, 400);
        const slug = slugify(body.slug);
        if (!slug) return json({ error: 'invalid_slug' }, 400);
        updates.slug = slug;
      }
      if (body.is_active !== undefined) updates.is_active = Boolean(body.is_active);
      if (body.sort_order !== undefined && body.sort_order !== null && body.sort_order !== '') {
        const order = Number(body.sort_order);
        if (!Number.isFinite(order)) return json({ error: 'invalid_sort_order' }, 400);
        updates.sort_order = Math.trunc(order);
      }
      if (Object.keys(updates).length === 0) {
        return json({ error: 'no_updates_provided' }, 400);
      }
      const { data, error } = await sb
        .from('disciplines')
        .update(updates)
        .eq('id', body.id)
        .select()
        .single();
      if (error) {
        if (error.code === 'PGRST116') return json({ error: 'not_found' }, 404);
        if (error.code === '23505') return json({ error: 'duplicate_slug' }, 409);
        throw error;
      }
      return json({ discipline: data });
    }

    if (!(await hasNetworkPermission(sb, user.id, 'manage:fellowships'))) {
      return json({ error: 'forbidden' }, 403);
    }

    if (body.action === 'update_fellowship') {
      const updates = {};
      if (body.name_ar !== undefined) updates.name_ar = cleanText(body.name_ar, 200);
      if (body.name_en !== undefined) updates.name_en = cleanText(body.name_en, 200);
      if (
        (body.name_ar !== undefined || body.name_en !== undefined) &&
        !updates.name_ar &&
        !updates.name_en
      ) {
        return json({ error: 'name_required' }, 400);
      }
      if (body.type !== undefined && FELLOWSHIP_TYPES.includes(body.type)) updates.type = body.type;
      if (body.description_ar !== undefined) updates.description_ar = cleanText(body.description_ar, 3000);
      if (body.description_en !== undefined) updates.description_en = cleanText(body.description_en, 3000);
      if (body.is_published !== undefined) updates.is_published = Boolean(body.is_published);
      const { data, error } = await sb.from('fellowships').update(updates).eq('id', body.id).select().single();
      if (error) {
        if (error.code === 'PGRST116') return json({ error: 'not_found' }, 404);
        throw error;
      }
      return json({ fellowship: data });
    }

    if (body.action === 'update_cohort') {
      const updates = {};
      if (body.status !== undefined) {
        if (!COHORT_STATUSES.includes(body.status)) return json({ error: 'invalid_status' }, 400);
        updates.status = body.status;
      }
      if (body.cohort_label !== undefined) {
        const label = cleanText(body.cohort_label, 60);
        if (!label) return json({ error: 'cohort_label_required' }, 400);
        updates.cohort_label = label;
      }
      if (body.name_ar !== undefined) updates.name_ar = cleanText(body.name_ar, 200);
      if (body.name_en !== undefined) updates.name_en = cleanText(body.name_en, 200);
      if (body.available_seats !== undefined) {
        if (body.available_seats === null || body.available_seats === '') {
          updates.available_seats = null;
        } else {
          const seats = Number(body.available_seats);
          if (!Number.isInteger(seats) || seats < 0) {
            return json({ error: 'invalid_available_seats' }, 400);
          }
          updates.available_seats = seats;
        }
      }
      if (body.application_open_at !== undefined) updates.application_open_at = body.application_open_at || null;
      if (body.application_deadline !== undefined) updates.application_deadline = body.application_deadline || null;
      if (body.start_date !== undefined) updates.start_date = body.start_date || null;
      if (body.end_date !== undefined) updates.end_date = body.end_date || null;
      if (body.track_deadline_at !== undefined) updates.track_deadline_at = body.track_deadline_at || null;
      if (body.available_tracks !== undefined) {
        if (!Array.isArray(body.available_tracks)) return json({ error: 'invalid_tracks' }, 400);
        const tracks = body.available_tracks.filter((t) => ALLOWED_TRACKS.includes(t));
        if (tracks.length === 0) return json({ error: 'invalid_tracks' }, 400);
        updates.available_tracks = tracks;
      }
      if (body.application_schema !== undefined) {
        if (!Array.isArray(body.application_schema)) return json({ error: 'invalid_application_schema' }, 400);
        updates.application_schema = body.application_schema;
      }
      if (body.completion_rules !== undefined) {
        if (!body.completion_rules || typeof body.completion_rules !== 'object' || Array.isArray(body.completion_rules)) {
          return json({ error: 'invalid_completion_rules' }, 400);
        }
        updates.completion_rules = body.completion_rules;
      }
      const { data, error } = await sb.from('fellowship_cohorts').update(updates).eq('id', body.id).select().single();
      if (error) {
        const mapped = mapPgError(error);
        if (mapped) return mapped;
        throw error;
      }
      return json({ cohort: data });
    }

    return json({ error: 'unknown_action' }, 400);
  } catch (err) {
    console.error('fellowships API error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  try {
    const auth = await authorize(request, env, 'manage:fellowships');
    if (auth.response) return auth.response;
    const { sb } = auth;

    const url = new URL(request.url);
    const type = url.searchParams.get('type');
    const id = url.searchParams.get('id');
    if (!id) return json({ error: 'id_required' }, 400);

    if (type === 'course_requirement') {
      const { data, error } = await sb.from('fellowship_course_requirements').delete().eq('id', id).select('id');
      if (error) throw error;
      if (Array.isArray(data) && data.length === 0) return json({ error: 'not_found' }, 404);
      return json({ deleted: true, id });
    }

    return json({ error: 'unknown_type' }, 400);
  } catch (err) {
    console.error('fellowships API error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

