import express from 'express';
import Student from '../models/Student.js';
import Classroom from '../models/Classroom.js';
import Exam from '../models/Exam.js';
import Allocation from '../models/Allocation.js';
import { protectAdmin } from '../middleware/auth.js';

const router = express.Router();

router.use(protectAdmin);

// GET /api/dashboard/stats
router.get('/stats', async (_req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];

    const [
      totalStudents,
      classrooms,
      totalExams,
      allocatedStudentIds,
      upcomingExams,
      allExams,
      recentAllocations,
    ] = await Promise.all([
      Student.countDocuments(),
      Classroom.find({}),
      Exam.countDocuments(),
      Allocation.distinct('student'),
      Exam.find({ date: { $gte: today } })
        .populate('subject', 'code name')
        .populate('rooms', 'roomNumber capacity')
        .sort({ date: 1, startTime: 1 })
        .limit(5),
      Exam.find({}).populate('subject', 'code name').sort({ date: 1 }),
      Allocation.find({})
        .populate('student', 'name usn')
        .populate('exam', 'name date')
        .populate('classroom', 'roomNumber')
        .sort({ createdAt: -1 })
        .limit(6),
    ]);

    const totalClassrooms = classrooms.length;
    const totalCapacity = classrooms
      .filter((c) => c.isAvailable)
      .reduce((sum, c) => sum + (c.capacity || 0), 0);

    const totalAllocatedSeats = await Allocation.countDocuments();
    const availableSeats = Math.max(0, totalCapacity - totalAllocatedSeats);

    // Group exams by department for Recharts overview
    const deptMap = new Map();
    for (const ex of allExams) {
      const dept = ex.department || 'General';
      if (!deptMap.has(dept)) {
        deptMap.set(dept, { name: dept, scheduled: 0, allocated: 0 });
      }
      const entry = deptMap.get(dept);
      if (ex.status === 'Allocated' || ex.status === 'Completed') {
        entry.allocated += 1;
      } else {
        entry.scheduled += 1;
      }
    }

    const recentActivity = recentAllocations.map((a) => ({
      id: a._id,
      message: `${a.student?.name || 'Student'} (${a.student?.usn || ''}) assigned to ${a.classroom?.roomNumber || 'Room'} (${a.seatNumber})`,
      examName: a.exam?.name || '',
      date: a.createdAt,
    }));

    res.json({
      stats: {
        totalStudents,
        totalClassrooms,
        totalExams,
        allocatedStudents: allocatedStudentIds.length,
        upcomingExams: upcomingExams.length,
        availableSeats,
      },
      chartData: Array.from(deptMap.values()),
      upcomingExams,
      recentActivity,
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load dashboard stats' });
  }
});

export default router;
