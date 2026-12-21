// Shared helpers for the Professionals Network Pages Functions.
// This module exports no onRequest* handlers, so Pages does not route it.
import { createClient } from '@supabase/supabase-js';

export const JSON_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'Content-Type': 'application/json',
};

export function json(body, status = 200) {
  if (status === 204 || status === 205 || status === 304) {
    const { 'Content-Type': _ct, ...headers } = JSON_HEADERS;
    return new Response(null, { status, headers });
  }
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

export function options() {
  const { 'Content-Type': _ct, ...cors } = JSON_HEADERS;
  return new Response(null, { status: 204, headers: cors });
}

function supabaseConfig(env) {
  const url = env?.VITE_SUPABASE_URL || env?.SUPABASE_URL;
  const anonKey = env?.VITE_SUPABASE_ANON_KEY || env?.SUPABASE_ANON_KEY;
  const serviceKey = env?.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error('Server is missing Supabase configuration');
  }
  return { url, anonKey, serviceKey };
}

export function adminClient(env) {
  const { url, serviceKey } = supabaseConfig(env);
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

/**
 * Resolve the signed-in caller from the Bearer token.
 * Returns the Supabase user, or null when the header is missing or invalid.
 */
export async function getCaller(request, env) {
  const header = (request.headers.get('Authorization') || '').trim();
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) return null;
  const { url, anonKey } = supabaseConfig(env);
  const sbUser = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data, error } = await sbUser.auth.getUser();
  if (error || !data?.user) return null;
  return data.user;
}

/**
 * Server-side mirror of evaluatePermission() for the Network permissions:
 * admin/superadmin roles hold them by default; anyone else needs an explicit
 * grant in user_permissions. (The client-side "disabled_permissions" toggle
 * is a UI testing aid and deliberately has no effect here.)
 */
export async function hasNetworkPermission(sb, userId, permKey) {
  if (!userId) return false;
  const { data: profile, error: profileError } = await sb.from('profiles').select('role').eq('id', userId).maybeSingle();
  if (profileError) throw profileError;
  if (profile && (profile.role === 'admin' || profile.role === 'superadmin')) return true;

  const { data: grants, error: grantsError } = await sb
    .from('user_permissions')
    .select('is_granted, permissions!inner(perm_key)')
    .eq('user_id', userId)
    .eq('permissions.perm_key', permKey);
  if (grantsError) throw grantsError;
  return Array.isArray(grants) && grants.some((g) => g.is_granted === true);
}

/** True only for an approved Network membership. */
export async function isApprovedMember(sb, userId) {
  if (!userId) return false;
  const { data } = await sb
    .from('network_memberships')
    .select('status')
    .eq('user_id', userId)
    .maybeSingle();
  return data?.status === 'approved';
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function adminEmail(env) {
  const raw = String(env?.NETWORK_ADMIN_EMAIL ?? '').replace(/[\r\n]+/g, '').trim();
  return raw || 'contact@climamedix.org';
}

export function siteUrl(env) {
  const raw = String(env?.PUBLIC_SITE_URL ?? '').trim().replace(/\/+$/, '');
  if (!raw) return 'https://climamedix.org';
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') return raw;
  } catch {}
  return 'https://climamedix.org';
}

/**
 * Send an email through Resend's HTTP API.
 * Pages Functions cannot open SMTP connections, so this is HTTP-only.
 * Without RESEND_API_KEY it logs and returns { sent: false, skipped: true }
 * so the rest of the request still succeeds. Email failures never throw.
 */
export async function sendNetworkEmail(env, { to, subject, html, text, replyTo } = {}) {
  const recipients = (Array.isArray(to) ? to : [to])
    .map((r) => String(r ?? '').replace(/[\r\n]+/g, '').trim())
    .filter(Boolean);
  const safeSubject = String(subject ?? '').replace(/[\r\n]+/g, ' ').trim();

  if (!env?.RESEND_API_KEY) {
    console.log(`[network-email] RESEND_API_KEY not set; skipped "${safeSubject}" to ${recipients.join(',')}`);
    return { sent: false, skipped: true };
  }
  if (recipients.length === 0) {
    return { sent: false, skipped: true };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.NETWORK_EMAIL_FROM || 'ClimaMedix Professionals Network <network@climamedix.org>',
        to: recipients,
        subject: safeSubject,
        html,
        text,
        ...(replyTo ? { reply_to: String(replyTo).replace(/[\r\n]+/g, '').trim() } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error(`[network-email] Resend error ${res.status}: ${detail.slice(0, 300)}`);
      return { sent: false, error: res.status };
    }
    return { sent: true };
  } catch (err) {
    console.error('[network-email] send failed:', err?.message || err);
    return { sent: false, error: 'network' };
  }
}
