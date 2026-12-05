import type { APIRoute } from 'astro';
import { OAUTH_STATE_COOKIE, setSessionCookie, upsertOAuthUser } from '../../../../lib/auth';

export const GET: APIRoute = async ({ cookies, url }) => {
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const savedState = cookies.get(OAUTH_STATE_COOKIE)?.value;
  cookies.delete(OAUTH_STATE_COOKIE, { path: '/' });

  if (!code || !state || !savedState || state !== savedState) {
    return Response.redirect(`${url.origin}/?authError=oauth_invalido`, 302);
  }

  const clientId = process.env.MICROSOFT_CLIENT_ID;
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET;
  const tenantId = process.env.MICROSOFT_TENANT_ID || 'common';
  if (!clientId || !clientSecret) {
    return Response.redirect(`${url.origin}/?authError=microsoft_no_configurado`, 302);
  }

  const baseUrl = (process.env.PUBLIC_BASE_URL || url.origin).replace(/\/$/, '');
  const redirectUri = `${baseUrl}/api/auth/microsoft/callback`;

  try {
    const tokenRes = await fetch(
      `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          scope: 'openid email profile User.Read',
        }),
      }
    );
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return Response.redirect(`${url.origin}/?authError=microsoft_token`, 302);
    }

    const userRes = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await userRes.json()) as {
      id?: string;
      mail?: string;
      userPrincipalName?: string;
      displayName?: string;
    };

    const email = profile.mail || profile.userPrincipalName;
    if (!email) {
      return Response.redirect(`${url.origin}/?authError=microsoft_sin_correo`, 302);
    }

    const user = await upsertOAuthUser({
      email,
      username: profile.displayName || email.split('@')[0],
      provider: 'microsoft',
      providerId: profile.id,
    });

    setSessionCookie(cookies, String(user._id));
    return Response.redirect(`${url.origin}/`, 302);
  } catch (err) {
    console.error('[oauth/microsoft]', err);
    return Response.redirect(`${url.origin}/?authError=microsoft_error`, 302);
  }
};
