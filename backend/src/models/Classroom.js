import mongoose from 'mongoose';

const classroomSchema = new mongoose.Schema(
  {
    roomNumber: {
      type: String,
      required: [true, 'Room number is required'],
      unique: true,
      trim: true,
      uppercase: true,
    },
    building: {
      type: String,
      required: [true, 'Building is required'],
      trim: true,
    },
    floor: {
      type: String,
      required: [true, 'Floor is required'],
      trim: true,
    },
    rows: {
      type: Number,
      required: [true, 'Rows count is required'],
      min: 1,
      max: 30,
    },
    columns: {
      type: Number,
      required: [true, 'Columns count is required'],
      min: 1,
      max: 30,
    },
    capacity: {
      type: Number,
      default: 0,
    },
    isAvailable: {
      type: Boolean,
      default: true,
    },
    unavailableSeats: [
      {
        row: { type: Number, required: true },
        col: { type: Number, required: true },
      },
    ],
  },
  { timestamps: true }
);

classroomSchema.pre('save', function (next) {
  const unavailableCount = Array.isArray(this.unavailableSeats)
    ? this.unavailableSeats.length
    : 0;
  this.capacity = Math.max(0, this.rows * this.columns - unavailableCount);
  next();
});

export default mongoose.model('Classroom', classroomSchema);
