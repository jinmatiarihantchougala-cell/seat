import express from 'express';
import Attendance from '../models/Attendance.js';
import Student from '../models/Student.js';
import Subject from '../models/Subject.js';
import Settings from '../models/Settings.js';
import { protectAdmin, protectStudent } from '../middleware/auth.js';
import { createBulkNotifications, createNotification, getMinAttendancePct } from '../services/notify.js';

const router = express.Router();

function calcClassesNeeded(attended, total, minPct) {
  if (total === 0) return 0;
  const pct = (attended / total) * 100;
  if (pct >= minPct) return 0;
  if (minPct >= 100) return 0;
  // (attended + x) / (total + x) >= minPct / 100  =>  x >= (minPct*total - 100*attended) / (100 - minPct)
  return Math.max(1, Math.ceil((minPct * total - 100 * attended) / (100 - minPct)));
}

// GET /api/attendance/settings
router.get('/settings', async (_req, res) => {
  try {
    const minAttendancePct = await getMinAttendancePct();
    res.json({ minAttendancePct });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load settings' });
  }
});

// PUT /api/attendance/settings (admin)
router.put('/settings', protectAdmin, async (req, res) => {
  try {
    const pct = Number(req.body.minAttendancePct);
    if (Number.isNaN(pct) || pct < 1 || pct > 100) {
      return res.status(400).json({ message: 'Minimum attendance percentage must be between 1 and 100' });
    }
    const doc = await Settings.findOneAndUpdate(
      { key: 'global' },
      { $set: { minAttendancePct: pct } },
      { upsert: true, new: true }
    );
    res.json({ minAttendancePct: doc.minAttendancePct });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to update settings' });
  }
});

// GET /api/attendance/student/me (student only)
router.get('/student/me', protectStudent, async (req, res) => {
  try {
    const minPct = await getMinAttendancePct();
    const records = await Attendance.find({ student: req.student._id }).populate('subject', 'code name');

    const bySubject = new Map();
    for (const r of records) {
      if (!r.subject) continue;
      const key = String(r.subject._id);
      if (!bySubject.has(key)) {
        bySubject.set(key, {
          subjectId: key,
          code: r.subject.code,
          name: r.subject.name,
          attended: 0,
          total: 0,
        });
      }
      const entry = bySubject.get(key);
      entry.total += 1;
      if (r.status === 'present') entry.attended += 1;
    }

    let totalAttended = 0;
    let totalClasses = 0;
    const subjects = Array.from(bySubject.values()).map((s) => {
      totalAttended += s.attended;
      totalClasses += s.total;
      const pct = s.total > 0 ? Math.round((s.attended / s.total) * 100) : 0;
      const isShortage = pct < minPct;
      return {
        ...s,
        pct,
        isShortage,
        classesNeeded: calcClassesNeeded(s.attended, s.total, minPct),
      };
    });

    const overallPct = totalClasses > 0 ? Math.round((totalAttended / totalClasses) * 100) : 0;

    res.json({
      minAttendancePct: minPct,
      overall: {
        attended: totalAttended,
        total: totalClasses,
        pct: overallPct,
      },
      subjects,
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load student attendance' });
  }
});

// Helper to check shortage after marking & notify
async function notifyShortages(studentIds, subjectId, minPct) {
  const subject = await Subject.findById(subjectId);
  if (!subject) return;

  const records = await Attendance.find({
    student: { $in: studentIds },
    subject: subjectId,
  });

  const stats = new Map();
  for (const r of records) {
    const k = String(r.student);
    if (!stats.has(k)) stats.set(k, { attended: 0, total: 0 });
    const entry = stats.get(k);
    entry.total += 1;
    if (r.status === 'present') entry.attended += 1;
  }

  const studentDocs = await Student.find({ _id: { $in: studentIds } }).select('usn name');
  const studentMap = new Map(studentDocs.map((s) => [String(s._id), s]));

  const notifications = [];
  let shortageCount = 0;

  for (const [sid, st] of stats.entries()) {
    const pct = st.total > 0 ? Math.round((st.attended / st.total) * 100) : 0;
    if (pct < minPct) {
      shortageCount++;
      const needed = calcClassesNeeded(st.attended, st.total, minPct);
      notifications.push({
        userType: 'student',
        userId: sid,
        type: 'attendance',
        title: `Attendance Shortage: ${subject.code}`,
        message: `Your attendance in ${subject.name} is ${pct}% (below ${minPct}%). Attend ${needed} more class(es) to reach ${minPct}%.`,
        link: '/seat-finder',
      });
    }
  }

  if (shortageCount > 0) {
    notifications.push({
      userType: 'admin',
      userId: null,
      type: 'attendance',
      title: `Attendance Shortage Alert (${subject.code})`,
      message: `${shortageCount} student(s) fell below ${minPct}% attendance in ${subject.name}.`,
      link: '/attendance',
    });
    await createBulkNotifications(notifications);
  }
}

// POST /api/attendance/mark (admin)
router.post('/mark', protectAdmin, async (req, res) => {
  try {
    const { subjectId, date, records } = req.body;
    if (!subjectId || !date || !Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ message: 'Subject, date, and attendance records are required' });
    }

    const ops = records
      .filter((r) => r.studentId && ['present', 'absent'].includes(r.status))
      .map((r) => ({
        updateOne: {
          filter: { student: r.studentId, subject: subjectId, date },
          update: {
            $set: {
              status: r.status,
              markedBy: req.admin._id,
            },
          },
          upsert: true,
        },
      }));

    if (ops.length === 0) {
      return res.status(400).json({ message: 'No valid attendance records provided' });
    }

    await Attendance.bulkWrite(ops);
    const minPct = await getMinAttendancePct();
    await notifyShortages(
      records.map((r) => r.studentId),
      subjectId,
      minPct
    );

    res.json({ message: `Saved attendance for ${ops.length} student(s)` });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to mark attendance' });
  }
});

// POST /api/attendance/import (admin Excel/CSV with previewOnly support)
router.post('/import', protectAdmin, async (req, res) => {
  try {
    const { records, previewOnly = false } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ message: 'No attendance records provided' });
    }

    const [students, subjects] = await Promise.all([
      Student.find({}).select('_id usn name'),
      Subject.find({}).select('_id code name'),
    ]);

    const studentByUsn = new Map(students.map((s) => [s.usn.toUpperCase(), s]));
    const subjectByCode = new Map(subjects.map((s) => [s.code.toUpperCase(), s]));

    const ops = [];
    const affectedBySubject = new Map();
    const previewRows = [];
    const skippedRows = [];

    for (let i = 0; i < records.length; i++) {
      const row = records[i];
      const norm = {};
      for (const [k, v] of Object.entries(row || {})) {
        norm[String(k).toLowerCase().replace(/[^a-z0-9]/g, '')] = v;
      }

      const usn = String(norm.usn ?? '').toUpperCase().trim();
      const code = String(norm.subjectcode ?? norm.subject ?? norm.code ?? '').toUpperCase().trim();
      const date = String(norm.date ?? '').trim();
      const rawStatus = String(norm.status ?? '').toLowerCase().trim();
      const status = rawStatus.startsWith('p') ? 'present' : rawStatus.startsWith('a') ? 'absent' : '';

      const studentDoc = studentByUsn.get(usn);
      const subjectDoc = subjectByCode.get(code);

      let reason = '';
      if (!studentDoc) reason = `Unknown USN (${usn || 'empty'})`;
      else if (!subjectDoc) reason = `Unknown Subject Code (${code || 'empty'})`;
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) reason = `Invalid date "${date}" (expected YYYY-MM-DD)`;
      else if (!status) reason = `Invalid status "${rawStatus}" (expected Present or Absent)`;

      if (reason) {
        skippedRows.push({ row: i + 1, usn, subjectCode: code, date, status: rawStatus, reason });
        previewRows.push({ row: i + 1, usn, subjectCode: code, date, status: rawStatus, valid: false, reason });
        continue;
      }

      previewRows.push({
        row: i + 1,
        usn,
        studentName: studentDoc.name,
        subjectCode: code,
        date,
        status,
        valid: true,
        reason: 'Valid',
      });

      ops.push({
        updateOne: {
          filter: { student: studentDoc._id, subject: subjectDoc._id, date },
          update: { $set: { status, markedBy: req.admin._id } },
          upsert: true,
        },
      });

      const subKey = String(subjectDoc._id);
      if (!affectedBySubject.has(subKey)) affectedBySubject.set(subKey, new Set());
      affectedBySubject.get(subKey).add(String(studentDoc._id));
    }

    if (previewOnly) {
      return res.json({
        previewOnly: true,
        totalCount: records.length,
        validCount: ops.length,
        skippedCount: skippedRows.length,
        previewRows,
        skippedRows,
      });
    }

    if (ops.length > 0) {
      await Attendance.bulkWrite(ops);
      const minPct = await getMinAttendancePct();
      for (const [subId, stuSet] of affectedBySubject.entries()) {
        await notifyShortages(Array.from(stuSet), subId, minPct);
      }
    }

    await createNotification({
      userType: 'admin',
      type: 'attendance',
      title: 'Attendance Import Completed',
      message: `Imported ${ops.length} attendance record(s). ${skippedRows.length} row(s) skipped.`,
      link: '/attendance',
    });

    res.status(201).json({
      message: `Imported ${ops.length} attendance record(s)`,
      importedCount: ops.length,
      skippedCount: skippedRows.length,
      skippedRows,
    });
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to import attendance' });
  }
});

// GET /api/attendance/admin/overview
router.get('/admin/overview', protectAdmin, async (req, res) => {
  try {
    const { department, semester, subjectId, startDate, endDate } = req.query;
    const minPct = await getMinAttendancePct();

    const recordFilter = {};
    if (subjectId) recordFilter.subject = subjectId;
    if (startDate || endDate) {
      recordFilter.date = {};
      if (startDate) recordFilter.date.$gte = startDate;
      if (endDate) recordFilter.date.$lte = endDate;
    }

    const records = await Attendance.find(recordFilter)
      .populate('student', 'usn name department semester')
      .populate('subject', 'code name department semester');

    const filtered = records.filter((r) => {
      if (!r.student || !r.subject) return false;
      if (department && r.student.department !== department && r.subject.department !== department) return false;
      if (semester && Number(r.student.semester) !== Number(semester)) return false;
      return true;
    });

    // Aggregate per (student, subject) and per subject
    const pairMap = new Map();
    const subjectMap = new Map();

    for (const r of filtered) {
      const sId = String(r.student._id);
      const subId = String(r.subject._id);
      const pairKey = `${sId}-${subId}`;

      if (!pairMap.has(pairKey)) {
        pairMap.set(pairKey, {
          studentId: sId,
          usn: r.student.usn,
          name: r.student.name,
          department: r.student.department,
          semester: r.student.semester,
          subjectId: subId,
          subjectCode: r.subject.code,
          subjectName: r.subject.name,
          attended: 0,
          total: 0,
        });
      }
      const p = pairMap.get(pairKey);
      p.total += 1;
      if (r.status === 'present') p.attended += 1;

      if (!subjectMap.has(subId)) {
        subjectMap.set(subId, {
          subjectId: subId,
          code: r.subject.code,
          name: r.subject.name,
          attended: 0,
          total: 0,
          studentIds: new Set(),
        });
      }
      const sub = subjectMap.get(subId);
      sub.total += 1;
      if (r.status === 'present') sub.attended += 1;
      sub.studentIds.add(sId);
    }

    const shortageList = [];
    const shortageStudents = new Set();
    for (const p of pairMap.values()) {
      const pct = p.total > 0 ? Math.round((p.attended / p.total) * 100) : 0;
      if (pct < minPct) {
        shortageStudents.add(p.studentId);
        shortageList.push({
          ...p,
          pct,
          classesNeeded: calcClassesNeeded(p.attended, p.total, minPct),
        });
      }
    }

    const subjectChart = Array.from(subjectMap.values()).map((s) => {
      const avgPct = s.total > 0 ? Math.round((s.attended / s.total) * 100) : 0;
      return {
        subjectId: s.subjectId,
        code: s.code,
        name: s.name,
        attended: s.attended,
        total: s.total,
        avgPct,
        totalRecords: s.total,
        studentsCount: s.studentIds.size,
        belowMin: avgPct < minPct,
      };
    });

    const overallAvgPct =
      subjectChart.length > 0
        ? Math.round(subjectChart.reduce((acc, s) => acc + s.avgPct, 0) / subjectChart.length)
        : 0;

    res.json({
      minAttendancePct: minPct,
      stats: {
        overallAvgPct,
        studentsInShortageCount: shortageStudents.size,
        subjectsBelowMinCount: subjectChart.filter((s) => s.belowMin).length,
      },
      subjectChart,
      shortageList,
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load attendance overview' });
  }
});

// GET /api/attendance/admin/subject-students/:subjectId
router.get('/admin/subject-students/:subjectId', protectAdmin, async (req, res) => {
  try {
    const minPct = await getMinAttendancePct();
    const subject = await Subject.findById(req.params.subjectId);
    if (!subject) return res.status(404).json({ message: 'Subject not found' });

    const students = await Student.find({
      $or: [
        { registeredSubjects: subject._id },
        { department: subject.department, semester: subject.semester },
      ],
    })
      .select('usn name department semester')
      .sort({ usn: 1 });

    const records = await Attendance.find({ subject: subject._id });
    const byStudent = new Map();
    for (const r of records) {
      const k = String(r.student);
      if (!byStudent.has(k)) byStudent.set(k, { attended: 0, total: 0 });
      const st = byStudent.get(k);
      st.total += 1;
      if (r.status === 'present') st.attended += 1;
    }

    const list = students.map((s) => {
      const st = byStudent.get(String(s._id)) || { attended: 0, total: 0 };
      const pct = st.total > 0 ? Math.round((st.attended / st.total) * 100) : 0;
      return {
        studentId: s._id,
        usn: s.usn,
        name: s.name,
        department: s.department,
        semester: s.semester,
        attended: st.attended,
        total: st.total,
        pct,
        isShortage: st.total > 0 && pct < minPct,
        classesNeeded: calcClassesNeeded(st.attended, st.total, minPct),
      };
    });

    res.json({ subject, minAttendancePct: minPct, students: list });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load subject students' });
  }
});

export default router;
