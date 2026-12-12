import type { APIRoute } from 'astro';
import { getCurrentUser, serializeUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { Clan } from '../../../models/Clan';
import { User, type IUser } from '../../../models/User';
import { UserCard } from '../../../models/UserCard';
import { notifyUser } from '../../../lib/notifications';
import { isValidImageUrl } from '../../../lib/uploads';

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
      const isOfficer = Boolean(myId && c.members.some((member) => String(member.userId) === myId && member.role === 'officer'));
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

      const pendingRequests = isLeader || isOfficer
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
        imageUrl: c.imageUrl || '',
        bannerUrl: c.bannerUrl || '',
        joinMode: c.joinMode,
        leaderId: String(c.leaderId),
        memberCount: members.length,
        totalValue,
        totalCards,
        members,
        pendingRequests,
        isLeader,
        isOfficer,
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
      const imageUrl = isValidImageUrl(String(body?.imageUrl || '')) ? String(body.imageUrl).trim() : '';
      const bannerUrl = isValidImageUrl(String(body?.bannerUrl || '')) ? String(body.bannerUrl).trim() : '';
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
        imageUrl,
        bannerUrl,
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
    const currentRole = clan.members.find((member) => String(member.userId) === myId)?.role;
    const isOfficer = currentRole === 'officer';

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
        await notifyUser(clan.leaderId, 'clan', `${user.username} se unió al clan [${clan.tag}].`, '/clanes', user._id);
        return new Response(JSON.stringify({ status: 'joined' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      } else {
        if (!clan.joinRequests.some((id) => String(id) === myId)) {
          clan.joinRequests.push(user._id);
          await clan.save();
          await notifyUser(clan.leaderId, 'clan', `${user.username} solicitó unirse al clan [${clan.tag}].`, '/clanes', user._id);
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

    if (!isLeader && !(isOfficer && ['approve', 'reject', 'kick'].includes(action))) {
      return new Response(JSON.stringify({ error: 'Solo el líder del clan puede hacer esto.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const targetUserId = String(body?.targetUserId || '');

    if (action === 'edit') {
      if (!isLeader) return Response.json({ error: 'Solo el líder puede editar el clan.' }, { status: 403 });
      const name = String(body?.name || clan.name).trim().slice(0, 40);
      if (name.length < 2) return Response.json({ error: 'El nombre debe tener al menos 2 caracteres.' }, { status: 400 });
      if (await Clan.exists({ name, _id: { $ne: clan._id } })) return Response.json({ error: 'Ya existe un clan con ese nombre.' }, { status: 409 });
      clan.name = name;
      clan.description = String(body?.description ?? clan.description).trim().slice(0, 240);
      if (/^#[0-9a-f]{6}$/i.test(String(body?.accentColor || ''))) clan.accentColor = String(body.accentColor);
      if (body?.imageUrl === '') clan.imageUrl = '';
      else if (typeof body?.imageUrl === 'string' && isValidImageUrl(body.imageUrl)) clan.imageUrl = body.imageUrl.trim();
      if (body?.bannerUrl === '') clan.bannerUrl = '';
      else if (typeof body?.bannerUrl === 'string' && isValidImageUrl(body.bannerUrl)) clan.bannerUrl = body.bannerUrl.trim();
      await clan.save();
      return Response.json({ ok: true });
    }

    if (action === 'set-role') {
      if (!isLeader) return Response.json({ error: 'Solo el líder puede nombrar sublíderes.' }, { status: 403 });
      const target = clan.members.find((member) => String(member.userId) === targetUserId);
      if (!target || target.role === 'leader' || targetUserId === myId || !['member', 'officer'].includes(body?.role)) {
        return Response.json({ error: 'No se puede cambiar el rol de ese miembro.' }, { status: 400 });
      }
      target.role = body.role;
      await clan.save();
      const targetUser = await User.findById(targetUserId);
      if (targetUser && body.role === 'officer') await notifyUser(targetUser._id, 'clan', `Ahora eres sublíder del clan [${clan.tag}].`, '/clanes', user._id);
      return Response.json({ ok: true });
    }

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
      const approvedUser = await User.findById(targetUserId);
      if (approvedUser) await notifyUser(approvedUser._id, 'clan', `Tu solicitud para unirte a [${clan.tag}] fue aceptada.`, '/clanes', user._id);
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
      const targetMember = clan.members.find((member) => String(member.userId) === targetUserId);
      if (!targetMember || (!isLeader && targetMember.role !== 'member') || targetMember.role === 'leader') {
        return Response.json({ error: 'No tienes permiso para expulsar a ese miembro.' }, { status: 403 });
      }
      clan.members = clan.members.filter((m) => String(m.userId) !== targetUserId);
      await clan.save();
      await notifyUser(targetUserId, 'clan', `Te expulsaron del clan [${clan.tag}].`, '/clanes', user._id);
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
