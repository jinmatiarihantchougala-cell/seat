import express from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import Student from '../models/Student.js';
import Exam from '../models/Exam.js';
import Allocation from '../models/Allocation.js';
import Attendance from '../models/Attendance.js';
import { protectStudent } from '../middleware/auth.js';
import { getMinAttendancePct } from '../services/notify.js';

const router = express.Router();

function signStudentToken(id) {
  const secret = process.env.JWT_SECRET || 'dev_secret_key_change_in_prod';
  return jwt.sign({ id, role: 'student' }, secret, { expiresIn: '7d' });
}

// POST /api/public/student-login (USN + Password or USN + Name for legacy/unpassworded records)
router.post('/student-login', async (req, res) => {
  try {
    const { usn, name, password } = req.body;
    if (!usn) {
      return res.status(400).json({ message: 'USN is required' });
    }

    const student = await Student.findOne({ usn: String(usn).toUpperCase().trim() }).select('+password');
    if (!student) {
      return res.status(404).json({ message: 'No student found with that USN' });
    }

    if (student.password) {
      if (password) {
        const ok = await bcrypt.compare(String(password), student.password);
        if (!ok) {
          return res.status(401).json({ message: 'Invalid USN or password' });
        }
      } else if (name) {
        if (!student.name.toLowerCase().includes(String(name).trim().toLowerCase())) {
          return res.status(401).json({ message: 'Student name or password does not match' });
        }
      } else {
        return res.status(400).json({ message: 'Password or Student Name is required' });
      }
    } else if (name) {
      if (!student.name.toLowerCase().includes(String(name).trim().toLowerCase())) {
        return res.status(401).json({ message: 'Student name does not match the entered USN' });
      }
    }

    const token = signStudentToken(student._id);
    res.json({
      token,
      student: {
        id: student._id,
        usn: student.usn,
        name: student.name,
        department: student.department,
        semester: student.semester,
        email: student.email,
        mustChangePassword: Boolean(student.mustChangePassword),
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Student login failed' });
  }
});

// POST /api/public/student-change-password
router.post('/student-change-password', protectStudent, async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters' });
    }
    const hashed = await bcrypt.hash(String(newPassword), 10);
    await Student.findByIdAndUpdate(req.student._id, {
      $set: { password: hashed, mustChangePassword: false },
    });
    res.json({ message: 'Password updated successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to update password' });
  }
});

// GET /api/public/exams - list exams for student dashboard & live schedule
router.get('/exams', async (_req, res) => {
  try {
    const exams = await Exam.find({})
      .select('name date session startTime endTime subject status department semester rooms')
      .populate('subject', 'code name')
      .populate('rooms', 'roomNumber building floor')
      .sort({ date: 1, startTime: 1 });
    res.json(exams);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load exams' });
  }
});

// GET /api/public/student-dashboard?name=...&usn=...
// Privacy: Returns ONLY the requesting student's own profile, allocations, and matching exams.
router.get('/student-dashboard', async (req, res) => {
  try {
    const { usn, name } = req.query;
    if (!usn) {
      return res.status(400).json({ message: 'Please enter your USN' });
    }

    const student = await Student.findOne({ usn: String(usn).toUpperCase().trim() })
      .select('usn name department semester email registeredSubjects');

    if (!student) {
      return res.status(404).json({ message: 'No student found with that USN' });
    }

    if (name && !student.name.toLowerCase().includes(String(name).trim().toLowerCase())) {
      return res.status(404).json({ message: 'Student name does not match the entered USN' });
    }

    const [allocations, matchingExams, attendanceRecords, minAttendancePct] = await Promise.all([
      Allocation.find({ student: student._id })
        .populate('exam', 'name date session startTime endTime department semester status subject')
        .populate('classroom', 'roomNumber building floor rows columns unavailableSeats')
        .sort({ date: 1 }),
      Exam.find({
        $or: [
          { subject: { $in: student.registeredSubjects || [] } },
          { department: student.department, semester: student.semester },
        ],
      })
        .populate('subject', 'code name')
        .populate('rooms', 'roomNumber building floor')
        .sort({ date: 1, startTime: 1 }),
      Attendance.find({ student: student._id }).populate('subject', 'code name'),
      getMinAttendancePct(),
    ]);

    // Compute subject-wise attendance & exam eligibility
    const subAttMap = new Map();
    for (const rec of attendanceRecords) {
      if (!rec.subject) continue;
      const k = String(rec.subject._id);
      if (!subAttMap.has(k)) {
        subAttMap.set(k, {
          subjectId: k,
          code: rec.subject.code,
          name: rec.subject.name,
          attended: 0,
          total: 0,
        });
      }
      const st = subAttMap.get(k);
      st.total += 1;
      if (rec.status === 'present') st.attended += 1;
    }

    const subjectAttendance = Array.from(subAttMap.values()).map((s) => {
      const pct = s.total > 0 ? Math.round((s.attended / s.total) * 100) : 0;
      const isShortage = s.total > 0 && pct < minAttendancePct;
      const classesNeeded =
        isShortage && minAttendancePct < 100
          ? Math.max(1, Math.ceil((minAttendancePct * s.total - 100 * s.attended) / (100 - minAttendancePct)))
          : 0;
      return { ...s, pct, isShortage, classesNeeded };
    });

    const attBySubjectId = new Map(subjectAttendance.map((s) => [s.subjectId, s]));
    const shortageSubjects = subjectAttendance.filter((s) => s.isShortage);
    const overallEligible = shortageSubjects.length === 0;

    const allocByExamId = new Map(
      allocations.map((a) => [String(a.exam?._id), a])
    );

    // Fetch occupied seat coordinates (row, col only - zero PII) for allocated rooms
    const roomExamPairs = allocations
      .filter((a) => a.exam?._id && a.classroom?._id)
      .map((a) => ({ exam: a.exam._id, classroom: a.classroom._id }));

    const occupiedByExamRoom = new Map();
    if (roomExamPairs.length > 0) {
      const roomAllocs = await Allocation.find({
        $or: roomExamPairs,
      }).select('exam classroom row col');
      for (const ra of roomAllocs) {
        const key = `${ra.exam}-${ra.classroom}`;
        if (!occupiedByExamRoom.has(key)) occupiedByExamRoom.set(key, []);
        occupiedByExamRoom.get(key).push({ row: ra.row, col: ra.col });
      }
    }

    const examCards = matchingExams.map((ex) => {
      const alloc = allocByExamId.get(String(ex._id));
      const occKey = alloc ? `${ex._id}-${alloc.classroom?._id}` : null;
      const subId = String(ex.subject?._id || ex.subject || '');
      const subAtt = attBySubjectId.get(subId);
      const isEligible = subAtt ? !subAtt.isShortage : overallEligible;
      return {
        examId: ex._id,
        examName: ex.name,
        date: ex.date,
        startTime: ex.startTime,
        endTime: ex.endTime,
        session: ex.session,
        department: ex.department,
        semester: ex.semester,
        status: alloc ? 'Allocated' : ex.status,
        isEligible,
        subjectAttendancePct: subAtt ? subAtt.pct : null,
        seat: alloc
          ? {
              seatNumber: alloc.seatNumber,
              row: alloc.row,
              col: alloc.col,
            }
          : null,
        occupiedSeats: occKey ? occupiedByExamRoom.get(occKey) || [] : [],
        classroom: alloc?.classroom
          ? {
              roomNumber: alloc.classroom.roomNumber,
              building: alloc.classroom.building,
              floor: alloc.classroom.floor,
              rows: alloc.classroom.rows,
              columns: alloc.classroom.columns,
            }
          : ex.rooms?.[0]
          ? {
              roomNumber: ex.rooms.map((r) => r.roomNumber).join(', '),
              building: ex.rooms[0].building,
              floor: ex.rooms[0].floor,
              rows: 0,
              columns: 0,
            }
          : null,
      };
    });

    // Also include any allocations for exams outside dept/sem if manually assigned
    for (const alloc of allocations) {
      const exId = String(alloc.exam?._id);
      if (!examCards.some((c) => String(c.examId) === exId)) {
        examCards.push({
          examId: alloc.exam._id,
          examName: alloc.exam.name,
          date: alloc.exam.date,
          startTime: alloc.exam.startTime,
          endTime: alloc.exam.endTime,
          session: alloc.exam.session,
          department: alloc.exam.department,
          semester: alloc.exam.semester,
          status: 'Allocated',
          seat: {
            seatNumber: alloc.seatNumber,
            row: alloc.row,
            col: alloc.col,
          },
          classroom: {
            roomNumber: alloc.classroom.roomNumber,
            building: alloc.classroom.building,
            floor: alloc.classroom.floor,
            rows: alloc.classroom.rows,
            columns: alloc.classroom.columns,
          },
        });
      }
    }

    const notifications = [
      {
        id: `student-${student._id}`,
        title: 'Student Registration & Profile Active',
        message: `${student.name} (${student.usn}) • ${student.department} Semester ${student.semester} (${student.email})`,
        timestamp: student.updatedAt || student.createdAt,
        type: 'info',
      },
      ...examCards.map((c) => ({
        id: `exam-${c.examId}`,
        title: c.seat ? `Seat Allocated: ${c.examName}` : `Exam Scheduled: ${c.examName}`,
        message: c.seat
          ? `Room ${c.classroom?.roomNumber} (${c.classroom?.building}, ${c.classroom?.floor}) • Seat ${c.seat.seatNumber} • ${c.date} ${c.startTime}–${c.endTime} (${c.session})`
          : `${c.date} • ${c.startTime}–${c.endTime} (${c.session}) • ${c.classroom ? `Room ${c.classroom.roomNumber}` : 'Room pending'}`,
        timestamp: new Date().toISOString(),
        type: c.seat ? 'success' : 'info',
      })),
    ];

    res.json({
      student: {
        name: student.name,
        usn: student.usn,
        department: student.department,
        semester: student.semester,
        email: student.email,
      },
      exams: examCards,
      notifications,
      eligibility: {
        overallEligible,
        minAttendancePct,
        shortageCount: shortageSubjects.length,
        subjects: subjectAttendance,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load student dashboard' });
  }
});

// GET /api/public/seat-finder?name=...&usn=...&examId=...
router.get('/seat-finder', async (req, res) => {
  try {
    const { usn, name, examId } = req.query;
    if (!usn || !examId) {
      return res.status(400).json({ message: 'Please enter your name, USN, and select an exam' });
    }

    const student = await Student.findOne({ usn: String(usn).toUpperCase().trim() }).select('usn name department semester');
    if (!student) {
      return res.status(404).json({ message: 'No student found with that USN' });
    }

    if (name && !student.name.toLowerCase().includes(String(name).trim().toLowerCase())) {
      return res.status(404).json({ message: 'Student name does not match the entered USN' });
    }

    const allocation = await Allocation.findOne({
      student: student._id,
      exam: examId,
    })
      .populate('exam', 'name date session startTime endTime')
      .populate('classroom', 'roomNumber building floor rows columns unavailableSeats');

    if (!allocation) {
      return res.status(404).json({
        message: 'No seat allocation found for this USN in the selected exam',
      });
    }

    res.json({
      student: {
        name: student.name,
        usn: student.usn,
        department: student.department,
        semester: student.semester,
      },
      exam: {
        name: allocation.exam.name,
        date: allocation.exam.date,
        session: allocation.exam.session,
        startTime: allocation.exam.startTime,
        endTime: allocation.exam.endTime,
      },
      seat: {
        seatNumber: allocation.seatNumber,
        row: allocation.row,
        col: allocation.col,
      },
      classroom: {
        roomNumber: allocation.classroom.roomNumber,
        building: allocation.classroom.building,
        floor: allocation.classroom.floor,
        rows: allocation.classroom.rows,
        columns: allocation.classroom.columns,
        unavailableSeats: allocation.classroom.unavailableSeats || [],
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to find seat' });
  }
});

export default router;
