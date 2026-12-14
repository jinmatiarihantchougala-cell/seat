import express from 'express';
import Exam from '../models/Exam.js';
import Student from '../models/Student.js';
import Allocation from '../models/Allocation.js';
import { protectAdmin } from '../middleware/auth.js';
import { createBulkNotifications, createNotification } from '../services/notify.js';

const router = express.Router();

router.use(protectAdmin);

// Helper: check room booking conflicts for a date + session
async function findRoomConflicts(rooms, date, session, excludeExamId = null) {
  if (!Array.isArray(rooms) || rooms.length === 0) return [];
  const query = {
    date,
    session,
    rooms: { $in: rooms },
  };
  if (excludeExamId) {
    query._id = { $ne: excludeExamId };
  }
  const conflictingExams = await Exam.find(query).populate('rooms', 'roomNumber');
  const conflicts = [];
  const roomSet = new Set(rooms.map((r) => String(r)));

  for (const exam of conflictingExams) {
    for (const room of exam.rooms) {
      if (roomSet.has(String(room._id))) {
        conflicts.push({
          roomNumber: room.roomNumber,
          examName: exam.name,
        });
      }
    }
  }
  return conflicts;
}

// GET /api/exams
router.get('/', async (req, res) => {
  try {
    const { search, department, semester, date, session } = req.query;
    const filter = {};
    if (department) filter.department = department;
    if (semester) filter.semester = Number(semester);
    if (date) filter.date = date;
    if (session) filter.session = session;
    if (search) {
      filter.name = { $regex: search, $options: 'i' };
    }
    const exams = await Exam.find(filter)
      .populate('subject', 'code name')
      .populate('rooms', 'roomNumber building floor capacity')
      .sort({ date: 1, startTime: 1 });
    res.json(exams);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch exams' });
  }
});

// POST /api/exams
router.post('/', async (req, res) => {
  try {
    const { name, date, subject, department, semester, startTime, endTime, session, rooms } = req.body;
    if (!name || !date || !subject || !department || !semester || !startTime || !endTime || !session) {
      return res.status(400).json({ message: 'All exam fields are required' });
    }

    const conflicts = await findRoomConflicts(rooms, date, session);
    if (conflicts.length > 0) {
      const details = conflicts.map((c) => `${c.roomNumber} (booked for ${c.examName})`).join(', ');
      return res.status(409).json({
        message: `Room booking conflict on ${date} (${session}): ${details}`,
      });
    }

    const exam = await Exam.create({
      name,
      date,
      subject,
      department,
      semester: Number(semester),
      startTime,
      endTime,
      session,
      rooms: rooms || [],
    });

    const populated = await Exam.findById(exam._id)
      .populate('subject', 'code name')
      .populate('rooms', 'roomNumber building floor capacity');

    // Notify matching students & admin
    const matchingStudents = await Student.find({
      $or: [
        { registeredSubjects: subject },
        { department, semester: Number(semester) },
      ],
    }).select('_id');

    if (matchingStudents.length > 0) {
      await createBulkNotifications(
        matchingStudents.map((st) => ({
          userType: 'student',
          userId: st._id,
          type: 'exams',
          title: `New Exam Scheduled: ${name}`,
          message: `${date} • ${startTime}–${endTime} (${session})`,
          link: '/seat-finder',
        }))
      );
    }
    await createNotification({
      userType: 'admin',
      type: 'exams',
      title: `Exam Scheduled: ${name}`,
      message: `${department} Sem ${semester} on ${date} (${session})`,
      link: '/exams',
    });

    res.status(201).json(populated);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to create exam' });
  }
});

// PUT /api/exams/:id
router.put('/:id', async (req, res) => {
  try {
    const { name, date, subject, department, semester, startTime, endTime, session, rooms, status } = req.body;

    if (rooms && date && session) {
      const conflicts = await findRoomConflicts(rooms, date, session, req.params.id);
      if (conflicts.length > 0) {
        const details = conflicts.map((c) => `${c.roomNumber} (booked for ${c.examName})`).join(', ');
        return res.status(409).json({
          message: `Room booking conflict on ${date} (${session}): ${details}`,
        });
      }
    }

    const exam = await Exam.findByIdAndUpdate(
      req.params.id,
      {
        name,
        date,
        subject,
        department,
        semester: Number(semester),
        startTime,
        endTime,
        session,
        rooms: rooms || [],
        status,
      },
      { new: true, runValidators: true }
    )
      .populate('subject', 'code name')
      .populate('rooms', 'roomNumber building floor capacity');

    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }

    const matchingStudents = await Student.find({
      $or: [
        { registeredSubjects: exam.subject?._id || exam.subject },
        { department: exam.department, semester: exam.semester },
      ],
    }).select('_id');

    if (matchingStudents.length > 0) {
      await createBulkNotifications(
        matchingStudents.map((st) => ({
          userType: 'student',
          userId: st._id,
          type: 'exams',
          title: `Exam Updated: ${exam.name}`,
          message: `${exam.date} • ${exam.startTime}–${exam.endTime} (${exam.session})`,
          link: '/seat-finder',
        }))
      );
    }

    res.json(exam);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to update exam' });
  }
});

// DELETE /api/exams/:id
router.delete('/:id', async (req, res) => {
  try {
    const exam = await Exam.findByIdAndDelete(req.params.id);
    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }
    await Allocation.deleteMany({ exam: req.params.id });
    res.json({ message: 'Exam and its allocations deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete exam' });
  }
});

export default router;
