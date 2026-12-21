// /api/fellowship-enrollments
//   GET    (no cohort_id)            -> caller's own enrollments + linked cohort/courses/waivers/sessions
//   GET    ?cohort_id=<uuid>         -> manager list of cohort enrollments (manage:fellowships)
//   POST   { action: 'enroll_from_application', application_id } -> manager promotes accepted applicant
//   POST   { action: 'confirm_waiver', enrollment_id, course_id, status, note } -> manager confirms prior course credit
//   PATCH  { action: 'select_track', id, track } -> fellow picks 'research' | 'health_education' before deadline
//   PATCH  { action: 'update_status', id, status } -> manager updates progression pipeline (NO auto-Community!)
import {
  json, options, adminClient, getCaller, hasNetworkPermission, readJson,
} from '../_lib/network.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_TRACKS = ['research', 'health_education'];
const ENROLLMENT_STATUSES = [
  'accepted',
  'active',
  'foundation_completed',
  'track_training',
  'final_assessment',
  'graduated',
  'withdrawn',
  'incomplete',
  'dismissed',
];
const WAIVER_STATUSES = ['suggested', 'confirmed', 'rejected'];

function mapPgError(error) {
  if (!error) return null;
  if (error.code === 'PGRST116') return json({ error: 'not_found' }, 404);
  if (error.code === '23505') return json({ error: 'conflict' }, 409);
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

    if (cohortId) {
      if (!UUID_RE.test(cohortId)) return json({ error: 'invalid_cohort_id' }, 400);
      if (!(await hasNetworkPermission(sb, user.id, 'manage:fellowships'))) {
        return json({ error: 'forbidden' }, 403);
      }
      const { data, error } = await sb
        .from('fellowship_enrollments')
        .select('id, cohort_id, user_id, application_id, discipline_id, track, track_selected_at, status, graduated_at, created_at, updated_at')
        .eq('cohort_id', cohortId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return json({ enrollments: data || [] });
    }

    const { data: enrollments, error } = await sb
      .from('fellowship_enrollments')
      .select(`
        id, cohort_id, user_id, discipline_id, track, track_selected_at, status, graduated_at, created_at,
        cohort:fellowship_cohorts(
          id, cohort_label, status, available_tracks, track_deadline_at, start_date, end_date,
          fellowship:fellowships(id, name_ar, name_en),
          course_requirements:fellowship_course_requirements(id, course_id, requirement_type, discipline_id, recognize_prior, sort_order)
        ),
        waivers:fellowship_course_waivers(id, course_id, status, confirmed_at, note)
      `)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return json({ enrollments: enrollments || [] });
  } catch (err) {
    console.error('fellowship-enrollments GET error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const sb = adminClient(env);

    if (!(await hasNetworkPermission(sb, user.id, 'manage:fellowships'))) {
      return json({ error: 'forbidden' }, 403);
    }

    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);

    if (body.action === 'enroll_from_application') {
      const appId = typeof body.application_id === 'string' ? body.application_id.trim() : '';
      if (!UUID_RE.test(appId)) return json({ error: 'invalid_application_id' }, 400);

      const { data: app, error: appErr } = await sb
        .from('fellowship_applications')
        .select('id, cohort_id, user_id, discipline_id, status')
        .eq('id', appId)
        .maybeSingle();
      if (appErr) throw appErr;
      if (!app) return json({ error: 'application_not_found' }, 404);
      if (app.status !== 'accepted') return json({ error: 'application_not_accepted' }, 409);

      const { data: created, error: insErr } = await sb
        .from('fellowship_enrollments')
        .insert({
          cohort_id: app.cohort_id,
          user_id: app.user_id,
          application_id: app.id,
          discipline_id: app.discipline_id,
          status: 'accepted',
        })
        .select()
        .single();
      if (insErr) {
        const mapped = mapPgError(insErr);
        if (mapped) return mapped;
        throw insErr;
      }
      return json({ enrollment: created }, 201);
    }

    if (body.action === 'confirm_waiver') {
      const enrollmentId = typeof body.enrollment_id === 'string' ? body.enrollment_id.trim() : '';
      const courseId = typeof body.course_id === 'string' ? body.course_id.trim() : '';
      if (body.status !== undefined && !WAIVER_STATUSES.includes(body.status)) {
        return json({ error: 'invalid_status' }, 400);
      }
      const status = body.status || 'confirmed';
      if (!UUID_RE.test(enrollmentId) || !UUID_RE.test(courseId)) {
        return json({ error: 'invalid_id' }, 400);
      }

      const { data, error } = await sb
        .from('fellowship_course_waivers')
        .upsert(
          {
            enrollment_id: enrollmentId,
            course_id: courseId,
            status,
            confirmed_by: user.id,
            confirmed_at: new Date().toISOString(),
            note: String(body.note ?? '').trim().slice(0, 500),
          },
          { onConflict: 'enrollment_id,course_id' }
        )
        .select()
        .single();
      if (error) {
        const mapped = mapPgError(error);
        if (mapped) return mapped;
        throw error;
      }
      return json({ waiver: data }, 200);
    }

    return json({ error: 'unknown_action' }, 400);
  } catch (err) {
    console.error('fellowship-enrollments POST error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const sb = adminClient(env);

    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!UUID_RE.test(id)) return json({ error: 'invalid_id' }, 400);

    if (body.action === 'select_track') {
      const track = typeof body.track === 'string' ? body.track.trim() : '';
      if (!ALLOWED_TRACKS.includes(track)) return json({ error: 'invalid_track' }, 400);

      const { data: enr, error: enrErr } = await sb
        .from('fellowship_enrollments')
        .select('id, user_id, cohort_id, status')
        .eq('id', id)
        .maybeSingle();
      if (enrErr) throw enrErr;
      if (!enr) return json({ error: 'not_found' }, 404);
      if (enr.user_id !== user.id) return json({ error: 'forbidden' }, 403);
      if (['withdrawn', 'dismissed', 'incomplete', 'graduated'].includes(enr.status)) {
        return json({ error: 'enrollment_not_active' }, 409);
      }

      const { data: cohort, error: cErr } = await sb
        .from('fellowship_cohorts')
        .select('id, available_tracks, track_deadline_at')
        .eq('id', enr.cohort_id)
        .maybeSingle();
      if (cErr) throw cErr;

      if (cohort?.track_deadline_at && new Date(cohort.track_deadline_at).getTime() < Date.now()) {
        return json({ error: 'track_deadline_passed' }, 409);
      }
      if (Array.isArray(cohort?.available_tracks) && cohort.available_tracks.length > 0 && !cohort.available_tracks.includes(track)) {
        return json({ error: 'track_not_available' }, 400);
      }

      const { data: updated, error: updErr } = await sb
        .from('fellowship_enrollments')
        .update({ track, track_selected_at: new Date().toISOString() })
        .eq('id', id)
        .eq('status', enr.status)
        .select()
        .single();
      if (updErr) throw updErr;
      return json({ enrollment: updated });
    }

    if (body.action === 'update_status') {
      if (!(await hasNetworkPermission(sb, user.id, 'manage:fellowships'))) {
        return json({ error: 'forbidden' }, 403);
      }
      const status = typeof body.status === 'string' ? body.status.trim() : '';
      if (!ENROLLMENT_STATUSES.includes(status)) return json({ error: 'invalid_status' }, 400);

      // Explicitly does NOT auto-activate Community membership on graduation
      const updates = {
        status,
        graduated_at: status === 'graduated' ? new Date().toISOString() : null,
      };

      const { data: updated, error: updErr } = await sb
        .from('fellowship_enrollments')
        .update(updates)
        .eq('id', id)
        .select()
        .single();
      if (updErr) {
        const mapped = mapPgError(updErr);
        if (mapped) return mapped;
        throw updErr;
      }
      return json({ enrollment: updated });
    }

    return json({ error: 'unknown_action' }, 400);
  } catch (err) {
    console.error('fellowship-enrollments PATCH error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

