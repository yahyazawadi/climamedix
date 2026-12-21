// /api/fellowship-applications
//   GET    (no cohort_id)                          -> caller's own applications
//   GET    ?cohort_id=<uuid>[&status=...][&format=csv] -> manager list / CSV export (manage:fellowships)
//   POST   { cohort_id, discipline_id, responses, status: 'draft' | 'submitted' }
//   PATCH  { action: 'withdraw', id }              -> applicant withdraws own application
//   PATCH  { action: 'review', id, status, score, internal_notes } -> manager review (manage:fellowships)
//   PATCH  { action: 'bulk_status', ids, status }  -> manager bulk decision (manage:fellowships)
import {
  json, options, adminClient, getCaller, hasNetworkPermission, readJson,
} from '../_lib/network.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const APP_STATUSES = ['draft', 'submitted', 'under_review', 'waitlisted', 'accepted', 'rejected', 'withdrawn'];
const REVIEW_STATUSES = ['under_review', 'waitlisted', 'accepted', 'rejected'];
const SUBMIT_STATUSES = ['draft', 'submitted'];

function cleanText(value, maxLen = 2000) {
  return String(value ?? '').trim().slice(0, maxLen);
}

function csvCell(value) {
  const s = String(value ?? '');
  // Neutralize spreadsheet formula injection (CSV/Excel DDE attacks)
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function mapDbError(error) {
  if (!error) return null;
  if (error.code === 'PGRST116') return json({ error: 'not_found' }, 404);
  if (error.code === '23505') return json({ error: 'duplicate_application' }, 409);
  if (error.code === '23503') return json({ error: 'invalid_reference' }, 404);
  if (error.code === '22P02') return json({ error: 'invalid_input' }, 400);
  return null;
}

export async function onRequestOptions() {
  return options();
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const sb = adminClient(env);

    const url = new URL(request.url);
    const cohortId = (url.searchParams.get('cohort_id') || '').trim();
    const statusFilter = (url.searchParams.get('status') || '').trim();
    const format = (url.searchParams.get('format') || '').trim().toLowerCase();

    if (!cohortId) {
      const { data, error } = await sb
        .from('fellowship_applications')
        .select('id, cohort_id, discipline_id, responses, status, score, submitted_at, reviewed_at, created_at, updated_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return json({ applications: data || [] });
    }

    if (!UUID_RE.test(cohortId)) {
      return json({ error: 'invalid_cohort_id' }, 400);
    }

    if (!(await hasNetworkPermission(sb, user.id, 'manage:fellowships'))) {
      return json({ error: 'forbidden' }, 403);
    }

    let query = sb
      .from('fellowship_applications')
      .select('id, cohort_id, user_id, discipline_id, responses, status, score, reviewer_id, internal_notes, submitted_at, reviewed_at, created_at, updated_at')
      .eq('cohort_id', cohortId)
      .order('submitted_at', { ascending: false, nullsFirst: false });

    if (statusFilter && APP_STATUSES.includes(statusFilter)) {
      query = query.eq('status', statusFilter);
    }

    const { data, error } = await query;
    if (error) throw error;
    const rows = data || [];

    if (format === 'csv') {
      const header = ['id', 'cohort_id', 'user_id', 'discipline_id', 'status', 'score', 'submitted_at', 'reviewed_at', 'internal_notes'].map(csvCell).join(',');
      const lines = rows.map((r) => [
        r.id,
        r.cohort_id,
        r.user_id,
        r.discipline_id || '',
        r.status,
        r.score ?? '',
        r.submitted_at || '',
        r.reviewed_at || '',
        r.internal_notes || '',
      ].map(csvCell).join(','));
      const csv = [header, ...lines].join('\r\n');
      return new Response(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="fellowship-applications-${cohortId}.csv"`,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return json({ applications: rows });
  } catch (err) {
    console.error('fellowship-applications GET error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);

    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);

    const cohortId = typeof body.cohort_id === 'string' ? body.cohort_id.trim() : '';
    if (!UUID_RE.test(cohortId)) return json({ error: 'invalid_cohort_id' }, 400);

    const disciplineId = typeof body.discipline_id === 'string' && body.discipline_id.trim()
      ? body.discipline_id.trim()
      : null;
    if (disciplineId && !UUID_RE.test(disciplineId)) {
      return json({ error: 'invalid_discipline_id' }, 400);
    }

    const desiredStatus = SUBMIT_STATUSES.includes(body.status) ? body.status : 'submitted';
    const responses = body.responses && typeof body.responses === 'object' && !Array.isArray(body.responses)
      ? body.responses
      : {};

    const sb = adminClient(env);

    const { data: cohort, error: cohortErr } = await sb
      .from('fellowship_cohorts')
      .select('id, status, application_deadline')
      .eq('id', cohortId)
      .maybeSingle();
    if (cohortErr) throw cohortErr;
    if (!cohort) return json({ error: 'cohort_not_found' }, 404);

    if (desiredStatus === 'submitted' && cohort.status !== 'open') {
      return json({ error: 'cohort_not_open' }, 409);
    }
    if (desiredStatus === 'draft' && cohort.status !== 'open' && cohort.status !== 'upcoming') {
      return json({ error: 'cohort_not_open' }, 409);
    }
    if (
      desiredStatus === 'submitted' &&
      cohort.application_deadline &&
      new Date(cohort.application_deadline).getTime() < Date.now()
    ) {
      return json({ error: 'deadline_passed' }, 409);
    }

    const { data: existing, error: exErr } = await sb
      .from('fellowship_applications')
      .select('id, status')
      .eq('cohort_id', cohortId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (exErr) throw exErr;

    const nowIso = new Date().toISOString();

    if (existing) {
      if (existing.status !== 'draft') {
        return json({ error: 'duplicate_application' }, 409);
      }
      const { data: updated, error: updErr } = await sb
        .from('fellowship_applications')
        .update({
          discipline_id: disciplineId,
          responses,
          status: desiredStatus,
          ...(desiredStatus === 'submitted' ? { submitted_at: nowIso } : {}),
        })
        .eq('id', existing.id)
        .eq('status', 'draft')
        .select()
        .single();
      if (updErr) {
        const mapped = mapDbError(updErr);
        if (mapped) return mapped;
        throw updErr;
      }
      return json({ application: updated }, 200);
    }

    const { data: created, error: insErr } = await sb
      .from('fellowship_applications')
      .insert({
        cohort_id: cohortId,
        user_id: user.id,
        discipline_id: disciplineId,
        responses,
        status: desiredStatus,
        submitted_at: desiredStatus === 'submitted' ? nowIso : null,
      })
      .select()
      .single();

    if (insErr) {
      const mapped = mapDbError(insErr);
      if (mapped) return mapped;
      throw insErr;
    }

    return json({ application: created }, 201);
  } catch (err) {
    console.error('fellowship-applications POST error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);

    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);

    const sb = adminClient(env);

    if (body.action === 'withdraw') {
      const id = typeof body.id === 'string' ? body.id.trim() : '';
      if (!UUID_RE.test(id)) return json({ error: 'invalid_id' }, 400);

      const { data: existing, error: exErr } = await sb
        .from('fellowship_applications')
        .select('id, user_id, status')
        .eq('id', id)
        .maybeSingle();
      if (exErr) throw exErr;
      if (!existing) return json({ error: 'not_found' }, 404);
      if (existing.user_id !== user.id) return json({ error: 'forbidden' }, 403);
      if (existing.status === 'rejected' || existing.status === 'withdrawn' || existing.status === 'accepted') {
        return json({ error: 'cannot_withdraw' }, 409);
      }

      const { data: updated, error: updErr } = await sb
        .from('fellowship_applications')
        .update({ status: 'withdrawn' })
        .eq('id', id)
        .eq('status', existing.status)
        .select()
        .maybeSingle();
      if (updErr) throw updErr;
      if (!updated) return json({ error: 'status_changed_retry' }, 409);
      return json({ application: updated });
    }

    if (!(await hasNetworkPermission(sb, user.id, 'manage:fellowships'))) {
      return json({ error: 'forbidden' }, 403);
    }

    const nowIso = new Date().toISOString();

    if (body.action === 'review') {
      const id = typeof body.id === 'string' ? body.id.trim() : '';
      if (!UUID_RE.test(id)) return json({ error: 'invalid_id' }, 400);

      const updates = { reviewer_id: user.id, reviewed_at: nowIso };
      if (body.status !== undefined) {
        if (!REVIEW_STATUSES.includes(body.status)) return json({ error: 'invalid_status' }, 400);
        updates.status = body.status;
      }
      if (body.score !== undefined && body.score !== null && body.score !== '') {
        const s = Number(body.score);
        if (!Number.isFinite(s) || s < 0 || s > 100) return json({ error: 'invalid_score' }, 400);
        updates.score = s;
      } else if (body.score === null) {
        updates.score = null;
      }
      if (body.internal_notes !== undefined) {
        updates.internal_notes = cleanText(body.internal_notes, 4000);
      }

      const { data: updated, error: updErr } = await sb
        .from('fellowship_applications')
        .update(updates)
        .eq('id', id)
        .in('status', ['submitted', 'under_review', 'waitlisted', 'accepted', 'rejected'])
        .select()
        .maybeSingle();
      if (updErr) {
        const mapped = mapDbError(updErr);
        if (mapped) return mapped;
        throw updErr;
      }
      if (!updated) return json({ error: 'not_found_or_invalid_status' }, 409);
      return json({ application: updated });
    }

    if (body.action === 'bulk_status') {
      if (!Array.isArray(body.ids) || body.ids.length === 0 || body.ids.length > 200) {
        return json({ error: 'invalid_ids' }, 400);
      }
      const validIds = body.ids.filter((id) => typeof id === 'string' && UUID_RE.test(id.trim())).map((id) => id.trim());
      if (validIds.length !== body.ids.length) {
        return json({ error: 'invalid_ids' }, 400);
      }
      if (!REVIEW_STATUSES.includes(body.status)) {
        return json({ error: 'invalid_status' }, 400);
      }

      const { data: updated, error: updErr } = await sb
        .from('fellowship_applications')
        .update({
          status: body.status,
          reviewer_id: user.id,
          reviewed_at: nowIso,
        })
        .in('id', validIds)
        .in('status', ['submitted', 'under_review', 'waitlisted', 'accepted', 'rejected'])
        .select('id, status, reviewed_at');
      if (updErr) throw updErr;
      return json({ updated: updated || [], count: (updated || []).length });
    }

    return json({ error: 'unknown_action' }, 400);
  } catch (err) {
    console.error('fellowship-applications PATCH error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

