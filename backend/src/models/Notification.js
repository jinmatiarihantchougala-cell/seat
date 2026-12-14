import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    userType: {
      type: String,
      enum: ['admin', 'student'],
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null, // null for broadcast admin notifications, or specific Student._id / Admin._id
    },
    type: {
      type: String,
      enum: ['seating', 'exams', 'attendance', 'system'],
      default: 'system',
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    link: {
      type: String,
      default: '/',
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

notificationSchema.index({ userType: 1, userId: 1, isRead: 1, createdAt: -1 });

export default mongoose.model('Notification', notificationSchema);
