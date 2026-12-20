import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// Initialize the S3 client for Cloudflare R2
export const r2Client = new S3Client({
  region: 'auto',
  endpoint: import.meta.env.VITE_R2_ENDPOINT,
  credentials: {
    accessKeyId: import.meta.env.VITE_R2_ACCESS_KEY_ID,
    secretAccessKey: import.meta.env.VITE_R2_SECRET_ACCESS_KEY,
  },
});

export const R2_BUCKET_NAME = import.meta.env.VITE_R2_BUCKET_NAME;
export const R2_PUBLIC_URL = import.meta.env.VITE_R2_PUBLIC_URL;

/**
 * Uploads a file to Cloudflare R2 and returns the public URL.
 * @param {File} file - The file to upload.
 * @param {string} folder - The folder to upload to (e.g., 'cvs').
 * @returns {Promise<string>} - The public URL of the uploaded file.
 */
export async function uploadFileToR2(file, folder = 'uploads', onProgress = null) {
  if (!file) return null;

  const safeFolder = String(folder || 'uploads')
    .replace(/\\/g, '/')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[^a-zA-Z0-9_-]/g, ''))
    .filter(Boolean)
    .join('/') || 'uploads';

  const rawName = typeof file.name === 'string' ? file.name : '';
  const dotIdx = rawName.lastIndexOf('.');
  const rawExt = dotIdx >= 0 ? rawName.slice(dotIdx + 1) : '';
  const safeExt = rawExt.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin';
  const fileName = `${safeFolder}/${Date.now()}-${Math.random().toString(36).substring(7)}.${safeExt}`;

  if (onProgress) {
    const command = new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: fileName,
      ContentType: file.type,
    });
    
    try {
      const signedUrl = await getSignedUrl(r2Client, command, { expiresIn: 3600 });
      return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', signedUrl, true);
        xhr.setRequestHeader('Content-Type', file.type);
        
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            onProgress(Math.round((e.loaded / e.total) * 100));
          }
        };
        
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(`${R2_PUBLIC_URL}/${fileName}`);
          } else {
            reject(new Error(`Upload failed: ${xhr.status} ${xhr.responseText}`));
          }
        };
        
        xhr.onerror = () => reject(new Error('Network error during upload'));
        xhr.send(file);
      });
    } catch (error) {
      console.error("Error signing or uploading to R2:", error);
      throw new Error(`Failed to upload file to storage: ${error.message || error.toString()}`);
    }
  } else {
    try {
      const fileArrayBuffer = await file.arrayBuffer();
      const fileUint8Array = new Uint8Array(fileArrayBuffer);

      const command = new PutObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: fileName,
        Body: fileUint8Array,
        ContentType: file.type,
      });

      await r2Client.send(command);
      return `${R2_PUBLIC_URL}/${fileName}`;
    } catch (error) {
      console.error("Error uploading to R2:", error);
      throw new Error(`Failed to upload file to storage: ${error.message || error.toString()}`);
    }
  }
}
