import type { APIRoute } from 'astro';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const contentTypes: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
};

export const GET: APIRoute = async ({ params }) => {
  const filename = params.filename || '';
  if (!/^[\w.-]+\.(?:png|jpe?g|webp|gif|svg)$/i.test(filename) || filename.includes('..')) {
    return new Response('Not found', { status: 404 });
  }

  const publicFile = path.resolve(process.cwd(), 'public', 'uploads', filename);
  const legacyFile = path.resolve(process.cwd(), 'uploads', filename);
  try {
    let data: Buffer;
    try { data = await readFile(publicFile); }
    catch { data = await readFile(legacyFile); }
    return new Response(data, {
      headers: {
        'Content-Type': contentTypes[path.extname(filename).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Image not found', { status: 404 });
  }
};
