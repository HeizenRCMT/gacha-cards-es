import type { APIRoute } from 'astro';
import { connectDB } from '../../../lib/db';
import { User } from '../../../models/User';
import {
  isAdminEmail,
  serializeUser,
  setSessionCookie,
  verifyPassword,
} from '../../../lib/auth';

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const body = await request.json();
    const email = String(body?.email || '').trim().toLowerCase();
    const password = String(body?.password || '');

    if (!email || !email.includes('@')) {
      return new Response(
        JSON.stringify({ error: 'Introduce un correo válido (Gmail o Outlook).' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    await connectDB();
    const user = await User.findOne({ email });

    if (!user || !user.passwordHash) {
      return new Response(
        JSON.stringify({ error: 'Cuenta no encontrada o vinculada únicamente mediante OAuth.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (!verifyPassword(password, user.passwordHash)) {
      return new Response(JSON.stringify({ error: 'Contraseña incorrecta.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (isAdminEmail(email) && user.role !== 'admin') {
      user.role = 'admin';
      await user.save();
    }

    setSessionCookie(cookies, String(user._id));
    return new Response(JSON.stringify({ user: serializeUser(user, true) }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('[auth/login]', err);
    return new Response(JSON.stringify({ error: 'Error al iniciar sesión.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
