import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../lib/auth';
import { connectDB } from '../../lib/db';
import { CARD_CLASSES } from '../../lib/constants';
import { User } from '../../models/User';
import { UserCard } from '../../models/UserCard';
import { Card } from '../../models/Card';
import { Friendship } from '../../models/Friendship';
import { Clan } from '../../models/Clan';

const definitions = [
  ...CARD_CLASSES.map((key) => ({ key: `class:${key}`, name: `Coleccionista ${key}`, description: `Consigue una carta de rareza ${key}.` })),
  { key: 'all:classes', name: 'Escalera de rarezas', description: 'Consigue al menos una carta de cada rareza.' },
  { key: 'all:holo', name: 'Luz propia', description: 'Consigue la versión Holo de todas las cartas del catálogo.' },
  { key: 'all:inverted', name: 'Al otro lado', description: 'Consigue la versión Invertida de todas las cartas del catálogo.' },
  { key: 'all:abnormal', name: 'Anomalía completa', description: 'Consigue la versión Anormal de todas las cartas del catálogo.' },
  { key: 'friends:5', name: 'Buen círculo', description: 'Ten al menos 5 amigos.' },
  { key: 'leaderboard:first', name: 'Número uno', description: 'Llega al primer puesto de la clasificación.' },
  { key: 'clan:member', name: 'En equipo', description: 'Únete a un clan.' },
];

export const GET: APIRoute = async ({ cookies }) => {
  const sessionUser = await getCurrentUser(cookies);
  if (!sessionUser) return Response.json({ error: 'Inicia sesión para ver tus logros.' }, { status: 401 });
  await connectDB();
  const user = await User.findById(sessionUser._id);
  const [cards, catalog, friendships, clans, allCards, allUsers] = await Promise.all([
    UserCard.find({ ownerId: sessionUser._id }).populate({ path: 'cardId', populate: { path: 'parentCardId', select: '_id' } }),
    Card.find({ cardType: { $ne: 'abnormal' } }).select('_id'),
    Friendship.countDocuments({ status: 'accepted', $or: [{ requesterId: sessionUser._id }, { recipientId: sessionUser._id }] }),
    Clan.countDocuments({ 'members.userId': sessionUser._id }), UserCard.find().select('ownerId value'), User.find().select('_id'),
  ]);
  const classes = new Set(cards.map((c) => (c.cardId as any)?.cardClass).filter(Boolean));
  const idsFor = (variant: string) => new Set(cards.filter((c) => {
    const card = c.cardId as any;
    const abnormal = card?.cardType === 'abnormal' || c.variant === 'abnormal';
    return variant === 'holo' ? c.isHolographic || abnormal : variant === 'abnormal' ? abnormal : !abnormal && c.variant === variant;
  }).map((c) => {
    const card = c.cardId as any;
    const abnormal = card?.cardType === 'abnormal' || c.variant === 'abnormal';
    const id = abnormal ? card?.parentCardId?._id || card?.parentCardId : card?._id;
    return id ? String(id) : '';
  }).filter(Boolean));
  const ownsEvery = (set: Set<string>) => catalog.length > 0 && catalog.every((c) => set.has(String(c._id)));
  const scores = new Map<string, number>();
  const counts = new Map<string, number>();
  allCards.forEach((c) => {
    const id = String(c.ownerId);
    scores.set(id, (scores.get(id) || 0) + c.value);
    counts.set(id, (counts.get(id) || 0) + 1);
  });
  const leader = [...allUsers].sort((a, b) => (scores.get(String(b._id)) || 0) - (scores.get(String(a._id)) || 0)
    || (counts.get(String(b._id)) || 0) - (counts.get(String(a._id)) || 0))[0]?._id.toString() === String(sessionUser._id);
  const earned = new Set<string>();
  CARD_CLASSES.forEach((cls) => { if (classes.has(cls)) earned.add(`class:${cls}`); });
  if (CARD_CLASSES.every((cls) => classes.has(cls))) earned.add('all:classes');
  if (ownsEvery(idsFor('holo'))) earned.add('all:holo');
  if (ownsEvery(idsFor('inverted'))) earned.add('all:inverted');
  if (ownsEvery(idsFor('abnormal'))) earned.add('all:abnormal');
  if (friendships >= 5) earned.add('friends:5');
  if (leader) earned.add('leaderboard:first');
  if (clans) earned.add('clan:member');
  const unlocked = new Set((user?.unlockedAchievements || []).map((a) => a.key));
  for (const key of earned) if (!unlocked.has(key)) user?.unlockedAchievements.push({ key, unlockedAt: new Date() });
  if (user?.isModified('unlockedAchievements')) await user.save();
  const achieved = new Set([...(user?.unlockedAchievements || []).map((a) => a.key), ...earned]);
  return Response.json({ achievements: definitions.map((a) => ({ ...a, unlocked: achieved.has(a.key) })) });
};
