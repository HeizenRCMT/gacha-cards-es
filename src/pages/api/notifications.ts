import type { APIRoute } from 'astro';
import { getCurrentUser } from '../../lib/auth';
import { connectDB } from '../../lib/db';
import { Notification } from '../../models/Notification';

export const GET: APIRoute = async ({ cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) return Response.json({ notifications: [], unreadCount: 0 }, { status: 401 });
  await connectDB();
  const docs = await Notification.find({ userId: user._id }).sort({ createdAt: -1 }).limit(40).lean();
  return Response.json({
    notifications: docs.map((item) => ({ id: String(item._id), type: item.type, message: item.message, href: item.href, read: Boolean(item.readAt), createdAt: item.createdAt })),
    unreadCount: docs.filter((item) => !item.readAt).length,
  });
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  const user = await getCurrentUser(cookies);
  if (!user) return Response.json({ error: 'No autenticado.' }, { status: 401 });
  await connectDB();
  const body = await request.json().catch(() => ({}));
  if (body.action === 'clear') {
    await Notification.deleteMany({ userId: user._id });
  } else if (body.action === 'read') {
    await Notification.updateMany({ userId: user._id, readAt: null }, { $set: { readAt: new Date() } });
  } else if (typeof body.id === 'string') {
    await Notification.updateOne({ _id: body.id, userId: user._id }, { $set: { readAt: new Date() } });
  }
  return Response.json({ ok: true });
};
