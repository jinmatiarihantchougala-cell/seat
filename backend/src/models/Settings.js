import mongoose from 'mongoose';

const settingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'global',
      unique: true,
    },
    minAttendancePct: {
      type: Number,
      default: 75,
      min: 1,
      max: 100,
    },
  },
  { timestamps: true }
);

export default mongoose.model('Settings', settingsSchema);
