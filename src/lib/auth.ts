import crypto from 'node:crypto';
import type { AstroCookies } from 'astro';
import { connectDB } from './db';
import { User, type IUser } from '../models/User';
import { MAX_PACK_CHARGES, PACK_REGEN_MS } from './constants';

export const SESSION_COOKIE_NAME = 'gacha_session';
export const OAUTH_STATE_COOKIE = 'gacha_oauth_state';

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || 'gacha-cards-es-dev-secret-change-in-prod-2026';
}

export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || 'admin@gmail.com,admin@outlook.com';
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return getAdminEmails().includes(email.trim().toLowerCase());
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface SessionPayload {
  userId: string;
  exp: number;
}

export function signSessionToken(userId: string): string {
  const payload: SessionPayload = {
    userId,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.userId || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setSessionCookie(cookies: AstroCookies, userId: string): void {
  const token = signSessionToken(userId);
  cookies.set(SESSION_COOKIE_NAME, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearSessionCookie(cookies: AstroCookies): void {
  cookies.delete(SESSION_COOKIE_NAME, { path: '/' });
}

export async function syncPackCharges(user: IUser): Promise<number> {
  const now = Date.now();
  let dirty = false;

  if (typeof user.packCharges !== 'number') {
    user.packCharges = MAX_PACK_CHARGES;
    dirty = true;
  }
  if (!user.lastPackRegen) {
    user.lastPackRegen = new Date(now);
    dirty = true;
  }

  if (user.packCharges >= MAX_PACK_CHARGES) {
    if (now - user.lastPackRegen.getTime() > 5000) {
      user.lastPackRegen = new Date(now);
      dirty = true;
    }
    if (dirty) await user.save();
    return 0;
  }

  const elapsed = Math.max(0, now - user.lastPackRegen.getTime());
  const earned = Math.floor(elapsed / PACK_REGEN_MS);

  if (earned > 0) {
    user.packCharges = Math.min(MAX_PACK_CHARGES, user.packCharges + earned);
    if (user.packCharges >= MAX_PACK_CHARGES) {
      user.lastPackRegen = new Date(now);
    } else {
      user.lastPackRegen = new Date(user.lastPackRegen.getTime() + earned * PACK_REGEN_MS);
    }
    dirty = true;
  }

  if (dirty) await user.save();

  if (user.packCharges >= MAX_PACK_CHARGES) return 0;
  return Math.max(0, PACK_REGEN_MS - (now - user.lastPackRegen.getTime()));
}

export function computeNextPackInMs(user: IUser): number {
  if ((user.packCharges ?? 0) >= MAX_PACK_CHARGES) return 0;
  const last = user.lastPackRegen ? user.lastPackRegen.getTime() : Date.now();
  return Math.max(0, PACK_REGEN_MS - (Date.now() - last));
}

export interface SafeUser {
  id: string;
  username: string;
  role: 'admin' | 'user';
  tags: string[];
  provider: 'google' | 'microsoft' | 'local';
  avatarUrl: string;
  bannerUrl: string;
  nameGradient: string;
  bgGradient: string;
  bio: string;
  packCharges: number;
  maxPackCharges: number;
  nextPackInMs: number;
  packsOpened: number;
  achievementCount: number;
  email?: string;
}

export function serializeUser(user: IUser, includeEmail = false): SafeUser {
  const obj: SafeUser = {
    id: String(user._id),
    username: user.username,
    role: user.role,
    tags: user.tags || [],
    provider: user.provider,
    avatarUrl: user.avatarUrl || '',
    bannerUrl: user.bannerUrl || '',
    nameGradient: user.nameGradient || 'linear-gradient(90deg, #f3f4f6, #9ca3af)',
    bgGradient: user.bgGradient || 'linear-gradient(135deg, #17181b 0%, #24262b 100%)',
    bio: user.bio || '',
    packCharges: user.packCharges ?? MAX_PACK_CHARGES,
    maxPackCharges: MAX_PACK_CHARGES,
    nextPackInMs: computeNextPackInMs(user),
    packsOpened: user.packsOpened ?? 0,
    achievementCount: user.unlockedAchievements?.length ?? 0,
  };
  if (includeEmail) {
    obj.email = user.email;
  }
  return obj;
}

export async function getCurrentUser(cookies: AstroCookies): Promise<IUser | null> {
  const token = cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = verifySessionToken(token);
  if (!payload) return null;
  await connectDB();
  const user = await User.findById(payload.userId);
  if (!user) return null;

  const shouldBeAdmin = isAdminEmail(user.email);
  if (shouldBeAdmin && user.role !== 'admin') {
    user.role = 'admin';
    await user.save();
  }

  await syncPackCharges(user);
  return user;
}

export async function upsertOAuthUser(params: {
  email: string;
  username: string;
  provider: 'google' | 'microsoft' | 'local';
  providerId?: string;
  avatarUrl?: string;
}): Promise<IUser> {
  await connectDB();
  const normalizedEmail = params.email.trim().toLowerCase();
  const role: 'admin' | 'user' = isAdminEmail(normalizedEmail) ? 'admin' : 'user';

  let user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    user = await User.create({
      email: normalizedEmail,
      username: params.username.trim().slice(0, 40) || normalizedEmail.split('@')[0],
      provider: params.provider,
      providerId: params.providerId || '',
      role,
      avatarUrl: params.avatarUrl || '',
      packCharges: MAX_PACK_CHARGES,
      lastPackRegen: new Date(),
    });
  } else {
    if (role === 'admin' && user.role !== 'admin') {
      user.role = 'admin';
    }
    if (params.provider !== 'local' && user.provider === 'local') {
      user.provider = params.provider;
    }
    if (params.providerId && !user.providerId) {
      user.providerId = params.providerId;
    }
    if (params.avatarUrl && !user.avatarUrl) {
      user.avatarUrl = params.avatarUrl;
    }
    await user.save();
  }
  return user;
}

export function getOAuthConfigStatus() {
  return {
    googleConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    microsoftConfigured: Boolean(
      process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET
    ),
  };
}
