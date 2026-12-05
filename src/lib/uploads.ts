import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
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

  await fs.mkdir(UPLOADS_DIR, { recursive: true });
  const filename = `${Date.now()}-${crypto.randomUUID()}${ext}`;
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
