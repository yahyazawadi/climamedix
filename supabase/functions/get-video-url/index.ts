// @ts-nocheck
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { AwsClient } from 'https://esm.sh/aws4fetch@1.0.19';

const ALLOWED_ORIGINS = new Set([
  'https://climamedix.org',
  'https://www.climamedix.org',
  'http://localhost:9090',
  'http://localhost:5173',
]);

const PREVIEW_ORIGIN_RE = /^https:\/\/[a-z0-9-]+\.climamedix\.pages\.dev$/i;

function buildCorsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) || PREVIEW_ORIGIN_RE.test(origin)
    ? origin
    : 'https://climamedix.org';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Vary': 'Origin',
  };
}

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // 1. Authenticate the user
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing authorization header' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 2. Parse the request body
    let body;
    try {
      body = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Invalid request body' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    const { lessonId, courseId } = body || {};
    if (!lessonId || !courseId || typeof lessonId !== 'string' || typeof courseId !== 'string') {
      return new Response(JSON.stringify({ error: 'lessonId and courseId are required' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 3. Verify the user is enrolled in the course (server-side check)
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: enrollment, error: enrollError } = await supabaseAdmin
      .from('enrollments')
      .select('id')
      .eq('user_id', user.id)
      .eq('course_id', courseId)
      .eq('status', 'active')
      .maybeSingle();

    if (enrollError) {
      console.error('get-video-url enrollment error:', enrollError);
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Also allow admins/superadmins
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();

    const isAdmin = profile?.role === 'admin' || profile?.role === 'superadmin';

    if (!enrollment && !isAdmin) {
      return new Response(JSON.stringify({ error: 'Not enrolled in this course' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 4. Get the lesson's video_url AND verify it belongs to the authorized courseId (prevents IDOR)
    const { data: lesson, error: lessonError } = await supabaseAdmin
      .from('lessons')
      .select('video_url, modules!inner(course_id)')
      .eq('id', lessonId)
      .eq('modules.course_id', courseId)
      .maybeSingle();

    if (lessonError || !lesson?.video_url) {
      return new Response(JSON.stringify({ error: 'Lesson video not found' }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // 5. Generate a presigned URL using AWS4 signature (R2 is S3-compatible)
    const r2 = new AwsClient({
      accessKeyId: Deno.env.get('R2_ACCESS_KEY_ID') ?? '',
      secretAccessKey: Deno.env.get('R2_SECRET_ACCESS_KEY') ?? '',
      service: 's3',
      region: 'auto',
    });

    const bucketName = Deno.env.get('R2_BUCKET_NAME') ?? 'climamedix';
    const r2Endpoint = (Deno.env.get('R2_ENDPOINT') ?? '').replace(/\/+$/, '');
    if (!r2Endpoint) {
      console.error('get-video-url missing R2_ENDPOINT');
      return new Response(JSON.stringify({ error: 'Internal server error' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Extract and validate just the object key (reject traversal / malformed URLs)
    let rawKey = lesson.video_url;
    if (/^https?:\/\//i.test(rawKey)) {
      try {
        rawKey = new URL(rawKey).pathname.replace(/^\/+/, '');
      } catch {
        return new Response(JSON.stringify({ error: 'Lesson video not found' }), {
          status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }
    }
    let decodedKey;
    try {
      decodedKey = decodeURIComponent(rawKey).replace(/^\/+/, '');
    } catch {
      return new Response(JSON.stringify({ error: 'Lesson video not found' }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }
    const videoKey = rawKey.replace(/^\/+/, '');
    if (
      !videoKey ||
      !decodedKey ||
      decodedKey.includes('..') ||
      decodedKey.includes('\\') ||
      decodedKey.includes('\0') ||
      videoKey.includes('..') ||
      videoKey.includes('\\')
    ) {
      return new Response(JSON.stringify({ error: 'Lesson video not found' }), {
        status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const objectUrl = `${r2Endpoint}/${bucketName}/${videoKey}`;

    // Presigned URL valid for 2 hours
    const expiresIn = 7200;
    const presignedRequest = await r2.sign(
      new Request(objectUrl, { method: 'GET' }),
      {
        aws: {
          signQuery: true,
          expiresIn,
        },
      }
    );

    return new Response(
      JSON.stringify({ url: presignedRequest.url }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (err) {
    console.error('get-video-url error:', err);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
