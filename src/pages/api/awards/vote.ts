import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { AwardCategory } from '../../../models/AwardCategory';
import { AwardSettings } from '../../../models/AwardSettings';

export const POST: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Inicia sesión para votar.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    const categoryId = String(body?.categoryId || '');
    const voteType = String(body?.voteType || ''); // 'category' | 'nominee' | 'winner'
    const optionId = String(body?.optionId || '');
    const writeInName = String(body?.writeInName || '').trim().slice(0, 100);
    const writeInSubtitle = String(body?.writeInSubtitle || '').trim().slice(0, 160);

    await connectDB();
    const [settings, category] = await Promise.all([
      AwardSettings.findOne({ key: 'main' }),
      AwardCategory.findById(categoryId),
    ]);

    if (!category) {
      return new Response(JSON.stringify({ error: 'Categoría no encontrada.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const isAdmin = user.role === 'admin';
    const isVisible =
      category.section === 'principal'
        ? settings?.principalPublicVisible
        : settings?.normalPublicVisible;
    const isVotingOpen =
      category.section === 'principal'
        ? settings?.principalVotingOpen
        : settings?.normalVotingOpen;

    if (!isAdmin && (!isVisible || !isVotingOpen)) {
      return new Response(
        JSON.stringify({ error: 'La votación no está habilitada para esta sección.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const userIdStr = String(user._id);

    if (voteType === 'category') {
      const already = category.categoryVoterIds.some((id) => String(id) === userIdStr);
      if (already) {
        category.categoryVoterIds = category.categoryVoterIds.filter(
          (id) => String(id) !== userIdStr
        );
      } else {
        category.categoryVoterIds.push(user._id);
      }
      category.categoryApprovalVotes = category.categoryVoterIds.length;
      await category.save();
      return new Response(
        JSON.stringify({
          categoryApprovalVotes: category.categoryApprovalVotes,
          voted: !already,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    let targetOptionId = optionId;

    // Google-Forms-style write-in nominee option
    if (voteType === 'nominee' && writeInName) {
      if (!category.allowUserNominees && !isAdmin) {
        return new Response(
          JSON.stringify({ error: 'No se permiten nuevos nominados escritos en esta categoría.' }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const existingByName = category.options.find(
        (o) => o.name.toLowerCase() === writeInName.toLowerCase()
      );
      if (existingByName) {
        targetOptionId = String(existingByName._id);
      } else {
        category.options.push({
          name: writeInName,
          subtitle: writeInSubtitle || `Propuesto por ${user.username}`,
          imageUrl: '',
          nomineeVotes: 0,
          winnerVotes: 0,
          isFinalist: true,
          isWinner: false,
        } as never);
        const added = category.options[category.options.length - 1];
        targetOptionId = String(added._id);
      }
    }

    const chosenOption = category.options.find((o) => String(o._id) === targetOptionId);
    if (!chosenOption) {
      return new Response(JSON.stringify({ error: 'Opción no válida.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (voteType === 'nominee') {
      category.nomineeVoters = category.nomineeVoters.filter(
        (v) => String(v.userId) !== userIdStr
      );
      category.nomineeVoters.push({ userId: user._id, optionId: chosenOption._id });

      // Recount accurately
      for (const opt of category.options) {
        opt.nomineeVotes = category.nomineeVoters.filter(
          (v) => String(v.optionId) === String(opt._id)
        ).length;
      }

      await category.save();
      return new Response(JSON.stringify({ ok: true, chosenOptionId: targetOptionId }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (voteType === 'winner') {
      category.winnerVoters = category.winnerVoters.filter(
        (v) => String(v.userId) !== userIdStr
      );
      category.winnerVoters.push({ userId: user._id, optionId: chosenOption._id });

      for (const opt of category.options) {
        opt.winnerVotes = category.winnerVoters.filter(
          (v) => String(v.optionId) === String(opt._id)
        ).length;
      }

      await category.save();
      return new Response(JSON.stringify({ ok: true, chosenOptionId: targetOptionId }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Tipo de voto inválido.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[awards/vote]', err);
    return new Response(JSON.stringify({ error: 'Error al registrar voto.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
