import mongoose from 'mongoose';

const assignmentSchema = new mongoose.Schema(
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
    date: {
      type: String,
      required: true,
    },
    session: {
      type: String,
      required: true,
      enum: ['Morning', 'Afternoon', 'Evening'],
    },
  },
  { _id: true }
);

const invigilatorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Invigilator name is required'],
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    department: {
      type: String,
      required: [true, 'Department is required'],
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
      default: '',
    },
    assignments: [assignmentSchema],
  },
  { timestamps: true }
);

export default mongoose.model('Invigilator', invigilatorSchema);
