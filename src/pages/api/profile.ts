import type { APIRoute } from 'astro';
import { getCurrentUser, serializeUser } from '../../lib/auth';
import { connectDB } from '../../lib/db';
import { UserCard } from '../../models/UserCard';
import { User } from '../../models/User';
import { Card } from '../../models/Card';
import { saveUploadedImage, isValidImageUrl } from '../../lib/uploads';

export const GET: APIRoute = async ({ cookies, url }) => {
  const sessionUser = await getCurrentUser(cookies);
  const targetId = url.searchParams.get('userId') || (sessionUser ? String(sessionUser._id) : '');
  if (!targetId) {
    return new Response(JSON.stringify({ error: 'No autenticado.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  await connectDB();
  const user = await User.findById(targetId).populate('favoriteCardIds', 'name imageUrl cardClass categories category');
  if (!user) return Response.json({ error: 'Perfil no encontrado.' }, { status: 404 });
  const cards = await UserCard.find({ ownerId: user._id }).select('value cardId variant isHolographic')
    .populate({ path: 'cardId', populate: { path: 'parentCardId', select: '_id' } });
  const totalValue = cards.reduce((sum, c) => sum + (c.value || 0), 0);
  const catalogIds = (await Card.find({ cardType: { $ne: 'abnormal' } }).select('_id')).map((card) => String(card._id));
  const ownsVariant = (variant: string) => {
    const owned = new Set(cards.filter((ownedCard) => {
      const card = ownedCard.cardId as any;
      const abnormal = card?.cardType === 'abnormal' || ownedCard.variant === 'abnormal';
      return variant === 'holo'
        ? ownedCard.isHolographic || abnormal
        : !abnormal && (ownedCard.variant || 'normal') === variant;
    }).map((ownedCard) => {
      const card = ownedCard.cardId as any;
      const abnormal = card?.cardType === 'abnormal' || ownedCard.variant === 'abnormal';
      const id = abnormal ? card?.parentCardId?._id || card?.parentCardId : card?._id;
      return id ? String(id) : '';
    }));
    return catalogIds.length > 0 && catalogIds.every((id) => owned.has(id));
  };
  const hiddenTags = [
    ...(ownsVariant('normal') ? ['completionista'] : []),
    ...(ownsVariant('holo') ? ['completionista holográfico'] : []),
    ...(ownsVariant('inverted') ? ['completionista inverso'] : []),
  ];
  const isSelf = Boolean(sessionUser && String(sessionUser._id) === String(user._id));

  return new Response(
    JSON.stringify({
      user: { ...serializeUser(user, isSelf), tags: user.tags || [], hiddenTags, achievements: (user.unlockedAchievements || []).map((a) => a.key), favoriteCards: user.favoriteCardIds || [] },
      stats: { cardCount: cards.length, totalValue },
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'No autenticado.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const contentType = request.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const form = await request.formData();
      const username = form.get('username')?.toString().trim();
      const bio = form.get('bio')?.toString().trim();
      const nameGradient = form.get('nameGradient')?.toString().trim();
      const bgGradient = form.get('bgGradient')?.toString().trim();
      const avatarUrlInput = form.get('avatarUrl')?.toString().trim();
      const bannerUrlInput = form.get('bannerUrl')?.toString().trim();
      const avatarFile = form.get('avatarFile');
      const bannerFile = form.get('bannerFile');

      if (username) user.username = username.slice(0, 40);
      if (typeof bio === 'string') user.bio = bio.slice(0, 280);
      if (nameGradient) user.nameGradient = nameGradient.slice(0, 200);
      if (bgGradient) user.bgGradient = bgGradient.slice(0, 240);

      if (avatarFile instanceof File && avatarFile.size > 0) {
        user.avatarUrl = await saveUploadedImage(avatarFile);
      } else if (avatarUrlInput !== undefined) {
        user.avatarUrl =
          avatarUrlInput === '' || isValidImageUrl(avatarUrlInput) ? avatarUrlInput : user.avatarUrl;
      }

      if (bannerFile instanceof File && bannerFile.size > 0) {
        user.bannerUrl = await saveUploadedImage(bannerFile);
      } else if (bannerUrlInput !== undefined) {
        user.bannerUrl =
          bannerUrlInput === '' || isValidImageUrl(bannerUrlInput) ? bannerUrlInput : user.bannerUrl;
      }
    } else {
      const body = await request.json();
      if (typeof body.username === 'string' && body.username.trim()) {
        user.username = body.username.trim().slice(0, 40);
      }
      if (typeof body.bio === 'string') {
        user.bio = body.bio.trim().slice(0, 280);
      }
      if (typeof body.nameGradient === 'string' && body.nameGradient.trim()) {
        user.nameGradient = body.nameGradient.trim().slice(0, 200);
      }
      if (typeof body.bgGradient === 'string' && body.bgGradient.trim()) {
        user.bgGradient = body.bgGradient.trim().slice(0, 240);
      }
      if (Array.isArray(body.favoriteCardIds)) {
        const ownedIds = new Set((await UserCard.find({ ownerId: user._id }).select('cardId')).map((item) => String(item.cardId)));
        user.favoriteCardIds = [...new Set(body.favoriteCardIds.map(String).filter((id: string) => ownedIds.has(id)))].slice(0, 5) as any;
      }
      if (typeof body.avatarUrl === 'string') {
        const v = body.avatarUrl.trim();
        if (v === '' || isValidImageUrl(v)) user.avatarUrl = v;
      }
      if (typeof body.bannerUrl === 'string') {
        const v = body.bannerUrl.trim();
        if (v === '' || isValidImageUrl(v)) user.bannerUrl = v;
      }
    }

    await user.save();
    return new Response(JSON.stringify({ user: serializeUser(user, true) }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al actualizar el perfil.';
    return new Response(JSON.stringify({ error: msg }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
