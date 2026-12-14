import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/Toast';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import StudentsPage from './pages/StudentsPage';
import SubjectsPage from './pages/SubjectsPage';
import ClassroomsPage from './pages/ClassroomsPage';
import ExamsPage from './pages/ExamsPage';
import AllocationPage from './pages/AllocationPage';
import ReportsPage from './pages/ReportsPage';
import InvigilatorsPage from './pages/InvigilatorsPage';
import SeatFinderPage from './pages/SeatFinderPage';
import ImportStudentsPage from './pages/ImportStudentsPage';
import AttendancePage from './pages/AttendancePage';
import NotificationsPage from './pages/NotificationsPage';

function ProtectedRoute({ children }) {
  const { admin, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Loading...</p>
      </div>
    );
  }
  if (!admin) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function AppRoutes() {
  const [globalSearch, setGlobalSearch] = useState('');

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/seat-finder" element={<SeatFinderPage />} />
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <Layout globalSearch={globalSearch} setGlobalSearch={setGlobalSearch}>
              <Routes>
                <Route path="/" element={<DashboardPage />} />
                <Route path="/students" element={<StudentsPage globalSearch={globalSearch} />} />
                <Route path="/import-students" element={<ImportStudentsPage />} />
                <Route path="/subjects" element={<SubjectsPage globalSearch={globalSearch} />} />
                <Route path="/classrooms" element={<ClassroomsPage globalSearch={globalSearch} />} />
                <Route path="/exams" element={<ExamsPage />} />
                <Route path="/allocation" element={<AllocationPage />} />
                <Route path="/attendance" element={<AttendancePage />} />
                <Route path="/notifications" element={<NotificationsPage role="admin" />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/invigilators" element={<InvigilatorsPage globalSearch={globalSearch} />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Layout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </MotionConfig>
  );
}
