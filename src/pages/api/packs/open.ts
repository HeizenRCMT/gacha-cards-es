import type { APIRoute } from 'astro';
import { getCurrentUser, syncPackCharges } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { Pack } from '../../../models/Pack';
import { User } from '../../../models/User';
import { UserCard } from '../../../models/UserCard';
import { rollPackCards } from '../../../lib/gacha';
import { computeRarenessScore } from '../../../lib/constants';

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) return Response.json({ error: 'Debes iniciar sesión para abrir sobres.' }, { status: 401 });
  try {
    const body = await request.json();
    const packId = String(body?.packId || '');
    const amount = Math.max(1, Math.min(10, Math.floor(Number(body?.amount) || 1)));
    if (!packId) return Response.json({ error: 'Sobre no especificado.' }, { status: 400 });
    await connectDB();
    await syncPackCharges(user);
    const pack = await Pack.findOne({ _id: packId, isActive: true });
    if (!pack) return Response.json({ error: 'Sobre no encontrado o inactivo.' }, { status: 404 });
    const pulled = await rollPackCards({ categories: pack.categories, count: (pack.cardsPerPack || 5) * amount, holoChance: pack.holoChance });
    const previousCopies = await UserCard.find({ ownerId: user._id }).select('cardId').lean();
    const ownedIds = new Set(previousCopies.map((copy) => String(copy.cardId)));
    const newIds = new Set<string>();
    const wasNew = pulled.map((pull) => {
      const cardId = String(pull.card._id);
      if (ownedIds.has(cardId) || newIds.has(cardId)) return false;
      newIds.add(cardId);
      return true;
    });
    const updatedUser = await User.findOneAndUpdate(
      { _id: user._id, packCharges: { $gte: amount } },
      { $inc: { packCharges: -amount, packsOpened: amount } },
      { new: true }
    );
    if (!updatedUser) return Response.json({ error: 'No tienes suficientes sobres disponibles.' }, { status: 400 });
    const inserted = await UserCard.insertMany(pulled.map((p) => ({
      ownerId: user._id, cardId: p.card._id, isHolographic: p.isHolographic,
      variant: p.variant, value: p.value, obtainedFrom: pack.name,
    })));
    const cards = pulled.map((p, idx) => ({
      userCardId: String(inserted[idx]._id), cardId: String(p.card._id), name: p.card.name,
      description: p.card.description, imageUrl: p.card.imageUrl, category: p.card.category,
      categories: p.card.categories?.length ? p.card.categories : [p.card.category],
      cardClass: p.card.cardClass, isHolographic: p.isHolographic, variant: p.variant,
      value: p.value, wasNew: wasNew[idx], rarenessScore: computeRarenessScore(p.card.cardClass, p.isHolographic || p.variant === 'abnormal'),
    })).sort((a, b) => b.rarenessScore - a.rarenessScore || b.value - a.value);
    return Response.json({ packName: pack.name, packCharges: updatedUser.packCharges, packsOpened: amount, cards });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al abrir el sobre.';
    return Response.json({ error: msg }, { status: 400 });
  }
};
