import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { AwardCategory, type AwardSection } from '../../../models/AwardCategory';

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Solo los administradores pueden crear categorías.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const section: AwardSection = body?.section === 'principal' ? 'principal' : 'normal';
    const title = String(body?.title || '').trim();
    const description = String(body?.description || '').trim();
    const allowCategoryVote = body?.allowCategoryVote !== false;
    const allowUserNominees = body?.allowUserNominees !== false;
    const rawOptions = Array.isArray(body?.options) ? body.options : [];

    if (!title) {
      return new Response(JSON.stringify({ error: 'El título de la categoría es obligatorio.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const options = rawOptions
      .map((o: unknown) => {
        if (typeof o === 'string') {
          return { name: o.trim().slice(0, 100), subtitle: '', imageUrl: '' };
        }
        if (o && typeof o === 'object') {
          const obj = o as { name?: string; subtitle?: string; imageUrl?: string };
          return {
            name: String(obj.name || '').trim().slice(0, 100),
            subtitle: String(obj.subtitle || '').trim().slice(0, 160),
            imageUrl: String(obj.imageUrl || '').trim(),
          };
        }
        return null;
      })
      .filter((o: { name: string } | null): o is { name: string; subtitle: string; imageUrl: string } =>
        Boolean(o && o.name)
      );

    await connectDB();
    const count = await AwardCategory.countDocuments({ section });

    const created = await AwardCategory.create({
      section,
      title: title.slice(0, 120),
      description: description.slice(0, 300),
      order: count + 1,
      allowCategoryVote,
      allowUserNominees,
      options,
    });

    return new Response(JSON.stringify({ id: String(created._id) }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[awards/categories/POST]', err);
    return new Response(JSON.stringify({ error: 'Error al crear la categoría.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

export const PUT: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Solo los administradores pueden editar categorías.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const id = String(body?.id || '');
    if (!id) {
      return new Response(JSON.stringify({ error: 'ID de categoría requerido.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    await connectDB();
    const category = await AwardCategory.findById(id);
    if (!category) {
      return new Response(JSON.stringify({ error: 'Categoría no encontrada.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (typeof body.title === 'string' && body.title.trim()) {
      category.title = body.title.trim().slice(0, 120);
    }
    if (typeof body.description === 'string') {
      category.description = body.description.trim().slice(0, 300);
    }
    if (body.section === 'normal' || body.section === 'principal') {
      category.section = body.section;
    }
    if (typeof body.allowCategoryVote === 'boolean') {
      category.allowCategoryVote = body.allowCategoryVote;
    }
    if (typeof body.allowUserNominees === 'boolean') {
      category.allowUserNominees = body.allowUserNominees;
    }

    if (body.addOption && typeof body.addOption === 'object') {
      const optName = String(body.addOption.name || '').trim().slice(0, 100);
      if (optName) {
        category.options.push({
          name: optName,
          subtitle: String(body.addOption.subtitle || '').trim().slice(0, 160),
          imageUrl: String(body.addOption.imageUrl || '').trim(),
          nomineeVotes: 0,
          winnerVotes: 0,
          isFinalist: true,
          isWinner: false,
        } as never);
      }
    }

    if (typeof body.removeOptionId === 'string') {
      const targetOptId = body.removeOptionId;
      category.options = category.options.filter(
        (opt) => String(opt._id) !== targetOptId
      ) as typeof category.options;
    }

    if (typeof body.markWinnerOptionId === 'string') {
      const winId = body.markWinnerOptionId;
      for (const opt of category.options) {
        opt.isWinner = winId !== '' && String(opt._id) === winId;
      }
    }

    await category.save();
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[awards/categories/PUT]', err);
    return new Response(JSON.stringify({ error: 'Error al actualizar categoría.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

export const DELETE: APIRoute = async ({ url, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Solo los administradores pueden eliminar categorías.' }), {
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
  await AwardCategory.findByIdAndDelete(id);
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
