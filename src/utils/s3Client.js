import { supabase } from './supabaseClient';

export const R2_BUCKET_NAME = import.meta.env.VITE_R2_BUCKET_NAME;
export const R2_PUBLIC_URL = import.meta.env.VITE_R2_PUBLIC_URL;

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

  const contentType = String(file.type || '').trim().toLowerCase();
  if (!ALLOWED_TYPES.has(contentType)) {
    throw new Error('Unsupported file MIME type.');
  }

  const rawName = typeof file.name === 'string' ? file.name : '';
  const dotIdx = rawName.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? rawName.slice(dotIdx + 1) : '';
  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10);
  const allowedExts = MIME_ALLOWED_EXTENSIONS[contentType];
  if (!ext || !allowedExts || !allowedExts.has(ext)) {
    throw new Error('File type is not allowed for upload.');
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
