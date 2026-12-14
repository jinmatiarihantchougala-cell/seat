# Smart Exam Seating Planner

**Tagline:** Smart Allocation. Organized Examinations. Zero Confusion.

A full-stack MERN application with a Soft "Mint Glass" UI for managing students, subjects, classrooms, exam schedules, invigilators, automatic seat allocation, interactive visual seating charts, PDF/Excel reports, and a public Student Seat Finder.

## Tech Stack
- **Frontend:** React 18, Vite, React Router, Framer Motion, Recharts, Lucide React, Axios, SheetJS (`xlsx`), `jspdf` + `jspdf-autotable`
- **Backend:** Node.js, Express.js, Mongoose, JWT (`jsonwebtoken`), `bcryptjs`
- **Database:** MongoDB

## Prerequisites
- Node.js 18+
- MongoDB running locally on `127.0.0.1:27017` (or a MongoDB Atlas connection string)

## Installation & Running

### 1. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
The backend API runs on `http://localhost:5000`.

### 2. Frontend
```bash
cd frontend
npm install
npm run dev
```
The frontend runs on `http://localhost:5173`.

### 3. First-Time Setup
1. Open `http://localhost:5173` in your browser.
2. Since no admin exists initially, you will be prompted to create the first Admin account.
3. Public Student Seat Finder is available at `http://localhost:5173/seat-finder`.

## Running Tests
```bash
cd backend
npm test
```
