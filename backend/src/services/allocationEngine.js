/**
 * Pure seat allocation algorithm.
 * Supports three modes: 'mixed', 'separate', and 'anti-copying'.
 * Never silently drops students: returns unallocatedStudents and warnings if capacity is insufficient.
 */

export function generateSeatCode(row, col) {
  return `R${row}-C${col}`;
}

function buildAvailableSeatSlots(rooms, existingOccupiedSet) {
  const slots = [];
  for (const room of rooms) {
    if (!room.isAvailable) continue;
    const unavailableSet = new Set(
      (room.unavailableSeats || []).map((s) => `${s.row}-${s.col}`)
    );
    for (let r = 1; r <= room.rows; r++) {
      for (let c = 1; c <= room.columns; c++) {
        const key = `${room._id}-${r}-${c}`;
        if (unavailableSet.has(`${r}-${c}`) || existingOccupiedSet.has(key)) {
          continue;
        }
        slots.push({
          classroomId: String(room._id),
          roomNumber: room.roomNumber,
          building: room.building,
          floor: room.floor,
          row: r,
          col: c,
          seatNumber: generateSeatCode(r, c),
        });
      }
    }
  }
  return slots;
}

function hasAdjacentSameSubject(placedGrid, classroomId, row, col, subjectId) {
  const directions = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ];
  for (const [dr, dc] of directions) {
    const neighborKey = `${classroomId}-${row + dr}-${col + dc}`;
    if (placedGrid.get(neighborKey) === String(subjectId)) {
      return true;
    }
  }
  return false;
}

export function computeSeatAllocation({
  studentsWithExam,
  rooms,
  mode = 'mixed',
  existingOccupiedKeys = [],
}) {
  const existingOccupiedSet = new Set(existingOccupiedKeys);
  const allSlots = buildAvailableSeatSlots(rooms, existingOccupiedSet);

  const totalStudents = studentsWithExam.length;
  const totalCapacity = allSlots.length;
  const warnings = [];

  if (totalStudents === 0) {
    warnings.push('No registered students found for the selected exam(s).');
    return {
      allocations: [],
      unallocatedStudents: [],
      warnings,
      totalStudents: 0,
      totalCapacity,
      hasInsufficientCapacity: false,
    };
  }

  if (totalCapacity === 0) {
    warnings.push('No available seats in the selected/available classrooms.');
    return {
      allocations: [],
      unallocatedStudents: studentsWithExam,
      warnings,
      totalStudents,
      totalCapacity: 0,
      hasInsufficientCapacity: true,
    };
  }

  if (totalStudents > totalCapacity) {
    warnings.push(
      `Insufficient capacity: ${totalStudents} students require seats, but only ${totalCapacity} seats are available. ${totalStudents - totalCapacity} student(s) cannot be seated.`
    );
  }

  // Order students based on mode
  let orderedStudents = [...studentsWithExam];
  if (mode === 'separate') {
    orderedStudents.sort((a, b) =>
      String(a.subjectId).localeCompare(String(b.subjectId))
    );
  } else if (mode === 'mixed' || mode === 'anti-copying') {
    // Interleave students by subjectId
    const bySubject = new Map();
    for (const item of orderedStudents) {
      const key = String(item.subjectId);
      if (!bySubject.has(key)) bySubject.set(key, []);
      bySubject.get(key).push(item);
    }
    const queues = Array.from(bySubject.values());
    orderedStudents = [];
    let added = true;
    while (added) {
      added = false;
      for (const q of queues) {
        if (q.length > 0) {
          orderedStudents.push(q.shift());
          added = true;
        }
      }
    }
  }

  const allocations = [];
  const unallocatedStudents = [];
  const usedSlotIndices = new Set();
  const placedGrid = new Map(); // `${classroomId}-${row}-${col}` -> subjectId

  if (mode === 'anti-copying') {
    // Pass 1: try to place each student in a slot with no adjacent same-subject neighbor
    const remaining = [];
    for (const item of orderedStudents) {
      let placed = false;
      for (let i = 0; i < allSlots.length; i++) {
        if (usedSlotIndices.has(i)) continue;
        const slot = allSlots[i];
        if (!hasAdjacentSameSubject(placedGrid, slot.classroomId, slot.row, slot.col, item.subjectId)) {
          usedSlotIndices.add(i);
          placedGrid.set(`${slot.classroomId}-${slot.row}-${slot.col}`, String(item.subjectId));
          allocations.push({ ...item, ...slot });
          placed = true;
          break;
        }
      }
      if (!placed) {
        remaining.push(item);
      }
    }

    // Pass 2: place any remaining students in leftover slots (if capacity allows) with a warning
    if (remaining.length > 0) {
      let adjacentFallbackCount = 0;
      for (const item of remaining) {
        let placed = false;
        for (let i = 0; i < allSlots.length; i++) {
          if (usedSlotIndices.has(i)) continue;
          const slot = allSlots[i];
          usedSlotIndices.add(i);
          placedGrid.set(`${slot.classroomId}-${slot.row}-${slot.col}`, String(item.subjectId));
          allocations.push({ ...item, ...slot });
          placed = true;
          adjacentFallbackCount++;
          break;
        }
        if (!placed) {
          unallocatedStudents.push(item);
        }
      }
      if (adjacentFallbackCount > 0) {
        warnings.push(
          `Anti-copying note: ${adjacentFallbackCount} student(s) were placed adjacent to same-subject peers due to room layout constraints.`
        );
      }
    }
  } else {
    // 'mixed' or 'separate'
    for (let idx = 0; idx < orderedStudents.length; idx++) {
      const item = orderedStudents[idx];
      if (idx < allSlots.length) {
        const slot = allSlots[idx];
        allocations.push({ ...item, ...slot });
      } else {
        unallocatedStudents.push(item);
      }
    }
  }

  return {
    allocations,
    unallocatedStudents,
    warnings,
    totalStudents,
    totalCapacity,
    hasInsufficientCapacity: unallocatedStudents.length > 0,
  };
}
