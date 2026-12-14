import express from 'express';
import Invigilator from '../models/Invigilator.js';
import Exam from '../models/Exam.js';
import { protectAdmin } from '../middleware/auth.js';

const router = express.Router();

router.use(protectAdmin);

// GET /api/invigilators
router.get('/', async (req, res) => {
  try {
    const { search, department } = req.query;
    const filter = {};
    if (department) filter.department = department;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }
    const invigilators = await Invigilator.find(filter)
      .populate('assignments.exam', 'name date session')
      .populate('assignments.classroom', 'roomNumber building')
      .sort({ name: 1 });
    res.json(invigilators);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch invigilators' });
  }
});

// POST /api/invigilators
router.post('/', async (req, res) => {
  try {
    const { name, email, department, phone } = req.body;
    if (!name || !email || !department) {
      return res.status(400).json({ message: 'Name, email, and department are required' });
    }
    const existing = await Invigilator.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ message: 'An invigilator with this email already exists' });
    }
    const invigilator = await Invigilator.create({ name, email, department, phone });
    res.status(201).json(invigilator);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to create invigilator' });
  }
});

// PUT /api/invigilators/:id
router.put('/:id', async (req, res) => {
  try {
    const { name, email, department, phone } = req.body;
    const invigilator = await Invigilator.findByIdAndUpdate(
      req.params.id,
      { name, email, department, phone },
      { new: true, runValidators: true }
    )
      .populate('assignments.exam', 'name date session')
      .populate('assignments.classroom', 'roomNumber building');

    if (!invigilator) {
      return res.status(404).json({ message: 'Invigilator not found' });
    }
    res.json(invigilator);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Email already exists' });
    }
    res.status(400).json({ message: error.message || 'Failed to update invigilator' });
  }
});

// POST /api/invigilators/:id/assign
router.post('/:id/assign', async (req, res) => {
  try {
    const { examId, classroomId } = req.body;
    if (!examId || !classroomId) {
      return res.status(400).json({ message: 'Exam and classroom are required' });
    }

    const exam = await Exam.findById(examId);
    if (!exam) {
      return res.status(404).json({ message: 'Exam not found' });
    }

    const invigilator = await Invigilator.findById(req.params.id);
    if (!invigilator) {
      return res.status(404).json({ message: 'Invigilator not found' });
    }

    // Check if this invigilator is already assigned on the same date + session
    const selfConflict = invigilator.assignments.find(
      (a) => a.date === exam.date && a.session === exam.session
    );
    if (selfConflict) {
      return res.status(409).json({
        message: `${invigilator.name} is already assigned on ${exam.date} (${exam.session} session)`,
      });
    }

    // Check if another invigilator is already assigned to this classroom for the same date + session
    const roomConflict = await Invigilator.findOne({
      'assignments.classroom': classroomId,
      'assignments.date': exam.date,
      'assignments.session': exam.session,
    });
    if (roomConflict) {
      return res.status(409).json({
        message: `This classroom already has an invigilator (${roomConflict.name}) assigned on ${exam.date} (${exam.session})`,
      });
    }

    invigilator.assignments.push({
      exam: exam._id,
      classroom: classroomId,
      date: exam.date,
      session: exam.session,
    });

    await invigilator.save();
    const populated = await Invigilator.findById(invigilator._id)
      .populate('assignments.exam', 'name date session')
      .populate('assignments.classroom', 'roomNumber building');

    res.json(populated);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to assign invigilator' });
  }
});

// DELETE /api/invigilators/:id/assignments/:assignmentId
router.delete('/:id/assignments/:assignmentId', async (req, res) => {
  try {
    const invigilator = await Invigilator.findById(req.params.id);
    if (!invigilator) {
      return res.status(404).json({ message: 'Invigilator not found' });
    }
    invigilator.assignments = invigilator.assignments.filter(
      (a) => String(a._id) !== req.params.assignmentId
    );
    await invigilator.save();
    const populated = await Invigilator.findById(invigilator._id)
      .populate('assignments.exam', 'name date session')
      .populate('assignments.classroom', 'roomNumber building');
    res.json(populated);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to remove assignment' });
  }
});

// DELETE /api/invigilators/:id
router.delete('/:id', async (req, res) => {
  try {
    const invigilator = await Invigilator.findByIdAndDelete(req.params.id);
    if (!invigilator) {
      return res.status(404).json({ message: 'Invigilator not found' });
    }
    res.json({ message: 'Invigilator deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete invigilator' });
  }
});

export default router;
