import type { APIRoute } from 'astro';
import { connectDB } from '../../lib/db';
import { User, type IUser } from '../../models/User';
import { UserCard } from '../../models/UserCard';
import { Clan } from '../../models/Clan';
import { serializeUser } from '../../lib/auth';
import type { ICard } from '../../models/Card';
import { CARD_CATEGORIES } from '../../lib/constants';

export const GET: APIRoute = async () => {
  await connectDB();

  const [users, userCards, clans] = await Promise.all([
    User.find(),
    UserCard.find().populate({ path: 'cardId', populate: { path: 'parentCardId', select: '_id name category categories cardClass baseValue' } }),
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
      categories: Map<string, { totalValue: number; cardCount: number; uniqueCardIds: Set<string>; holoCount: number; apexCount: number }>;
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
        categories: new Map(),
      };
      playerStats.set(ownerId, st);
    }

    st.totalValue += uc.value || 0;
    st.cardCount += 1;
    const abnormal = card.cardType === 'abnormal' || uc.variant === 'abnormal';
    const parent = card.parentCardId as unknown as ICard | null;
    const baseCard = abnormal && parent && typeof parent === 'object' && 'name' in parent ? parent : card;
    const baseId = baseCard._id;
    st.uniqueCardIds.add(String(baseId));
    if (uc.isHolographic || abnormal) st.holoCount += 1;
    if (baseCard.cardClass === 'Apex') st.apexCount += 1;

    const categories = baseCard.categories?.length ? baseCard.categories : [baseCard.category];
    for (const category of categories) {
      if (!CARD_CATEGORIES.includes(category)) continue;
      let categoryStats = st.categories.get(category);
      if (!categoryStats) {
        categoryStats = { totalValue: 0, cardCount: 0, uniqueCardIds: new Set<string>(), holoCount: 0, apexCount: 0 };
        st.categories.set(category, categoryStats);
      }
      categoryStats.totalValue += uc.value || 0;
      categoryStats.cardCount += 1;
      categoryStats.uniqueCardIds.add(String(baseId));
      if (uc.isHolographic || abnormal) categoryStats.holoCount += 1;
      if (baseCard.cardClass === 'Apex') categoryStats.apexCount += 1;
    }

    const owner = userMap.get(ownerId);
    if (owner) {
      topPulls.push({
        userCardId: String(uc._id),
        name: card.name,
        imageUrl: card.imageUrl,
        category: baseCard.category,
        categories,
        cardClass: baseCard.cardClass,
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
      categoryStats: Object.fromEntries([...(st?.categories || new Map())].map(([category, stats]) => [category, {
        totalValue: stats.totalValue,
        cardCount: stats.cardCount,
        uniqueCount: stats.uniqueCardIds.size,
        holoCount: stats.holoCount,
        apexCount: stats.apexCount,
      }])),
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
      const categoryStats = new Map<string, { totalValue: number; cardCount: number }>();
      for (const m of c.members) {
        const st = playerStats.get(String(m.userId));
        if (st) {
          totalValue += st.totalValue;
          totalCards += st.cardCount;
          for (const [category, stats] of st.categories) {
            const clanStats = categoryStats.get(category) || { totalValue: 0, cardCount: 0 };
            clanStats.totalValue += stats.totalValue;
            clanStats.cardCount += stats.cardCount;
            categoryStats.set(category, clanStats);
          }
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
        categoryStats: Object.fromEntries(categoryStats),
      };
    })
    .sort((a, b) => b.totalValue - a.totalValue || b.memberCount - a.memberCount);

  topPulls.sort((a, b) => b.value - a.value);
  const topCardsByCategory = Object.fromEntries(CARD_CATEGORIES.map((category) => [
    category,
    topPulls.filter((card) => card.categories.includes(category)).slice(0, 24),
  ]));

  return new Response(
    JSON.stringify({
      topPlayersByValue,
      topPlayersByCards,
      topClans,
      topCards: topPulls.slice(0, 24),
      topCardsByCategory,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};
