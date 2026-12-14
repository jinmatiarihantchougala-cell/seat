import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, EyeOff, GraduationCap, ArrowRight, Compass, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';
import api from '../api/client';
import SeatFinderPage from './SeatFinderPage';

export default function LoginPage() {
  const [activePortal, setActivePortal] = useState('admin'); // 'admin' | 'student'
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot'
  const [hasAdmin, setHasAdmin] = useState(true);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const { login, register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    api
      .get('/auth/setup-status')
      .then((res) => {
        setHasAdmin(res.data.hasAdmin);
        if (!res.data.hasAdmin) {
          setMode('register');
        }
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
        showToast('Welcome back, Admin!', 'success');
        navigate('/');
      } else if (mode === 'register') {
        await register(name, email, password);
        showToast('Admin account created successfully!', 'success');
        navigate('/');
      } else if (mode === 'forgot') {
        const res = await api.post('/auth/forgot-password', { email });
        showToast(res.data.message, 'success');
        setMode('login');
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Authentication failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className="mint-bg-blobs" aria-hidden="true">
        <div className="mint-blob mint-blob-1" />
        <div className="mint-blob mint-blob-2" />
        <div className="mint-blob mint-blob-3" />
      </div>

        <div
          style={{
            position: 'relative',
            zIndex: 1,
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            gap: 18,
          }}
        >
          {/* Portal Switcher Pill */}
          <div
            className="glass-card"
            style={{
              padding: 6,
              borderRadius: 'var(--radius-pill)',
              display: 'inline-flex',
              gap: 6,
            }}
          >
            <button
              type="button"
              onClick={() => setActivePortal('admin')}
              className="btn"
              style={{
                minHeight: 42,
                padding: '0 20px',
                background: activePortal === 'admin' ? 'var(--accent-dark)' : 'transparent',
                color: activePortal === 'admin' ? '#fff' : 'var(--text-secondary)',
              }}
            >
              <ShieldCheck size={16} />
              <span>Admin Login</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePortal('student')}
              className="btn"
              style={{
                minHeight: 42,
                padding: '0 20px',
                background: activePortal === 'student' ? 'var(--accent-dark)' : 'transparent',
                color: activePortal === 'student' ? '#fff' : 'var(--text-secondary)',
              }}
            >
              <Compass size={16} />
              <span>Student Seat Finder</span>
            </button>
          </div>

          {activePortal === 'student' ? (
            <div style={{ width: '100%', maxWidth: 820 }}>
              <SeatFinderPage embedded />
            </div>
          ) : (
          <motion.div
            className="glass-card"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            style={{ width: '100%', maxWidth: 440, padding: 32 }}
          >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
            <div
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                background: 'var(--accent-dark)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <GraduationCap size={26} />
            </div>
            <div>
              <h1 style={{ fontSize: 20, fontWeight: 700 }}>Smart Exam Seating</h1>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                Smart Allocation. Organized Examinations. Zero Confusion.
              </p>
            </div>
          </div>

          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 6 }}>
            {mode === 'login'
              ? 'Admin Sign In'
              : mode === 'register'
              ? 'Create Admin Account'
              : 'Reset Password'}
          </h2>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 22 }}>
            {mode === 'login'
              ? 'Sign in to manage exams, classrooms, and seat allocations.'
              : mode === 'register'
              ? 'Set up your administrator account to get started.'
              : 'Enter your admin email to request a password reset.'}
          </p>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {mode === 'register' && (
              <div>
                <label className="form-label" htmlFor="name">Full Name</label>
                <input
                  id="name"
                  type="text"
                  className="input-field"
                  placeholder="Dr. Ananya Rao"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            )}

            <div>
              <label className="form-label" htmlFor="email">Email Address</label>
              <input
                id="email"
                type="email"
                className="input-field"
                placeholder="admin@college.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="form-label" htmlFor="password">Password</label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    className="input-field"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={6}
                    style={{ paddingRight: 44 }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    style={{
                      position: 'absolute',
                      right: 4,
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      minWidth: 38,
                      minHeight: 38,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ marginTop: 4 }}>
              <span>
                {submitting
                  ? 'Please wait...'
                  : mode === 'login'
                  ? 'Sign In'
                  : mode === 'register'
                  ? 'Create Admin'
                  : 'Submit Request'}
              </span>
              <ArrowRight size={16} />
            </button>
          </form>

          <div
            style={{
              marginTop: 18,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 13,
            }}
          >
            {mode === 'login' && (
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setMode('forgot')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontWeight: 600,
                  }}
                >
                  <KeyRound size={14} />
                  <span>Forgot password?</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-primary)',
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  Create Admin Account
                </button>
              </div>
            )}
            {mode !== 'login' && (
              <button
                type="button"
                onClick={() => setMode('login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                Back to Sign In
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setActivePortal('student')}
              style={{ minHeight: 38, padding: '0 14px', fontSize: 13 }}
            >
              <Compass size={15} />
              <span>Student Seat Finder</span>
            </button>
          </div>
        </motion.div>
          )}
      </div>
    </>
  );
}
