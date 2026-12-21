import { supabase } from './supabaseClient';

export const R2_BUCKET_NAME = import.meta.env.VITE_R2_BUCKET_NAME;
export const R2_PUBLIC_URL = import.meta.env.VITE_R2_PUBLIC_URL;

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

/**
 * Uploads a file to Cloudflare R2 via a short-lived server-signed presigned PUT URL.
 * No R2 access keys or secrets are ever bundled into the browser.
 * @param {File} file - The file to upload.
 * @param {string} folder - The folder prefix (e.g., 'people', 'articles', 'videos').
 * @param {((pct: number) => void)|null} onProgress - Optional upload progress callback (0-100).
 * @returns {Promise<string|null>} - The public URL of the uploaded file.
 */
export async function uploadFileToR2(file, folder = 'uploads', onProgress = null) {
  if (!file) return null;

  const rawName = typeof file.name === 'string' ? file.name : '';
  const dotIdx = rawName.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? rawName.slice(dotIdx + 1) : '';
  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
  if (!ext || BLOCKED_EXTENSIONS.has(ext)) {
    throw new Error('File type is not allowed for upload.');
  }

  const contentType = String(file.type || '').trim().toLowerCase();
  if (!ALLOWED_TYPES.has(contentType)) {
    throw new Error('Unsupported file MIME type.');
  }
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > maxSizeForType(contentType)) {
    throw new Error('File exceeds the maximum allowed size.');
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData?.session?.access_token;
  if (!token) {
    throw new Error('Authentication required to upload files.');
  }

  const signRes = await fetch('/api/r2-upload-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      folder,
      fileName: rawName,
      contentType,
      fileSize: file.size,
    }),
  });

  if (!signRes.ok) {
    const errPayload = await signRes.json().catch(() => ({}));
    throw new Error(errPayload.error || `Failed to authorize upload (${signRes.status})`);
  }

  const { uploadUrl, publicUrl } = await signRes.json();
  if (!uploadUrl) {
    throw new Error('Server did not return an upload URL.');
  }

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', contentType);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(publicUrl);
      } else {
        reject(new Error(`Upload failed: ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(file);
  });
}
