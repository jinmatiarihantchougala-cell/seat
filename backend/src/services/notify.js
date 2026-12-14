import Notification from '../models/Notification.js';
import Settings from '../models/Settings.js';

export async function getMinAttendancePct() {
  const doc = await Settings.findOne({ key: 'global' });
  return doc ? doc.minAttendancePct : 75;
}

export async function createNotification({
  userType,
  userId = null,
  type = 'system',
  title,
  message,
  link = '/',
}) {
  try {
    return await Notification.create({
      userType,
      userId,
      type,
      title,
      message,
      link,
    });
  } catch (err) {
    console.error('Failed to create notification:', err.message);
    return null;
  }
}

export async function createBulkNotifications(items) {
  if (!Array.isArray(items) || items.length === 0) return [];
  try {
    return await Notification.insertMany(items, { ordered: false });
  } catch (err) {
    console.error('Failed to create bulk notifications:', err.message);
    return [];
  }
}
