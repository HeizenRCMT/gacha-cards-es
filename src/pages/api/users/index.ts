import type { APIRoute } from 'astro';
import { connectDB } from '../../../lib/db';
import { User } from '../../../models/User';
import { UserCard } from '../../../models/UserCard';
import { serializeUser } from '../../../lib/auth';

export const GET: APIRoute = async () => {
  await connectDB();
  const [users, statsAgg] = await Promise.all([
    User.find().sort({ createdAt: -1 }),
    UserCard.aggregate([
      {
        $group: {
          _id: '$ownerId',
          cardCount: { $sum: 1 },
          totalValue: { $sum: '$value' },
        },
      },
    ]),
  ]);

  const statsMap = new Map<string, { cardCount: number; totalValue: number }>();
  for (const row of statsAgg) {
    statsMap.set(String(row._id), {
      cardCount: row.cardCount,
      totalValue: row.totalValue,
    });
  }

  // Never include email on the public user listing!
  const list = users.map((u) => {
    const st = statsMap.get(String(u._id)) || { cardCount: 0, totalValue: 0 };
    return {
      ...serializeUser(u, false),
      cardCount: st.cardCount,
      totalValue: st.totalValue,
    };
  });

  return new Response(JSON.stringify({ users: list }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};
