import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { Card } from '../../../models/Card';
import { UserCard } from '../../../models/UserCard';
import {
  CARD_CATEGORIES,
  CARD_CLASSES,
  computeCardValue,
  type CardCategory,
  type CardClass,
} from '../../../lib/constants';
import { isValidImageUrl, saveUploadedImage } from '../../../lib/uploads';

export const GET: APIRoute = async () => {
  await connectDB();
  const cards = await Card.find().populate('parentCardId', 'name').sort({ createdAt: -1 });
  return new Response(
    JSON.stringify({
      cards: cards.map((c) => ({
        id: String(c._id),
        cardType: c.cardType || 'normal',
        parentCardId: c.parentCardId ? String((c.parentCardId as any)._id || c.parentCardId) : null,
        parentCardName: c.parentCardId && typeof c.parentCardId === 'object' && 'name' in c.parentCardId ? (c.parentCardId as any).name : null,
        name: c.name,
        description: c.description,
        imageUrl: c.imageUrl,
        category: c.category,
        categories: c.categories?.length ? c.categories : [c.category],
        cardClass: c.cardClass,
        customBaseValue: c.baseValue ?? null,
        baseValue: computeCardValue(c.cardClass, false, c.baseValue),
        holoValue: computeCardValue(c.cardClass, true, c.baseValue),
        canBeHolographic: c.canBeHolographic,
        canBeInverted: c.canBeInverted,
        canBeAbnormal: c.canBeAbnormal,
        createdAt: c.createdAt.toISOString(),
      })),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Solo los administradores pueden crear cartas.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const contentType = request.headers.get('content-type') || '';
    let name = '';
    let description = '';
    let category = '' as CardCategory;
    let categories: CardCategory[] = [];
    let cardClass = '' as CardClass;
    let imageUrl = '';
    let cardId = '';
    let cardType: 'normal' | 'abnormal' = 'normal';
    let parentCardId = '';
    let baseValue: number | null = null;
    let canBeHolographic = true;
    let canBeInverted = true;
    let canBeAbnormal = true;

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      cardId = form.get('id')?.toString().trim() || '';
      cardType = form.get('cardType')?.toString() === 'abnormal' ? 'abnormal' : 'normal';
      parentCardId = form.get('parentCardId')?.toString().trim() || '';
      name = form.get('name')?.toString().trim() || '';
      description = form.get('description')?.toString().trim() || '';
      categories = form.getAll('categories').map((value) => value.toString()) as CardCategory[];
      if (!categories.length && form.get('category')) categories = [form.get('category')!.toString() as CardCategory];
      category = categories[0] || ('' as CardCategory);
      cardClass = (form.get('cardClass')?.toString() || '') as CardClass;
      const rawBaseVal = form.get('baseValue')?.toString().trim();
      if (rawBaseVal && !Number.isNaN(Number(rawBaseVal)) && Number(rawBaseVal) > 0) {
        baseValue = Math.round(Number(rawBaseVal));
      }
      canBeHolographic = form.get('canBeHolographic')?.toString() !== 'false';
      canBeInverted = form.get('canBeInverted')?.toString() !== 'false';
      canBeAbnormal = form.get('canBeAbnormal')?.toString() !== 'false';

      const imageFile = form.get('imageFile');
      const imageUrlField = form.get('imageUrl')?.toString().trim() || '';
      if (imageFile instanceof File && imageFile.size > 0) {
        imageUrl = await saveUploadedImage(imageFile);
      } else if (imageUrlField && isValidImageUrl(imageUrlField)) {
        imageUrl = imageUrlField;
      }
    } else {
      const body = await request.json();
      cardId = String(body?.id || '').trim();
      cardType = body?.cardType === 'abnormal' ? 'abnormal' : 'normal';
      parentCardId = String(body?.parentCardId || '').trim();
      name = String(body?.name || '').trim();
      description = String(body?.description || '').trim();
      categories = Array.isArray(body?.categories) ? body.categories.map(String) as CardCategory[] : [];
      if (!categories.length && body?.category) categories = [String(body.category) as CardCategory];
      category = categories[0] || ('' as CardCategory);
      cardClass = String(body?.cardClass || '') as CardClass;
      if (typeof body?.baseValue === 'number' && body.baseValue > 0) {
        baseValue = Math.round(body.baseValue);
      }
      if (typeof body?.canBeHolographic === 'boolean') {
        canBeHolographic = body.canBeHolographic;
      }
      if (typeof body?.canBeInverted === 'boolean') canBeInverted = body.canBeInverted;
      if (typeof body?.canBeAbnormal === 'boolean') canBeAbnormal = body.canBeAbnormal;
      const rawUrl = String(body?.imageUrl || '').trim();
      if (rawUrl && isValidImageUrl(rawUrl)) {
        imageUrl = rawUrl;
      }
    }

    if (!name) {
      return new Response(JSON.stringify({ error: 'El nombre de la carta es obligatorio.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    categories = [...new Set(categories)];
    if (!categories.length || categories.some((value) => !CARD_CATEGORIES.includes(value))) {
      return new Response(JSON.stringify({ error: 'Selecciona al menos una categoría válida.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (!CARD_CLASSES.includes(cardClass)) {
      return new Response(JSON.stringify({ error: 'Clase no válida.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (!imageUrl) {
      return new Response(
        JSON.stringify({ error: 'Sube una imagen o proporciona una URL de imagen válida.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    await connectDB();
    if (cardType === 'abnormal') {
      const parent = parentCardId ? await Card.findById(parentCardId) : null;
      const parentCategories = parent?.categories?.length ? parent.categories : parent ? [parent.category] : [];
      if (!parent || parent.cardType === 'abnormal' || parentCardId === cardId || !parentCategories.includes('Persona')) {
        return new Response(JSON.stringify({ error: 'Selecciona una carta normal de la categoría Persona para asociar esta versión anormal.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      category = parent.category;
      categories = parentCategories;
      cardClass = parent.cardClass;
      baseValue = parent.baseValue ?? null;
      canBeHolographic = false;
      canBeInverted = false;
      canBeAbnormal = false;
    } else {
      parentCardId = '';
      if (cardId && !categories.includes('Persona') && await Card.exists({ cardType: 'abnormal', parentCardId: cardId })) {
        return new Response(JSON.stringify({ error: 'Esta carta tiene una versión Anormal. Mantén Persona entre sus categorías o elimina primero la versión Anormal.' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      canBeAbnormal = canBeAbnormal && categories.includes('Persona');
    }
    const values = {
      cardType,
      parentCardId: parentCardId || null,
      name: name.slice(0, 80),
      description: description.slice(0, 300),
      imageUrl,
      category,
      categories,
      cardClass,
      baseValue,
      canBeHolographic,
      canBeInverted,
      canBeAbnormal,
    };
    let card;
    if (cardId) {
      card = await Card.findByIdAndUpdate(cardId, { $set: values }, { new: true, runValidators: true });
      if (!card) return new Response(JSON.stringify({ error: 'Carta no encontrada.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    } else {
      card = await Card.create({ ...values, createdBy: user._id });
    }

    return new Response(
      JSON.stringify({
        card: {
          id: String(card._id),
          cardType: card.cardType || 'normal',
          parentCardId: card.parentCardId ? String(card.parentCardId) : null,
          name: card.name,
          description: card.description,
          imageUrl: card.imageUrl,
          category: card.category,
          categories: card.categories?.length ? card.categories : [card.category],
          cardClass: card.cardClass,
          baseValue: computeCardValue(card.cardClass, false, card.baseValue),
          holoValue: computeCardValue(card.cardClass, true, card.baseValue),
          canBeHolographic: card.canBeHolographic,
          canBeInverted: card.canBeInverted,
          canBeAbnormal: card.canBeAbnormal,
        },
      }),
      { status: cardId ? 200 : 201, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al crear carta.';
    return new Response(JSON.stringify({ error: msg }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};

export const DELETE: APIRoute = async ({ url, request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Acceso solo para administradores.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let cardIds = url.searchParams.getAll('id');
  if (request.headers.get('content-type')?.includes('application/json')) {
    const body = await request.json().catch(() => ({}));
    if (Array.isArray(body.ids)) cardIds = body.ids.map(String);
  }
  cardIds = [...new Set(cardIds.filter(Boolean))].slice(0, 100);
  if (!cardIds.length) {
    return new Response(JSON.stringify({ error: 'ID de carta requerido.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  await connectDB();
  await Promise.all([Card.deleteMany({ _id: { $in: cardIds } }), UserCard.deleteMany({ cardId: { $in: cardIds } })]);

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
