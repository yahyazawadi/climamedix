// /api/certificates-v2
//   GET    ?code=CMX-...              -> public non-PII verification (valid | revoked)
//   POST   { action: 'issue', ... }   -> issue sequential CMX-YYYY-CRS/FEL-XXXXXX cert (issue:certs)
//   PATCH  { action: 'revoke', id, reason } -> revoke with mandatory reason & audit trail (issue:certs)
import {
  json, options, adminClient, getCaller, hasNetworkPermission, readJson,
} from '../_lib/network.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanText(v, max = 300) {
  return String(v ?? '').trim().slice(0, max);
}

export async function onRequestOptions() {
  return options();
}

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const code = cleanText(url.searchParams.get('code'), 64).toUpperCase();
    if (!code) return json({ error: 'code_required' }, 400);

    const sb = adminClient(env);
    const { data, error } = await sb
      .from('certificates_v2')
      .select('cert_code, kind, recipient_name_ar, recipient_name_en, title_ar, title_en, issued_at, status, revoked_at, revocation_reason')
      .eq('cert_code', code)
      .maybeSingle();
    if (error) throw error;
    if (!data) return json({ error: 'not_found' }, 404);
    return json({ certificate: data });
  } catch (err) {
    console.error('certificates-v2 GET error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const sb = adminClient(env);
    if (!(await hasNetworkPermission(sb, user.id, 'issue:certs'))) {
      return json({ error: 'forbidden' }, 403);
    }

    const body = await readJson(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'invalid_json' }, 400);
    if (body.action !== 'issue') return json({ error: 'unknown_action' }, 400);

    if (body.kind !== undefined && body.kind !== 'course' && body.kind !== 'fellowship') {
      return json({ error: 'invalid_kind' }, 400);
    }
    const kind = body.kind === 'fellowship' ? 'fellowship' : 'course';
    const recipientAr = typeof body.recipient_name_ar === 'string' ? cleanText(body.recipient_name_ar, 200) : '';
    const recipientEn = typeof body.recipient_name_en === 'string' ? cleanText(body.recipient_name_en, 200) : '';
    if (!recipientAr && !recipientEn) return json({ error: 'recipient_name_required' }, 400);

    const userId = typeof body.user_id === 'string' && UUID_RE.test(body.user_id.trim()) ? body.user_id.trim() : null;
    const courseId = typeof body.course_id === 'string' && UUID_RE.test(body.course_id.trim()) ? body.course_id.trim() : null;
    const cohortId = typeof body.cohort_id === 'string' && UUID_RE.test(body.cohort_id.trim()) ? body.cohort_id.trim() : null;

    const { data: certCode, error: seqErr } = await sb.rpc('next_certificate_code', { p_kind: kind });
    if (seqErr || !certCode) throw seqErr || new Error('sequence_failed');

    const { data: created, error: insErr } = await sb
      .from('certificates_v2')
      .insert({
        cert_code: certCode,
        kind,
        user_id: userId,
        course_id: courseId,
        cohort_id: cohortId,
        recipient_name_ar: recipientAr,
        recipient_name_en: recipientEn,
        title_ar: typeof body.title_ar === 'string' ? cleanText(body.title_ar, 300) : '',
        title_en: typeof body.title_en === 'string' ? cleanText(body.title_en, 300) : '',
        issued_by: user.id,
        status: 'valid',
      })
      .select()
      .single();
    if (insErr) throw insErr;

    return json({ certificate: created }, 201);
  } catch (err) {
    console.error('certificates-v2 POST error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);
    const sb = adminClient(env);
    if (!(await hasNetworkPermission(sb, user.id, 'issue:certs'))) {
      return json({ error: 'forbidden' }, 403);
    }

    const body = await readJson(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'invalid_json' }, 400);
    if (body.action !== 'revoke') return json({ error: 'unknown_action' }, 400);

    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!UUID_RE.test(id)) return json({ error: 'invalid_id' }, 400);
    const reason = typeof body.reason === 'string' ? cleanText(body.reason, 500) : '';
    if (!reason) return json({ error: 'revocation_reason_required' }, 400);

    const { data: updated, error } = await sb
      .from('certificates_v2')
      .update({
        status: 'revoked',
        revoked_at: new Date().toISOString(),
        revoked_by: user.id,
        revocation_reason: reason,
      })
      .eq('id', id)
      .eq('status', 'valid')
      .select()
      .maybeSingle();
    if (error) throw error;
    if (!updated) return json({ error: 'not_found_or_already_revoked' }, 404);
    return json({ certificate: updated });
  } catch (err) {
    console.error('certificates-v2 PATCH error:', err);
    return json({ error: 'server_error' }, 500);
  }
}

