import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Users,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Armchair,
  Sparkles,
  Plus,
  FileText,
  ArrowRight,
} from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import CountUp from '../components/CountUp';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function DashboardPage() {
  const { admin } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/dashboard/stats')
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  const stats = data?.stats || {
    totalStudents: 0,
    totalClassrooms: 0,
    totalExams: 0,
    allocatedStudents: 0,
    upcomingExams: 0,
    availableSeats: 0,
  };

  const statCards = [
    { label: 'Total Students', value: stats.totalStudents, icon: Users, pill: 'Registered' },
    { label: 'Classrooms', value: stats.totalClassrooms, icon: Building2, pill: 'Rooms' },
    { label: 'Total Exams', value: stats.totalExams, icon: CalendarDays, pill: 'Scheduled' },
    { label: 'Allocated Students', value: stats.allocatedStudents, icon: CheckCircle2, pill: 'Seated' },
    { label: 'Upcoming Exams', value: stats.upcomingExams, icon: Clock, pill: 'Next' },
    { label: 'Available Seats', value: stats.availableSeats, icon: Armchair, pill: 'Capacity' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Greeting Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
        }}
      >
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.02em' }}>
            {getGreeting()}, {admin?.name?.split(' ')[0] || 'Admin'}
          </h1>
          <p style={{ fontSize: 14.5, color: 'var(--text-secondary)', marginTop: 4 }}>
            Smart Allocation. Organized Examinations. Zero Confusion.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => navigate('/allocation')}
        >
          <Sparkles size={17} />
          <span>Generate Seating</span>
        </button>
      </div>

      {error && (
        <div className="glass-card" style={{ padding: 16, borderColor: 'var(--error-text)' }}>
          <span className="pill pill-error">Error</span>{' '}
          <span style={{ fontSize: 14, marginLeft: 8 }}>{error}</span>
        </div>
      )}

      {/* Stat Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
          gap: 16,
        }}
      >
        {statCards.map((card, idx) => (
          <motion.div
            key={card.label}
            className="glass-card glass-card-hover"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: idx * 0.05 }}
            style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="pill pill-green">{card.pill}</span>
              <card.icon size={19} style={{ color: 'var(--text-secondary)' }} />
            </div>
            <div style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.1 }}>
              {loading ? '—' : <CountUp value={card.value} />}
            </div>
            <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', fontWeight: 500 }}>
              {card.label}
            </div>
          </motion.div>
        ))}
      </div>

      {/* Main Content + Right Side Panel */}
      <div className="main-grid with-panel">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {/* Upcoming Exams */}
          <div className="glass-card" style={{ padding: 22 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700 }}>Upcoming Exams</h2>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => navigate('/exams')}
                style={{ minHeight: 36, padding: '0 14px', fontSize: 13 }}
              >
                <span>View All</span>
                <ArrowRight size={14} />
              </button>
            </div>

            {!data?.upcomingExams?.length ? (
              <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
                No upcoming exams found.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {data.upcomingExams.map((ex) => (
                  <div
                    key={ex._id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '12px 14px',
                      borderRadius: 14,
                      background: 'rgba(255,255,255,0.55)',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14.5 }}>{ex.name}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        {ex.subject?.code} • {ex.date} • {ex.startTime}–{ex.endTime} ({ex.session})
                      </div>
                    </div>
                    <span className={`pill ${ex.status === 'Allocated' ? 'pill-success' : 'pill-green'}`}>
                      {ex.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Side Panel: Quick Actions & Recent Activity */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div className="glass-card" style={{ padding: 22 }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 14 }}>Quick Actions</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/students')}>
                <Plus size={16} />
                <span>Add / Import Students</span>
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/classrooms')}>
                <Building2 size={16} />
                <span>Manage Classrooms</span>
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/exams')}>
                <CalendarDays size={16} />
                <span>Schedule an Exam</span>
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => navigate('/reports')}>
                <FileText size={16} />
                <span>Download Reports</span>
              </button>
            </div>
          </div>

          <div className="glass-card" style={{ padding: 22 }}>
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 14 }}>Recent Activity</h2>
            {!data?.recentActivity?.length ? (
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                No recent seat allocations yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {data.recentActivity.map((act) => (
                  <div
                    key={act.id}
                    style={{
                      fontSize: 13,
                      paddingBottom: 10,
                      borderBottom: '1px solid rgba(20,32,26,0.06)',
                    }}
                  >
                    <div style={{ fontWeight: 500 }}>{act.message}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                      {act.examName}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
