// /api/r2-upload-url
// Server-side Cloudflare R2 presigned PUT URL generator.
// Keeps R2 access/secret keys strictly on the server (never bundled in client JS).
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  json,
  options,
  adminClient,
  getCaller,
  hasNetworkPermission,
  readJson,
} from '../_lib/network.js';

const MIME_ALLOWED_EXTENSIONS = {
  'image/jpeg': new Set(['jpg', 'jpeg']),
  'image/png': new Set(['png']),
  'image/webp': new Set(['webp']),
  'image/gif': new Set(['gif']),
  'image/avif': new Set(['avif']),
  'video/mp4': new Set(['mp4', 'm4v']),
  'video/webm': new Set(['webm']),
  'video/quicktime': new Set(['mov', 'qt']),
  'video/ogg': new Set(['ogv', 'ogg']),
  'audio/mpeg': new Set(['mp3']),
  'audio/mp4': new Set(['m4a', 'mp4']),
  'audio/ogg': new Set(['ogg', 'oga', 'opus']),
  'audio/wav': new Set(['wav']),
  'audio/webm': new Set(['webm']),
  'audio/aac': new Set(['aac']),
  'application/pdf': new Set(['pdf']),
  'application/msword': new Set(['doc']),
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': new Set(['docx']),
  'application/vnd.ms-powerpoint': new Set(['ppt']),
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': new Set(['pptx']),
  'application/vnd.ms-excel': new Set(['xls']),
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': new Set(['xlsx']),
  'text/plain': new Set(['txt']),
  'text/vtt': new Set(['vtt']),
};

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
]);
const ALLOWED_VIDEO_TYPES = new Set([
  'video/mp4', 'video/webm', 'video/quicktime', 'video/ogg',
]);
const ALLOWED_AUDIO_TYPES = new Set([
  'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/aac',
]);
const ALLOWED_DOC_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/vtt',
]);

const ALLOWED_TYPES = new Set([
  ...ALLOWED_IMAGE_TYPES,
  ...ALLOWED_VIDEO_TYPES,
  ...ALLOWED_AUDIO_TYPES,
  ...ALLOWED_DOC_TYPES,
]);

const MB = 1024 * 1024;

function maxSizeForType(mime) {
  if (ALLOWED_IMAGE_TYPES.has(mime)) return 10 * MB;
  if (ALLOWED_VIDEO_TYPES.has(mime)) return 500 * MB;
  if (ALLOWED_AUDIO_TYPES.has(mime)) return 100 * MB;
  return 25 * MB;
}

function sanitizeFolder(folder) {
  return String(folder || 'uploads')
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, ''))
    .filter(Boolean)
    .join('/') || 'uploads';
}

function sanitizeExtensionForMime(fileName, contentType) {
  const allowedExts = MIME_ALLOWED_EXTENSIONS[contentType];
  if (!allowedExts) return '';
  const rawName = typeof fileName === 'string' ? fileName : '';
  const dotIdx = rawName.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? rawName.slice(dotIdx + 1) : '';
  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
  if (!ext || !allowedExts.has(ext)) return '';
  return ext;
}

const USER_UPLOAD_FOLDERS = new Set([
  'avatars',
  'cvs',
  'network-cvs',
  'assignments',
  'uploads',
]);

async function hasExplicitPermission(sb, userId, permKey) {
  if (!userId) return false;
  const { data: perm, error: permErr } = await sb
    .from('permissions')
    .select('id')
    .eq('perm_key', permKey)
    .maybeSingle();
  if (permErr || !perm?.id) return false;

  const { data: grant, error: grantErr } = await sb
    .from('user_permissions')
    .select('id')
    .eq('user_id', userId)
    .eq('permission_id', perm.id)
    .eq('is_granted', true)
    .is('resource_type', null)
    .is('resource_id', null)
    .maybeSingle();
  if (grantErr) return false;
  return Boolean(grant?.id);
}

async function isAuthorizedForFolder(sb, userId, folder) {
  const top = folder.split('/')[0].toLowerCase();
  if (top === 'site-content') return hasExplicitPermission(sb, userId, 'edit:site_content');
  if (top === 'people') return hasNetworkPermission(sb, userId, 'manage:people');
  if (
    top === 'videos' ||
    top === 'courses' ||
    top === 'lms' ||
    top === 'course_audio' ||
    top === 'course_covers'
  ) {
    return (
      (await hasNetworkPermission(sb, userId, 'manage:any_course')) ||
      (await hasNetworkPermission(sb, userId, 'manage:courses')) ||
      (await hasNetworkPermission(sb, userId, 'write:courses'))
    );
  }
  if (
    top === 'articles' ||
    top === 'news' ||
    top === 'article_thumbnails' ||
    top === 'article_images' ||
    top === 'editor_images'
  ) {
    return (
      (await hasNetworkPermission(sb, userId, 'manage:any_article')) ||
      (await hasNetworkPermission(sb, userId, 'write:articles'))
    );
  }
  if (top === 'research' || top === 'publications' || top === 'research_publications') {
    return (
      (await hasNetworkPermission(sb, userId, 'manage:any_publication')) ||
      (await hasNetworkPermission(sb, userId, 'write:research'))
    );
  }
  if (top === 'slider') {
    return hasNetworkPermission(sb, userId, 'manage:system');
  }
  // Explicit allowlist for user-submitted uploads; deny unknown/arbitrary prefixes by default
  if (USER_UPLOAD_FOLDERS.has(top)) {
    return Boolean(userId);
  }
  return false;
}

export async function onRequestOptions() {
  return options();
}

export async function onRequestPost({ request, env }) {
  try {
    const user = await getCaller(request, env);
    if (!user) return json({ error: 'unauthorized' }, 401);

    const body = await readJson(request);
    if (!body || typeof body !== 'object') {
      return json({ error: 'invalid_json' }, 400);
    }

    const folder = sanitizeFolder(body.folder);
    const contentType = String(body.contentType || '').trim().toLowerCase();
    const fileSize = Number(body.fileSize);

    if (!ALLOWED_TYPES.has(contentType)) {
      return json({ error: 'unsupported_content_type' }, 400);
    }
    const ext = sanitizeExtensionForMime(body.fileName, contentType);
    if (!ext) {
      return json({ error: 'invalid_file_extension' }, 400);
    }
    if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > maxSizeForType(contentType)) {
      return json({ error: 'invalid_file_size' }, 400);
    }

    const sb = adminClient(env);
    if (!(await isAuthorizedForFolder(sb, user.id, folder))) {
      return json({ error: 'forbidden' }, 403);
    }

    const endpoint = env.R2_ENDPOINT || env.VITE_R2_ENDPOINT;
    const bucket = env.R2_BUCKET_NAME || env.VITE_R2_BUCKET_NAME;
    const publicBase = String(env.R2_PUBLIC_URL || env.VITE_R2_PUBLIC_URL || '').replace(/\/+$/, '');
    const accessKeyId = env.R2_ACCESS_KEY_ID || env.VITE_R2_ACCESS_KEY_ID;
    const secretAccessKey = env.R2_SECRET_ACCESS_KEY || env.VITE_R2_SECRET_ACCESS_KEY;

    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
      return json({ error: 'storage_not_configured' }, 500);
    }

    const r2 = new S3Client({
      region: 'auto',
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    });

    const key = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: fileSize,
    });

    const uploadUrl = await getSignedUrl(r2, command, { expiresIn: 900 });
    const publicUrl = publicBase ? `${publicBase}/${key}` : key;

    return json({ uploadUrl, publicUrl, key }, 200);
  } catch (err) {
    console.error('[r2-upload-url] error:', err);
    return json({ error: 'server_error' }, 500);
  }
}
