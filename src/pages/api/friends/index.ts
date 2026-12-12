import type { APIRoute } from 'astro';
import { getCurrentUser, serializeUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { Friendship } from '../../../models/Friendship';
import { User } from '../../../models/User';
import { UserCard } from '../../../models/UserCard';
import { Clan } from '../../../models/Clan';
import { notifyUser } from '../../../lib/notifications';

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'No autenticado.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  await connectDB();
  const myId = String(user._id);

  const [friendships, allUsers, cardAgg, clans] = await Promise.all([
    Friendship.find({
      $or: [{ requesterId: user._id }, { recipientId: user._id }],
    }).sort({ updatedAt: -1 }),
    User.find({ _id: { $ne: user._id } }).sort({ username: 1 }),
    UserCard.aggregate([
      {
        $group: {
          _id: '$ownerId',
          cardCount: { $sum: 1 },
          totalValue: { $sum: '$value' },
        },
      },
    ]),
    Clan.find().select('tag members.userId'),
  ]);

  const statsMap = new Map<string, { cardCount: number; totalValue: number }>();
  for (const row of cardAgg) {
    statsMap.set(String(row._id), { cardCount: row.cardCount, totalValue: row.totalValue });
  }

  const clanTagMap = new Map<string, string>();
  for (const c of clans) {
    for (const m of c.members) {
      clanTagMap.set(String(m.userId), c.tag);
    }
  }

  const userMap = new Map<string, ReturnType<typeof serializeUser> & { cardCount: number; totalValue: number; clanTag: string | null }>();
  for (const u of allUsers) {
    const id = String(u._id);
    const st = statsMap.get(id) || { cardCount: 0, totalValue: 0 };
    userMap.set(id, {
      ...serializeUser(u, false),
      cardCount: st.cardCount,
      totalValue: st.totalValue,
      clanTag: clanTagMap.get(id) || null,
    });
  }

  const friends: Array<{ friendshipId: string; user: unknown }> = [];
  const incoming: Array<{ friendshipId: string; user: unknown }> = [];
  const outgoing: Array<{ friendshipId: string; user: unknown }> = [];
  const connectedUserIds = new Set<string>();

  for (const f of friendships) {
    const reqId = String(f.requesterId);
    const recId = String(f.recipientId);
    const otherId = reqId === myId ? recId : reqId;
    const otherUser = userMap.get(otherId);
    if (!otherUser) continue;

    if (f.status === 'accepted') {
      connectedUserIds.add(otherId);
      friends.push({ friendshipId: String(f._id), user: otherUser });
    } else if (f.status === 'pending') {
      connectedUserIds.add(otherId);
      if (recId === myId) {
        incoming.push({ friendshipId: String(f._id), user: otherUser });
      } else {
        outgoing.push({ friendshipId: String(f._id), user: otherUser });
      }
    }
  }

  const suggestions = [...userMap.values()].filter((u) => !connectedUserIds.has(u.id));

  return new Response(
    JSON.stringify({ friends, incoming, outgoing, suggestions }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'No autenticado.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const action = String(body?.action || '');
    const targetUserId = String(body?.targetUserId || '');
    const friendshipId = String(body?.friendshipId || '');

    await connectDB();
    const myId = String(user._id);

    if (action === 'request') {
      if (!targetUserId || targetUserId === myId) {
        return new Response(JSON.stringify({ error: 'Usuario destino inválido.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const target = await User.findById(targetUserId);
      if (!target) {
        return new Response(JSON.stringify({ error: 'Usuario no encontrado.' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const existing = await Friendship.findOne({
        $or: [
          { requesterId: user._id, recipientId: target._id },
          { requesterId: target._id, recipientId: user._id },
        ],
      });

      if (existing) {
        if (existing.status === 'accepted') {
          return new Response(JSON.stringify({ error: 'Ya son amigos.' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        // If the other user already sent a request, auto-accept
        if (existing.status === 'pending' && String(existing.recipientId) === myId) {
          existing.status = 'accepted';
          await existing.save();
          await notifyUser(existing.requesterId, 'friend', `${user.username} aceptó tu solicitud de amistad.`, '/amigos', user._id);
          return new Response(JSON.stringify({ status: 'accepted' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (existing.status === 'pending') {
          return new Response(JSON.stringify({ error: 'Ya hay una solicitud pendiente.' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        existing.requesterId = user._id;
        existing.recipientId = target._id;
        existing.status = 'pending';
        await existing.save();
        await notifyUser(target._id, 'friend', `${user.username} te envió una solicitud de amistad.`, '/amigos', user._id);
        return new Response(JSON.stringify({ status: 'pending' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      await Friendship.create({
        requesterId: user._id,
        recipientId: target._id,
        status: 'pending',
      });
      await notifyUser(target._id, 'friend', `${user.username} te envió una solicitud de amistad.`, '/amigos', user._id);
      return new Response(JSON.stringify({ status: 'pending' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (!friendshipId) {
      return new Response(JSON.stringify({ error: 'ID de amistad requerido.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const doc = await Friendship.findById(friendshipId);
    if (!doc) {
      return new Response(JSON.stringify({ error: 'Solicitud no encontrada.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const isRequester = String(doc.requesterId) === myId;
    const isRecipient = String(doc.recipientId) === myId;
    if (!isRequester && !isRecipient) {
      return new Response(JSON.stringify({ error: 'Sin permisos.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'accept') {
      if (!isRecipient) {
        return new Response(JSON.stringify({ error: 'Solo quien recibe puede aceptar.' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      doc.status = 'accepted';
      await doc.save();
      await notifyUser(doc.requesterId, 'friend', `${user.username} aceptó tu solicitud de amistad.`, '/amigos', user._id);
      return new Response(JSON.stringify({ status: 'accepted' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (action === 'reject' || action === 'cancel' || action === 'remove') {
      await Friendship.findByIdAndDelete(doc._id);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Acción inválida.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[friends/POST]', err);
    return new Response(JSON.stringify({ error: 'Error al procesar amistad.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
