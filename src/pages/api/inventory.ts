import type { APIRoute } from 'astro';
import { connectDB } from '../../lib/db';
import { getCurrentUser } from '../../lib/auth';
import { UserCard } from '../../models/UserCard';
import { computeCardValue, computeRarenessScore } from '../../lib/constants';
import type { ICard } from '../../models/Card';

export const GET: APIRoute = async ({ cookies, url }) => {
  const requestedUserId = url.searchParams.get('userId');
  const currentUser = await getCurrentUser(cookies);

  const targetUserId = requestedUserId || (currentUser ? String(currentUser._id) : '');
  if (!targetUserId) {
    return new Response(JSON.stringify({ error: 'Usuario no especificado.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  await connectDB();
  const docs = await UserCard.find({ ownerId: targetUserId })
    .populate({ path: 'cardId', populate: { path: 'parentCardId', select: 'name imageUrl description category categories cardClass baseValue' } })
    .sort({ obtainedAt: -1 });

  const items = docs
    .filter((d) => Boolean(d.cardId))
    .map((d) => {
      const card = d.cardId as unknown as ICard;
      const parent = card.cardType === 'abnormal' ? card.parentCardId as unknown as ICard | null : null;
      const stackCard = parent && typeof parent === 'object' && 'name' in parent ? parent : card;
      const variant = card.cardType === 'abnormal' || d.variant === 'abnormal' ? 'abnormal' : d.variant || 'normal';
      const isHolographic = variant === 'abnormal' ? false : d.isHolographic;
      const cardClass = variant === 'abnormal' ? stackCard.cardClass : card.cardClass;
      return {
        userCardId: String(d._id),
        cardId: String(card._id),
        stackCardId: String(stackCard._id),
        stackName: stackCard.name,
        stackDescription: stackCard.description,
        stackImageUrl: stackCard.imageUrl,
        stackCategory: stackCard.category,
        stackCategories: stackCard.categories?.length ? stackCard.categories : [stackCard.category],
        stackCardClass: stackCard.cardClass,
        name: card.name,
        description: card.description,
        imageUrl: card.imageUrl,
        category: variant === 'abnormal' ? stackCard.category : card.category,
        categories: variant === 'abnormal' ? (stackCard.categories?.length ? stackCard.categories : [stackCard.category]) : (card.categories?.length ? card.categories : [card.category]),
        cardClass,
        isHolographic,
        variant,
        value: variant === 'abnormal' ? computeCardValue(stackCard.cardClass, true, stackCard.baseValue) : d.value,
        rarenessScore: computeRarenessScore(cardClass, isHolographic || variant === 'abnormal'),
        obtainedFrom: d.obtainedFrom,
        obtainedAt: d.obtainedAt.toISOString(),
      };
    })
    .sort((a, b) => b.rarenessScore - a.rarenessScore || b.value - a.value);

  const totalValue = items.reduce((sum, i) => sum + i.value, 0);

  return new Response(JSON.stringify({ items, totalValue, count: items.length }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
