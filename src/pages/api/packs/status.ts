import type { APIRoute } from 'astro';
import { getCurrentUser, syncPackCharges } from '../../../lib/auth';

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) {
    return new Response(JSON.stringify({ error: 'No autenticado.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const nextPackInMs = await syncPackCharges(user);
  return new Response(
    JSON.stringify({
      packCharges: user.packCharges,
      maxPackCharges: 10,
      nextPackInMs,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};
