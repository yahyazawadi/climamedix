// /api/academy-enroll
//   GET  ?course_id=<uuid>         -> check eligibility via can_enroll_in_course
//   POST { course_id: <uuid> }     -> enforce guards server-side & enroll caller
import {
  json, adminClient, getCaller, readJson,
} from '../_lib/network.js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function statusForReason(reason) {
  switch (reason) {
    case 'course_not_found':
      return 404;
    case 'fellowship_only':
    case 'course_unpublished':
    case 'forbidden':
      return 403;
    case 'prerequisites_not_met':
      return 409;
    case 'payment_required':
      return 402;
    case 'invalid_input':
      return 400;
    default:
      return 403;
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);

    const url = new URL(request.url);
    const courseId = (url.searchParams.get('course_id') || '').trim();
    if (!UUID_RE.test(courseId)) {
      return json({ error: 'invalid_course_id' }, 400);
    }

    const sb = adminClient(env);
    const { data, error } = await sb.rpc('can_enroll_in_course', {
      p_user_id: user.id,
      p_course_id: courseId,
    });
    if (error) throw error;

    return json({ eligibility: data || { allowed: false, reason: 'unknown' } });
  } catch (err) {
    console.error('academy-enroll GET error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);

    const body = await readJson(request);
    const courseId = typeof body?.course_id === 'string' ? body.course_id.trim() : '';
    if (!UUID_RE.test(courseId)) {
      return json({ error: 'invalid_course_id' }, 400);
    }

    const sb = adminClient(env);

    // Return existing enrollment immediately if already enrolled
    const { data: existing, error: existingErr } = await sb
      .from('enrollments')
      .select('id, user_id, course_id, status, enrolled_at')
      .eq('user_id', user.id)
      .eq('course_id', courseId)
      .maybeSingle();
    if (existingErr) throw existingErr;
    if (existing) {
      return json({ enrollment: existing, already_enrolled: true }, 200);
    }

    // Check server-side eligibility guards (fellowship_only, prerequisites, paid)
    const { data: check, error: checkErr } = await sb.rpc('can_enroll_in_course', {
      p_user_id: user.id,
      p_course_id: courseId,
    });
    if (checkErr) throw checkErr;

    if (!check || check.allowed !== true) {
      const reason = check?.reason || 'enrollment_blocked';
      return json(
        {
          error: reason,
          missing_prerequisites: Array.isArray(check?.missing_prerequisites)
            ? check.missing_prerequisites
            : [],
          ...(check?.price_cents !== undefined ? { price_cents: check.price_cents, currency: check.currency } : {}),
        },
        statusForReason(reason)
      );
    }

    const { data: created, error: insertErr } = await sb
      .from('enrollments')
      .insert({
        user_id: user.id,
        course_id: courseId,
        status: 'active',
      })
      .select('id, user_id, course_id, status, enrolled_at')
      .single();

    if (insertErr) {
      // Handle concurrent duplicate enrollment gracefully
      if (insertErr.code === '23505') {
        const { data: raced } = await sb
          .from('enrollments')
          .select('id, user_id, course_id, status, enrolled_at')
          .eq('user_id', user.id)
          .eq('course_id', courseId)
          .maybeSingle();
        if (raced) return json({ enrollment: raced, already_enrolled: true }, 200);
      }
      throw insertErr;
    }

    return json({ enrollment: created, already_enrolled: false }, 201);
  } catch (err) {
    console.error('academy-enroll POST error:', err);
    return json({ error: 'server_error' }, 500);
  }
}
