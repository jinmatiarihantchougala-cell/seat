import express from 'express';
import bcrypt from 'bcryptjs';
import Student from '../models/Student.js';
import Subject from '../models/Subject.js';
import Exam from '../models/Exam.js';
import Classroom from '../models/Classroom.js';
import Allocation from '../models/Allocation.js';
import { protectAdmin } from '../middleware/auth.js';
import { autoAllocateForStudents } from '../services/autoAllocate.js';
import { computeSeatAllocation } from '../services/allocationEngine.js';
import { createBulkNotifications, createNotification } from '../services/notify.js';

const router = express.Router();

router.use(protectAdmin);

// GET /api/students
router.get('/', async (req, res) => {
  try {
    const { search, department, semester } = req.query;
    const filter = {};
    if (department) filter.department = department;
    if (semester) filter.semester = Number(semester);
    if (search) {
      filter.$or = [
        { usn: { $regex: search, $options: 'i' } },
        { name: { $regex: search, $options: 'i' } },
      ];
    }
    const students = await Student.find(filter)
      .populate('registeredSubjects', 'code name')
      .sort({ usn: 1 });
    res.json(students);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch students' });
  }
});

// POST /api/students
router.post('/', async (req, res) => {
  try {
    const { usn, name, department, semester, email, registeredSubjects } = req.body;
    if (!usn || !name || !department || !semester || !email) {
      return res.status(400).json({ message: 'USN, name, department, semester, and email are required' });
    }
    const existing = await Student.findOne({ usn: usn.toUpperCase().trim() });
    if (existing) {
      return res.status(409).json({ message: `Student with USN ${usn.toUpperCase()} already exists` });
    }
    const student = await Student.create({
      usn,
      name,
      department,
      semester: Number(semester),
      email,
      registeredSubjects: registeredSubjects || [],
    });
    const autoAlloc = await autoAllocateForStudents([student]);
    const populated = await student.populate('registeredSubjects', 'code name');
    res.status(201).json({
      ...populated.toObject(),
      autoAllocatedCount: autoAlloc.allocatedCount,
      allocationWarnings: autoAlloc.warnings,
    });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to create student' });
  }
});

// POST /api/students/import (Excel/CSV parsed rows from frontend)
router.post('/import', async (req, res) => {
  try {
    const { students } = req.body;
    if (!Array.isArray(students) || students.length === 0) {
      return res.status(400).json({ message: 'No student records provided for import' });
    }

    const allSubjects = await Subject.find({});
    const subjectByCode = new Map(allSubjects.map((s) => [s.code.toUpperCase(), s._id]));

    const existingStudents = await Student.find({}, 'usn');
    const existingUsns = new Set(existingStudents.map((s) => s.usn.toUpperCase()));
    const seenInBatch = new Set();

    const toInsert = [];
    const duplicates = [];
    const invalid = [];
    const skippedReport = [];
    const tempPasswordPlain = 'Student@123';
    const tempPasswordHash = await bcrypt.hash(tempPasswordPlain, 10);

    for (let i = 0; i < students.length; i++) {
      const rawRow = students[i] || {};
      const norm = {};
      for (const [k, v] of Object.entries(rawRow)) {
        norm[String(k).toLowerCase().replace(/[^a-z0-9]/g, '')] = v;
      }

      const usn = String(
        norm.usn ?? norm.regno ?? norm.rollno ?? norm.studentid ?? norm.universityseatnumber ?? ''
      )
        .toUpperCase()
        .trim();
      const name = String(
        norm.name ?? norm.studentname ?? norm.fullname ?? norm.student ?? ''
      ).trim();
      const department = String(
        norm.department ?? norm.dept ?? norm.branch ?? norm.course ?? 'CSE'
      ).trim() || 'CSE';

      const rawSem = norm.semester ?? norm.sem ?? '1';
      const parsedSem = parseInt(String(rawSem).replace(/\D/g, ''), 10);
      const semester = parsedSem >= 1 && parsedSem <= 10 ? parsedSem : 1;

      const rawEmail = String(norm.email ?? norm.mail ?? norm.emailid ?? '').toLowerCase().trim();
      const email = rawEmail || (usn ? `${usn.toLowerCase()}@student.edu` : '');

      if (!usn || !name) {
        const reason = 'Missing USN or Name';
        invalid.push({ row: i + 1, usn: usn || 'N/A', reason });
        skippedReport.push({ row: i + 1, usn: usn || 'N/A', name: name || '', status: 'Error', reason });
        continue;
      }
      if (existingUsns.has(usn) || seenInBatch.has(usn)) {
        const reason = existingUsns.has(usn) ? 'Duplicate USN already in database' : 'Duplicate USN in uploaded file';
        duplicates.push(usn);
        skippedReport.push({ row: i + 1, usn, name, status: 'Duplicate', reason });
        continue;
      }
      seenInBatch.add(usn);

      // Parse registeredSubjects if provided as comma-separated codes
      let subjectIds = [];
      const rawSubjects = norm.registeredsubjects ?? norm.subjects ?? norm.subject ?? norm.subjectcodes ?? '';
      if (typeof rawSubjects === 'string' && rawSubjects.trim()) {
        const codes = rawSubjects.split(',').map((c) => c.trim().toUpperCase());
        subjectIds = codes.map((c) => subjectByCode.get(c)).filter(Boolean);
      } else if (Array.isArray(rawSubjects)) {
        subjectIds = rawSubjects;
      }

      toInsert.push({
        usn,
        name,
        department,
        semester,
        email,
        registeredSubjects: subjectIds,
        password: tempPasswordHash,
        mustChangePassword: true,
      });
    }

    let inserted = [];
    let autoAlloc = { allocatedCount: 0, warnings: [] };
    const skipAutoAllocate = Boolean(req.body.skipAutoAllocate);
    if (toInsert.length > 0) {
      inserted = await Student.insertMany(toInsert, { ordered: false });
      if (!skipAutoAllocate) {
        try {
          autoAlloc = await autoAllocateForStudents(inserted);
        } catch (allocErr) {
          autoAlloc = { allocatedCount: 0, warnings: [allocErr.message || 'Auto-allocation skipped'] };
        }
      }
    }

    await createNotification({
      userType: 'admin',
      type: 'system',
      title: 'Student Import Finished',
      message: `Imported ${inserted.length} student(s). Skipped ${skippedReport.length} row(s).`,
      link: '/import-students',
    });

    res.status(201).json({
      message: `Imported ${inserted.length} students`,
      importedCount: inserted.length,
      importedStudentIds: inserted.map((s) => s._id),
      tempPassword: tempPasswordPlain,
      autoAllocatedCount: autoAlloc.allocatedCount,
      allocationWarnings: autoAlloc.warnings,
      duplicateCount: duplicates.length,
      duplicates,
      invalidCount: invalid.length,
      invalid,
      skippedReport,
    });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to import students' });
  }
});

// POST /api/students/allocate-batch (Allocate classrooms for imported students)
router.post('/allocate-batch', async (req, res) => {
  try {
    const {
      studentIds = [],
      examId,
      mode = 'mixed',
      classroomOverrides = {}, // { [usn]: roomNumber }
      previewOnly = true,
    } = req.body;

    if (!examId) {
      return res.status(400).json({ message: 'Please select an exam' });
    }
    if (!Array.isArray(studentIds) || studentIds.length === 0) {
      return res.status(400).json({ message: 'No imported students provided for allocation' });
    }

    const [exam, students, allRooms] = await Promise.all([
      Exam.findById(examId).populate('subject', 'code name').populate('rooms'),
      Student.find({ _id: { $in: studentIds } }).sort({ usn: 1 }),
      Classroom.find({ isAvailable: true }).sort({ building: 1, roomNumber: 1 }),
    ]);

    if (!exam) return res.status(404).json({ message: 'Exam not found' });

    const existingAllocs = await Allocation.find({
      date: exam.date,
      session: exam.session,
    });
    const existingOccupiedSet = new Set(
      existingAllocs.map((a) => `${a.classroom}-${a.row}-${a.col}`)
    );
    const alreadySeatedStudentIds = new Set(existingAllocs.map((a) => String(a.student)));

    const roomByNumber = new Map(allRooms.map((r) => [r.roomNumber.toUpperCase(), r]));
    const defaultRooms =
      exam.rooms && exam.rooms.length > 0
        ? exam.rooms.filter((r) => r.isAvailable)
        : allRooms;

    const directAllocations = [];
    const remainingStudents = [];

    // Step 1: Respect explicit Classroom column overrides from Excel/CSV first
    for (const s of students) {
      if (alreadySeatedStudentIds.has(String(s._id))) continue;
      const requestedRoom = classroomOverrides[s.usn]
        ? roomByNumber.get(String(classroomOverrides[s.usn]).toUpperCase().trim())
        : null;

      if (requestedRoom) {
        const result = computeSeatAllocation({
          studentsWithExam: [
            {
              studentId: String(s._id),
              usn: s.usn,
              studentName: s.name,
              subjectId: String(exam.subject._id),
              subjectCode: exam.subject.code,
              subjectName: exam.subject.name,
            },
          ],
          rooms: [requestedRoom],
          mode,
          existingOccupiedKeys: Array.from(existingOccupiedSet),
        });
        if (result.allocations.length > 0) {
          const a = result.allocations[0];
          existingOccupiedSet.add(`${a.classroomId}-${a.row}-${a.col}`);
          directAllocations.push(a);
          continue;
        }
      }

      remainingStudents.push({
        studentId: String(s._id),
        usn: s.usn,
        studentName: s.name,
        subjectId: String(exam.subject._id),
        subjectCode: exam.subject.code,
        subjectName: exam.subject.name,
      });
    }

    // Step 2: Allocate remaining students across default rooms
    const restResult = computeSeatAllocation({
      studentsWithExam: remainingStudents,
      rooms: defaultRooms,
      mode,
      existingOccupiedKeys: Array.from(existingOccupiedSet),
    });

    const combinedAllocations = [...directAllocations, ...restResult.allocations];
    const unallocatedStudents = restResult.unallocatedStudents;
    const warnings = [...restResult.warnings];
    if (unallocatedStudents.length > 0 && !warnings.some((w) => w.includes('Insufficient'))) {
      warnings.push(
        `Insufficient capacity: ${unallocatedStudents.length} student(s) could not be placed.`
      );
    }

    // Room summary
    const roomSummaryMap = new Map();
    for (const a of combinedAllocations) {
      if (!roomSummaryMap.has(a.roomNumber)) {
        roomSummaryMap.set(a.roomNumber, {
          roomNumber: a.roomNumber,
          building: a.building,
          floor: a.floor,
          count: 0,
        });
      }
      roomSummaryMap.get(a.roomNumber).count += 1;
    }

    if (!previewOnly && combinedAllocations.length > 0) {
      const docs = combinedAllocations.map((a) => ({
        exam: exam._id,
        classroom: a.classroomId,
        student: a.studentId,
        subject: exam.subject._id,
        date: exam.date,
        session: exam.session,
        row: a.row,
        col: a.col,
        seatNumber: a.seatNumber,
      }));
      await Allocation.insertMany(docs, { ordered: false });
      await Exam.findByIdAndUpdate(exam._id, { status: 'Allocated' });

      await createBulkNotifications(
        combinedAllocations.map((a) => ({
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
        title:
          unallocatedStudents.length > 0
            ? `Capacity Warning: ${exam.name}`
            : `Classroom Allocation Completed: ${exam.name}`,
        message:
          unallocatedStudents.length > 0
            ? `Placed ${docs.length} imported student(s), ${unallocatedStudents.length} unplaced.`
            : `Placed all ${docs.length} imported student(s) into ${roomSummaryMap.size} room(s).`,
        link: '/allocation',
      });
    }

    res.json({
      previewOnly,
      allocatedCount: combinedAllocations.length,
      unallocatedCount: unallocatedStudents.length,
      unallocatedStudents,
      roomSummary: Array.from(roomSummaryMap.values()),
      allocations: combinedAllocations,
      warnings,
    });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Batch allocation failed' });
  }
});

// PUT /api/students/:id
router.put('/:id', async (req, res) => {
  try {
    const { usn, name, department, semester, email, registeredSubjects } = req.body;
    const student = await Student.findByIdAndUpdate(
      req.params.id,
      {
        usn,
        name,
        department,
        semester: Number(semester),
        email,
        registeredSubjects: registeredSubjects || [],
      },
      { new: true, runValidators: true }
    ).populate('registeredSubjects', 'code name');

    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }
    res.json(student);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Student USN already exists' });
    }
    res.status(400).json({ message: error.message || 'Failed to update student' });
  }
});

// DELETE /api/students/:id
router.delete('/:id', async (req, res) => {
  try {
    const student = await Student.findByIdAndDelete(req.params.id);
    if (!student) {
      return res.status(404).json({ message: 'Student not found' });
    }
    res.json({ message: 'Student deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete student' });
  }
});

export default router;
