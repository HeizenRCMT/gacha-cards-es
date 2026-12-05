import type { APIRoute } from 'astro';
import crypto from 'node:crypto';
import { OAUTH_STATE_COOKIE } from '../../../lib/auth';

export const GET: APIRoute = async ({ cookies, url }) => {
  const clientId = process.env.MICROSOFT_CLIENT_ID;
  const tenantId = process.env.MICROSOFT_TENANT_ID || 'common';
  if (!clientId) {
    return Response.redirect(`${url.origin}/?authError=microsoft_no_configurado`, 302);
  }

  const state = crypto.randomBytes(16).toString('hex');
  cookies.set(OAUTH_STATE_COOKIE, state, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 600,
  });

  const baseUrl = (process.env.PUBLIC_BASE_URL || url.origin).replace(/\/$/, '');
  const redirectUri = `${baseUrl}/api/auth/microsoft/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    response_mode: 'query',
    scope: 'openid email profile User.Read',
    state,
  });

  return Response.redirect(
    `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize?${params.toString()}`,
    302
  );
};
