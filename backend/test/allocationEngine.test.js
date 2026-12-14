import test from 'node:test';
import assert from 'node:assert/strict';
import { makePreview } from '../src/allocationEngine.js';

const exam = { _id: 'exam-1', name: 'Midterm', date: new Date('2026-12-13'), session: 'Morning', startTime: '09:00', endTime: '12:00' };
const subject = { code: 'CS101' };
const students = (count) => Array.from({ length: count }, (_, index) => ({
  _id: `student-${index}`,
  usn: `USN${index}`,
  name: `Student ${index}`,
  department: 'CS',
  semester: 3,
}));
const rooms = (count, columns = 2) => Array.from({ length: count }, (_, index) => ({
  _id: `room-${index}`,
  roomNumber: `R${index}`,
  building: 'Main',
  floor: 1,
  rows: 2,
  columns,
  capacity: 2 * columns,
}));

test('allocates each eligible student exactly once without exceeding room capacity', () => {
  const result = makePreview(exam, subject, students(6), rooms(2), 'mixed');
  const assigned = result.rooms.flatMap((room) => room.seats.filter((seat) => seat.student));
  assert.equal(result.allocated, 6);
  assert.equal(result.unallocated, 0);
  assert.equal(new Set(assigned.map((seat) => seat.student._id)).size, 6);
  assert.ok(result.rooms.every((room) => room.allocated <= room.capacity));
});

test('reports insufficient capacity and leaves every unseated student visible', () => {
  const result = makePreview(exam, subject, students(6), rooms(1), 'mixed');
  assert.equal(result.allocated, 4);
  assert.equal(result.unallocated, 2);
  assert.ok(result.warnings.some((warning) => warning.includes('Insufficient capacity')));
});

test('separate mode fills one subject cohort room-by-room', () => {
  const result = makePreview(exam, subject, students(5), rooms(2), 'separate');
  assert.deepEqual(result.rooms.map((room) => room.allocated), [4, 1]);
});

test('anti-copying mode avoids adjacent occupied seats where capacity allows', () => {
  const result = makePreview(exam, subject, students(4), rooms(1, 4), 'anti-copying');
  const occupied = result.rooms[0].seats.filter((seat) => seat.student);
  for (const seat of occupied) {
    const adjacent = occupied.some((other) => other !== seat &&
      ((other.row === seat.row && Math.abs(other.column - seat.column) === 1) ||
        (other.column === seat.column && Math.abs(other.row - seat.row) === 1)));
    assert.equal(adjacent, false);
  }
});

test('blocked students are reported as unallocated instead of being silently dropped', () => {
  const result = makePreview(exam, subject, students(2), rooms(1), 'mixed', new Set(), new Set(['student-0']));
  assert.equal(result.allocated, 1);
  assert.equal(result.unallocated, 1);
  assert.ok(result.warnings.some((warning) => warning.includes('another exam')));
});
