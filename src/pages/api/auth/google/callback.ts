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

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return Response.redirect(`${url.origin}/?authError=google_no_configurado`, 302);
  }

  const baseUrl = (process.env.PUBLIC_BASE_URL || url.origin).replace(/\/$/, '');
  const redirectUri = `${baseUrl}/api/auth/google/callback`;

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return Response.redirect(`${url.origin}/?authError=google_token`, 302);
    }

    const userRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await userRes.json()) as {
      sub?: string;
      email?: string;
      name?: string;
      picture?: string;
    };

    if (!profile.email) {
      return Response.redirect(`${url.origin}/?authError=google_sin_correo`, 302);
    }

    const user = await upsertOAuthUser({
      email: profile.email,
      username: profile.name || profile.email.split('@')[0],
      provider: 'google',
      providerId: profile.sub,
      avatarUrl: profile.picture || '',
    });

    setSessionCookie(cookies, String(user._id));
    return Response.redirect(`${url.origin}/`, 302);
  } catch (err) {
    console.error('[oauth/google]', err);
    return Response.redirect(`${url.origin}/?authError=google_error`, 302);
  }
};
