import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { Announcement, ANNOUNCEMENT_SECTIONS } from '../../../models/Announcement';

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') return new Response('Forbidden', { status: 403 });
  await connectDB();
  const config = await Announcement.findOne({ key: 'main' });
  return Response.json(config || { enabled: false, message: '', tone: 'blue', sections: ['all'] });
};

export const PUT: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') return new Response('Forbidden', { status: 403 });
  try {
    const body = await request.json();
    const sections = Array.isArray(body.sections) ? [...new Set(body.sections.filter((s: unknown) => typeof s === 'string' && ANNOUNCEMENT_SECTIONS.includes(s as never)))] : ['all'];
    const config = await (async () => {
      await connectDB();
      return Announcement.findOneAndUpdate({ key: 'main' }, {
        $set: {
          enabled: Boolean(body.enabled),
          message: String(body.message || '').trim().slice(0, 300),
          tone: ['blue', 'red', 'yellow'].includes(body.tone) ? body.tone : 'blue',
          sections: sections.length ? sections : ['all'],
        },
        $setOnInsert: { key: 'main' },
      }, { upsert: true, new: true, runValidators: true });
    })();
    return Response.json({ ok: true, config });
  } catch {
    return Response.json({ error: 'No se pudo guardar el anuncio.' }, { status: 400 });
  }
};
