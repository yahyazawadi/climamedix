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

const BLOCKED_EXTENSIONS = new Set([
  'svg', 'svgz', 'html', 'htm', 'xhtml', 'js', 'mjs', 'cjs', 'php', 'asp', 'aspx', 'exe', 'sh', 'bat', 'xml',
]);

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

function sanitizeExtension(fileName) {
  const rawName = typeof fileName === 'string' ? fileName : '';
  const dotIdx = rawName.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? rawName.slice(dotIdx + 1) : '';
  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
  if (!ext || BLOCKED_EXTENSIONS.has(ext)) return '';
  return ext;
}

async function isAuthorizedForFolder(sb, userId, folder) {
  const top = folder.split('/')[0].toLowerCase();
  if (top === 'people') return hasNetworkPermission(sb, userId, 'manage:people');
  if (top === 'videos' || top === 'courses' || top === 'lms') {
    return (
      (await hasNetworkPermission(sb, userId, 'manage:any_course')) ||
      (await hasNetworkPermission(sb, userId, 'manage:courses')) ||
      (await hasNetworkPermission(sb, userId, 'write:courses'))
    );
  }
  if (top === 'articles' || top === 'news') {
    return (
      (await hasNetworkPermission(sb, userId, 'manage:any_article')) ||
      (await hasNetworkPermission(sb, userId, 'write:articles'))
    );
  }
  if (top === 'research' || top === 'publications') {
    return (
      (await hasNetworkPermission(sb, userId, 'manage:any_publication')) ||
      (await hasNetworkPermission(sb, userId, 'write:research'))
    );
  }
  if (top === 'slider') {
    return hasNetworkPermission(sb, userId, 'manage:system');
  }
  // User-submitted uploads (assignments, cvs, avatars, general uploads)
  return Boolean(userId);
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
    const ext = sanitizeExtension(body.fileName);

    if (!ext) {
      return json({ error: 'invalid_file_extension' }, 400);
    }
    if (!ALLOWED_TYPES.has(contentType)) {
      return json({ error: 'unsupported_content_type' }, 400);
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
