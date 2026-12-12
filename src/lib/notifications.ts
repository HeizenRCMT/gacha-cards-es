import type { Types } from 'mongoose';
import { Notification } from '../models/Notification';

export async function notifyUser(userId: Types.ObjectId | string, type: string, message: string, href = '/', actorId?: Types.ObjectId | string) {
  if (String(userId) === String(actorId || '')) return;
  await Notification.create({ userId, actorId, type, message: message.slice(0, 240), href });
}
