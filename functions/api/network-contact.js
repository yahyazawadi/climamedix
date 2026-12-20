// /api/network-contact
//   POST { full_name, email, subject, message, website? }  (public; login optional)
// Saves the message and notifies the Network admin inbox.
import {
  json, options, adminClient, getCaller, readJson, sendNetworkEmail, adminEmail,
} from '../_lib/network.js';
import { contactAdminEmail } from '../_lib/networkEmails.js';
import { validateContact } from '../../src/features/network/networkSchema.js';

const MAX_PER_HOUR = 3;

export async function onRequestOptions() {
  return options();
}

export async function onRequestPost({ request, env }) {
  try {
    const body = await readJson(request);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'invalid_body' }, 400);

    // Honeypot field: real visitors never see or fill it.
    if (typeof body.website === 'string' && body.website.trim()) {
      return json({ ok: true }, 200);
    }

    const { errors, value } = validateContact(body);
    if (Object.keys(errors).length) return json({ error: 'validation', fields: errors }, 422);

    const sb = adminClient(env);

    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error: countErr } = await sb
      .from('network_contact_messages')
      .select('id', { count: 'exact', head: true })
      .eq('email', value.email)
      .gte('created_at', since);
    if (countErr) throw countErr;
    if ((count || 0) >= MAX_PER_HOUR) return json({ error: 'rate_limited' }, 429);

    const user = await getCaller(request, env).catch(() => null);

    const { error } = await sb
      .from('network_contact_messages')
      .insert({ ...value, user_id: user?.id || null });
    if (error) throw error;

    const tpl = contactAdminEmail(env, value);
    await sendNetworkEmail(env, { to: adminEmail(env), replyTo: value.email, ...tpl });

    return json({ ok: true }, 201);
  } catch (err) {
    console.error('[network-contact] POST', err);
    return json({ error: 'server_error' }, 500);
  }
}
