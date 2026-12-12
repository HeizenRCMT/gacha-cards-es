import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../lib/auth';
import { connectDB } from '../../lib/db';
import { UserCard } from '../../models/UserCard';
import { Trade } from '../../models/Trade';

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) return Response.json({ pulls: [], trades: [] });
  await connectDB();
  const [cards, trades] = await Promise.all([
    UserCard.find({ ownerId: user._id }).sort({ obtainedAt: -1 }).limit(80).populate('cardId', 'name imageUrl cardClass cardType'),
    Trade.find({ $or: [{ initiatorId: user._id }, { recipientId: user._id }] }).sort({ updatedAt: -1 }).limit(8).populate('initiatorId', 'username').populate('recipientId', 'username'),
  ]);
  const pulls = cards.map((owned) => {
    const card = owned.cardId as any;
    return card ? { name: card.name, imageUrl: card.imageUrl, cardClass: card.cardClass, variant: owned.variant, isHolographic: owned.isHolographic, obtainedAt: owned.obtainedAt } : null;
  }).filter((card) => card && ['Apex', 'Mítica', 'Legendario'].includes(card.cardClass)).slice(0, 6);
  const recentTrades = trades.map((trade) => {
    const initiator = trade.initiatorId as unknown as { _id: unknown; username: string };
    const recipient = trade.recipientId as unknown as { _id: unknown; username: string };
    const iAmInitiator = String(initiator._id) === String(user._id);
    return { id: String(trade._id), status: trade.status, counterCount: trade.counterCount, otherName: iAmInitiator ? recipient.username : initiator.username, direction: iAmInitiator ? 'Enviada' : 'Recibida', cardsGiven: iAmInitiator ? trade.initiatorCards.length : trade.recipientCards.length, cardsReceived: iAmInitiator ? trade.recipientCards.length : trade.initiatorCards.length, updatedAt: trade.updatedAt };
  });
  return Response.json({ pulls, trades: recentTrades });
};
