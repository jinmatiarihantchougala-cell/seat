import test from 'node:test';
import assert from 'node:assert/strict';
import { computeSeatAllocation } from '../src/services/allocationEngine.js';

const sampleRooms = [
  {
    _id: 'room1',
    roomNumber: 'CS-101',
    building: 'Main',
    floor: '1st',
    rows: 2,
    columns: 2,
    isAvailable: true,
    unavailableSeats: [],
  },
];

const sampleStudents = [
  { studentId: 's1', usn: '1MS21CS001', studentName: 'Asha', subjectId: 'sub1' },
  { studentId: 's2', usn: '1MS21CS002', studentName: 'Bala', subjectId: 'sub1' },
  { studentId: 's3', usn: '1MS21CS003', studentName: 'Chitra', subjectId: 'sub2' },
  { studentId: 's4', usn: '1MS21CS004', studentName: 'Dev', subjectId: 'sub2' },
];

test('allocates all students when capacity is sufficient', () => {
  const result = computeSeatAllocation({
    studentsWithExam: sampleStudents,
    rooms: sampleRooms,
    mode: 'mixed',
  });
  assert.equal(result.allocations.length, 4);
  assert.equal(result.unallocatedStudents.length, 0);
  assert.equal(result.hasInsufficientCapacity, false);
});

test('detects insufficient capacity and never silently drops students', () => {
  const extraStudents = [
    ...sampleStudents,
    { studentId: 's5', usn: '1MS21CS005', studentName: 'Esha', subjectId: 'sub1' },
  ];
  const result = computeSeatAllocation({
    studentsWithExam: extraStudents,
    rooms: sampleRooms,
    mode: 'separate',
  });
  assert.equal(result.allocations.length, 4);
  assert.equal(result.unallocatedStudents.length, 1);
  assert.equal(result.hasInsufficientCapacity, true);
  assert.ok(result.warnings.some((w) => w.includes('Insufficient capacity')));
});

test('anti-copying mode avoids adjacent same-subject seats when possible', () => {
  const result = computeSeatAllocation({
    studentsWithExam: sampleStudents,
    rooms: sampleRooms,
    mode: 'anti-copying',
  });
  assert.equal(result.allocations.length, 4);
  // In a 2x2 grid with 2 sub1 and 2 sub2, diagonal placement avoids orthogonal adjacency
  const grid = new Map();
  for (const a of result.allocations) {
    grid.set(`${a.row}-${a.col}`, a.subjectId);
  }
  assert.notEqual(grid.get('1-1'), grid.get('1-2'));
  assert.notEqual(grid.get('1-1'), grid.get('2-1'));
});
