import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../../lib/auth';
import { connectDB } from '../../../../lib/db';
import { Trade } from '../../../../models/Trade';
import { UserCard } from '../../../../models/UserCard';
import { notifyUser } from '../../../../lib/notifications';

export const POST: APIRoute = async ({ params, request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'No autenticado.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const tradeId = params.id;
  if (!tradeId) {
    return new Response(JSON.stringify({ error: 'ID de intercambio requerido.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const action = String(body?.action || '');

    await connectDB();
    const trade = await Trade.findById(tradeId);
    if (!trade) {
      return new Response(JSON.stringify({ error: 'Intercambio no encontrado.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const myId = String(user._id);
    const initiatorIdStr = String(trade.initiatorId);
    const recipientIdStr = String(trade.recipientId);

    if (myId !== initiatorIdStr && myId !== recipientIdStr) {
      return new Response(JSON.stringify({ error: 'No formas parte de este intercambio.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (trade.status !== 'pending') {
      return new Response(
        JSON.stringify({ error: 'Este intercambio ya fue finalizado.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const isAwaitingMe = String(trade.awaitingUserId) === myId;
    const otherUserId = myId === initiatorIdStr ? trade.recipientId : trade.initiatorId;

    if (action === 'cancel') {
      if (isAwaitingMe) {
        return new Response(
          JSON.stringify({
            error: 'Recibiste esta oferta; puedes aceptarla, rechazarla o contraofertar.',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      trade.status = 'cancelled';
      trade.lastActorId = user._id;
      trade.history.push({
        actorId: user._id,
        action: 'cancelled',
        initiatorCards: trade.initiatorCards,
        recipientCards: trade.recipientCards,
        note: 'Oferta cancelada por el remitente.',
        at: new Date(),
      });
      await trade.save();
      await notifyUser(otherUserId, 'trade', `${user.username} canceló una oferta de intercambio.`, '/intercambios', user._id);

      return new Response(JSON.stringify({ status: trade.status }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (!isAwaitingMe) {
      return new Response(
        JSON.stringify({
          error: 'Enviaste la última oferta; solo puedes cancelarla hasta que respondan.',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'reject') {
      trade.status = 'rejected';
      trade.lastActorId = user._id;
      trade.history.push({
        actorId: user._id,
        action: 'rejected',
        initiatorCards: trade.initiatorCards,
        recipientCards: trade.recipientCards,
        note: String(body?.note || 'Oferta rechazada.').slice(0, 300),
        at: new Date(),
      });
      await trade.save();
      await notifyUser(trade.initiatorId, 'trade', `${user.username} rechazó tu oferta de intercambio.`, '/intercambios', user._id);

      return new Response(JSON.stringify({ status: trade.status }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'counter') {
      const newInitiatorCardIds: string[] = Array.isArray(body?.initiatorCardIds)
        ? [...new Set(body.initiatorCardIds.map(String))]
        : [];
      const newRecipientCardIds: string[] = Array.isArray(body?.recipientCardIds)
        ? [...new Set(body.recipientCardIds.map(String))]
        : [];
      const note = String(body?.note || '').trim().slice(0, 300);

      if (newInitiatorCardIds.length === 0 || newRecipientCardIds.length === 0) {
        return new Response(
          JSON.stringify({ error: 'La contraoferta debe incluir cartas en ambos lados.' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const [initDocs, recDocs] = await Promise.all([
        UserCard.find({ _id: { $in: newInitiatorCardIds }, ownerId: trade.initiatorId }),
        UserCard.find({ _id: { $in: newRecipientCardIds }, ownerId: trade.recipientId }),
      ]);

      if (
        initDocs.length !== newInitiatorCardIds.length ||
        recDocs.length !== newRecipientCardIds.length
      ) {
        return new Response(
          JSON.stringify({ error: 'Alguna de las cartas seleccionadas ya no es válida.' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      trade.initiatorCards = initDocs.map((d) => d._id);
      trade.recipientCards = recDocs.map((d) => d._id);
      trade.note = note;
      trade.awaitingUserId = otherUserId;
      trade.lastActorId = user._id;
      trade.counterCount += 1;
      trade.history.push({
        actorId: user._id,
        action: 'countered',
        initiatorCards: trade.initiatorCards,
        recipientCards: trade.recipientCards,
        note,
        at: new Date(),
      });
      await trade.save();
      await notifyUser(otherUserId, 'trade', `${user.username} te envió una contraoferta.`, '/intercambios', user._id);

      return new Response(JSON.stringify({ status: trade.status, counterCount: trade.counterCount }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'accept') {
      const [initDocs, recDocs] = await Promise.all([
        UserCard.find({ _id: { $in: trade.initiatorCards }, ownerId: trade.initiatorId }),
        UserCard.find({ _id: { $in: trade.recipientCards }, ownerId: trade.recipientId }),
      ]);

      if (
        initDocs.length !== trade.initiatorCards.length ||
        recDocs.length !== trade.recipientCards.length
      ) {
        trade.status = 'cancelled';
        await trade.save();
        return new Response(
          JSON.stringify({
            error:
              'Una o más cartas de este intercambio ya no pertenecen al propietario original. Oferta cancelada.',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }

      await Promise.all([
        UserCard.updateMany(
          { _id: { $in: trade.initiatorCards } },
          { $set: { ownerId: trade.recipientId, obtainedFrom: 'Intercambio' } }
        ),
        UserCard.updateMany(
          { _id: { $in: trade.recipientCards } },
          { $set: { ownerId: trade.initiatorId, obtainedFrom: 'Intercambio' } }
        ),
      ]);

      trade.status = 'accepted';
      trade.lastActorId = user._id;
      trade.history.push({
        actorId: user._id,
        action: 'accepted',
        initiatorCards: trade.initiatorCards,
        recipientCards: trade.recipientCards,
        note: 'Intercambio completado.',
        at: new Date(),
      });
      await trade.save();
      await notifyUser(otherUserId, 'trade', `${user.username} aceptó el intercambio.`, '/intercambios', user._id);

      // Auto-cancel conflicting pending trades involving any transferred card
      const allTransferredIds = [...trade.initiatorCards, ...trade.recipientCards];
      await Trade.updateMany(
        {
          _id: { $ne: trade._id },
          status: 'pending',
          $or: [
            { initiatorCards: { $in: allTransferredIds } },
            { recipientCards: { $in: allTransferredIds } },
          ],
        },
        { $set: { status: 'cancelled' } }
      );

      return new Response(JSON.stringify({ status: trade.status }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Acción no válida.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[trades/respond]', err);
    return new Response(JSON.stringify({ error: 'Error al procesar el intercambio.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
