import express from 'express';
import Allocation from '../models/Allocation.js';
import Exam from '../models/Exam.js';
import Invigilator from '../models/Invigilator.js';
import { protectAdmin } from '../middleware/auth.js';

const router = express.Router();

router.use(protectAdmin);

// GET /api/reports/summary
router.get('/summary', async (_req, res) => {
  try {
    const [exams, allocationCounts, invigilators] = await Promise.all([
      Exam.find({}).populate('subject', 'code name').sort({ date: 1 }),
      Allocation.aggregate([{ $group: { _id: '$exam', count: { $sum: 1 } } }]),
      Invigilator.find({}),
    ]);

    const countMap = new Map(allocationCounts.map((c) => [String(c._id), c.count]));
    const examsWithCounts = exams.map((ex) => ({
      ...ex.toObject(),
      allocationCount: countMap.get(String(ex._id)) || 0,
    }));

    const totalInvigilatorAssignments = invigilators.reduce(
      (sum, inv) => sum + (inv.assignments?.length || 0),
      0
    );

    res.json({
      exams: examsWithCounts,
      totalAllocations: allocationCounts.reduce((sum, c) => sum + c.count, 0),
      totalInvigilatorAssignments,
    });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load reports summary' });
  }
});

// GET /api/reports/data?examId=...
router.get('/data', async (req, res) => {
  try {
    const { examId } = req.query;
    const allocFilter = examId && examId !== 'all' ? { exam: examId } : {};

    const [allocations, invigilators] = await Promise.all([
      Allocation.find(allocFilter)
        .populate('student', 'usn name department semester email')
        .populate('subject', 'code name')
        .populate('classroom', 'roomNumber building floor')
        .populate('exam', 'name date session startTime endTime')
        .sort({ date: 1, seatNumber: 1 }),
      Invigilator.find({})
        .populate('assignments.exam', 'name date session')
        .populate('assignments.classroom', 'roomNumber building')
        .sort({ name: 1 }),
    ]);

    res.json({ allocations, invigilators });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to load report data' });
  }
});

export default router;
