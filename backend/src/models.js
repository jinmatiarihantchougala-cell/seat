import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const adminSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
}, { timestamps: true });

const studentSchema = new Schema({
  usn: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
  name: { type: String, required: true, trim: true },
  department: { type: String, required: true, trim: true, index: true },
  semester: { type: Number, required: true, min: 1, max: 12, index: true },
  email: { type: String, trim: true, lowercase: true },
  subjects: [{ type: String, trim: true, uppercase: true }],
}, { timestamps: true });
studentSchema.index({ name: 'text', usn: 'text' });

const subjectSchema = new Schema({
  code: { type: String, required: true, unique: true, uppercase: true, trim: true, index: true },
  name: { type: String, required: true, trim: true },
  department: { type: String, required: true, trim: true, index: true },
  semester: { type: Number, required: true, min: 1, max: 12 },
}, { timestamps: true });

const classroomSchema = new Schema({
  roomNumber: { type: String, required: true, unique: true, trim: true },
  building: { type: String, required: true, trim: true },
  floor: { type: Number, required: true, min: 0 },
  rows: { type: Number, required: true, min: 1, max: 100 },
  columns: { type: Number, required: true, min: 1, max: 100 },
  capacity: { type: Number, min: 1 },
  availability: { type: String, enum: ['available', 'unavailable'], default: 'available' },
}, { timestamps: true });
classroomSchema.pre('validate', function calculateCapacity() {
  if (this.rows && this.columns) this.capacity = this.rows * this.columns;
});

const examSchema = new Schema({
  name: { type: String, required: true, trim: true },
  date: { type: Date, required: true, index: true },
  subject: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
  department: { type: String, required: true, trim: true },
  semester: { type: Number, required: true, min: 1 },
  startTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  endTime: { type: String, required: true, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  session: { type: String, required: true, trim: true },
}, { timestamps: true });
examSchema.index({ date: 1, session: 1 });

const allocationSchema = new Schema({
  exam: { type: Schema.Types.ObjectId, ref: 'Exam', required: true, index: true },
  student: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
  room: { type: Schema.Types.ObjectId, ref: 'Classroom', required: true },
  seatNumber: { type: Number, required: true, min: 1 },
  row: { type: Number, required: true, min: 1 },
  column: { type: Number, required: true, min: 1 },
  subject: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
  sessionKey: { type: String, required: true, index: true },
  allocationBatch: { type: String, required: true, index: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'Admin', required: true },
}, { timestamps: true });
allocationSchema.index({ sessionKey: 1, student: 1 }, { unique: true });
allocationSchema.index({ sessionKey: 1, room: 1, seatNumber: 1 }, { unique: true });

const invigilatorSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, trim: true, lowercase: true },
  department: { type: String, trim: true },
  phone: { type: String, trim: true },
  assignments: [{
    exam: { type: Schema.Types.ObjectId, ref: 'Exam' },
    room: { type: Schema.Types.ObjectId, ref: 'Classroom' },
  }],
}, { timestamps: true });

const activitySchema = new Schema({
  message: { type: String, required: true, trim: true },
  admin: { type: Schema.Types.ObjectId, ref: 'Admin' },
}, { timestamps: true });

export const Admin = model('Admin', adminSchema);
export const Student = model('Student', studentSchema);
export const Subject = model('Subject', subjectSchema);
export const Classroom = model('Classroom', classroomSchema);
export const Exam = model('Exam', examSchema);
export const Allocation = model('Allocation', allocationSchema);
export const Invigilator = model('Invigilator', invigilatorSchema);
export const Activity = model('Activity', activitySchema);
