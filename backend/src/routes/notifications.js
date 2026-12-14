import express from 'express';
import Notification from '../models/Notification.js';
import { protectAdmin, protectStudent } from '../middleware/auth.js';

const router = express.Router();

// --- Student Notification Routes (must come before /:id) ---
router.get('/student', protectStudent, async (req, res) => {
  try {
    const { type, unread } = req.query;
    const filter = { userType: 'student', userId: req.student._id };
    if (type && type !== 'all') filter.type = type;
    if (unread === 'true') filter.isRead = false;

    const [items, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(100),
      Notification.countDocuments({ userType: 'student', userId: req.student._id, isRead: false }),
    ]);
    res.json({ notifications: items, unreadCount });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch notifications' });
  }
});

router.patch('/student/read-all', protectStudent, async (req, res) => {
  try {
    await Notification.updateMany(
      { userType: 'student', userId: req.student._id, isRead: false },
      { $set: { isRead: true } }
    );
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to mark all read' });
  }
});

router.patch('/student/:id/read', protectStudent, async (req, res) => {
  try {
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, userType: 'student', userId: req.student._id },
      { $set: { isRead: true } },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Notification not found' });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to mark notification read' });
  }
});

router.delete('/student/:id', protectStudent, async (req, res) => {
  try {
    const deleted = await Notification.findOneAndDelete({
      _id: req.params.id,
      userType: 'student',
      userId: req.student._id,
    });
    if (!deleted) return res.status(404).json({ message: 'Notification not found' });
    res.json({ message: 'Notification deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete notification' });
  }
});

// --- Admin Notification Routes ---
router.get('/', protectAdmin, async (req, res) => {
  try {
    const { type, unread } = req.query;
    const filter = { userType: 'admin' };
    if (type && type !== 'all') filter.type = type;
    if (unread === 'true') filter.isRead = false;

    const [items, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(100),
      Notification.countDocuments({ userType: 'admin', isRead: false }),
    ]);
    res.json({ notifications: items, unreadCount });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch notifications' });
  }
});

router.patch('/read-all', protectAdmin, async (_req, res) => {
  try {
    await Notification.updateMany({ userType: 'admin', isRead: false }, { $set: { isRead: true } });
    res.json({ message: 'All notifications marked as read' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to mark all read' });
  }
});

router.patch('/:id/read', protectAdmin, async (req, res) => {
  try {
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, userType: 'admin' },
      { $set: { isRead: true } },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Notification not found' });
    res.json(updated);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to mark notification read' });
  }
});

router.delete('/:id', protectAdmin, async (req, res) => {
  try {
    const deleted = await Notification.findOneAndDelete({ _id: req.params.id, userType: 'admin' });
    if (!deleted) return res.status(404).json({ message: 'Notification not found' });
    res.json({ message: 'Notification deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete notification' });
  }
});

export default router;
