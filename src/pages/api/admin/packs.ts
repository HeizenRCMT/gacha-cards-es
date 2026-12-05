import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { Pack } from '../../../models/Pack';
import { CARD_CATEGORIES, type CardCategory } from '../../../lib/constants';

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Acceso solo para administradores.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const name = String(body?.name || '').trim();
    const description = String(body?.description || '').trim();
    const categories = (Array.isArray(body?.categories) ? body.categories : []).filter(
      (c: unknown): c is CardCategory => CARD_CATEGORIES.includes(c as CardCategory)
    );
    const cost = 0;
    const holoChance = Math.min(1, Math.max(0, Number(body?.holoChance ?? 0.14)));
    const accentColor = String(body?.accentColor || '#9ca3af');

    if (!name || categories.length === 0) {
      return new Response(
        JSON.stringify({ error: 'El nombre y al menos una categoría son obligatorios.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    await connectDB();
    const slug = `${name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${Date.now().toString().slice(-4)}`;

    const pack = await Pack.create({
      name: name.slice(0, 80),
      slug,
      description: description.slice(0, 260),
      categories,
      cardsPerPack: 5,
      cost,
      holoChance,
      accentColor,
      isActive: true,
    });

    return new Response(JSON.stringify({ pack: { id: String(pack._id), name: pack.name } }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[admin/packs]', err);
    return new Response(JSON.stringify({ error: 'Error al crear el sobre.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

export const DELETE: APIRoute = async ({ url, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Acceso solo para administradores.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const id = url.searchParams.get('id');
  if (!id) {
    return new Response(JSON.stringify({ error: 'ID requerido.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  await connectDB();
  await Pack.findByIdAndDelete(id);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
