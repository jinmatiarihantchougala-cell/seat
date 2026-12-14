function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function makePreview(exam, subject, students, rooms, mode, unavailableRooms = new Set(), blockedStudents = new Set()) {
  const roomPlans = rooms.filter((room) => !unavailableRooms.has(room._id.toString())).map((room) => ({
    roomId: room._id,
    roomNumber: room.roomNumber,
    building: room.building,
    floor: room.floor,
    rows: room.rows,
    columns: room.columns,
    capacity: room.capacity,
    seats: Array.from({ length: room.capacity }, (_, index) => ({
      seatNumber: index + 1,
      row: Math.floor(index / room.columns) + 1,
      column: (index % room.columns) + 1,
      student: null,
    })),
  }));
  const totalCapacity = roomPlans.reduce((total, room) => total + room.capacity, 0);
  const warnings = [];
  if (unavailableRooms.size) warnings.push(`${unavailableRooms.size} room(s) are excluded because they are booked for an overlapping exam.`);
  if (blockedStudents.size) warnings.push(`${blockedStudents.size} student(s) already have a seat in another exam during this session.`);
  if (students.length > totalCapacity) warnings.push(`Insufficient capacity: ${students.length} students need seats but only ${totalCapacity} are available. Add or free ${students.length - totalCapacity} seat(s).`);
  if (!students.length) warnings.push('No students match this exam’s department, semester and registered subject. Check the student roster before proceeding.');

  const assignable = students.filter((student) => !blockedStudents.has(student._id.toString()));
  const orderedStudents = mode === 'separate' ? [...assignable] : shuffle(assignable);
  let seatCursor = 0;
  let adjacentAssignments = 0;
  for (const student of orderedStudents) {
    let chosen = null;
    let chosenRoom = null;
    let lowestPenalty = Infinity;
    if (mode === 'anti-copying') {
      for (const room of roomPlans) {
        for (const seat of room.seats) {
          if (seat.student) continue;
          const adjacent = room.seats.some((other) => other.student &&
            ((other.row === seat.row && Math.abs(other.column - seat.column) === 1) ||
              (other.column === seat.column && Math.abs(other.row - seat.row) === 1)));
          const penalty = adjacent ? 1 : 0;
          if (penalty < lowestPenalty) {
            lowestPenalty = penalty;
            chosen = seat;
            chosenRoom = room;
          }
          if (penalty === 0) break;
        }
        if (lowestPenalty === 0) break;
      }
      if (chosen && lowestPenalty > 0) adjacentAssignments++;
    } else {
      const candidates = mode === 'separate'
        ? roomPlans
        : roomPlans.map((_, index) => roomPlans[(seatCursor + index) % Math.max(roomPlans.length, 1)]);
      for (const room of candidates) {
        const seat = room?.seats.find((item) => !item.student);
        if (seat) {
          chosen = seat;
          chosenRoom = room;
          break;
        }
      }
    }
    if (!chosen) break;
    chosen.student = { _id: student._id, usn: student.usn, name: student.name, department: student.department, semester: student.semester };
    chosen.subject = subject.code;
    chosen.roomNumber = chosenRoom.roomNumber;
    seatCursor++;
  }
  const allocated = roomPlans.reduce((count, room) => count + room.seats.filter((seat) => seat.student).length, 0);
  const unallocated = students.length - allocated;
  if (unallocated > 0 && students.length <= totalCapacity) warnings.push(`${unallocated} student(s) could not be placed; review available rooms and try again.`);
  if (adjacentAssignments) warnings.push(`Anti-copying spacing could not avoid adjacency for ${adjacentAssignments} student(s) because of room capacity.`);
  return {
    exam: { _id: exam._id, name: exam.name, date: exam.date, session: exam.session, startTime: exam.startTime, endTime: exam.endTime },
    mode,
    totalStudents: students.length,
    allocated,
    unallocated,
    roomCount: roomPlans.filter((room) => room.seats.some((seat) => seat.student)).length,
    rooms: roomPlans.map((room) => ({ ...room, allocated: room.seats.filter((seat) => seat.student).length })),
    warnings,
  };
}
