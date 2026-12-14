import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import {
  Activity, Admin, Allocation, Classroom, Exam, Invigilator, Student, Subject,
} from './models.js';
import { makePreview } from './allocationEngine.js';
import { asyncRoute, requireAdmin } from './middleware.js';

const router = Router();
const fail = (status, message) => Object.assign(new Error(message), { status });
const sessionKeyFor = (exam) => `${new Date(exam.date).toISOString().slice(0, 10)}-${exam.session.trim().toLowerCase().replace(/\s+/g, '-')}`;
const timeValue = (time) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};
const sameDay = (a, b) => new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10);
const toPublicAdmin = (admin) => ({ id: admin._id, name: admin.name, email: admin.email });
const addActivity = (message, admin, session) => new Activity({ message, admin: admin?._id }).save(session ? { session } : undefined);

router.post('/auth/login', asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) throw fail(400, 'Email and password are required.');
  const admin = await Admin.findOne({ email });
  if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) throw fail(401, 'Email or password is incorrect.');
  const token = jwt.sign({ sub: admin._id.toString() }, process.env.JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, admin: toPublicAdmin(admin) });
}));

router.get('/public/exams', asyncRoute(async (req, res) => {
  const now = new Date(new Date().toDateString());
  const exams = await Exam.find({ date: { $gte: now } }).populate('subject', 'code name').sort({ date: 1, startTime: 1 }).select('name date subject department semester startTime endTime session');
  res.json({ items: exams });
}));

router.post('/public/seat-finder', asyncRoute(async (req, res) => {
  const usn = String(req.body.usn || '').trim().toUpperCase();
  const examId = String(req.body.examId || '');
  if (!usn || !mongoose.isValidObjectId(examId)) throw fail(400, 'Enter a valid USN and select an exam.');
  const student = await Student.findOne({ usn }).select('name usn');
  if (!student) throw fail(404, 'No seating information found for that USN and exam.');
  const exam = await Exam.findById(examId).populate('subject', 'code name');
  if (!exam) throw fail(404, 'Exam not found.');
  const allocation = await Allocation.findOne({ exam: exam._id, student: student._id }).populate('room', 'roomNumber building floor rows columns capacity').populate('subject', 'code name');
  if (!allocation) throw fail(404, 'No seating information found for that USN and exam. Check the USN or contact your exam administrator.');
  const seats = await Allocation.find({ allocationBatch: allocation.allocationBatch, room: allocation.room._id }).select('seatNumber');
  const occupiedSeats = new Set(seats.map((seat) => seat.seatNumber));
  const map = Array.from({ length: allocation.room.capacity }, (_, index) => {
    const seatNumber = index + 1;
    const row = Math.floor(index / allocation.room.columns) + 1;
    const column = (index % allocation.room.columns) + 1;
    return { seatNumber, row, column, occupied: occupiedSeats.has(seatNumber) };
  });
  res.json({
    student: { name: student.name, usn: student.usn },
    exam: { name: exam.name, date: exam.date, startTime: exam.startTime, endTime: exam.endTime },
    subject: allocation.subject,
    room: allocation.room,
    seatNumber: allocation.seatNumber,
    row: allocation.row,
    column: allocation.column,
    map,
  });
}));

router.use(requireAdmin);

router.get('/auth/me', (req, res) => res.json({ admin: toPublicAdmin(req.admin) }));
router.post('/auth/logout', (req, res) => res.json({ success: true }));

const modules = {
  students: { Model: Student, select: 'usn name department semester email subjects', label: 'student' },
  subjects: { Model: Subject, select: 'code name department semester', label: 'subject' },
  classrooms: { Model: Classroom, select: 'roomNumber building floor rows columns availability', label: 'classroom' },
  exams: { Model: Exam, select: 'name date subject department semester startTime endTime session', label: 'exam', populate: 'subject' },
  invigilators: { Model: Invigilator, select: 'name email department phone assignments', label: 'invigilator' },
};

function validateObjectId(id, name) {
  if (!mongoose.isValidObjectId(id)) throw fail(400, `A valid ${name} is required.`);
}

async function normalizePayload(key, body) {
  const data = { ...body };
  if (key === 'students') {
    if (data.usn) data.usn = String(data.usn).trim().toUpperCase();
    if (data.subjects && !Array.isArray(data.subjects)) data.subjects = String(data.subjects).split(',').map((item) => item.trim().toUpperCase()).filter(Boolean);
    if (data.subjects) {
      const subjects = await Subject.find({ code: { $in: data.subjects } }).select('code');
      const valid = new Set(subjects.map((subject) => subject.code));
      const unknown = data.subjects.filter((code) => !valid.has(code));
      if (unknown.length) throw fail(400, `Unknown registered subject code(s): ${unknown.join(', ')}.`);
    }
  }
  if (key === 'subjects' && data.code) data.code = String(data.code).trim().toUpperCase();
  if (key === 'classrooms') {
    const rows = Number(data.rows);
    const columns = Number(data.columns);
    if (!Number.isInteger(rows) || !Number.isInteger(columns) || rows < 1 || columns < 1) throw fail(400, 'Rows and columns must be positive whole numbers.');
    data.rows = rows;
    data.columns = columns;
    data.floor = Number(data.floor);
    data.capacity = rows * columns;
  }
  if (key === 'exams') {
    const subjectCode = String(data.subject || '').trim().toUpperCase();
    const subject = await Subject.findOne({ code: subjectCode });
    if (!subject && mongoose.isValidObjectId(subjectCode)) {
      data.subject = subjectCode;
    } else if (subject) {
      data.subject = subject._id;
      data.department ||= subject.department;
      data.semester ||= subject.semester;
    } else throw fail(400, `Subject "${subjectCode}" was not found. Add the subject before scheduling this exam.`);
    if (timeValue(data.endTime || '00:00') <= timeValue(data.startTime || '00:00')) throw fail(400, 'Exam end time must be after its start time.');
  }
  return data;
}

for (const [key, config] of Object.entries(modules)) {
  router.get(`/${key}`, asyncRoute(async (req, res) => {
    const query = config.Model.find().sort(key === 'exams' ? { date: 1, startTime: 1 } : { createdAt: -1 });
    if (config.populate) query.populate(config.populate, 'code name');
    if (key === 'invigilators') query.populate('assignments.exam', 'name date session').populate('assignments.room', 'roomNumber building floor');
    res.json({ items: await query });
  }));
  router.post(`/${key}`, asyncRoute(async (req, res) => {
    const data = await normalizePayload(key, req.body);
    const record = await config.Model.create(data);
    if (key === 'exams') await record.populate('subject', 'code name');
    await addActivity(`Added ${config.label} ${record.name || record.code || record.roomNumber || record.usn}.`, req.admin);
    res.status(201).json(record);
  }));
  router.put(`/${key}/:id`, asyncRoute(async (req, res) => {
    validateObjectId(req.params.id, config.label);
    const data = await normalizePayload(key, req.body);
    if (key === 'exams') await assertExamRoomAvailability(data, req.params.id);
    if (key === 'classrooms' && await Allocation.exists({ room: req.params.id })) {
      throw fail(409, 'This classroom has saved seat assignments. Remove its allocation before editing the room.');
    }
    if (key === 'classrooms' && await Invigilator.exists({ 'assignments.room': req.params.id })) {
      throw fail(409, 'This classroom has invigilator assignments. Remove them before editing the room.');
    }
    if (key === 'subjects') {
      const current = await Subject.findById(req.params.id).select('code');
      if (current && data.code !== current.code &&
        (await Student.exists({ subjects: current.code }) || await Exam.exists({ subject: current._id }))) {
        throw fail(409, 'This subject code is in use. Remove its student registrations and exams before changing the code.');
      }
    }
    const record = await config.Model.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true });
    if (!record) throw fail(404, `${config.label[0].toUpperCase()}${config.label.slice(1)} not found.`);
    if (config.populate) await record.populate(config.populate, 'code name');
    await addActivity(`Updated ${config.label} ${record.name || record.code || record.roomNumber || record.usn}.`, req.admin);
    res.json(record);
  }));
  router.delete(`/${key}/:id`, asyncRoute(async (req, res) => {
    validateObjectId(req.params.id, config.label);
    if (key === 'students' && await Allocation.exists({ student: req.params.id })) throw fail(409, 'This student has saved seat assignments. Remove or regenerate the allocation before deleting.');
    if (key === 'classrooms' && await Allocation.exists({ room: req.params.id })) throw fail(409, 'This classroom has saved seat assignments and cannot be deleted yet.');
    if (key === 'classrooms' && await Invigilator.exists({ 'assignments.room': req.params.id })) throw fail(409, 'This classroom has invigilator assignments and cannot be deleted yet.');
    if (key === 'subjects' && await Exam.exists({ subject: req.params.id })) throw fail(409, 'This subject is used by a scheduled exam and cannot be deleted.');
    if (key === 'subjects') {
      const subject = await Subject.findById(req.params.id).select('code');
      if (subject && await Student.exists({ subjects: subject.code })) throw fail(409, 'Students are registered in this subject. Update their registrations before deleting it.');
    }
    if (key === 'exams' && await Allocation.exists({ exam: req.params.id })) throw fail(409, 'This exam has a saved allocation. Delete or regenerate that allocation first.');
    if (key === 'exams' && await Invigilator.exists({ 'assignments.exam': req.params.id })) throw fail(409, 'This exam has invigilator assignments. Remove them before deleting the exam.');
    const record = await config.Model.findByIdAndDelete(req.params.id);
    if (!record) throw fail(404, `${config.label[0].toUpperCase()}${config.label.slice(1)} not found.`);
    await addActivity(`Deleted ${config.label} ${record.name || record.code || record.roomNumber || record.usn}.`, req.admin);
    res.json({ success: true });
  }));
}

router.post('/students/import', asyncRoute(async (req, res) => {
  if (!Array.isArray(req.body.students) || !req.body.students.length) throw fail(400, 'Upload a spreadsheet containing at least one student row.');
  if (req.body.students.length > 5000) throw fail(413, 'Import is limited to 5,000 students at a time.');
  const existing = new Set((await Student.find().distinct('usn')).map((usn) => usn.toUpperCase()));
  const seen = new Set();
  const accepted = [];
  const duplicates = [];
  const invalid = [];
  for (const [index, raw] of req.body.students.entries()) {
    const usn = String(raw.usn || raw.USN || '').trim().toUpperCase();
    const name = String(raw.name || raw.Name || '').trim();
    const department = String(raw.department || raw.Department || '').trim();
    const semester = Number(raw.semester || raw.Semester);
    if (!usn || !name || !department || !Number.isInteger(semester) || semester < 1) {
      invalid.push({ row: index + 2, message: 'USN, name, department and a valid semester are required.' });
    } else if (existing.has(usn) || seen.has(usn)) {
      duplicates.push(usn);
    } else {
      seen.add(usn);
      accepted.push({
        usn, name, department, semester,
        email: String(raw.email || raw.Email || '').trim().toLowerCase(),
        subjects: String(raw.subjects || raw.Subjects || '').split(',').map((item) => item.trim().toUpperCase()).filter(Boolean),
      });
    }
  }
  if (invalid.length) return res.status(400).json({ message: `${invalid.length} row(s) are missing required student fields; no rows were imported.`, invalid: invalid.slice(0, 30) });
  const importedSubjectCodes = [...new Set(accepted.flatMap((student) => student.subjects))];
  if (importedSubjectCodes.length) {
    const knownCodes = new Set(await Subject.find({ code: { $in: importedSubjectCodes } }).distinct('code'));
    const unknownCodes = importedSubjectCodes.filter((code) => !knownCodes.has(code));
    if (unknownCodes.length) throw fail(400, `Unknown subject code(s) in import: ${unknownCodes.join(', ')}. No rows were imported.`);
  }
  if (accepted.length) await Student.insertMany(accepted, { ordered: true });
  await addActivity(`Imported ${accepted.length} student${accepted.length === 1 ? '' : 's'}.`, req.admin);
  res.status(201).json({ imported: accepted.length, duplicates, invalid: [] });
}));

router.get('/dashboard', asyncRoute(async (req, res) => {
  const today = new Date();
  const [students, classrooms, exams, allocatedStudents, upcoming, monthGroups] = await Promise.all([
    Student.countDocuments(),
    Classroom.countDocuments({ availability: 'available' }),
    Exam.countDocuments(),
    Allocation.distinct('student'),
    Exam.countDocuments({ date: { $gte: new Date(today.toDateString()) } }),
    Exam.aggregate([{ $match: { date: { $gte: new Date(new Date().getFullYear(), new Date().getMonth() - 5, 1) } } }, { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$date' } }, exams: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  const monthlyExams = Array.from({ length: 6 }, (_, index) => {
    const month = new Date(new Date().getFullYear(), new Date().getMonth() - 5 + index, 1);
    const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;
    return { month: month.toLocaleString('en', { month: 'short' }), exams: monthGroups.find((group) => group._id === key)?.exams || 0 };
  });
  const capacity = await Classroom.aggregate([{ $match: { availability: 'available' } }, { $group: { _id: null, total: { $sum: '$capacity' } } }]);
  res.json({ adminName: req.admin.name.split(' ')[0], students, classrooms, exams, allocatedStudents: allocatedStudents.length, upcomingExams: upcoming, availableSeats: capacity[0]?.total || 0, monthlyExams: monthGroups.length ? monthlyExams : [] });
}));

router.get('/activity', asyncRoute(async (req, res) => res.json({ items: await Activity.find().sort({ createdAt: -1 }).limit(10).lean() })));

function getRegisteredStudents(exam, subject) {
  return Student.find({ department: exam.department, semester: exam.semester, subjects: { $in: [subject.code, subject._id.toString()] } }).sort({ usn: 1 }).lean();
}

async function roomConflicts(roomIds, exam, exceptBatch) {
  const exclusion = Array.isArray(exceptBatch) ? { $nin: exceptBatch } : { $ne: exceptBatch || '' };
  const allocations = await Allocation.find({ room: { $in: roomIds }, allocationBatch: exclusion }).populate('exam', 'date startTime endTime');
  const conflicts = new Set(allocations.filter((allocation) => allocation.exam && sameDay(allocation.exam.date, exam.date) &&
    timeValue(exam.startTime) < timeValue(allocation.exam.endTime) &&
    timeValue(exam.endTime) > timeValue(allocation.exam.startTime)).map((allocation) => allocation.room.toString()));
  const assignedInvigilators = await Invigilator.find({ 'assignments.room': { $in: roomIds } })
    .populate('assignments.exam', 'date startTime endTime')
    .lean();
  for (const invigilator of assignedInvigilators) {
    for (const assignment of invigilator.assignments) {
      if (!roomIds.some((roomId) => roomId.toString() === assignment.room?.toString()) ||
        assignment.exam?._id.toString() === exam._id.toString()) continue;
      if (assignment.exam && sameDay(assignment.exam.date, exam.date) &&
        timeValue(exam.startTime) < timeValue(assignment.exam.endTime) &&
        timeValue(exam.endTime) > timeValue(assignment.exam.startTime)) {
        conflicts.add(assignment.room.toString());
      }
    }
  }
  return conflicts;
}

async function assertExamRoomAvailability(data, examId) {
  if (await Allocation.exists({ exam: examId })) {
    throw fail(409, 'This exam has a saved seating allocation. Delete or regenerate it before changing the exam schedule.');
  }
  const invigilators = await Invigilator.find({ 'assignments.exam': examId }).select('assignments');
  const roomIds = [...new Set(invigilators.flatMap((person) => person.assignments
    .filter((assignment) => assignment.exam?.toString() === examId)
    .map((assignment) => assignment.room.toString())))];
  if (!roomIds.length) return;
  const exam = { ...data, _id: new mongoose.Types.ObjectId(examId) };
  const conflicts = await roomConflicts(roomIds, exam, []);
  if (conflicts.size) throw fail(409, 'The updated exam time conflicts with another booking in its assigned room.');
}

async function buildPreview(examId, mode) {
  validateObjectId(examId, 'exam');
  const exam = await Exam.findById(examId).populate('subject');
  if (!exam) throw fail(404, 'Exam not found.');
  const allowedModes = ['mixed', 'separate', 'anti-copying'];
  if (!allowedModes.includes(mode)) throw fail(400, 'Choose a valid allocation mode.');
  const [students, availableRooms] = await Promise.all([
    getRegisteredStudents(exam, exam.subject),
    Classroom.find({ availability: 'available' }).sort({ roomNumber: 1 }).lean(),
  ]);
  const ownBatches = await Allocation.distinct('allocationBatch', { exam: exam._id });
  const ownBatchIds = ownBatches.map(String);
  const studentIds = students.map((student) => student._id);
  const blockedAssignments = await Allocation.find({ sessionKey: sessionKeyFor(exam), student: { $in: studentIds }, exam: { $ne: exam._id } }).select('student');
  const blockedStudents = new Set(blockedAssignments.map((assignment) => assignment.student.toString()));
  const conflicts = await roomConflicts(availableRooms.map((room) => room._id), exam, ownBatchIds);
  const unavailable = new Set(conflicts);
  return { exam, preview: makePreview(exam, exam.subject, students, availableRooms, mode, unavailable, blockedStudents), students, rooms: availableRooms };
}

router.post('/allocations/preview', asyncRoute(async (req, res) => {
  const { exam, preview } = await buildPreview(req.body.examId, req.body.mode);
  if (await Allocation.exists({ exam: exam._id })) preview.warnings.unshift('A seating plan already exists for this exam. Confirming will regenerate and replace it.');
  res.json(preview);
}));

router.get('/allocations', asyncRoute(async (req, res) => {
  const batches = await Allocation.aggregate([{ $group: { _id: '$allocationBatch', exam: { $first: '$exam' }, createdAt: { $max: '$createdAt' }, allocated: { $sum: 1 } } }, { $sort: { createdAt: -1 } }]);
  const ids = batches.map((item) => item.exam);
  const exams = await Exam.find({ _id: { $in: ids } }).select('name date session').lean();
  res.json({ items: batches.map((item) => ({ _id: item._id, exam: exams.find((exam) => exam._id.toString() === item.exam.toString()), createdAt: item.createdAt, allocated: item.allocated })) });
}));

router.get('/allocations/:id', asyncRoute(async (req, res) => {
  const batch = req.params.id;
  const seats = await Allocation.find({ allocationBatch: batch }).populate('exam', 'name date session startTime endTime').populate('student', 'usn name').populate('room', 'roomNumber building floor rows columns capacity').populate('subject', 'code name').sort({ room: 1, seatNumber: 1 }).lean();
  if (!seats.length) throw fail(404, 'Seating allocation not found.');
  const roomMap = new Map();
  for (const seat of seats) {
    const id = seat.room._id.toString();
    if (!roomMap.has(id)) roomMap.set(id, { ...seat.room, allocated: 0 });
    roomMap.get(id).allocated++;
  }
  const activeRooms = await Classroom.find({ availability: 'available' }).sort({ roomNumber: 1 }).lean();
  const conflicts = await roomConflicts(activeRooms.map((room) => room._id), seats[0].exam, [batch]);
  const rooms = activeRooms.filter((room) => !conflicts.has(room._id.toString())).map((room) => ({
    ...room,
    allocated: roomMap.get(room._id.toString())?.allocated || 0,
  }));
  for (const [id, room] of roomMap) if (!rooms.some((item) => item._id.toString() === id)) rooms.push(room);
  res.json({ _id: batch, exam: seats[0].exam, seats, rooms });
}));

router.post('/allocations', asyncRoute(async (req, res) => {
  if (req.body.confirm !== true) throw fail(400, 'Explicit confirmation is required to save a seating allocation.');
  const { exam, preview, students, rooms } = await buildPreview(req.body.examId, req.body.mode);
  if (!students.length) throw fail(422, 'No students registered for this exam were found. No allocation was saved.');
  if (preview.unallocated > 0) throw fail(422, `Insufficient seating: ${preview.unallocated} of ${preview.totalStudents} students have no seat. No allocation was saved.`);
  const batch = new mongoose.Types.ObjectId().toString();
  const sessionKey = sessionKeyFor(exam);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      await Allocation.deleteMany({ exam: exam._id }, { session });
      const roomMap = new Map(rooms.map((room) => [room.roomNumber, room]));
      const subject = exam.subject?._id || exam.subject;
      const records = preview.rooms.flatMap((room) => room.seats.filter((seat) => seat.student).map((seat) => ({
        exam: exam._id, student: seat.student._id, room: roomMap.get(room.roomNumber)._id,
        seatNumber: seat.seatNumber, row: seat.row, column: seat.column, subject,
        sessionKey, allocationBatch: batch, createdBy: req.admin._id,
      })));
      await Allocation.insertMany(records, { session, ordered: true });
      await addActivity(`Generated seating for ${exam.name} (${preview.allocated} students).`, req.admin, session);
    });
  } catch (error) {
    if (error.code === 11000) throw fail(409, 'A student or seat already has an allocation for this exam session. Reload the plan and try again.');
    if (error.code === 20 || /Transaction numbers are only allowed|does not support transactions/i.test(error.message || '')) throw fail(503, 'MongoDB transactions are required for safe allocation saving. Configure MongoDB as a replica set (MongoDB Atlas is already configured this way).');
    throw error;
  } finally { await session.endSession(); }
  res.status(201).json({ ...preview, allocationId: batch });
}));

router.delete('/allocations/:id', asyncRoute(async (req, res) => {
  const result = await Allocation.deleteMany({ allocationBatch: req.params.id });
  if (!result.deletedCount) throw fail(404, 'Seating allocation not found.');
  await addActivity(`Deleted seating allocation ${req.params.id}.`, req.admin);
  res.json({ deleted: result.deletedCount });
}));

router.put('/allocations/:id/seat', asyncRoute(async (req, res) => {
  validateObjectId(req.params.id, 'seat assignment');
  validateObjectId(req.body.roomId, 'classroom');
  const seatNumber = Number(req.body.seatNumber);
  if (!Number.isInteger(seatNumber) || seatNumber < 1) throw fail(400, 'Choose a valid seat number.');
  const assignment = await Allocation.findById(req.params.id).populate('exam', 'date startTime endTime');
  if (!assignment) throw fail(404, 'Seat assignment not found.');
  const room = await Classroom.findById(req.body.roomId);
  if (!room || room.availability !== 'available') throw fail(404, 'The selected classroom is not available.');
  if (seatNumber > room.capacity) throw fail(400, 'The selected seat is outside this classroom’s capacity.');
  const conflictingRooms = await roomConflicts([room._id], assignment.exam, [assignment.allocationBatch]);
  if (conflictingRooms.has(room._id.toString())) throw fail(409, 'This classroom is booked for an overlapping exam.');
  const occupied = await Allocation.exists({ sessionKey: assignment.sessionKey, room: room._id, seatNumber, _id: { $ne: assignment._id } });
  if (occupied) throw fail(409, 'That seat is already assigned in this exam session.');
  const updated = await Allocation.findByIdAndUpdate(assignment._id, { room: room._id, seatNumber, row: Math.floor((seatNumber - 1) / room.columns) + 1, column: ((seatNumber - 1) % room.columns) + 1 }, { new: true })
    .populate('student', 'name usn').populate('room', 'roomNumber building floor rows columns capacity').populate('subject', 'code name');
  await addActivity(`Reassigned ${updated.student.name} to ${room.roomNumber}, seat ${seatNumber}.`, req.admin);
  res.json(updated);
}));

router.post('/invigilators/:id/assign', asyncRoute(async (req, res) => {
  validateObjectId(req.params.id, 'invigilator');
  validateObjectId(req.body.examId, 'exam');
  validateObjectId(req.body.roomId, 'classroom');
  const [invigilator, exam, room] = await Promise.all([
    Invigilator.findById(req.params.id), Exam.findById(req.body.examId), Classroom.findById(req.body.roomId),
  ]);
  if (!invigilator || !exam || !room) throw fail(404, 'Invigilator, exam or classroom not found.');
  if (room.availability !== 'available') throw fail(409, 'This classroom is marked unavailable.');
  const conflicts = await roomConflicts([room._id], exam);
  if (conflicts.has(room._id.toString())) throw fail(409, 'This room is already booked for an overlapping exam.');
  const assigned = await Invigilator.find({ 'assignments.exam': exam._id }).select('_id assignments');
  const other = assigned.find((item) => item._id.toString() !== invigilator._id.toString());
  if (other?.assignments.some((assignment) => assignment.exam?.toString() === exam._id.toString() && assignment.room?.toString() === room._id.toString())) throw fail(409, 'Another invigilator is already assigned to this room and exam.');
  const duplicate = invigilator.assignments.some((assignment) => assignment.exam?.toString() === exam._id.toString() && assignment.room?.toString() === room._id.toString());
  if (!duplicate) {
    for (const assignment of invigilator.assignments) {
      const assignedExam = await Exam.findById(assignment.exam).select('date startTime endTime');
      if (assignedExam && sameDay(assignedExam.date, exam.date) && timeValue(exam.startTime) < timeValue(assignedExam.endTime) && timeValue(exam.endTime) > timeValue(assignedExam.startTime)) {
        throw fail(409, 'This invigilator already has an assignment during the selected exam time.');
      }
    }
    invigilator.assignments.push({ exam: exam._id, room: room._id });
  }
  await invigilator.save();
  res.json(await invigilator.populate('assignments.exam assignments.room'));
}));

router.delete('/invigilators/:id/assignments/:assignmentId', asyncRoute(async (req, res) => {
  validateObjectId(req.params.id, 'invigilator');
  validateObjectId(req.params.assignmentId, 'assignment');
  const invigilator = await Invigilator.findById(req.params.id);
  if (!invigilator) throw fail(404, 'Invigilator not found.');
  const before = invigilator.assignments.length;
  invigilator.assignments = invigilator.assignments.filter((assignment) => assignment._id.toString() !== req.params.assignmentId);
  if (invigilator.assignments.length === before) throw fail(404, 'Invigilator assignment not found.');
  await invigilator.save();
  res.json({ success: true });
}));

router.get('/reports', asyncRoute(async (req, res) => {
  const types = ['student-wise', 'classroom-wise', 'subject-wise', 'attendance', 'invigilator'];
  const type = String(req.query.type || '');
  if (!types.includes(type)) throw fail(400, 'Choose a valid report type.');
  const match = {};
  if (req.query.allocationId) {
    const batch = String(req.query.allocationId);
    match.allocationBatch = batch;
    if (!await Allocation.exists({ allocationBatch: batch })) throw fail(404, 'Allocation not found.');
  }
  let rows = [];
  if (type === 'invigilator') {
    const examIds = req.query.allocationId
      ? new Set((await Allocation.find(match).distinct('exam')).map(String))
      : null;
    const invigilators = await Invigilator.find().populate('assignments.exam', 'name date session').populate('assignments.room', 'roomNumber building floor').lean();
    rows = invigilators.flatMap((item) => item.assignments
      .filter((assignment) => !examIds || examIds.has(assignment.exam?._id.toString()))
      .map((assignment) => ({ Invigilator: item.name, Email: item.email || '', Exam: assignment.exam?.name || '', Date: assignment.exam?.date?.toISOString().slice(0, 10) || '', Room: assignment.room?.roomNumber || '', Building: assignment.room?.building || '' })));
  } else {
    const records = await Allocation.find(match).populate('exam', 'name date session').populate('student', 'name usn department semester').populate('room', 'roomNumber building floor').populate('subject', 'code name').lean();
    rows = records.map((record) => ({
      'Exam': record.exam?.name || '',
      'Date': record.exam?.date?.toISOString().slice(0, 10) || '',
      'Student name': record.student?.name || '',
      'USN': record.student?.usn || '',
      'Department': record.student?.department || '',
      'Semester': record.student?.semester || '',
      'Subject': record.subject?.code || '',
      'Room': record.room?.roomNumber || '',
      'Building': record.room?.building || '',
      'Floor': record.room?.floor ?? '',
      'Seat': record.seatNumber,
      'Row': record.row,
      'Column': record.column,
      'Attendance': '',
    }));
    if (type === 'classroom-wise') rows.sort((a, b) => String(a.Room).localeCompare(String(b.Room)) || a.Seat - b.Seat);
    if (type === 'subject-wise') rows.sort((a, b) => String(a.Subject).localeCompare(String(b.Subject)) || String(a.USN).localeCompare(String(b.USN)));
    if (type === 'attendance') rows = rows.map(({ Exam, Date, 'Student name': Name, USN, Subject, Room, Seat, Attendance }) => ({ Exam, Date, Name, USN, Subject, Room, Seat, Attendance }));
  }
  res.json({ type, rows });
}));

export default router;
