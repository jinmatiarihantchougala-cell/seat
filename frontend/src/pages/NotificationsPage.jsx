import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Trash2, Armchair, CalendarDays, ClipboardCheck, Info } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';

function timeAgo(dateStr) {
  const diff = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function getTypeIcon(type) {
  if (type === 'seating') return Armchair;
  if (type === 'exams') return CalendarDays;
  if (type === 'attendance') return ClipboardCheck;
  return Info;
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'seating', label: 'Seating' },
  { id: 'exams', label: 'Exams' },
  { id: 'attendance', label: 'Attendance' },
];

export default function NotificationsPage({ role = 'admin', studentToken = null, onNavigate }) {
  const [filter, setFilter] = useState('all');
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { showToast } = useToast();

  const authHeaders =
    role === 'student' && studentToken
      ? { headers: { Authorization: `Bearer ${studentToken}` } }
      : undefined;
  const basePath = role === 'student' ? '/notifications/student' : '/notifications';

  const fetchList = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (filter === 'unread') params.unread = 'true';
      else if (filter !== 'all') params.type = filter;

      const res = await api.get(basePath, { ...authHeaders, params });
      setNotifications(res.data.notifications || []);
    } catch {
      showToast('Failed to load notifications', 'error');
    } finally {
      setLoading(false);
    }
  }, [filter, basePath, studentToken]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const handleMarkAllRead = async () => {
    try {
      await api.patch(`${basePath}/read-all`, {}, authHeaders);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      showToast('All notifications marked as read', 'success');
    } catch {
      showToast('Failed to mark all as read', 'error');
    }
  };

  const handleOpen = async (item) => {
    if (!item.isRead) {
      try {
        await api.patch(`${basePath}/${item._id}/read`, {}, authHeaders);
        setNotifications((prev) =>
          prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n))
        );
      } catch {
        // ignore
      }
    }
    if (onNavigate) onNavigate(item.link || '/', item);
    else if (role === 'admin' && item.link) navigate(item.link);
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`${basePath}/${id}`, authHeaders);
      setNotifications((prev) => prev.filter((n) => n._id !== id));
      showToast('Notification deleted', 'success');
    } catch {
      showToast('Failed to delete notification', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Notifications</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Stay updated on seat allocations, exam schedules, and attendance alerts.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={handleMarkAllRead}>
          <CheckCheck size={16} />
          <span>Mark all as read</span>
        </button>
      </div>

      {/* Filter Pills */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className="btn"
            style={{
              minHeight: 38,
              padding: '0 16px',
              fontSize: 13,
              background: filter === f.id ? 'var(--accent-dark)' : 'rgba(255,255,255,0.7)',
              color: filter === f.id ? '#fff' : 'var(--text-primary)',
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="glass-card" style={{ padding: 20 }}>
        {loading ? (
          <p style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>Loading notifications...</p>
        ) : notifications.length === 0 ? (
          <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Bell size={38} style={{ marginBottom: 10, opacity: 0.45 }} />
            <p style={{ fontWeight: 700, fontSize: 16 }}>You&apos;re all caught up.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {notifications.map((item) => {
              const Icon = getTypeIcon(item.type);
              return (
                <div
                  key={item._id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '14px 16px',
                    borderRadius: 16,
                    background: item.isRead ? 'rgba(255,255,255,0.55)' : 'rgba(203, 232, 204, 0.65)',
                    gap: 12,
                  }}
                >
                  <div
                    onClick={() => handleOpen(item)}
                    style={{ display: 'flex', gap: 12, alignItems: 'flex-start', flex: 1, cursor: 'pointer' }}
                  >
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: 12,
                        background: '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Icon size={17} />
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 700, fontSize: 14.5 }}>{item.title}</span>
                        {!item.isRead && <span className="pill pill-success" style={{ fontSize: 10.5 }}>Unread</span>}
                      </div>
                      <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 3 }}>{item.message}</p>
                      <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{timeAgo(item.createdAt)}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger btn-icon"
                    onClick={() => handleDelete(item._id)}
                    aria-label="Delete notification"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
