import type { APIRoute } from 'astro';
import { connectDB } from '../../../lib/db';
import { Pack } from '../../../models/Pack';
import { Card } from '../../../models/Card';

export const GET: APIRoute = async () => {
  await connectDB();
  const [packs, cards] = await Promise.all([
    Pack.find({ isActive: true }).sort({ createdAt: 1 }),
    Card.find().select('cardType category categories cardClass'),
  ]);

  const enriched = packs.map((p) => {
    const availableCards = cards.filter((card) => {
      if (card.cardType === 'abnormal') return false;
      const categories = card.categories?.length ? card.categories : [card.category];
      return categories.some((category) => p.categories.includes(category));
    }).length;
    return {
      id: String(p._id),
      name: p.name,
      slug: p.slug,
      description: p.description,
      categories: p.categories,
      cardsPerPack: p.cardsPerPack,
      cost: p.cost,
      holoChance: p.holoChance,
      accentColor: p.accentColor,
      imageUrl: p.imageUrl,
      availableCards,
    };
  });

  return new Response(JSON.stringify({ packs: enriched }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
