import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import jsPDF from 'jspdf';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  LabelList,
} from 'recharts';
import {
  Search,
  GraduationCap,
  Download,
  ArrowLeft,
  RefreshCw,
  LogOut,
  Home,
  CalendarDays,
  Grid3X3,
  Ticket,
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
} from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';
import NotificationBell from '../components/NotificationBell';
import NotificationsPage from './NotificationsPage';
import AttendanceChart from '../components/AttendanceChart';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getDaysUntil(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(dateStr + 'T00:00:00');
  const diff = Math.round((target - today) / (1000 * 60 * 60 * 24));
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff > 1) return `In ${diff} days`;
  return 'Completed';
}

export default function SeatFinderPage({ embedded = false }) {
  const [studentName, setStudentName] = useState(() => localStorage.getItem('sesp_student_name') || '');
  const [usn, setUsn] = useState(() => localStorage.getItem('sesp_student_usn') || '');
  const [password, setPassword] = useState('');
  const [studentToken, setStudentToken] = useState(() => localStorage.getItem('sesp_student_token') || '');
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');

  const [dashboard, setDashboard] = useState(null);
  const [attendance, setAttendance] = useState(null);
  const [selectedExamCard, setSelectedExamCard] = useState(null);
  const [activeTab, setActiveTab] = useState('home'); // 'home' | 'exams' | 'map' | 'attendance' | 'notifications' | 'ticket'
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [lastSynced, setLastSynced] = useState(null);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const activeQueryRef = useRef({
    name: localStorage.getItem('sesp_student_name') || '',
    usn: localStorage.getItem('sesp_student_usn') || '',
    token: localStorage.getItem('sesp_student_token') || '',
  });

  const fetchStudentDashboard = useCallback(async (qName, qUsn, showSpinner = false) => {
    if (!qUsn) return;
    if (showSpinner) setLoading(true);
    try {
      const res = await api.get('/public/student-dashboard', {
        params: { name: qName, usn: qUsn },
      });
      setDashboard(res.data);
      setError('');
      setLastSynced(new Date());

      const firstWithSeat = res.data.exams.find((e) => e.seat);
      setSelectedExamCard((prev) => {
        if (prev) {
          const updated = res.data.exams.find((e) => String(e.examId) === String(prev.examId));
          if (updated) return updated;
        }
        return firstWithSeat || res.data.exams[0] || null;
      });
    } catch (err) {
      if (showSpinner) {
        setDashboard(null);
        setSelectedExamCard(null);
        setError(err.response?.data?.message || 'Student not found');
      }
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  const fetchAttendance = useCallback(async (tok) => {
    const t = tok || activeQueryRef.current.token;
    if (!t) return;
    try {
      const res = await api.get('/attendance/student/me', {
        headers: { Authorization: `Bearer ${t}` },
      });
      setAttendance(res.data);
    } catch {
      // ignore if token missing/expired
    }
  }, []);

  useEffect(() => {
    if (activeQueryRef.current.usn) {
      fetchStudentDashboard(activeQueryRef.current.name, activeQueryRef.current.usn, false);
      fetchAttendance(activeQueryRef.current.token);
    }

    const interval = setInterval(() => {
      if (activeQueryRef.current.usn) {
        fetchStudentDashboard(activeQueryRef.current.name, activeQueryRef.current.usn, false);
        fetchAttendance(activeQueryRef.current.token);
      }
    }, 30000);

    const handleFocus = () => {
      if (activeQueryRef.current.usn) {
        fetchStudentDashboard(activeQueryRef.current.name, activeQueryRef.current.usn, false);
        fetchAttendance(activeQueryRef.current.token);
      }
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', handleFocus);
    };
  }, [fetchStudentDashboard, fetchAttendance]);

  const performLogin = async (loginUsn, loginName, loginPass) => {
    setLoading(true);
    setError('');
    try {
      const loginRes = await api.post('/public/student-login', {
        usn: loginUsn.trim(),
        name: loginName.trim(),
        password: loginPass || undefined,
      });
      const tok = loginRes.data.token;
      const stu = loginRes.data.student;
      localStorage.setItem('sesp_student_token', tok);
      localStorage.setItem('sesp_student_name', stu.name);
      localStorage.setItem('sesp_student_usn', stu.usn);
      setStudentToken(tok);
      setStudentName(stu.name);
      setUsn(stu.usn);
      setMustChangePassword(Boolean(stu.mustChangePassword));
      activeQueryRef.current = { name: stu.name, usn: stu.usn, token: tok };

      await Promise.all([
        fetchStudentDashboard(stu.name, stu.usn, false),
        fetchAttendance(tok),
      ]);
    } catch (err) {
      setDashboard(null);
      setError(err.response?.data?.message || 'Invalid student credentials');
    } finally {
      setLoading(false);
    }
  };

  const handleFind = async (e) => {
    e.preventDefault();
    await performLogin(usn, studentName, password);
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    try {
      await api.post(
        '/public/student-change-password',
        { newPassword },
        { headers: { Authorization: `Bearer ${studentToken}` } }
      );
      setMustChangePassword(false);
      setNewPassword('');
      showToast('Password updated successfully!', 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update password', 'error');
    }
  };

  const handleStudentLogout = () => {
    localStorage.removeItem('sesp_student_name');
    localStorage.removeItem('sesp_student_usn');
    localStorage.removeItem('sesp_student_token');
    activeQueryRef.current = { name: '', usn: '', token: '' };
    setStudentName('');
    setUsn('');
    setPassword('');
    setStudentToken('');
    setDashboard(null);
    setAttendance(null);
    setSelectedExamCard(null);
    setError('');
  };

  const downloadHallTicket = (card) => {
    if (!dashboard || !card) return;
    const doc = new jsPDF();
    doc.setFillColor(234, 246, 234);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setFontSize(18);
    doc.setTextColor(20, 32, 26);
    doc.text('EXAMINATION HALL TICKET', 14, 20);
    doc.setFontSize(10);
    doc.setTextColor(92, 111, 99);
    doc.text('Smart Exam Seating Planner • Smart Allocation. Organized Examinations.', 14, 28);

    doc.setTextColor(20, 32, 26);
    doc.setFontSize(12);
    let y = 55;
    const lines = [
      ['Student Name', dashboard.student.name],
      ['USN', dashboard.student.usn],
      ['Department / Semester', `${dashboard.student.department} — Semester ${dashboard.student.semester}`],
      ['Exam Name', card.examName],
      ['Date & Session', `${card.date} (${card.startTime} – ${card.endTime}, ${card.session})`],
      ['Room Number', card.classroom?.roomNumber || 'Pending'],
      ['Building & Floor', card.classroom ? `${card.classroom.building}, ${card.classroom.floor}` : 'Pending'],
      ['Seat Number', card.seat?.seatNumber || 'Pending Allocation'],
    ];

    for (const [label, val] of lines) {
      doc.setFont(undefined, 'bold');
      doc.text(`${label}:`, 14, y);
      doc.setFont(undefined, 'normal');
      doc.text(String(val), 75, y);
      y += 10;
    }

    doc.save(`hall-ticket-${dashboard.student.usn}-${card.date}.pdf`);
  };

  const firstName = dashboard?.student?.name?.split(' ')[0] || 'Student';
  const avatarLetter = firstName[0]?.toUpperCase() || 'S';
  const confirmedCount = dashboard?.exams?.filter((e) => e.seat).length || 0;
  const activeCard = selectedExamCard || dashboard?.exams?.[0] || null;

  const renderSeatMap = (card) => {
    if (!card?.seat || !card?.classroom?.rows) {
      return (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13 }}>
          Seat map will appear once seating is allocated for this exam.
        </div>
      );
    }

    const occupiedSet = new Set(
      (card.occupiedSeats || []).map((s) => `${s.row}-${s.col}`)
    );

    return (
      <div>
        <div style={{ overflowX: 'auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: card.classroom.columns * 34 }}>
            {Array.from({ length: card.classroom.rows }, (_, rIdx) => {
              const r = rIdx + 1;
              return (
                <div
                  key={r}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${card.classroom.columns}, minmax(28px, 1fr))`,
                    gap: 6,
                  }}
                >
                  {Array.from({ length: card.classroom.columns }, (_, cIdx) => {
                    const c = cIdx + 1;
                    const isMine = r === card.seat.row && c === card.seat.col;
                    const isTaken = occupiedSet.has(`${r}-${c}`);

                    let bg = '#E9EFEA';
                    let fg = 'var(--text-secondary)';
                    if (isMine) {
                      bg = '#14201A';
                      fg = '#FFFFFF';
                    } else if (isTaken) {
                      bg = '#96C7A3';
                      fg = '#14201A';
                    }

                    return (
                      <div
                        key={`${r}-${c}`}
                        title={isMine ? `Your Seat (${card.seat.seatNumber})` : isTaken ? 'Taken' : 'Empty'}
                        style={{
                          height: 30,
                          borderRadius: 8,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 10,
                          fontWeight: 700,
                          background: bg,
                          color: fg,
                        }}
                      >
                        {isMine ? card.seat.seatNumber : ''}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 12, fontSize: 11.5, color: 'var(--text-secondary)', fontWeight: 500 }}>
          <span><strong style={{ color: '#14201A' }}>Dark</strong> = your seat</span>
          <span><strong style={{ color: '#2E7D32' }}>Green</strong> = taken</span>
          <span><strong>Pale</strong> = empty</span>
        </div>
      </div>
    );
  };

  const activeSubjects = attendance?.subjects?.length
    ? attendance.subjects
    : dashboard?.eligibility?.subjects || [];
  const totalAttendedCalc = attendance?.overall?.total
    ? attendance.overall.attended
    : activeSubjects.reduce((s, x) => s + (x.attended || 0), 0);
  const totalClassesCalc = attendance?.overall?.total
    ? attendance.overall.total
    : activeSubjects.reduce((s, x) => s + (x.total || 0), 0);
  const overallPct =
    totalClassesCalc > 0 ? Math.round((totalAttendedCalc / totalClassesCalc) * 100) : 0;
  const minPct = attendance?.minAttendancePct || dashboard?.eligibility?.minAttendancePct || 75;
  const ringRadius = 42;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (overallPct / 100) * ringCircumference;

  return (
    <>
      {!embedded && (
        <div className="mint-bg-blobs" aria-hidden="true">
          <div className="mint-blob mint-blob-1" />
          <div className="mint-blob mint-blob-2" />
          <div className="mint-blob mint-blob-3" />
        </div>
      )}

      <div
        style={{
          position: 'relative',
          zIndex: 1,
          minHeight: embedded ? 'auto' : '100vh',
          padding: embedded ? '0' : '24px 18px 96px',
          maxWidth: embedded ? '100%' : 1140,
          margin: '0 auto',
        }}
      >
        {/* Top Bar when standalone */}
        {!embedded && (
          <header
            className="glass-card"
            style={{
              padding: '10px 18px',
              marginBottom: 22,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 38, height: 38, borderRadius: 12, background: 'var(--accent-dark)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <GraduationCap size={20} />
              </div>
              <span style={{ fontWeight: 700, fontSize: 15 }}>Smart Exam Seating</span>
            </div>

            {dashboard && (
              <nav className="desktop-nav-pills" aria-label="Student navigation">
                {[
                  { id: 'home', label: 'Home' },
                  { id: 'exams', label: 'My exams' },
                  { id: 'map', label: 'Seat map' },
                  { id: 'attendance', label: 'Attendance' },
                  { id: 'notifications', label: 'Notifications' },
                  { id: 'ticket', label: 'Hall ticket' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    style={{
                      minHeight: 38,
                      padding: '0 14px',
                      borderRadius: 'var(--radius-pill)',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 13.5,
                      fontWeight: 600,
                      background: activeTab === t.id ? 'var(--accent-dark)' : 'transparent',
                      color: activeTab === t.id ? '#FFFFFF' : 'var(--text-secondary)',
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </nav>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="pill pill-green" style={{ fontSize: 11.5 }}>
                <RefreshCw size={12} />
                <span>Live{lastSynced ? ` • ${lastSynced.toLocaleTimeString()}` : ''}</span>
              </span>
              {dashboard && studentToken && (
                <NotificationBell
                  role="student"
                  studentToken={studentToken}
                  onViewAll={() => setActiveTab('notifications')}
                  onNavigate={(_link, item) => {
                    if (item?.type === 'attendance') setActiveTab('attendance');
                    else if (item?.type === 'exams') setActiveTab('exams');
                    else setActiveTab('home');
                  }}
                />
              )}
              {dashboard && (
                <>
                  <div
                    title={dashboard.student.name}
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: '50%',
                      background: 'var(--accent-dark)',
                      color: '#fff',
                      fontWeight: 700,
                      fontSize: 14,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {avatarLetter}
                  </div>
                  <button type="button" className="btn btn-secondary" onClick={handleStudentLogout} style={{ minHeight: 38, padding: '0 12px', fontSize: 12.5 }}>
                    <LogOut size={14} />
                    <span>Switch</span>
                  </button>
                </>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/login')} style={{ minHeight: 38, padding: '0 14px', fontSize: 12.5 }}>
                <ArrowLeft size={14} />
                <span>Admin</span>
              </button>
            </div>
          </header>
        )}

        {/* Student Login Form */}
        {!dashboard ? (
          <div className="glass-card" style={{ padding: 26, marginBottom: 24 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>Student Dashboard Login</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 18 }}>
              Enter your USN and Password (or Student Name) to view your exams, seat map, attendance, and notifications.
            </p>
            <form onSubmit={handleFind} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: 14, alignItems: 'end' }}>
              <div>
                <label className="form-label" htmlFor="usn-input">USN *</label>
                <input
                  id="usn-input"
                  type="text"
                  className="input-field"
                  placeholder="e.g. 1MS21CS001"
                  value={usn}
                  onChange={(e) => setUsn(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="form-label" htmlFor="student-name-input">Student Name</label>
                <input
                  id="student-name-input"
                  type="text"
                  className="input-field"
                  placeholder="e.g. Asha Rao"
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                />
              </div>
              <div>
                <label className="form-label" htmlFor="student-pass-input">Password (if set)</label>
                <input
                  id="student-pass-input"
                  type="password"
                  className="input-field"
                  placeholder="Temp: Student@123"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                <Search size={16} />
                <span>{loading ? 'Loading...' : 'Open My Dashboard'}</span>
              </button>
            </form>
            {error && (
              <div style={{ marginTop: 14 }}>
                <span className="pill pill-error">Login Failed</span>{' '}
                <span style={{ fontSize: 14, marginLeft: 8 }}>{error}</span>
              </div>
            )}
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(20,32,26,0.08)', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>Quick Example Logins:</span>
              {[
                { usn: '1MS21CS001', name: 'Riya Sharma', tag: 'Eligible' },
                { usn: '1MS21CS002', name: 'Aarav Patel', tag: 'Shortage' },
                { usn: '1MS21CS003', name: 'Sneha Kulkarni', tag: 'Eligible' },
              ].map((ex) => (
                <button
                  key={ex.usn}
                  type="button"
                  className="pill pill-green"
                  style={{ cursor: 'pointer', border: '1px solid rgba(20,32,26,0.12)' }}
                  onClick={() => {
                    setUsn(ex.usn);
                    setStudentName(ex.name);
                    setPassword('Student@123');
                    performLogin(ex.usn, ex.name, 'Student@123');
                  }}
                >
                  {ex.name} ({ex.usn} • {ex.tag})
                </button>
              ))}
            </div>
          </div>
        ) : (
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Greeting Row */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h1 style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
                  {getGreeting()}, {firstName}
                </h1>
                <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {confirmedCount > 0 ? 'Your seats are ready.' : 'Waiting for seat allocation.'} ({dashboard.student.usn} • {dashboard.student.department} Sem {dashboard.student.semester})
                </p>
              </div>
              {embedded && (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', background: 'rgba(255,255,255,0.6)', padding: 5, borderRadius: 'var(--radius-pill)', border: '1px solid var(--glass-border)' }}>
                  {[
                    { id: 'home', label: 'Home' },
                    { id: 'exams', label: 'My exams' },
                    { id: 'map', label: 'Seat map' },
                    { id: 'attendance', label: 'My Attendance' },
                    { id: 'notifications', label: 'Notifications' },
                    { id: 'ticket', label: 'Hall ticket' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className="btn"
                      style={{
                        minHeight: 36,
                        padding: '0 14px',
                        fontSize: 12.5,
                        background: activeTab === t.id ? 'var(--accent-dark)' : 'transparent',
                        color: activeTab === t.id ? '#fff' : 'var(--text-secondary)',
                      }}
                    >
                      {t.label}
                    </button>
                  ))}
                  {studentToken && (
                    <NotificationBell
                      role="student"
                      studentToken={studentToken}
                      onViewAll={() => setActiveTab('notifications')}
                      onNavigate={(_l, item) => {
                        if (item?.type === 'attendance') setActiveTab('attendance');
                        else setActiveTab('home');
                      }}
                    />
                  )}
                  <button type="button" className="btn btn-secondary" onClick={handleStudentLogout} style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5 }}>
                    <LogOut size={14} />
                    <span>Switch</span>
                  </button>
                </div>
              )}
            </div>

            {/* Exam Eligibility Banner */}
            {dashboard.eligibility && (
              <div
                className="glass-card"
                style={{
                  padding: '14px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                  border: dashboard.eligibility.overallEligible
                    ? '1px solid rgba(22, 101, 52, 0.25)'
                    : '1px solid rgba(153, 27, 27, 0.35)',
                  background: dashboard.eligibility.overallEligible
                    ? 'rgba(220, 252, 231, 0.72)'
                    : 'rgba(254, 226, 226, 0.80)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {dashboard.eligibility.overallEligible ? (
                    <CheckCircle2 size={20} style={{ color: '#166534', flexShrink: 0 }} />
                  ) : (
                    <AlertTriangle size={20} style={{ color: '#991B1B', flexShrink: 0 }} />
                  )}
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14.5, color: dashboard.eligibility.overallEligible ? '#166534' : '#991B1B' }}>
                      {dashboard.eligibility.overallEligible
                        ? 'Eligible to Sit for Examinations'
                        : 'Not Allowed to Sit for Exam — Attendance Shortage'}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-primary)', marginTop: 2 }}>
                      {dashboard.eligibility.overallEligible
                        ? `All subjects meet the minimum ${dashboard.eligibility.minAttendancePct}% attendance requirement.`
                        : `${dashboard.eligibility.shortageCount} subject(s) are below ${dashboard.eligibility.minAttendancePct}%. See all subject attendance below.`}
                    </div>
                  </div>
                </div>
                <span className={`pill ${dashboard.eligibility.overallEligible ? 'pill-success' : 'pill-error'}`}>
                  {dashboard.eligibility.overallEligible ? 'Allowed' : 'Blocked'}
                </span>
              </div>
            )}

            {activeTab === 'notifications' ? (
              <NotificationsPage
                role="student"
                studentToken={studentToken}
                onNavigate={(_link, item) => {
                  if (item?.type === 'attendance') setActiveTab('attendance');
                  else if (item?.type === 'exams') setActiveTab('exams');
                  else setActiveTab('home');
                }}
              />
            ) : activeTab === 'attendance' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {/* Overall Attendance Card with Circular Progress Ring */}
                <div className="glass-card" style={{ padding: 24, display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
                  <svg width="104" height="104" viewBox="0 0 104 104" aria-label={`Overall attendance ${overallPct}%`}>
                    <circle cx="52" cy="52" r={ringRadius} fill="none" stroke="rgba(20,32,26,0.1)" strokeWidth="10" />
                    <circle
                      cx="52"
                      cy="52"
                      r={ringRadius}
                      fill="none"
                      stroke={overallPct >= minPct ? '#22C55E' : '#EF4444'}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      transform="rotate(-90 52 52)"
                    />
                    <text x="52" y="57" textAnchor="middle" fontSize="18" fontWeight="700" fill="#14201A">
                      {overallPct}%
                    </text>
                  </svg>
                  <div>
                    <span className={`pill ${overallPct >= minPct ? 'pill-success' : 'pill-error'}`}>
                      {overallPct >= minPct ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                      <span>{overallPct >= minPct ? 'Safe Overall' : 'Shortage Warning'}</span>
                    </span>
                    <h2 style={{ fontSize: 22, fontWeight: 700, marginTop: 8 }}>My Attendance</h2>
                    <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                      Attended {totalAttendedCalc} of {totalClassesCalc} classes • Minimum required: {minPct}%
                    </p>
                  </div>
                </div>

                {/* Subject-wise Bar Chart */}
                <div className="glass-card" style={{ padding: 22 }}>
                  <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 14 }}>Subject-wise Attendance</h3>
                  {!activeSubjects.length ? (
                    <p style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>
                      No attendance recorded yet.
                    </p>
                  ) : (
                    <AttendanceChart data={activeSubjects} minPct={minPct} />
                  )}
                </div>

                {/* Subject Breakdown List */}
                {activeSubjects.length > 0 && (
                  <div className="glass-card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {activeSubjects.map((sub) => (
                      <div
                        key={sub.subjectId}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '12px 14px',
                          borderRadius: 14,
                          background: 'rgba(255,255,255,0.6)',
                          flexWrap: 'wrap',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14.5 }}>{sub.code} — {sub.name}</div>
                          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                            {sub.attended} / {sub.total} classes attended ({sub.pct}%)
                          </div>
                          {sub.isShortage && (
                            <div style={{ fontSize: 12.5, color: '#991B1B', fontWeight: 600, marginTop: 3 }}>
                              Attend {sub.classesNeeded} more class(es) in a row to reach {minPct}%
                            </div>
                          )}
                        </div>
                        <span className={`pill ${sub.isShortage ? 'pill-error' : 'pill-success'}`}>
                          {sub.isShortage ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
                          <span>{sub.isShortage ? `Shortage • ${sub.pct}%` : `Safe • ${sub.pct}%`}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                {/* 3 Summary Stat Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 16 }}>
                  <div className="glass-card" style={{ padding: 18 }}>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 500 }}>Exams scheduled</div>
                    <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>{dashboard.exams.length}</div>
                  </div>
                  <div className="glass-card" style={{ padding: 18 }}>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 500 }}>Seat status</div>
                    <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>
                      {activeCard?.seat ? 'Confirmed' : 'Pending'}
                    </div>
                  </div>
                  <div className="glass-card" style={{ padding: 18 }}>
                    <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', fontWeight: 500 }}>Overall attendance</div>
                    <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>
                      {totalClassesCalc ? `${overallPct}%` : '—'}
                    </div>
                  </div>
                </div>

                {/* Main 2-Column Student Dashboard Grid */}
                {(activeTab === 'home' || activeTab === 'map' || activeTab === 'ticket') && (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 20 }}>
                    <div className="glass-card" style={{ padding: 22 }}>
                      {!activeCard ? (
                        <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>No exams scheduled for your department and semester yet.</p>
                      ) : (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 20, alignItems: 'start' }}>
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                              <span style={{ fontSize: 13, color: 'var(--text-secondary)', fontWeight: 600 }}>Your next exam</span>
                              <span className="pill pill-green" style={{ fontSize: 11.5 }}>{getDaysUntil(activeCard.date)}</span>
                            </div>
                            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 6 }}>{activeCard.examName}</h2>
                            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                              {activeCard.date} • {activeCard.startTime} ({activeCard.session})
                            </p>
                            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                              {activeCard.classroom ? `${activeCard.classroom.building} • ${activeCard.classroom.floor}` : 'Building & floor pending'}
                            </p>

                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, margin: '18px 0' }}>
                              <span style={{ fontSize: 26, fontWeight: 800 }}>
                                {activeCard.classroom?.roomNumber ? `Room ${activeCard.classroom.roomNumber}` : 'Room TBD'}
                              </span>
                              <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-secondary)' }}>
                                {activeCard.seat ? `Seat ${activeCard.seat.seatNumber}` : 'Seat Pending'}
                              </span>
                            </div>

                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ width: '100%' }}
                              disabled={activeCard.isEligible === false || dashboard.eligibility?.overallEligible === false}
                              onClick={() => downloadHallTicket(activeCard)}
                            >
                              <Download size={16} />
                              <span>
                                {activeCard.isEligible === false || dashboard.eligibility?.overallEligible === false
                                  ? `Not Eligible (< ${dashboard.eligibility?.minAttendancePct || 75}% Attendance)`
                                  : 'Download hall ticket'}
                              </span>
                            </button>
                          </div>

                          <div>
                            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 10 }}>
                              {activeCard.classroom?.roomNumber ? `Where you sit — Room ${activeCard.classroom.roomNumber}` : 'Where you sit'}
                            </div>
                            {renderSeatMap(activeCard)}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right Card: Upcoming exams */}
                    <div className="glass-card" style={{ padding: 22 }}>
                      <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 14 }}>Upcoming exams</h2>
                      {dashboard.exams.length === 0 ? (
                        <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>No upcoming exams found.</p>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 340, overflowY: 'auto' }}>
                          {dashboard.exams.map((card) => {
                            const isSel = activeCard && String(activeCard.examId) === String(card.examId);
                            return (
                              <div
                                key={card.examId}
                                onClick={() => setSelectedExamCard(card)}
                                style={{
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  padding: '12px 14px',
                                  borderRadius: 14,
                                  background: isSel ? 'rgba(203, 232, 204, 0.55)' : 'rgba(255,255,255,0.55)',
                                  border: isSel ? '1.5px solid var(--accent-dark)' : '1px solid rgba(20,32,26,0.06)',
                                  cursor: 'pointer',
                                  gap: 10,
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: 14 }}>{card.examName}</div>
                                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                                    {card.date} • {card.startTime}
                                  </div>
                                </div>
                                <span className="pill pill-green" style={{ whiteSpace: 'nowrap' }}>
                                  {card.classroom?.roomNumber
                                    ? `Room ${card.classroom.roomNumber}${card.seat ? ` • ${card.seat.seatNumber}` : ''}`
                                    : card.status}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Full Exams Tab View */}
                {activeTab === 'exams' && (
                  <div className="glass-card" style={{ padding: 22 }}>
                    <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 14 }}>All My Exams ({dashboard.exams.length})</h2>
                    <div className="table-wrap">
                      <table className="mint-table">
                        <thead>
                          <tr>
                            <th>Exam</th>
                            <th>Date & Time</th>
                            <th>Room</th>
                            <th>Seat</th>
                            <th>Hall Ticket</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboard.exams.map((card) => (
                            <tr key={card.examId}>
                              <td style={{ fontWeight: 600 }}>{card.examName}</td>
                              <td>{card.date} • {card.startTime}–{card.endTime}</td>
                              <td>{card.classroom?.roomNumber || 'Pending'}</td>
                              <td>
                                <span className={`pill ${card.seat ? 'pill-success' : 'pill-green'}`}>
                                  {card.seat ? card.seat.seatNumber : 'Pending'}
                                </span>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}
                                  disabled={card.isEligible === false || dashboard.eligibility?.overallEligible === false}
                                  onClick={() => downloadHallTicket(card)}
                                >
                                  <Download size={13} />
                                  <span>{card.isEligible === false || dashboard.eligibility?.overallEligible === false ? 'Blocked' : 'PDF'}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Always show Subject-wise Attendance summary on Student Home */}
                {activeTab === 'home' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div className="glass-card" style={{ padding: 22 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                        <div>
                          <h3 style={{ fontSize: 17, fontWeight: 700 }}>
                            My Subject-wise Attendance (Minimum: {minPct}%)
                          </h3>
                          <p style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                            Overall: {totalAttendedCalc} / {totalClassesCalc} classes ({overallPct}%)
                          </p>
                        </div>
                        <span className={`pill ${dashboard.eligibility?.overallEligible !== false ? 'pill-success' : 'pill-error'}`}>
                          {dashboard.eligibility?.overallEligible !== false ? 'Eligible for Exam' : 'Shortage — Not Allowed'}
                        </span>
                      </div>

                      {!(attendance?.subjects?.length || dashboard.eligibility?.subjects?.length) ? (
                        <p style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary)' }}>
                          No attendance recorded yet.
                        </p>
                      ) : (
                        <AttendanceChart
                          data={attendance?.subjects?.length ? attendance.subjects : dashboard.eligibility.subjects}
                          minPct={minPct}
                        />
                      )}
                    </div>

                    {(attendance?.subjects?.length || dashboard.eligibility?.subjects?.length) > 0 && (
                      <div className="glass-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {(attendance?.subjects?.length ? attendance.subjects : dashboard.eligibility.subjects).map((sub) => (
                          <div
                            key={sub.subjectId}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '12px 14px',
                              borderRadius: 14,
                              background: 'rgba(255,255,255,0.65)',
                              flexWrap: 'wrap',
                              gap: 10,
                            }}
                          >
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 14.5 }}>{sub.code} — {sub.name}</div>
                              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                                {sub.attended} / {sub.total} classes attended ({sub.pct}%)
                              </div>
                              {sub.isShortage && (
                                <div style={{ fontSize: 12.5, color: '#991B1B', fontWeight: 600, marginTop: 3 }}>
                                  Attend {sub.classesNeeded} more class(es) in a row to reach {minPct}%
                                </div>
                              )}
                            </div>
                            <span className={`pill ${sub.isShortage ? 'pill-error' : 'pill-success'}`}>
                              {sub.isShortage ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
                              <span>{sub.isShortage ? `Shortage • ${sub.pct}%` : `Safe • ${sub.pct}%`}</span>
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </motion.div>
        )}
      </div>

      {/* Forced Password Change Modal on First Login */}
      {mustChangePassword && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 420, width: '100%', padding: 24, background: 'rgba(255,255,255,0.96)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <span className="pill pill-warning"><KeyRound size={14} /> First Login Security</span>
            </div>
            <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 6 }}>Change Temporary Password</h2>
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Please set a new personal password (at least 6 characters) before continuing.
            </p>
            <form onSubmit={handlePasswordChange} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <input
                type="password"
                className="input-field"
                placeholder="New password (min 6 chars)"
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
              <button type="submit" className="btn btn-primary">Save New Password</button>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation for Standalone Student Dashboard */}
      {!embedded && dashboard && (
        <nav className="mobile-bottom-nav" aria-label="Student mobile navigation">
          {[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'exams', label: 'Exams', icon: CalendarDays },
            { id: 'attendance', label: 'Attendance', icon: ClipboardCheck },
            { id: 'map', label: 'Map', icon: Grid3X3 },
            { id: 'ticket', label: 'Ticket', icon: Ticket },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                minWidth: 50,
                minHeight: 44,
                padding: '4px 8px',
                borderRadius: 16,
                border: 'none',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 600,
                background: activeTab === item.id ? 'var(--accent-dark)' : 'transparent',
                color: activeTab === item.id ? '#FFFFFF' : 'var(--text-secondary)',
              }}
            >
              <item.icon size={17} />
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      )}
    </>
  );
}
