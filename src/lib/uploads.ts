import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { put } from '@vercel/blob';

const UPLOADS_DIR = path.resolve(process.cwd(), 'public', 'uploads');
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
};

export function getUploadsDir(): string {
  return UPLOADS_DIR;
}

export async function saveUploadedImage(file: File): Promise<string> {
  if (!file || file.size === 0) {
    throw new Error('Archivo vacío.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('La imagen supera el límite de 5 MB.');
  }
  const ext = ALLOWED_MIME_EXT[file.type];
  if (!ext) {
    throw new Error('Formato no compatible. Usa PNG, JPG, WEBP, GIF o SVG.');
  }

  const filename = `${Date.now()}-${crypto.randomUUID()}${ext}`;
  if (process.env.VERCEL || process.env.BLOB_READ_WRITE_TOKEN) {
    if (!process.env.BLOB_READ_WRITE_TOKEN && process.env.VERCEL) {
      throw new Error(
        'Falta BLOB_READ_WRITE_TOKEN. Conecta un almacén Vercel Blob al proyecto o añade esta variable en Settings > Environment Variables y vuelve a desplegar.'
      );
    }
    const blob = await put(`uploads/${filename}`, file, {
      access: 'public',
      addRandomSuffix: false,
      contentType: file.type,
    });
    return blob.url;
  }
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  const fullPath = path.join(UPLOADS_DIR, filename);
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(fullPath, buffer);
  return `/api/uploads/${filename}`;
}

export function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('/api/uploads/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('data:image/')
  );
}
