import Exam from '../models/Exam.js';
import Classroom from '../models/Classroom.js';
import Allocation from '../models/Allocation.js';
import { generateSeatCode } from './allocationEngine.js';

/**
 * Automatically allocates available seats one-by-one for newly added/imported students
 * across matching exams that have available classrooms.
 */
export async function autoAllocateForStudents(students) {
  if (!Array.isArray(students) || students.length === 0) {
    return { allocatedCount: 0, warnings: [] };
  }

  const allAvailableRooms = await Classroom.find({ isAvailable: true }).sort({
    building: 1,
    roomNumber: 1,
  });

  let allocatedCount = 0;
  const warnings = [];

  for (const student of students) {
    // Find exams matching student's registeredSubjects OR department+semester
    const examQuery = {
      $or: [
        { department: student.department, semester: student.semester },
        ...(student.registeredSubjects?.length
          ? [{ subject: { $in: student.registeredSubjects } }]
          : []),
      ],
    };

    const matchingExams = await Exam.find(examQuery)
      .populate('rooms')
      .sort({ date: 1, startTime: 1 });

    for (const exam of matchingExams) {
      // Skip if student already has an allocation in this date + session
      const existingStudentAlloc = await Allocation.findOne({
        student: student._id,
        date: exam.date,
        session: exam.session,
      });
      if (existingStudentAlloc) continue;

      const candidateRooms =
        exam.rooms && exam.rooms.length > 0
          ? exam.rooms.filter((r) => r.isAvailable)
          : allAvailableRooms;

      if (candidateRooms.length === 0) {
        warnings.push(`No available classrooms for ${exam.name} (${student.usn})`);
        continue;
      }

      // Fetch occupied seats for these rooms on this date + session
      const existingAllocs = await Allocation.find({
        classroom: { $in: candidateRooms.map((r) => r._id) },
        date: exam.date,
        session: exam.session,
      }).select('classroom row col');

      const occupiedSet = new Set(
        existingAllocs.map((a) => `${a.classroom}-${a.row}-${a.col}`)
      );

      let seated = false;
      for (const room of candidateRooms) {
        const unavailableSet = new Set(
          (room.unavailableSeats || []).map((u) => `${u.row}-${u.col}`)
        );
        for (let r = 1; r <= room.rows && !seated; r++) {
          for (let c = 1; c <= room.columns && !seated; c++) {
            if (unavailableSet.has(`${r}-${c}`)) continue;
            if (occupiedSet.has(`${room._id}-${r}-${c}`)) continue;

            await Allocation.create({
              exam: exam._id,
              classroom: room._id,
              student: student._id,
              subject: exam.subject,
              date: exam.date,
              session: exam.session,
              row: r,
              col: c,
              seatNumber: generateSeatCode(r, c),
            });

            if (exam.status !== 'Allocated') {
              await Exam.findByIdAndUpdate(exam._id, { status: 'Allocated' });
            }

            allocatedCount++;
            seated = true;
          }
        }
        if (seated) break;
      }

      if (!seated) {
        warnings.push(`Insufficient capacity in ${exam.name} for ${student.usn}`);
      }
    }
  }

  return { allocatedCount, warnings };
}
