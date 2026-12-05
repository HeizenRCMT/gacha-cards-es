import type { APIRoute } from 'astro';
import { getCurrentUser, serializeUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { Clan } from '../../../models/Clan';
import { User, type IUser } from '../../../models/User';
import { UserCard } from '../../../models/UserCard';

export const GET: APIRoute = async ({ cookies }) => {
  const currentUser = await getCurrentUser(cookies);
  const myId = currentUser ? String(currentUser._id) : null;

  await connectDB();
  const [clans, cardAgg, users] = await Promise.all([
    Clan.find().sort({ createdAt: -1 }),
    UserCard.aggregate([
      {
        $group: {
          _id: '$ownerId',
          cardCount: { $sum: 1 },
          totalValue: { $sum: '$value' },
        },
      },
    ]),
    User.find(),
  ]);

  const userMap = new Map<string, IUser>();
  for (const u of users) userMap.set(String(u._id), u);

  const statsMap = new Map<string, { cardCount: number; totalValue: number }>();
  for (const row of cardAgg) {
    statsMap.set(String(row._id), { cardCount: row.cardCount, totalValue: row.totalValue });
  }

  let myClanId: string | null = null;

  const formatted = clans
    .map((c) => {
      const isLeader = Boolean(myId && String(c.leaderId) === myId);
      const isMember = Boolean(myId && c.members.some((m) => String(m.userId) === myId));
      const hasRequested = Boolean(myId && c.joinRequests.some((r) => String(r) === myId));
      if (isMember) myClanId = String(c._id);

      let totalValue = 0;
      let totalCards = 0;

      const members = c.members
        .map((m) => {
          const u = userMap.get(String(m.userId));
          if (!u) return null;
          const st = statsMap.get(String(u._id)) || { cardCount: 0, totalValue: 0 };
          totalValue += st.totalValue;
          totalCards += st.cardCount;
          return {
            ...serializeUser(u, false),
            clanRole: m.role,
            cardCount: st.cardCount,
            totalValue: st.totalValue,
          };
        })
        .filter(Boolean);

      const pendingRequests = isLeader
        ? c.joinRequests
            .map((reqId) => {
              const u = userMap.get(String(reqId));
              return u ? serializeUser(u, false) : null;
            })
            .filter(Boolean)
        : [];

      return {
        id: String(c._id),
        name: c.name,
        tag: c.tag,
        description: c.description,
        accentColor: c.accentColor,
        joinMode: c.joinMode,
        leaderId: String(c.leaderId),
        memberCount: members.length,
        totalValue,
        totalCards,
        members,
        pendingRequests,
        isLeader,
        isMember,
        hasRequested,
      };
    })
    .sort((a, b) => b.totalValue - a.totalValue);

  return new Response(JSON.stringify({ clans: formatted, myClanId }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Inicia sesión para gestionar clanes.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const action = String(body?.action || '');
    await connectDB();
    const myId = String(user._id);

    if (action === 'create') {
      const name = String(body?.name || '').trim().slice(0, 40);
      const tag = String(body?.tag || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 6);
      const description = String(body?.description || '').trim().slice(0, 240);
      const accentColor = String(body?.accentColor || '#9ca3af');
      const joinMode = body?.joinMode === 'request' ? 'request' : 'open';

      if (name.length < 2 || tag.length < 2) {
        return new Response(
          JSON.stringify({ error: 'El nombre y la etiqueta (2-6 letras) son obligatorios.' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const existingMember = await Clan.findOne({ 'members.userId': user._id });
      if (existingMember) {
        return new Response(
          JSON.stringify({ error: 'Ya perteneces a un clan. Sal primero para crear otro.' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const duplicate = await Clan.findOne({ $or: [{ name }, { tag }] });
      if (duplicate) {
        return new Response(
          JSON.stringify({ error: 'Ya existe un clan con ese nombre o etiqueta.' }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const clan = await Clan.create({
        name,
        tag,
        description,
        accentColor,
        joinMode,
        leaderId: user._id,
        members: [{ userId: user._id, role: 'leader', joinedAt: new Date() }],
      });

      return new Response(JSON.stringify({ clanId: String(clan._id) }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const clanId = String(body?.clanId || '');
    if (!clanId) {
      return new Response(JSON.stringify({ error: 'Clan no especificado.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const clan = await Clan.findById(clanId);
    if (!clan) {
      return new Response(JSON.stringify({ error: 'Clan no encontrado.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const isLeader = String(clan.leaderId) === myId;

    if (action === 'join') {
      const alreadyInClan = await Clan.findOne({ 'members.userId': user._id });
      if (alreadyInClan) {
        return new Response(JSON.stringify({ error: 'Ya perteneces a un clan.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (clan.joinMode === 'open') {
        clan.members.push({ userId: user._id, role: 'member', joinedAt: new Date() });
        clan.joinRequests = clan.joinRequests.filter((id) => String(id) !== myId);
        await clan.save();
        return new Response(JSON.stringify({ status: 'joined' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      } else {
        if (!clan.joinRequests.some((id) => String(id) === myId)) {
          clan.joinRequests.push(user._id);
          await clan.save();
        }
        return new Response(JSON.stringify({ status: 'requested' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    if (action === 'leave') {
      if (isLeader) {
        if (clan.members.length > 1) {
          // Transfer leadership to the next oldest member
          const nextLeader = clan.members.find((m) => String(m.userId) !== myId);
          if (nextLeader) {
            nextLeader.role = 'leader';
            clan.leaderId = nextLeader.userId;
            clan.members = clan.members.filter((m) => String(m.userId) !== myId);
            await clan.save();
            return new Response(JSON.stringify({ status: 'left' }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
        }
        await Clan.findByIdAndDelete(clan._id);
        return new Response(JSON.stringify({ status: 'disbanded' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      clan.members = clan.members.filter((m) => String(m.userId) !== myId);
      await clan.save();
      return new Response(JSON.stringify({ status: 'left' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (!isLeader) {
      return new Response(JSON.stringify({ error: 'Solo el líder del clan puede hacer esto.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const targetUserId = String(body?.targetUserId || '');

    if (action === 'approve') {
      const targetAlready = await Clan.findOne({ 'members.userId': targetUserId });
      clan.joinRequests = clan.joinRequests.filter((id) => String(id) !== targetUserId);
      if (!targetAlready && targetUserId) {
        const target = await User.findById(targetUserId);
        if (target) {
          clan.members.push({ userId: target._id, role: 'member', joinedAt: new Date() });
        }
      }
      await clan.save();
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'reject') {
      clan.joinRequests = clan.joinRequests.filter((id) => String(id) !== targetUserId);
      await clan.save();
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'kick') {
      if (targetUserId === myId) {
        return new Response(JSON.stringify({ error: 'No puedes expulsarte a ti mismo.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      clan.members = clan.members.filter((m) => String(m.userId) !== targetUserId);
      await clan.save();
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'disband') {
      await Clan.findByIdAndDelete(clan._id);
      return new Response(JSON.stringify({ status: 'disbanded' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Acción no válida.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[clans/POST]', err);
    return new Response(JSON.stringify({ error: 'Error al procesar acción de clan.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
