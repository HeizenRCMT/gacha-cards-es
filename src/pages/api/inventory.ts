import type { APIRoute } from 'astro';
import { connectDB } from '../../lib/db';
import { getCurrentUser } from '../../lib/auth';
import { UserCard } from '../../models/UserCard';
import { computeRarenessScore } from '../../lib/constants';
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
    .populate('cardId')
    .sort({ obtainedAt: -1 });

  const items = docs
    .filter((d) => Boolean(d.cardId))
    .map((d) => {
      const card = d.cardId as unknown as ICard;
      return {
        userCardId: String(d._id),
        cardId: String(card._id),
        name: card.name,
        description: card.description,
        imageUrl: card.imageUrl,
        category: card.category,
        categories: card.categories?.length ? card.categories : [card.category],
        cardClass: card.cardClass,
        isHolographic: d.isHolographic,
        variant: d.variant || 'normal',
        value: d.value,
        rarenessScore: computeRarenessScore(card.cardClass, d.isHolographic),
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
