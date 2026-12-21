// /api/orders (Manual bank-transfer / scholarship approval bridge)
//   GET    -> caller's own orders (or all pending/filtered for manage:system)
//   POST   { course_id, method: 'bank_transfer' | 'scholarship', reference_note, proof_url }
//   PATCH  { action: 'approve' | 'reject', id, review_note } (manage:system)
import {
  json, options, adminClient, getCaller, hasNetworkPermission, readJson,
} from '../_lib/network.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isSafeHttpUrl(raw) {
  if (!raw) return true;
  try {
    const u = new URL(String(raw));
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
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
    const scope = url.searchParams.get('scope');

    if (scope === 'admin') {
      if (!(await hasNetworkPermission(sb, user.id, 'manage:system'))) {
        return json({ error: 'forbidden' }, 403);
      }
      const status = url.searchParams.get('status');
      let q = sb.from('course_orders').select('*').order('created_at', { ascending: false });
      if (status && ['pending', 'approved', 'rejected'].includes(status)) q = q.eq('status', status);
      const { data, error } = await q;
      if (error) throw error;
      return json({ orders: data || [] });
    }

    const { data, error } = await sb
      .from('course_orders')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return json({ orders: data || [] });
  } catch (err) {
    console.error('orders GET error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);

    const courseId = typeof body.course_id === 'string' ? body.course_id.trim() : '';
    if (!UUID_RE.test(courseId)) return json({ error: 'invalid_course_id' }, 400);
    const method = body.method === 'scholarship' ? 'scholarship' : 'bank_transfer';
    const proofUrl = String(body.proof_url ?? '').trim().slice(0, 1000);
    if (!isSafeHttpUrl(proofUrl)) return json({ error: 'invalid_proof_url' }, 400);

    const sb = adminClient(env);
    const { data: course, error: cErr } = await sb
      .from('courses')
      .select('id, price_cents, currency')
      .eq('id', courseId)
      .maybeSingle();
    if (cErr) throw cErr;
    if (!course) return json({ error: 'course_not_found' }, 404);

    const { data: order, error: insErr } = await sb
      .from('course_orders')
      .insert({
        user_id: user.id,
        course_id: courseId,
        amount_cents: method === 'scholarship' ? 0 : Math.max(0, Number(course.price_cents) || 0),
        currency: course.currency || 'USD',
        method,
        reference_note: String(body.reference_note ?? '').trim().slice(0, 1000),
        proof_url: proofUrl,
        status: 'pending',
      })
      .select()
      .single();
    if (insErr) throw insErr;
    return json({ order }, 201);
  } catch (err) {
    console.error('orders POST error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const sb = adminClient(env);
    if (!(await hasNetworkPermission(sb, user.id, 'manage:system'))) {
      return json({ error: 'forbidden' }, 403);
    }

    const body = await readJson(request);
    if (!body || typeof body !== 'object') return json({ error: 'invalid_json' }, 400);
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!UUID_RE.test(id)) return json({ error: 'invalid_id' }, 400);
    if (body.action !== 'approve' && body.action !== 'reject') {
      return json({ error: 'unknown_action' }, 400);
    }

    const nextStatus = body.action === 'approve' ? 'approved' : 'rejected';
    const { data: updated, error: updErr } = await sb
      .from('course_orders')
      .update({
        status: nextStatus,
        reviewed_by: user.id,
        reviewed_at: new Date().toISOString(),
        review_note: String(body.review_note ?? '').trim().slice(0, 1000),
      })
      .eq('id', id)
      .eq('status', 'pending')
      .select()
      .maybeSingle();
    if (updErr) throw updErr;
    if (!updated) return json({ error: 'not_found_or_already_reviewed' }, 404);

    if (nextStatus === 'approved') {
      // Auto-enroll ONLY in the purchased Academy course (never Fellowship or Community!)
      const { error: enrErr } = await sb
        .from('enrollments')
        .upsert(
          { user_id: updated.user_id, course_id: updated.course_id, status: 'active' },
          { onConflict: 'user_id,course_id' }
        );
      if (enrErr) throw enrErr;
    }

    return json({ order: updated });
  } catch (err) {
    console.error('orders PATCH error:', err);
    return json({ error: 'server_error' }, 500);
  }
}
