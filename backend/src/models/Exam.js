import mongoose from 'mongoose';

const examSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Exam name is required'],
      trim: true,
    },
    date: {
      type: String,
      required: [true, 'Exam date is required (YYYY-MM-DD)'],
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'],
    },
    subject: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'Subject is required'],
    },
    department: {
      type: String,
      required: [true, 'Department is required'],
      trim: true,
    },
    semester: {
      type: Number,
      required: [true, 'Semester is required'],
      min: 1,
      max: 10,
    },
    startTime: {
      type: String,
      required: [true, 'Start time is required'],
    },
    endTime: {
      type: String,
      required: [true, 'End time is required'],
    },
    session: {
      type: String,
      required: [true, 'Session is required'],
      enum: ['Morning', 'Afternoon', 'Evening'],
    },
    rooms: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Classroom',
      },
    ],
    status: {
      type: String,
      enum: ['Scheduled', 'Allocated', 'Completed'],
      default: 'Scheduled',
    },
  },
  { timestamps: true }
);

examSchema.index({ date: 1, session: 1 });

export default mongoose.model('Exam', examSchema);
