import express from 'express';
import Classroom from '../models/Classroom.js';
import { protectAdmin } from '../middleware/auth.js';

const router = express.Router();

router.use(protectAdmin);

// GET /api/classrooms
router.get('/', async (req, res) => {
  try {
    const { search, building, available } = req.query;
    const filter = {};
    if (building) filter.building = building;
    if (available === 'true') filter.isAvailable = true;
    if (available === 'false') filter.isAvailable = false;
    if (search) {
      filter.$or = [
        { roomNumber: { $regex: search, $options: 'i' } },
        { building: { $regex: search, $options: 'i' } },
      ];
    }
    const classrooms = await Classroom.find(filter).sort({ building: 1, roomNumber: 1 });
    res.json(classrooms);
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to fetch classrooms' });
  }
});

// POST /api/classrooms
router.post('/', async (req, res) => {
  try {
    const { roomNumber, building, floor, rows, columns, isAvailable, unavailableSeats } = req.body;
    if (!roomNumber || !building || !floor || !rows || !columns) {
      return res.status(400).json({ message: 'Room number, building, floor, rows, and columns are required' });
    }
    const existing = await Classroom.findOne({ roomNumber: roomNumber.toUpperCase().trim() });
    if (existing) {
      return res.status(409).json({ message: `Classroom ${roomNumber.toUpperCase()} already exists` });
    }
    const classroom = await Classroom.create({
      roomNumber,
      building,
      floor,
      rows: Number(rows),
      columns: Number(columns),
      isAvailable: isAvailable !== undefined ? Boolean(isAvailable) : true,
      unavailableSeats: unavailableSeats || [],
    });
    res.status(201).json(classroom);
  } catch (error) {
    res.status(400).json({ message: error.message || 'Failed to create classroom' });
  }
});

// PUT /api/classrooms/:id
router.put('/:id', async (req, res) => {
  try {
    const { roomNumber, building, floor, rows, columns, isAvailable, unavailableSeats } = req.body;
    const classroom = await Classroom.findById(req.params.id);
    if (!classroom) {
      return res.status(404).json({ message: 'Classroom not found' });
    }
    if (roomNumber !== undefined) classroom.roomNumber = roomNumber;
    if (building !== undefined) classroom.building = building;
    if (floor !== undefined) classroom.floor = floor;
    if (rows !== undefined) classroom.rows = Number(rows);
    if (columns !== undefined) classroom.columns = Number(columns);
    if (isAvailable !== undefined) classroom.isAvailable = Boolean(isAvailable);
    if (unavailableSeats !== undefined) classroom.unavailableSeats = unavailableSeats;

    await classroom.save();
    res.json(classroom);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'Room number already exists' });
    }
    res.status(400).json({ message: error.message || 'Failed to update classroom' });
  }
});

// DELETE /api/classrooms/:id
router.delete('/:id', async (req, res) => {
  try {
    const classroom = await Classroom.findByIdAndDelete(req.params.id);
    if (!classroom) {
      return res.status(404).json({ message: 'Classroom not found' });
    }
    res.json({ message: 'Classroom deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message || 'Failed to delete classroom' });
  }
});

export default router;
