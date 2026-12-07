import type { APIRoute } from 'astro';
import { connectDB } from '../../lib/db';
import { User, type IUser } from '../../models/User';
import { UserCard } from '../../models/UserCard';
import { Clan } from '../../models/Clan';
import { serializeUser } from '../../lib/auth';
import type { ICard } from '../../models/Card';

export const GET: APIRoute = async () => {
  await connectDB();

  const [users, userCards, clans] = await Promise.all([
    User.find(),
    UserCard.find().populate({ path: 'cardId', populate: { path: 'parentCardId', select: '_id' } }),
    Clan.find(),
  ]);

  const clanTagMap = new Map<string, { name: string; tag: string; accentColor: string }>();
  for (const c of clans) {
    for (const m of c.members) {
      clanTagMap.set(String(m.userId), {
        name: c.name,
        tag: c.tag,
        accentColor: c.accentColor,
      });
    }
  }

  const playerStats = new Map<
    string,
    {
      totalValue: number;
      cardCount: number;
      uniqueCardIds: Set<string>;
      holoCount: number;
      apexCount: number;
    }
  >();

  const topPulls: Array<{
    userCardId: string;
    name: string;
    imageUrl: string;
    category: string;
    categories: string[];
    cardClass: string;
    isHolographic: boolean;
    value: number;
    ownerId: string;
    ownerName: string;
    ownerNameGradient: string;
    ownerClanTag: string | null;
  }> = [];

  const userMap = new Map<string, IUser>();
  for (const u of users) userMap.set(String(u._id), u);

  for (const uc of userCards) {
    const ownerId = String(uc.ownerId);
    const card = uc.cardId as unknown as ICard | null;
    if (!card || typeof card !== 'object' || !('name' in card)) continue;

    let st = playerStats.get(ownerId);
    if (!st) {
      st = {
        totalValue: 0,
        cardCount: 0,
        uniqueCardIds: new Set<string>(),
        holoCount: 0,
        apexCount: 0,
      };
      playerStats.set(ownerId, st);
    }

    st.totalValue += uc.value || 0;
    st.cardCount += 1;
    const abnormal = card.cardType === 'abnormal' || uc.variant === 'abnormal';
    const baseId = abnormal ? (card.parentCardId as any)?._id || card.parentCardId : card._id;
    st.uniqueCardIds.add(String(baseId));
    if (uc.isHolographic || abnormal) st.holoCount += 1;
    if (card.cardClass === 'Apex') st.apexCount += 1;

    const owner = userMap.get(ownerId);
    if (owner) {
      topPulls.push({
        userCardId: String(uc._id),
        name: card.name,
        imageUrl: card.imageUrl,
        category: card.category,
        categories: card.categories?.length ? card.categories : [card.category],
        cardClass: card.cardClass,
        isHolographic: uc.isHolographic || abnormal,
        value: uc.value,
        ownerId,
        ownerName: owner.username,
        ownerNameGradient: owner.nameGradient,
        ownerClanTag: clanTagMap.get(ownerId)?.tag || null,
      });
    }
  }

  const players = users.map((u) => {
    const id = String(u._id);
    const st = playerStats.get(id);
    const clan = clanTagMap.get(id) || null;
    return {
      ...serializeUser(u, false),
      clanTag: clan?.tag || null,
      clanName: clan?.name || null,
      totalValue: st?.totalValue || 0,
      cardCount: st?.cardCount || 0,
      uniqueCount: st?.uniqueCardIds.size || 0,
      holoCount: st?.holoCount || 0,
      apexCount: st?.apexCount || 0,
    };
  });

  const topPlayersByValue = [...players].sort(
    (a, b) => b.totalValue - a.totalValue || b.cardCount - a.cardCount
  );
  const topPlayersByCards = [...players].sort(
    (a, b) => b.uniqueCount - a.uniqueCount || b.cardCount - a.cardCount || b.totalValue - a.totalValue
  );

  const topClans = clans
    .map((c) => {
      let totalValue = 0;
      let totalCards = 0;
      for (const m of c.members) {
        const st = playerStats.get(String(m.userId));
        if (st) {
          totalValue += st.totalValue;
          totalCards += st.cardCount;
        }
      }
      return {
        id: String(c._id),
        name: c.name,
        tag: c.tag,
        accentColor: c.accentColor,
        memberCount: c.members.length,
        totalValue,
        totalCards,
      };
    })
    .sort((a, b) => b.totalValue - a.totalValue || b.memberCount - a.memberCount);

  topPulls.sort((a, b) => b.value - a.value);

  return new Response(
    JSON.stringify({
      topPlayersByValue,
      topPlayersByCards,
      topClans,
      topCards: topPulls.slice(0, 24),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};
