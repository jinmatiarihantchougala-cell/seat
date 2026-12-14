import mongoose from 'mongoose';

const allocationSchema = new mongoose.Schema(
  {
    exam: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Exam',
      required: true,
    },
    classroom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Classroom',
      required: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: true,
    },
    subject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: true,
    },
    date: {
      type: String,
      required: true,
    },
    session: {
      type: String,
      required: true,
      enum: ['Morning', 'Afternoon', 'Evening'],
    },
    row: {
      type: Number,
      required: true,
      min: 1,
    },
    col: {
      type: Number,
      required: true,
      min: 1,
    },
    seatNumber: {
      type: String,
      required: true,
    },
    attendance: {
      type: String,
      enum: ['Pending', 'Present', 'Absent'],
      default: 'Pending',
    },
  },
  { timestamps: true }
);

// Unique seat per room and session
allocationSchema.index(
  { classroom: 1, date: 1, session: 1, row: 1, col: 1 },
  { unique: true }
);

// One allocation per student per session
allocationSchema.index(
  { student: 1, date: 1, session: 1 },
  { unique: true }
);

allocationSchema.index({ exam: 1 });

export default mongoose.model('Allocation', allocationSchema);
