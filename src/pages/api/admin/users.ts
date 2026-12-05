import type { APIRoute } from 'astro';
import { getCurrentUser, serializeUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { User } from '../../../models/User';
import { UserCard } from '../../../models/UserCard';
import { Card } from '../../../models/Card';
import { computeCardValue } from '../../../lib/constants';

export const GET: APIRoute = async ({ cookies }) => {
  const current = await getCurrentUser(cookies);
  if (!current || current.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Acceso solo para administradores.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  await connectDB();
  const [users, cardAgg] = await Promise.all([
    User.find().sort({ createdAt: -1 }),
    UserCard.aggregate([
      {
        $group: {
          _id: '$ownerId',
          cardCount: { $sum: 1 },
          totalValue: { $sum: '$value' },
        },
      },
    ]),
  ]);

  const statsMap = new Map<string, { cardCount: number; totalValue: number }>();
  for (const row of cardAgg) {
    statsMap.set(String(row._id), {
      cardCount: row.cardCount,
      totalValue: row.totalValue,
    });
  }

  const list = users.map((u) => {
    const st = statsMap.get(String(u._id)) || { cardCount: 0, totalValue: 0 };
    return {
      ...serializeUser(u, true), // Admins can see emails only to know who they are
      cardCount: st.cardCount,
      totalValue: st.totalValue,
      createdAt: u.createdAt.toISOString(),
    };
  });

  return new Response(JSON.stringify({ users: list }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  const current = await getCurrentUser(cookies);
  if (!current || current.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Acceso solo para administradores.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const targetId = String(body?.userId || '');
    if (!targetId) {
      return new Response(JSON.stringify({ error: 'Usuario requerido.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    await connectDB();
    const target = await User.findById(targetId);
    if (!target) {
      return new Response(JSON.stringify({ error: 'Usuario no encontrado.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (typeof body.addPacks === 'number' && Number.isFinite(body.addPacks)) {
      target.packCharges = Math.max(0, Math.min(10, (target.packCharges ?? 0) + Math.round(body.addPacks)));
    }
    if (typeof body.username === 'string') {
      const username = body.username.trim().slice(0, 40);
      if (!username) return Response.json({ error: 'El nombre no puede estar vacío.' }, { status: 400 });
      target.username = username;
    }
    if (Array.isArray(body.tags)) {
      const allowedTags = ['owner', 'admin', 'mod', 'winner'] as const;
      target.tags = [...new Set(body.tags.map(String).filter((tag: string): tag is typeof allowedTags[number] => allowedTags.includes(tag)))];
    }
    if (Array.isArray(body.userCardIds) && body.userCardIds.length) {
      const userCardIds = [...new Set(body.userCardIds.map(String))].slice(0, 100);
      if (body.action === 'removeCards') {
        await UserCard.deleteMany({ _id: { $in: userCardIds }, ownerId: target._id });
      } else if (body.action === 'transferCards') {
        const destination = await User.findById(String(body.destinationUserId || ''));
        if (!destination) return Response.json({ error: 'No se encontró el usuario de destino.' }, { status: 404 });
        await UserCard.updateMany({ _id: { $in: userCardIds }, ownerId: target._id }, { $set: { ownerId: destination._id } });
      } else if (body.action === 'updateCards') {
        const cards = await UserCard.find({ _id: { $in: userCardIds }, ownerId: target._id }).populate('cardId');
        const variant = ['normal', 'inverted', 'abnormal'].includes(body.variant) ? body.variant : null;
        for (const ownedCard of cards) {
          const catalogCard = ownedCard.cardId as any;
          if (!catalogCard) continue;
          if (variant) ownedCard.variant = variant;
          if (typeof body.isHolographic === 'boolean') ownedCard.isHolographic = body.isHolographic;
          ownedCard.value = computeCardValue(catalogCard.cardClass, ownedCard.isHolographic, catalogCard.baseValue);
          await ownedCard.save();
        }
      }
    }
    if (body.action === 'removeCard' && typeof body.userCardId === 'string') {
      await UserCard.deleteOne({ _id: body.userCardId, ownerId: target._id });
    } else if (body.action === 'transferCard' && typeof body.userCardId === 'string') {
      const destination = await User.findById(String(body.destinationUserId || ''));
      if (!destination) return Response.json({ error: 'No se encontró el usuario de destino.' }, { status: 404 });
      const moved = await UserCard.updateOne({ _id: body.userCardId, ownerId: target._id }, { $set: { ownerId: destination._id } });
      if (!moved.modifiedCount) return Response.json({ error: 'No se encontró esa carta en el inventario.' }, { status: 404 });
    } else if (body.action === 'addCard' && typeof body.cardId === 'string') {
      const card = await Card.findById(body.cardId);
      if (!card) return Response.json({ error: 'Carta del catálogo no encontrada.' }, { status: 404 });
      const isHolographic = body.isHolographic === true;
      const variant = ['normal', 'inverted', 'abnormal'].includes(body.variant) ? body.variant : 'normal';
      await UserCard.create({
        ownerId: target._id,
        cardId: card._id,
        isHolographic,
        variant,
        value: computeCardValue(card.cardClass, isHolographic, card.baseValue),
        obtainedFrom: 'Administración',
      });
    }
    if (body.role === 'admin' || body.role === 'user') {
      target.role = body.role;
    }

    await target.save();
    return new Response(JSON.stringify({ user: serializeUser(target, true) }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[admin/users/PATCH]', err);
    return new Response(JSON.stringify({ error: 'Error al actualizar usuario.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
