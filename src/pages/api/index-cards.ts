import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../lib/auth';
import { connectDB } from '../../lib/db';
import { Card } from '../../models/Card';
import { UserCard } from '../../models/UserCard';
import { User, type IUser } from '../../models/User';
import { Clan } from '../../models/Clan';
import { computeCardValue, computeRarenessScore } from '../../lib/constants';

export const GET: APIRoute = async ({ cookies }) => {
  const currentUser = await getCurrentUser(cookies);
  const myId = currentUser ? String(currentUser._id) : null;

  await connectDB();
  const [cards, userCards, users, clans] = await Promise.all([
    Card.find().sort({ createdAt: -1 }),
    UserCard.find().select('cardId ownerId isHolographic variant'),
    User.find(),
    Clan.find().select('tag members.userId'),
  ]);

  const userMap = new Map<string, IUser>();
  for (const u of users) userMap.set(String(u._id), u);
  const catalogById = new Map(cards.map((card) => [String(card._id), card]));

  const clanTagMap = new Map<string, string>();
  for (const c of clans) {
    for (const m of c.members) {
      clanTagMap.set(String(m.userId), c.tag);
    }
  }

  // Group ownership and card variants per card and owner.
  const ownershipByCard = new Map<
    string,
    Map<string, { totalCopies: number; holoCopies: number; invertedCopies: number; abnormalCopies: number }>
  >();

  for (const uc of userCards) {
    const ownedCard = catalogById.get(String(uc.cardId));
    if (!ownedCard) continue;
    const isAbnormal = ownedCard.cardType === 'abnormal' || uc.variant === 'abnormal';
    const cid = isAbnormal && ownedCard.parentCardId ? String(ownedCard.parentCardId) : String(ownedCard._id);
    const oid = String(uc.ownerId);
    let cardOwners = ownershipByCard.get(cid);
    if (!cardOwners) {
      cardOwners = new Map();
      ownershipByCard.set(cid, cardOwners);
    }
    const prev = cardOwners.get(oid) || { totalCopies: 0, holoCopies: 0, invertedCopies: 0, abnormalCopies: 0 };
    prev.totalCopies += 1;
    if (uc.isHolographic || isAbnormal) prev.holoCopies += 1;
    if (!isAbnormal && uc.variant === 'inverted') prev.invertedCopies += 1;
    if (isAbnormal) prev.abnormalCopies += 1;
    cardOwners.set(oid, prev);
  }

  const indexCards = cards
    .filter((card) => card.cardType !== 'abnormal')
    .map((c) => {
      const cid = String(c._id);
      const ownersMap = ownershipByCard.get(cid);
      let totalOwned = 0;
      let holoCount = 0;
      let myCount = 0;
      let myHoloCount = 0;
      let myInvertedCount = 0;
      let myAbnormalCount = 0;

      const owners: Array<{
        userId: string;
        username: string;
        avatarUrl: string;
        nameGradient: string;
        clanTag: string | null;
        totalCopies: number;
        holoCopies: number;
        invertedCopies: number;
        abnormalCopies: number;
      }> = [];

      if (ownersMap) {
        for (const [oid, counts] of ownersMap.entries()) {
          totalOwned += counts.totalCopies;
          holoCount += counts.holoCopies;
          if (myId && oid === myId) {
            myCount = counts.totalCopies;
            myHoloCount = counts.holoCopies;
            myInvertedCount = counts.invertedCopies;
            myAbnormalCount = counts.abnormalCopies;
          }
          const u = userMap.get(oid);
          if (u) {
            owners.push({
              userId: oid,
              username: u.username,
              avatarUrl: u.avatarUrl || '',
              nameGradient: u.nameGradient || 'linear-gradient(90deg, #f3f4f6, #9ca3af)',
              clanTag: clanTagMap.get(oid) || null,
              totalCopies: counts.totalCopies,
              holoCopies: counts.holoCopies,
              invertedCopies: counts.invertedCopies,
              abnormalCopies: counts.abnormalCopies,
            });
          }
        }
      }

      owners.sort((a, b) => b.totalCopies - a.totalCopies || b.holoCopies - a.holoCopies);

      return {
        id: cid,
        cardType: c.cardType || 'normal',
        parentCardId: c.parentCardId ? String(c.parentCardId) : null,
        name: c.name,
        description: c.description,
        imageUrl: c.imageUrl,
        category: c.category,
        categories: c.categories?.length ? c.categories : [c.category],
        cardClass: c.cardClass,
        baseValue: computeCardValue(c.cardClass, false, c.baseValue),
        holoValue: computeCardValue(c.cardClass, true, c.baseValue),
        rarenessScore: computeRarenessScore(c.cardClass, false),
        canBeHolographic: c.canBeHolographic,
        canBeInverted: c.canBeInverted,
        canBeAbnormal: c.canBeAbnormal,
        totalOwned,
        holoCount,
        myCount,
        myHoloCount,
        myInvertedCount,
        myAbnormalCount,
        owners,
      };
    })
    .sort((a, b) => b.rarenessScore - a.rarenessScore || a.name.localeCompare(b.name));

  return new Response(JSON.stringify({ cards: indexCards }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
