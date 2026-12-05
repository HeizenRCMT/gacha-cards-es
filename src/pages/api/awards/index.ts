import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/auth';
import { connectDB } from '../../../lib/db';
import { AwardSettings, type VotePhase } from '../../../models/AwardSettings';
import { AwardCategory, type IAwardCategory } from '../../../models/AwardCategory';

function serializeCategory(cat: IAwardCategory, userId: string | null, isAdmin: boolean) {
  const myNomineeVote = userId
    ? cat.nomineeVoters.find((v) => String(v.userId) === userId)?.optionId
    : undefined;
  const myWinnerVote = userId
    ? cat.winnerVoters.find((v) => String(v.userId) === userId)?.optionId
    : undefined;
  const myCategoryVoted = userId
    ? cat.categoryVoterIds.some((id) => String(id) === userId)
    : false;

  return {
    id: String(cat._id),
    section: cat.section,
    title: cat.title,
    description: cat.description,
    order: cat.order,
    allowCategoryVote: cat.allowCategoryVote,
    allowUserNominees: cat.allowUserNominees,
    categoryApprovalVotes: cat.categoryApprovalVotes,
    myCategoryVoted,
    myNomineeOptionId: myNomineeVote ? String(myNomineeVote) : null,
    myWinnerOptionId: myWinnerVote ? String(myWinnerVote) : null,
    options: cat.options.map((opt) => ({
      id: String(opt._id),
      name: opt.name,
      subtitle: opt.subtitle,
      imageUrl: opt.imageUrl,
      nomineeVotes: opt.nomineeVotes,
      winnerVotes: opt.winnerVotes,
      isFinalist: opt.isFinalist,
      isWinner: opt.isWinner,
    })),
    totalNomineeVotes: cat.nomineeVoters.length,
    totalWinnerVotes: cat.winnerVoters.length,
    isAdminView: isAdmin,
  };
}

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  const isAdmin = user?.role === 'admin';
  const userId = user ? String(user._id) : null;

  await connectDB();
  let settings = await AwardSettings.findOne({ key: 'main' });
  if (!settings) {
    settings = await AwardSettings.create({ key: 'main' });
  }

  const canSeeNormal = isAdmin || settings.normalPublicVisible;
  const canSeePrincipal = isAdmin || settings.principalPublicVisible;

  const categories =
    canSeeNormal || canSeePrincipal
      ? await AwardCategory.find().sort({ order: 1, createdAt: 1 })
      : [];

  const normalCategories = canSeeNormal
    ? categories
        .filter((c) => c.section === 'normal')
        .map((c) => serializeCategory(c, userId, isAdmin))
    : [];

  const principalCategories = canSeePrincipal
    ? categories
        .filter((c) => c.section === 'principal')
        .map((c) => serializeCategory(c, userId, isAdmin))
    : [];

  return new Response(
    JSON.stringify({
      isAdmin,
      settings: {
        normalPublicVisible: settings.normalPublicVisible,
        principalPublicVisible: settings.principalPublicVisible,
        normalVotingOpen: settings.normalVotingOpen,
        principalVotingOpen: settings.principalVotingOpen,
        normalVotePhase: settings.normalVotePhase,
        principalVotePhase: settings.principalVotePhase,
        normalTitle: settings.normalTitle,
        principalTitle: settings.principalTitle,
      },
      normalCategories,
      principalCategories,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user || user.role !== 'admin') {
    return new Response(JSON.stringify({ error: 'Solo los administradores pueden configurar premios.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await request.json();
    await connectDB();
    let settings = await AwardSettings.findOne({ key: 'main' });
    if (!settings) {
      settings = await AwardSettings.create({ key: 'main' });
    }

    const validPhases: VotePhase[] = ['categories', 'nominees', 'winners', 'closed'];

    if (typeof body.normalPublicVisible === 'boolean') {
      settings.normalPublicVisible = body.normalPublicVisible;
    }
    if (typeof body.principalPublicVisible === 'boolean') {
      settings.principalPublicVisible = body.principalPublicVisible;
    }
    if (typeof body.normalVotingOpen === 'boolean') {
      settings.normalVotingOpen = body.normalVotingOpen;
    }
    if (typeof body.principalVotingOpen === 'boolean') {
      settings.principalVotingOpen = body.principalVotingOpen;
    }
    if (validPhases.includes(body.normalVotePhase)) {
      settings.normalVotePhase = body.normalVotePhase;
    }
    if (validPhases.includes(body.principalVotePhase)) {
      settings.principalVotePhase = body.principalVotePhase;
    }
    if (typeof body.normalTitle === 'string' && body.normalTitle.trim()) {
      settings.normalTitle = body.normalTitle.trim().slice(0, 120);
    }
    if (typeof body.principalTitle === 'string' && body.principalTitle.trim()) {
      settings.principalTitle = body.principalTitle.trim().slice(0, 120);
    }

    await settings.save();
    return new Response(JSON.stringify({ settings }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[awards/PATCH]', err);
    return new Response(JSON.stringify({ error: 'Error al guardar configuración de premios.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
