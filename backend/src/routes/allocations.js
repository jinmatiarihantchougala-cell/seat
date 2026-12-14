import express from 'express';
import mongoose from 'mongoose';
import Exam from '../models/Exam.js';
import Student from '../models/Student.js';
import Classroom from '../models/Classroom.js';
import Allocation from '../models/Allocation.js';
import { protectAdmin } from '../middleware/auth.js';
import { computeSeatAllocation, generateSeatCode } from '../services/allocationEngine.js';
import { createBulkNotifications, createNotification } from '../services/notify.js';

const router = express.Router();

router.use(protectAdmin);

async function prepareAllocationData(examId) {
  const exam = await Exam.findById(examId)
    .populate('subject', 'code name')
    .populate('rooms');

  if (!exam) {
    throw Object.assign(new Error('Exam not found'), { status: 404 });
  }

  // Fetch registered students for this exam's subject (or matching department & semester if registeredSubjects includes it)
  const students = await Student.find({
    $or: [
      { registeredSubjects: exam.subject._id },
      { department: exam.department, semester: exam.semester },
    ],
  }).sort({ usn: 1 });

  // Use rooms assigned to the exam, or all available classrooms if none specifically assigned
  let rooms = exam.rooms && exam.rooms.length > 0
    ? exam.rooms.filter((r) => r.isAvailable)
    : await Classroom.find({ isAvailable: true }).sort({ building: 1, roomNumber: 1 });

  // Check if any seats in these rooms are already occupied on the same date + session by OTHER exams
  const otherAllocations = await Allocation.find({
    date: exam.date,
    session: exam.session,
    exam: { $ne: exam._id },
    classroom: { $in: rooms.map((r) => r._id) },
  });

  const existingOccupiedKeys = otherAllocations.map(
    (a) => `${a.classroom}-${a.row}-${a.col}`
  );

  const studentsWithExam = students.map((s) => ({
    studentId: String(s._id),
    usn: s.usn,
    studentName: s.name,
    department: s.department,
    semester: s.semester,
    examId: String(exam._id),
    examName: exam.name,
    subjectId: String(exam.subject._id),
    subjectCode: exam.subject.code,
    subjectName: exam.subject.name,
    date: exam.date,
    session: exam.session,
  }));

  return { exam, rooms, studentsWithExam, existingOccupiedKeys };
}

// POST /api/allocations/preview
router.post('/preview', async (req, res) => {
  try {
    const { examId, mode = 'mixed' } = req.body;
    if (!examId) {
      return res.status(400).json({ message: 'Exam ID is required' });
    }

    const { exam, rooms, studentsWithExam, existingOccupiedKeys } =
      await prepareAllocationData(examId);

    const existingCount = await Allocation.countDocuments({ exam: exam._id });

    const result = computeSeatAllocation({
      studentsWithExam,
      rooms,
      mode,
      existingOccupiedKeys,
    });

    res.json({
      exam: {
        _id: exam._id,
        name: exam.name,
        date: exam.date,
        session: exam.session,
        subject: exam.subject,
      },
      mode,
      alreadyAllocated: existingCount > 0,
      existingCount,
      ...result,
    });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message || 'Failed to preview allocation' });
  }
});

// POST /api/allocations/confirm
router.post('/confirm', async (req, res) => {
  try {
    const { examId, mode = 'mixed', confirmRegenerate = false } = req.body;
    if (!examId) {
      return res.status(400).json({ message: 'Exam ID is required' });
    }

    const existingCount = await Allocation.countDocuments({ exam: examId });
    if (existingCount > 0 && !confirmRegenerate) {
      return res.status(409).json({
        requiresConfirmation: true,
        message: 'Allocations already exist for this exam. Please confirm regeneration.',
      });
    }

    const { exam, rooms, studentsWithExam, existingOccupiedKeys } =
      await prepareAllocationData(examId);

    const result = computeSeatAllocation({
      studentsWithExam,
      rooms,
      mode,
      existingOccupiedKeys,
    });

    if (result.allocations.length === 0) {
      return res.status(400).json({
        message: result.warnings[0] || 'No allocations could be generated',
        warnings: result.warnings,
      });
    }

    const docs = result.allocations.map((a) => ({
      exam: exam._id,
      classroom: a.classroomId,
      student: a.studentId,
      subject: a.subjectId,
      date: exam.date,
      session: exam.session,
      row: a.row,
      col: a.col,
      seatNumber: a.seatNumber,
    }));

    // Attempt MongoDB transaction; fall back to sequential atomic operations if standalone MongoDB
    let usedTransaction = false;
    try {
      const session = await mongoose.startSession();
      await session.withTransaction(async () => {
        await Allocation.deleteMany({ exam: exam._id }, { session });
        await Allocation.insertMany(docs, { session });
        await Exam.findByIdAndUpdate(exam._id, { status: 'Allocated' }, { session });
      });
      await session.endSession();
      usedTransaction = true;
    } catch (txErr) {
      // Standalone MongoDB does not support multi-document transactions (code 20 / IllegalOperation)
      if (!usedTransaction) {
        await Allocation.deleteMany({ exam: exam._id });
        await Allocation.insertMany(docs);
        await Exam.findByIdAndUpdate(exam._id, { status: 'Allocated' });
      } else {
        throw txErr;
      }
    }

    // Send notifications to allocated students & admin
    await createBulkNotifications(
      result.allocations.map((a) => ({
        userType: 'student',
        userId: a.studentId,
        type: 'seating',
        title: `Seat Allocated: ${exam.name}`,
        message: `Room ${a.roomNumber} (${a.building}, ${a.floor}) • Seat ${a.seatNumber} on ${exam.date}. Your hall ticket is ready.`,
        link: '/seat-finder',
      }))
    );

    await createNotification({
      userType: 'admin',
      type: 'seating',
      title: result.hasInsufficientCapacity
        ? `Allocation Capacity Warning: ${exam.name}`
        : `Allocation Completed: ${exam.name}`,
      message: result.hasInsufficientCapacity
        ? `Allocated ${docs.length} seats, but ${result.unallocatedStudents.length} student(s) could not be seated.`
        : `Successfully allocated ${docs.length} seats for ${exam.name} (${exam.date}).`,
      link: '/allocation',
    });

    res.status(201).json({
      message: `Successfully allocated ${docs.length} seats`,
      allocatedCount: docs.length,
      unallocatedCount: result.unallocatedStudents.length,
      warnings: result.warnings,
      hasInsufficientCapacity: result.hasInsufficientCapacity,
    });
  } catch (error) {
    res.status(error.status || 500).json({ message: error.message || 'Failed to confirm allocation' });
  }
});

// GET /api/allocations
router.get('/', async (req, res) => {
  try {
    const { examId, classroomId, date, session } = req.query;
    const filter = {};
    if (examId) filter.exam = examId;
    if (classroomId) filter.classroom = classroomId;
    if (date) filter.date = date;
    if (session) filter.session = session;

    const allocations = await Allocation.find(filter)
      .populate('student', 'usn name department semester email')
      .populate('subject', 'code name')
      .populate('classroom', 'roomNumber building floor rows columns capacity unavailableSeats')
      .populate('exam', 'name date session startTime endTime')
      .sort({ 'classroom.roomNumber': 1, row: 1, col: 1 });

    res.json(allocations);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch allocations' });
  }
});

// PUT /api/allocations/:id/reassign
router.put('/:id/reassign', async (req, res) => {
  try {
    const { classroomId, row, col } = req.body;
    if (!classroomId || !row || !col) {
      return res.status(400).json({ message: 'Classroom, row, and column are required' });
    }

    const allocation = await Allocation.findById(req.params.id);
    if (!allocation) {
      return res.status(404).json({ message: 'Allocation not found' });
    }

    const classroom = await Classroom.findById(classroomId);
    if (!classroom) {
      return res.status(404).json({ message: 'Classroom not found' });
    }

    if (row < 1 || row > classroom.rows || col < 1 || col > classroom.columns) {
      return res.status(400).json({ message: 'Seat coordinates are out of classroom bounds' });
    }

    const isUnavailable = (classroom.unavailableSeats || []).some(
      (s) => s.row === Number(row) && s.col === Number(col)
    );
    if (isUnavailable) {
      return res.status(400).json({ message: 'Target seat is marked as unavailable' });
    }

    const seatTaken = await Allocation.findOne({
      _id: { $ne: allocation._id },
      classroom: classroomId,
      date: allocation.date,
      session: allocation.session,
      row: Number(row),
      col: Number(col),
    });

    if (seatTaken) {
      return res.status(409).json({ message: 'Target seat is already occupied in this session' });
    }

    allocation.classroom = classroomId;
    allocation.row = Number(row);
    allocation.col = Number(col);
    allocation.seatNumber = generateSeatCode(Number(row), Number(col));
    await allocation.save();

    const updated = await Allocation.findById(allocation._id)
      .populate('student', 'usn name department semester')
      .populate('subject', 'code name')
      .populate('exam', 'name date session')
      .populate('classroom', 'roomNumber building floor rows columns');

    await createNotification({
      userType: 'student',
      userId: allocation.student,
      type: 'seating',
      title: `Seat Changed: ${updated.exam?.name || 'Exam'}`,
      message: `Your seat has been reassigned to Room ${updated.classroom.roomNumber} (${updated.classroom.building}, ${updated.classroom.floor}) • Seat ${updated.seatNumber}.`,
      link: '/seat-finder',
    });

    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to reassign seat' });
  }
});

// PATCH /api/allocations/:id/attendance
router.patch('/:id/attendance', async (req, res) => {
  try {
    const { attendance } = req.body;
    if (!['Pending', 'Present', 'Absent'].includes(attendance)) {
      return res.status(400).json({ message: 'Attendance must be Pending, Present, or Absent' });
    }

    const updated = await Allocation.findByIdAndUpdate(
      req.params.id,
      { attendance },
      { new: true, runValidators: true }
    )
      .populate('student', 'usn name department semester')
      .populate('subject', 'code name')
      .populate('classroom', 'roomNumber building floor rows columns');

    if (!updated) {
      return res.status(404).json({ message: 'Allocation not found' });
    }

    res.json(updated);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to update attendance' });
  }
});

export default router;
