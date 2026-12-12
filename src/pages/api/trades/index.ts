import type { APIRoute } from 'astro';
import mongoose from 'mongoose';
import { getCurrentUser, serializeUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { Trade } from '../../../models/Trade';
import { User } from '../../../models/User';
import { UserCard } from '../../../models/UserCard';
import type { IUser } from '../../../models/User';
import type { ICard } from '../../../models/Card';
import { computeCardValue } from '../../../lib/constants';
import { notifyUser } from '../../../lib/notifications';

function formatUserCard(uc: unknown) {
  if (!uc || typeof uc !== 'object') return null;
  const doc = uc as {
    _id: mongoose.Types.ObjectId;
    isHolographic: boolean;
    variant?: 'normal' | 'inverted' | 'abnormal';
    value: number;
    cardId?: ICard | null;
  };
  if (!doc.cardId || typeof doc.cardId !== 'object' || !('name' in doc.cardId)) {
    return {
      userCardId: String(doc._id),
      name: 'Carta no disponible',
      imageUrl: '',
      category: 'Persona',
      categories: ['Persona'],
      cardClass: 'Común',
      isHolographic: doc.variant === 'abnormal' ? false : doc.isHolographic,
      variant: doc.variant || 'normal',
      value: doc.value || 0,
    };
  }
  const abnormal = doc.cardId.cardType === 'abnormal' || doc.variant === 'abnormal';
  const parent = doc.cardId.parentCardId as unknown as ICard | null;
  const baseCard = abnormal && parent && typeof parent === 'object' && 'name' in parent ? parent : doc.cardId;
  return {
    userCardId: String(doc._id),
    cardId: String(doc.cardId._id),
    name: doc.cardId.name,
    imageUrl: doc.cardId.imageUrl,
    category: baseCard.category,
    categories: baseCard.categories?.length ? baseCard.categories : [baseCard.category],
    cardClass: baseCard.cardClass,
    isHolographic: abnormal ? false : doc.isHolographic,
    variant: abnormal ? 'abnormal' : doc.variant || 'normal',
    value: abnormal ? computeCardValue(baseCard.cardClass, true, baseCard.baseValue) : doc.value,
  };
}

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'No autenticado.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  await connectDB();
  const trades = await Trade.find({
    $or: [{ initiatorId: user._id }, { recipientId: user._id }],
  })
    .sort({ updatedAt: -1 })
    .populate('initiatorId')
    .populate('recipientId')
    .populate({ path: 'initiatorCards', populate: { path: 'cardId', populate: { path: 'parentCardId' } } })
    .populate({ path: 'recipientCards', populate: { path: 'cardId', populate: { path: 'parentCardId' } } });

  const myId = String(user._id);
  const formatted = trades.map((t) => {
    const initiator = t.initiatorId as unknown as IUser;
    const recipient = t.recipientId as unknown as IUser;
    const isAwaitingMe = String(t.awaitingUserId) === myId;
    const iAmInitiator = String(initiator._id) === myId;

    return {
      id: String(t._id),
      status: t.status,
      note: t.note,
      counterCount: t.counterCount,
      initiator: serializeUser(initiator, false),
      recipient: serializeUser(recipient, false),
      iAmInitiator,
      awaitingMe: isAwaitingMe,
      canAcceptRejectCounter: t.status === 'pending' && isAwaitingMe,
      canCancel: t.status === 'pending' && !isAwaitingMe,
      initiatorCards: (t.initiatorCards || []).map(formatUserCard).filter(Boolean),
      recipientCards: (t.recipientCards || []).map(formatUserCard).filter(Boolean),
      createdAt: t.createdAt.toISOString(),
      updatedAt: t.updatedAt.toISOString(),
    };
  });

  return new Response(JSON.stringify({ trades: formatted }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'No autenticado.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const recipientId = String(body?.recipientId || '');
    const offeredIds: string[] = Array.isArray(body?.offeredUserCardIds)
      ? [...new Set(body.offeredUserCardIds.map(String))]
      : [];
    const requestedIds: string[] = Array.isArray(body?.requestedUserCardIds)
      ? [...new Set(body.requestedUserCardIds.map(String))]
      : [];
    const note = String(body?.note || '').trim().slice(0, 300);

    if (!recipientId || recipientId === String(user._id)) {
      return new Response(
        JSON.stringify({ error: 'Selecciona otro jugador válido para intercambiar.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (offeredIds.length === 0 || requestedIds.length === 0) {
      return new Response(
        JSON.stringify({ error: 'Debes ofrecer al menos 1 carta y pedir al menos 1 carta.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    await connectDB();
    const recipient = await User.findById(recipientId);
    if (!recipient) {
      return new Response(JSON.stringify({ error: 'Jugador destinatario no encontrado.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const [offeredDocs, requestedDocs] = await Promise.all([
      UserCard.find({ _id: { $in: offeredIds }, ownerId: user._id }),
      UserCard.find({ _id: { $in: requestedIds }, ownerId: recipient._id }),
    ]);

    if (offeredDocs.length !== offeredIds.length) {
      return new Response(
        JSON.stringify({ error: 'Alguna de las cartas ofrecidas ya no te pertenece.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (requestedDocs.length !== requestedIds.length) {
      return new Response(
        JSON.stringify({ error: 'Alguna de las cartas solicitadas ya no pertenece al jugador.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const trade = await Trade.create({
      initiatorId: user._id,
      recipientId: recipient._id,
      awaitingUserId: recipient._id,
      lastActorId: user._id,
      initiatorCards: offeredDocs.map((d) => d._id),
      recipientCards: requestedDocs.map((d) => d._id),
      note,
      status: 'pending',
      counterCount: 0,
      history: [
        {
          actorId: user._id,
          action: 'created',
          initiatorCards: offeredDocs.map((d) => d._id),
          recipientCards: requestedDocs.map((d) => d._id),
          note,
          at: new Date(),
        },
      ],
    });
    await notifyUser(recipient._id, 'trade', `${user.username} te ha enviado una oferta de intercambio.`, '/intercambios', user._id);

    return new Response(JSON.stringify({ tradeId: String(trade._id) }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[trades/POST]', err);
    return new Response(JSON.stringify({ error: 'Error al crear la oferta de intercambio.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
