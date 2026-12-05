import type { APIRoute } from 'astro';
import crypto from 'node:crypto';
import { OAUTH_STATE_COOKIE } from '../../../lib/auth';

export const GET: APIRoute = async ({ cookies, url }) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    return Response.redirect(`${url.origin}/?authError=google_no_configurado`, 302);
  }

  const state = crypto.randomBytes(16).toString('hex');
  cookies.set(OAUTH_STATE_COOKIE, state, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 600,
  });

  const baseUrl = (process.env.PUBLIC_BASE_URL || url.origin).replace(/\/$/, '');
  const redirectUri = `${baseUrl}/api/auth/google/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`, 302);
};
