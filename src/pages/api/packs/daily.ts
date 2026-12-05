import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../../lib/auth';

const DAILY_REWARD = 500;
const COOLDOWN_MS = 12 * 60 * 60 * 1000;

export const POST: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Inicia sesión para reclamar.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const now = Date.now();
  if (user.lastDailyClaim) {
    const elapsed = now - user.lastDailyClaim.getTime();
    if (elapsed < COOLDOWN_MS) {
      const remainingMins = Math.ceil((COOLDOWN_MS - elapsed) / 60000);
      const hours = Math.floor(remainingMins / 60);
      const mins = remainingMins % 60;
      return new Response(
        JSON.stringify({
          error: `Ya reclamaste tu recompensa. Vuelve en ${hours}h ${mins}m.`,
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  user.coins += DAILY_REWARD;
  user.lastDailyClaim = new Date(now);
  await user.save();

  return new Response(
    JSON.stringify({
      coins: user.coins,
      added: DAILY_REWARD,
      message: `+${DAILY_REWARD} monedas añadidas a tu cuenta.`,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};
