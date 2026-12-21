import { createClient } from '@supabase/supabase-js';

// Server-side Cloudflare Pages Function endpoint: /api/assignments
// Handles:
// POST: Submit or update student assignment (authenticated users)
// GET: Fetch user's own submission or all submissions (if admin)
function isSafeHttpUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000 || trimmed.startsWith('//')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), { status: 401, headers: corsHeaders });
    }

    const token = authHeader.replace(/^Bearer\s+/i, '');
    const supabaseUrl = env.VITE_SUPABASE_URL;
    const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY;
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

    // 1. Verify caller user identity
    const sbUserClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user }, error: userError } = await sbUserClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid token' }), { status: 401, headers: corsHeaders });
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid request body' }), { status: 400, headers: corsHeaders });
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return new Response(JSON.stringify({ error: 'Invalid request body' }), { status: 400, headers: corsHeaders });
    }
    const { lessonId, courseId, fileUrl, fileName, solutionUrl, notes } = payload;

    const cleanFileUrl = typeof fileUrl === 'string' ? fileUrl.trim() : '';
    const cleanSolutionUrl = typeof solutionUrl === 'string' ? solutionUrl.trim() : '';
    if (cleanFileUrl && !isSafeHttpUrl(cleanFileUrl)) {
      return new Response(JSON.stringify({ error: 'Invalid fileUrl protocol' }), { status: 400, headers: corsHeaders });
    }
    if (cleanSolutionUrl && !isSafeHttpUrl(cleanSolutionUrl)) {
      return new Response(JSON.stringify({ error: 'Invalid solutionUrl protocol' }), { status: 400, headers: corsHeaders });
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (typeof courseId !== 'string' || !UUID_RE.test(courseId)) {
      return new Response(JSON.stringify({ error: 'Invalid courseId' }), { status: 400, headers: corsHeaders });
    }

    const sbAdmin = createClient(supabaseUrl, serviceRoleKey);

    // Verify enrollment (or admin/superadmin) before accepting submission
    const [{ data: enrollment }, { data: profile }] = await Promise.all([
      sbAdmin
        .from('enrollments')
        .select('id, status')
        .eq('user_id', user.id)
        .eq('course_id', courseId)
        .in('status', ['active', 'completed'])
        .maybeSingle(),
      sbAdmin.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    ]);
    const isAdmin = profile && (profile.role === 'admin' || profile.role === 'superadmin');
    if (!enrollment && !isAdmin) {
      return new Response(JSON.stringify({ error: 'Forbidden: Not enrolled in this course' }), { status: 403, headers: corsHeaders });
    }

    // Get valid lesson UUID if client sent non-UUID fallback
    let validLessonId = lessonId;
    if (!validLessonId || typeof validLessonId !== 'string' || !UUID_RE.test(validLessonId)) {
      // Find the lesson for this course
      const { data: modules } = await sbAdmin.from('modules').select('id').eq('course_id', courseId).limit(1);
      if (modules && modules[0]) {
        const { data: lessons } = await sbAdmin.from('lessons').select('id').eq('module_id', modules[0].id).limit(1);
        if (lessons && lessons[0]) validLessonId = lessons[0].id;
      }
    }
    if (!validLessonId || typeof validLessonId !== 'string' || !UUID_RE.test(validLessonId)) {
      return new Response(JSON.stringify({ error: 'Invalid lessonId' }), { status: 400, headers: corsHeaders });
    }

    const now = new Date().toISOString();
    const submissionRecord = {
      user_id: user.id,
      course_id: courseId,
      lesson_id: validLessonId,
      file_url: cleanFileUrl || null,
      file_name: typeof fileName === 'string' ? fileName.trim().slice(0, 255) || null : null,
      solution_url: cleanSolutionUrl || '',
      notes: typeof notes === 'string' ? notes.slice(0, 4000) : '',
      status: 'submitted',
      submitted_at: now,
      updated_at: now
    };

    const { data: resData, error: upsertErr } = await sbAdmin
      .from('assignment_submissions')
      .upsert(submissionRecord, { onConflict: 'user_id,lesson_id' })
      .select()
      .single();
    if (upsertErr) throw upsertErr;

    return new Response(JSON.stringify({ success: true, submission: resData }), { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error('[assignments] error:', err);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500, headers: corsHeaders });
  }
}

export async function onRequestGet(context) {
  const { request, env } = context;

  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  try {
    const authHeader = request.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), { status: 401, headers: corsHeaders });
    }

    const token = authHeader.replace(/^Bearer\s+/i, '');
    const supabaseUrl = env.VITE_SUPABASE_URL;
    const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY;
    const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;

    // Verify caller
    const sbUserClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } }
    });

    const { data: { user }, error: userError } = await sbUserClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized: Invalid token' }), { status: 401, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const courseId = url.searchParams.get('courseId');
    const lessonId = url.searchParams.get('lessonId');
    const mode = url.searchParams.get('mode'); // 'admin' or 'student'

    const sbAdmin = createClient(supabaseUrl, serviceRoleKey);

    if (mode === 'admin') {
      // Validate admin role
      const { data: profile } = await sbAdmin.from('profiles').select('role').eq('id', user.id).single();
      const isAdmin = profile && (profile.role === 'admin' || profile.role === 'superadmin');
      if (!isAdmin) {
        return new Response(JSON.stringify({ error: 'Forbidden: Admins only' }), { status: 403, headers: corsHeaders });
      }

      let q = sbAdmin.from('assignment_submissions').select('*').order('submitted_at', { ascending: false });
      if (courseId) q = q.eq('course_id', courseId);
      if (lessonId) q = q.eq('lesson_id', lessonId);
      const { data, error } = await q;
      if (error) throw error;

      // Join profile info
      const userIds = [...new Set((data || []).map(d => d.user_id))];
      let profilesMap = {};
      if (userIds.length > 0) {
        const { data: profs } = await sbAdmin.from('profiles').select('id, full_name, email').in('id', userIds);
        (profs || []).forEach(p => { profilesMap[p.id] = p; });
      }

      const enriched = (data || []).map(d => ({
        ...d,
        user_name: profilesMap[d.user_id]?.full_name || 'Student',
        user_email: profilesMap[d.user_id]?.email || 'N/A'
      }));

      return new Response(JSON.stringify({ success: true, submissions: enriched }), { status: 200, headers: corsHeaders });
    }

    // Default: Return user's own submission (ordered latest if lessonId omitted)
    let q = sbAdmin.from('assignment_submissions').select('*').eq('user_id', user.id);
    if (lessonId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lessonId)) {
      q = q.eq('lesson_id', lessonId);
      const { data: subs, error } = await q.maybeSingle();
      if (error) throw error;
      return new Response(JSON.stringify({ success: true, submission: subs || null }), { status: 200, headers: corsHeaders });
    }
    const { data: list, error } = await q.order('submitted_at', { ascending: false }).limit(1);
    if (error) throw error;

    return new Response(JSON.stringify({ success: true, submission: (list && list[0]) || null }), { status: 200, headers: corsHeaders });
  } catch (err) {
    console.error('[assignments] error:', err);
    return new Response(JSON.stringify({ error: 'Internal server error' }), { status: 500, headers: corsHeaders });
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization, content-type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
    }
  });
}
