import type { APIRoute } from 'astro';
import { connectDB } from '../../../lib/db';
import { User } from '../../../models/User';
import { hashPassword, isAdminEmail, serializeUser, setSessionCookie } from '../../../lib/auth';
import { MAX_PACK_CHARGES } from '../../../lib/constants';

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const body = await request.json();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');
    const username = String(body?.username || '').trim();

    if (!email || !email.includes('@')) {
      return new Response(JSON.stringify({ error: 'Correo inválido.' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (password.length < 4) {
      return new Response(
        JSON.stringify({ error: 'La contraseña debe tener al menos 4 caracteres.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    await connectDB();
    const existing = await User.findOne({ email });
    if (existing) {
      return new Response(JSON.stringify({ error: 'Ese correo ya está registrado.' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const user = await User.create({
      email,
      passwordHash: hashPassword(password),
      provider: 'local',
      role: isAdminEmail(email) ? 'admin' : 'user',
      username: (username || email.split('@')[0]).slice(0, 40),
      packCharges: MAX_PACK_CHARGES,
      lastPackRegen: new Date(),
    });

    setSessionCookie(cookies, String(user._id));
    return new Response(JSON.stringify({ user: serializeUser(user, true) }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[auth/register]', err);
    return new Response(JSON.stringify({ error: 'Error al registrar cuenta.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
