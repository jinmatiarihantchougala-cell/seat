import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Subject from '../models/Subject.js';
import Exam from '../models/Exam.js';

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/smart_exam_seating';

const cseSubjects = [
  // Semester 1
  { code: '21MAT11', name: 'Engineering Mathematics I', department: 'CSE', semester: 1 },
  { code: '21PHY12', name: 'Engineering Physics', department: 'CSE', semester: 1 },
  { code: '21ELE13', name: 'Basic Electrical & Electronics Engineering', department: 'CSE', semester: 1 },
  { code: '21PSP14', name: 'Programming for Problem Solving', department: 'CSE', semester: 1 },
  { code: '21EGR15', name: 'Engineering Graphics & CAD', department: 'CSE', semester: 1 },
  { code: '21ENG16', name: 'Communicative English & Technical Writing', department: 'CSE', semester: 1 },

  // Semester 2
  { code: '21MAT21', name: 'Engineering Mathematics II', department: 'CSE', semester: 2 },
  { code: '21CHE22', name: 'Engineering Chemistry', department: 'CSE', semester: 2 },
  { code: '21DLD23', name: 'Digital Logic & Electronics', department: 'CSE', semester: 2 },
  { code: '21OOP24', name: 'Object-Oriented Programming', department: 'CSE', semester: 2 },
  { code: '21ENV25', name: 'Environmental Studies & Ethics', department: 'CSE', semester: 2 },

  // Semester 3
  { code: '21DMS31', name: 'Discrete Mathematical Structures', department: 'CSE', semester: 3 },
  { code: '21DSA32', name: 'Data Structures and Algorithms', department: 'CSE', semester: 3 },
  { code: '21COA33', name: 'Computer Organization and Architecture', department: 'CSE', semester: 3 },
  { code: '21JAV34', name: 'Object-Oriented Programming with Java', department: 'CSE', semester: 3 },
  { code: '21MPC35', name: 'Microprocessors & Microcontrollers', department: 'CSE', semester: 3 },

  // Semester 4
  { code: '21DAA41', name: 'Design and Analysis of Algorithms', department: 'CSE', semester: 4 },
  { code: '21OS42', name: 'Operating Systems', department: 'CSE', semester: 4 },
  { code: '21DBMS43', name: 'Database Management Systems', department: 'CSE', semester: 4 },
  { code: '21TOC44', name: 'Formal Languages & Automata Theory', department: 'CSE', semester: 4 },
  { code: '21SE45', name: 'Software Engineering', department: 'CSE', semester: 4 },

  // Semester 5
  { code: '21CN51', name: 'Computer Networks', department: 'CSE', semester: 5 },
  { code: '21CD52', name: 'Compiler Design', department: 'CSE', semester: 5 },
  { code: '21WT53', name: 'Web Technologies & Full-Stack Development', department: 'CSE', semester: 5 },
  { code: '21ML54', name: 'Machine Learning & AI Fundamentals', department: 'CSE', semester: 5 },
  { code: '21PE55', name: 'Cloud Computing (Professional Elective I)', department: 'CSE', semester: 5 },

  // Semester 6
  { code: '21CNS61', name: 'Cryptography & Network Security', department: 'CSE', semester: 6 },
  { code: '21DL62', name: 'Artificial Intelligence & Deep Learning', department: 'CSE', semester: 6 },
  { code: '21DS63', name: 'Distributed Systems & DevOps', department: 'CSE', semester: 6 },
  { code: '21PE64', name: 'Professional Elective II', department: 'CSE', semester: 6 },
  { code: '21OE65', name: 'Open Elective I', department: 'CSE', semester: 6 },

  // Semester 7
  { code: '21PE71', name: 'Natural Language Processing (Elective III)', department: 'CSE', semester: 7 },
  { code: '21PE72', name: 'Big Data Analytics (Elective IV)', department: 'CSE', semester: 7 },
  { code: '21OE73', name: 'Open Elective II', department: 'CSE', semester: 7 },
  { code: '21PRJ74', name: 'Project Work Phase I & Internship Evaluation', department: 'CSE', semester: 7 },

  // Semester 8
  { code: '21PRJ81', name: 'Major Capstone Project Work', department: 'CSE', semester: 8 },
  { code: '21INT82', name: 'Full-Semester Industrial Internship', department: 'CSE', semester: 8 },
  { code: '21SEM83', name: 'Technical Seminar & Viva-Voce', department: 'CSE', semester: 8 },
];

async function seed() {
  await mongoose.connect(MONGODB_URI);
  console.log('Connected to MongoDB');

  const startDate = new Date();
  startDate.setDate(startDate.getDate() + 2); // start 2 days from today

  let subjectCount = 0;
  let examCount = 0;

  for (let i = 0; i < cseSubjects.length; i++) {
    const item = cseSubjects[i];
    const subject = await Subject.findOneAndUpdate(
      { code: item.code },
      { $set: item },
      { upsert: true, new: true }
    );
    subjectCount++;

    const examDate = new Date(startDate);
    examDate.setDate(startDate.getDate() + Math.floor(i / 2));
    const dateStr = examDate.toISOString().split('T')[0];
    const isMorning = i % 2 === 0;

    const examName = `Sem ${item.semester} — ${item.name}`;
    const existingExam = await Exam.findOne({ subject: subject._id, name: examName });
    if (!existingExam) {
      await Exam.create({
        name: examName,
        date: dateStr,
        subject: subject._id,
        department: item.department,
        semester: item.semester,
        startTime: isMorning ? '09:30' : '14:00',
        endTime: isMorning ? '12:30' : '17:00',
        session: isMorning ? 'Morning' : 'Afternoon',
        rooms: [],
        status: 'Scheduled',
      });
      examCount++;
    }
  }

  console.log(`Upserted ${subjectCount} CSE subjects and created ${examCount} exams.`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
