import type { APIRoute } from 'astro';
import { getCurrentUser, getOAuthConfigStatus, serializeUser } from '../../../lib/auth';

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  return new Response(
    JSON.stringify({
      user: user ? serializeUser(user, true) : null,
      oauth: getOAuthConfigStatus(),
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
};
