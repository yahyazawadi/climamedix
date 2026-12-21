// /api/network-membership
//   GET    -> the caller's own membership record (or { status: 'not_member' })
//   POST   -> submit / resubmit the caller's application (login required)
//   PATCH  -> review an application (requires manage:network)
//
// All membership writes happen here with the service role. The table has no
// client write policies, so a status can never be changed from the browser.
import {
  json, options, adminClient, getCaller, hasNetworkPermission,
  readJson, sendNetworkEmail, adminEmail,
} from '../_lib/network.js';
import {
  applicationReceivedEmail, applicationAdminNoticeEmail, decisionEmail,
} from '../_lib/networkEmails.js';
import {
  validateApplication, REVIEW_ACTIONS, RESUBMITTABLE_STATUSES,
} from '../../src/features/network/networkSchema.js';

// Columns the applicant may see about their own record (no admin_notes).
const OWN_COLUMNS =
  'id, status, full_name, email, country, city, professional_category, healthcare_specialty, ' +
  'institution, current_position, linkedin_url, areas_of_interest, why_join, cv_url, ' +
  'consent_public_profile, info_request_message, submitted_at, reviewed_at';

export async function onRequestOptions() {
  return options();
}

export async function onRequestGet({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);

    const sb = adminClient(env);
    const { data, error } = await sb
      .from('network_memberships')
      .select(OWN_COLUMNS)
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;

    return json({ membership: data || null, status: data?.status || 'not_member' });
  } catch (err) {
    console.error('[network-membership] GET', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'login_required' }, 401);

    const payload = await readJson(request);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return json({ error: 'invalid_body' }, 400);

    // The application is always tied to the signed-in account's email,
    // so emails can only ever go to the account holder.
    const { errors, value } = validateApplication({ ...payload, email: user.email });
    if (Object.keys(errors).length) return json({ error: 'validation', fields: errors }, 422);

    // Only accept CV links that point at our own R2 bucket (fail closed if unconfigured).
    const r2Base = (env.VITE_R2_PUBLIC_URL || env.R2_PUBLIC_URL || '').replace(/\/$/, '');
    if (value.cv_url && (!r2Base || !value.cv_url.startsWith(`${r2Base}/`))) {
      return json({ error: 'validation', fields: { cv_url: 'invalid' } }, 422);
    }

    const sb = adminClient(env);
    const { data: existing, error: readErr } = await sb
      .from('network_memberships')
      .select('id, status')
      .eq('user_id', user.id)
      .maybeSingle();
    if (readErr) throw readErr;

    if (existing && !RESUBMITTABLE_STATUSES.includes(existing.status)) {
      return json({ error: 'already_exists', status: existing.status }, 409);
    }

    const record = {
      ...value,
      user_id: user.id,
      status: 'pending',
      submitted_at: new Date().toISOString(),
      info_request_message: null,
    };

    const query = existing
      ? sb.from('network_memberships').update(record).eq('id', existing.id).eq('status', existing.status)
      : sb.from('network_memberships').insert(record);
    const { data: saved, error: saveErr } = await query.select(OWN_COLUMNS).maybeSingle();
    if (saveErr) {
      if (saveErr.code === '23505') return json({ error: 'already_exists' }, 409);
      throw saveErr;
    }
    if (!saved) return json({ error: 'already_exists' }, 409);

    const toApplicant = applicationReceivedEmail(env, saved);
    const toAdmin = applicationAdminNoticeEmail(env, saved);
    await Promise.all([
      sendNetworkEmail(env, { to: saved.email, ...toApplicant }),
      sendNetworkEmail(env, { to: adminEmail(env), replyTo: saved.email, ...toAdmin }),
    ]);

    return json({ membership: saved, status: saved.status }, existing ? 200 : 201);
  } catch (err) {
    console.error('[network-membership] POST', err);
    return json({ error: 'server_error' }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);

    const sb = adminClient(env);
    if (!(await hasNetworkPermission(sb, user.id, 'manage:network'))) {
      return json({ error: 'forbidden' }, 403);
    }

    const body = await readJson(request);
    const id = typeof body?.id === 'string' ? body.id : '';
    const action = typeof body?.action === 'string' ? body.action : '';
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    const adminNotes = typeof body?.admin_notes === 'string' ? body.admin_notes.trim().slice(0, 4000) : undefined;

    const rule = REVIEW_ACTIONS[action];
    if (!id || !rule) return json({ error: 'invalid_action' }, 400);
    if (action === 'needs_info' && !message) {
      return json({ error: 'validation', fields: { message: 'required' } }, 422);
    }

    const { data: app, error: readErr } = await sb
      .from('network_memberships')
      .select('id, status, full_name, email')
      .eq('id', id)
      .maybeSingle();
    if (readErr) throw readErr;
    if (!app) return json({ error: 'not_found' }, 404);
    if (!rule.from.includes(app.status)) {
      return json({ error: 'invalid_transition', status: app.status }, 409);
    }

    const update = {
      status: rule.to,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString(),
      info_request_message: action === 'needs_info' ? message : null,
      ...(adminNotes !== undefined ? { admin_notes: adminNotes } : {}),
    };
    const { data: saved, error: saveErr } = await sb
      .from('network_memberships')
      .update(update)
      .eq('id', id)
      .eq('status', app.status) // guards against two reviewers acting at once
      .select('*')
      .maybeSingle();
    if (saveErr) throw saveErr;
    if (!saved) return json({ error: 'invalid_transition' }, 409);

    let email = { sent: false };
    const tpl = action === 'deactivate' ? null : decisionEmail(env, app, action, message);
    if (tpl) email = await sendNetworkEmail(env, { to: app.email, ...tpl });

    return json({ membership: saved, email });
  } catch (err) {
    console.error('[network-membership] PATCH', err);
    return json({ error: 'server_error' }, 500);
  }
}
