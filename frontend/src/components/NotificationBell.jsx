import { useEffect, useState, useRef, useCallback } from 'react';
import { Bell, Armchair, CalendarDays, ClipboardCheck, Info, CheckCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '../api/client';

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

export default function NotificationBell({ role = 'admin', studentToken = null, onViewAll, onNavigate }) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const containerRef = useRef(null);

  const authHeaders = role === 'student' && studentToken
    ? { headers: { Authorization: `Bearer ${studentToken}` } }
    : undefined;

  const basePath = role === 'student' ? '/notifications/student' : '/notifications';

  const fetchNotifications = useCallback(async () => {
    if (role === 'student' && !studentToken) return;
    try {
      const res = await api.get(basePath, authHeaders);
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch {
      // ignore transient errors
    }
  }, [role, studentToken, basePath]);

  useEffect(() => {
    fetchNotifications();
    const timer = setInterval(fetchNotifications, 30000);
    const onFocus = () => fetchNotifications();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleMarkAllRead = async () => {
    try {
      await api.patch(`${basePath}/read-all`, {}, authHeaders);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  };

  const handleItemClick = async (item) => {
    if (!item.isRead) {
      try {
        await api.patch(`${basePath}/${item._id}/read`, {}, authHeaders);
        setNotifications((prev) =>
          prev.map((n) => (n._id === item._id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((c) => Math.max(0, c - 1));
      } catch {
        // ignore
      }
    }
    setOpen(false);
    if (onNavigate) onNavigate(item.link || '/', item);
  };

  const badgeText = unreadCount > 9 ? '9+' : unreadCount > 0 ? String(unreadCount) : null;

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <button
        type="button"
        className="btn btn-secondary btn-icon"
        onClick={() => setOpen((o) => !o)}
        aria-label={`Notifications (${unreadCount} unread)`}
        style={{ position: 'relative', minWidth: 40, minHeight: 40 }}
      >
        <Bell size={17} />
        {badgeText && (
          <span
            style={{
              position: 'absolute',
              top: -4,
              right: -4,
              minWidth: 19,
              height: 19,
              padding: '0 5px',
              borderRadius: 99,
              background: '#DC2626',
              color: '#FFFFFF',
              fontSize: 10.5,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '2px solid #FFFFFF',
            }}
          >
            {badgeText}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="glass-card"
            style={{
              position: 'absolute',
              right: 0,
              top: 48,
              width: 350,
              maxWidth: 'calc(100vw - 32px)',
              padding: 14,
              zIndex: 120,
              background: 'rgba(255, 255, 255, 0.96)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>Notifications</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#166534',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <CheckCheck size={14} />
                  <span>Mark all as read</span>
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13 }}>
                You&apos;re all caught up.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 300, overflowY: 'auto' }}>
                {notifications.slice(0, 6).map((item) => {
                  const Icon = getTypeIcon(item.type);
                  return (
                    <button
                      key={item._id}
                      type="button"
                      onClick={() => handleItemClick(item)}
                      style={{
                        textAlign: 'left',
                        width: '100%',
                        padding: '10px 10px',
                        borderRadius: 12,
                        border: 'none',
                        cursor: 'pointer',
                        background: item.isRead ? 'rgba(234, 246, 234, 0.35)' : 'rgba(203, 232, 204, 0.65)',
                        display: 'flex',
                        gap: 10,
                        alignItems: 'flex-start',
                      }}
                    >
                      <div
                        style={{
                          width: 30,
                          height: 30,
                          borderRadius: 10,
                          background: '#FFFFFF',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={15} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--text-primary)' }}>
                            {item.title}
                          </span>
                          {!item.isRead && (
                            <span
                              style={{ width: 8, height: 8, borderRadius: '50%', background: '#16A34A', flexShrink: 0 }}
                              aria-label="Unread"
                            />
                          )}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, lineHeight: 1.35 }}>
                          {item.message}
                        </div>
                        <div style={{ fontSize: 10.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                          {timeAgo(item.createdAt)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setOpen(false);
                if (onViewAll) onViewAll();
              }}
              style={{ width: '100%', marginTop: 10, minHeight: 38, fontSize: 12.5 }}
            >
              View all notifications
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
