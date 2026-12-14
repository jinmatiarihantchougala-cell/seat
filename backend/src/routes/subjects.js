import express from 'express';
import Subject from '../models/Subject.js';
import { protectAdmin } from '../middleware/auth.js';

const router = express.Router();

router.use(protectAdmin);

// GET /api/subjects
router.get('/', async (req, res) => {
  try {
    const { search, department, semester } = req.query;
    const filter = {};
    if (department) filter.department = department;
    if (semester) filter.semester = Number(semester);
    if (search) {
      filter.$or = [
        { code: { $regex: search, $options: 'i' } },
        { name: { $regex: search, $options: 'i' } },
      ];
    }
    const subjects = await Subject.find(filter).sort({ code: 1 });
    res.json(subjects);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch subjects' });
  }
});

// POST /api/subjects
router.post('/', async (req, res) => {
  try {
    const { code, name, department, semester } = req.body;
    if (!code || !name || !department || !semester) {
      return res.status(400).json({ message: 'All fields (code, name, department, semester) are required' });
    }
    const existing = await Subject.findOne({ code: code.toUpperCase().trim() });
    if (existing) {
      return res.status(409).json({ message: `Subject code ${code.toUpperCase()} already exists` });
    }
    const subject = await Subject.create({ code, name, department, semester: Number(semester) });
    res.status(201).json(subject);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to create subject' });
  }
});

// PUT /api/subjects/:id
router.put('/:id', async (req, res) => {
  try {
    const { code, name, department, semester } = req.body;
    const subject = await Subject.findByIdAndUpdate(
      req.params.id,
      { code, name, department, semester: Number(semester) },
      { new: true, runValidators: true }
    );
    if (!subject) {
      return res.status(404).json({ message: 'Subject not found' });
    }
    res.json(subject);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Subject code already exists' });
    }
    res.status(400).json({ message: error.message || 'Failed to update subject' });
  }
});

// DELETE /api/subjects/:id
router.delete('/:id', async (req, res) => {
  try {
    const subject = await Subject.findByIdAndDelete(req.params.id);
    if (!subject) {
      return res.status(404).json({ message: 'Subject not found' });
    }
    res.json({ message: 'Subject deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete subject' });
  }
});

export default router;
