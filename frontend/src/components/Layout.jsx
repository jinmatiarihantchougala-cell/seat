import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Home,
  Users,
  BookOpen,
  Building2,
  CalendarDays,
  Grid3X3,
  FileText,
  UserCheck,
  Search,
  LogOut,
  GraduationCap,
  ClipboardCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import NotificationBell from './NotificationBell';

const navItems = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/students', label: 'Students', icon: Users },
  { to: '/subjects', label: 'Subjects', icon: BookOpen },
  { to: '/classrooms', label: 'Classrooms', icon: Building2 },
  { to: '/exams', label: 'Exams', icon: CalendarDays },
  { to: '/allocation', label: 'Allocation', icon: Grid3X3 },
  { to: '/attendance', label: 'Attendance', icon: ClipboardCheck },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/invigilators', label: 'Invigilators', icon: UserCheck },
];

export default function Layout({ children, globalSearch, setGlobalSearch }) {
  const { admin, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const initials = (admin?.name || 'AD')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <>
      <div className="mint-bg-blobs" aria-hidden="true">
        <div className="mint-blob mint-blob-1" />
        <div className="mint-blob mint-blob-2" />
        <div className="mint-blob mint-blob-3" />
      </div>

      <div className="app-shell">
        {/* Top Bar */}
        <header
          className="glass-card"
          style={{
            padding: '10px 18px',
            marginBottom: 24,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            flexWrap: 'wrap',
          }}
        >
          {/* Logo */}
          <div
            style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}
            onClick={() => navigate('/')}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 14,
                background: 'var(--accent-dark)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <GraduationCap size={22} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, lineHeight: 1.2 }}>
                Smart Exam
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 500 }}>
                Seating Planner
              </div>
            </div>
          </div>

          {/* Desktop Pill Tabs */}
          <nav className="desktop-nav-pills" aria-label="Main navigation">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                style={({ isActive }) => ({
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  minHeight: 40,
                  padding: '0 14px',
                  borderRadius: 'var(--radius-pill)',
                  fontSize: 13.5,
                  fontWeight: 600,
                  textDecoration: 'none',
                  background: isActive ? 'var(--accent-dark)' : 'transparent',
                  color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
                  transition: 'all 0.2s ease',
                })}
              >
                <item.icon size={15} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {/* Right Controls: Search, Seat Finder, Profile, Logout */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ position: 'relative', width: 170 }} className="hide-sm">
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-secondary)',
                }}
              />
              <input
                type="text"
                className="input-field"
                placeholder="Quick search..."
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                style={{ paddingLeft: 34, minHeight: 40, borderRadius: 'var(--radius-pill)' }}
                aria-label="Quick search"
              />
            </div>

            <NotificationBell
              role="admin"
              onViewAll={() => navigate('/notifications')}
              onNavigate={(link) => navigate(link || '/')}
            />

            <div
              title={admin?.name || 'Admin'}
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: 'var(--pill-green)',
                color: 'var(--text-primary)',
                fontWeight: 700,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid #fff',
              }}
            >
              {initials}
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={logout}
              title="Logout"
              aria-label="Logout"
              style={{ minWidth: 40, minHeight: 40 }}
            >
              <LogOut size={16} />
            </button>
          </div>
        </header>

        {/* Animated Page Content */}
        <AnimatePresence mode="wait">
          <motion.main
            key={location.pathname}
            initial={{ opacity: 0, y: 14, filter: 'blur(4px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            exit={{ opacity: 0, y: -8, filter: 'blur(4px)' }}
            transition={{ duration: 0.35, ease: 'easeOut' }}
          >
            {children}
          </motion.main>
        </AnimatePresence>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            style={({ isActive }) => ({
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              minWidth: 48,
              minHeight: 44,
              padding: '4px 8px',
              borderRadius: 14,
              fontSize: 11,
              fontWeight: 600,
              textDecoration: 'none',
              background: isActive ? 'var(--accent-dark)' : 'transparent',
              color: isActive ? '#FFFFFF' : 'var(--text-secondary)',
            })}
          >
            <item.icon size={17} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </>
  );
}
