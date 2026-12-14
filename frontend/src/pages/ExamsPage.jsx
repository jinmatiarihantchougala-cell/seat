import { useEffect, useState } from 'react';
import { Plus, Trash2, Edit3, CalendarDays, List, ChevronLeft, ChevronRight } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';
import ConfirmDialog from '../components/ConfirmDialog';
import { DEPARTMENT_GROUPS } from '../constants/departments';

export default function ExamsPage() {
  const [exams, setExams] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState('month'); // 'month' | 'week' | 'list'
  const [currentDate, setCurrentDate] = useState(new Date());

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    name: '',
    date: new Date().toISOString().split('T')[0],
    subject: '',
    department: '',
    semester: 1,
    startTime: '09:30',
    endTime: '12:30',
    session: 'Morning',
    rooms: [],
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const { showToast } = useToast();

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [exRes, subRes, roomRes] = await Promise.all([
        api.get('/exams'),
        api.get('/subjects'),
        api.get('/classrooms'),
      ]);
      setExams(exRes.data);
      setSubjects(subRes.data);
      setClassrooms(roomRes.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load exams', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm({
      name: '',
      date: new Date().toISOString().split('T')[0],
      subject: subjects[0]?._id || '',
      department: subjects[0]?.department || '',
      semester: subjects[0]?.semester || 1,
      startTime: '09:30',
      endTime: '12:30',
      session: 'Morning',
      rooms: [],
    });
    setModalOpen(true);
  };

  const openEdit = (ex) => {
    setEditing(ex);
    setForm({
      name: ex.name,
      date: ex.date,
      subject: ex.subject?._id || ex.subject,
      department: ex.department,
      semester: ex.semester,
      startTime: ex.startTime,
      endTime: ex.endTime,
      session: ex.session,
      rooms: (ex.rooms || []).map((r) => r._id || r),
    });
    setModalOpen(true);
  };

  const handleSubjectChange = (subId) => {
    const sub = subjects.find((s) => s._id === subId);
    setForm((prev) => ({
      ...prev,
      subject: subId,
      department: sub ? sub.department : prev.department,
      semester: sub ? sub.semester : prev.semester,
    }));
  };

  const toggleRoom = (roomId) => {
    setForm((prev) => ({
      ...prev,
      rooms: prev.rooms.includes(roomId)
        ? prev.rooms.filter((id) => id !== roomId)
        : [...prev.rooms, roomId],
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/exams/${editing._id}`, form);
        showToast('Exam updated', 'success');
      } else {
        await api.post('/exams', form);
        showToast('Exam scheduled', 'success');
      }
      setModalOpen(false);
      fetchAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save exam', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/exams/${deleteTarget._id}`);
      showToast('Exam deleted', 'success');
      setDeleteTarget(null);
      fetchAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete exam', 'error');
    }
  };

  // Calendar helpers
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const monthName = currentDate.toLocaleString('default', { month: 'long', year: 'numeric' });
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();

  const shiftMonth = (delta) => {
    setCurrentDate(new Date(year, month + delta, 1));
  };

  // Week helpers (Sun - Sat around currentDate)
  const startOfWeek = new Date(currentDate);
  startOfWeek.setDate(currentDate.getDate() - currentDate.getDay());
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    return d;
  });

  const formatYMD = (d) => {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${mm}-${dd}`;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Exams Schedule</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Schedule exams with automatic room-booking conflict detection.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 4, background: 'rgba(255,255,255,0.6)', padding: 4, borderRadius: 'var(--radius-pill)' }}>
            {['month', 'week', 'list'].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setViewMode(v)}
                className="btn"
                style={{
                  minHeight: 36,
                  padding: '0 14px',
                  fontSize: 13,
                  background: viewMode === v ? 'var(--accent-dark)' : 'transparent',
                  color: viewMode === v ? '#fff' : 'var(--text-secondary)',
                }}
              >
                {v === 'list' ? <List size={14} /> : <CalendarDays size={14} />}
                <span style={{ textTransform: 'capitalize' }}>{v}</span>
              </button>
            ))}
          </div>

          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            <span>Schedule Exam</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="glass-card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>
          Loading exams...
        </div>
      ) : viewMode === 'month' ? (
        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700 }}>{monthName}</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn btn-secondary btn-icon" onClick={() => shiftMonth(-1)} aria-label="Previous month">
                <ChevronLeft size={16} />
              </button>
              <button type="button" className="btn btn-secondary btn-icon" onClick={() => shiftMonth(1)} aria-label="Next month">
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8 }}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textAlign: 'center', paddingBottom: 6 }}>
                {d}
              </div>
            ))}
            {Array.from({ length: firstDayOfWeek }).map((_, i) => (
              <div key={`empty-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const dayNum = i + 1;
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              const dayExams = exams.filter((e) => e.date === dateStr);
              return (
                <div
                  key={dateStr}
                  style={{
                    minHeight: 88,
                    padding: 8,
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.55)',
                    border: '1px solid rgba(20,32,26,0.06)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)' }}>{dayNum}</span>
                  {dayExams.map((ex) => (
                    <div
                      key={ex._id}
                      onClick={() => openEdit(ex)}
                      style={{
                        background: 'var(--pill-green)',
                        padding: '4px 7px',
                        borderRadius: 8,
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                      title={`${ex.name} (${ex.session})`}
                    >
                      {ex.subject?.code || ex.name}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ) : viewMode === 'week' ? (
        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2 style={{ fontSize: 18, fontWeight: 700 }}>Weekly View</h2>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => {
                  const d = new Date(currentDate);
                  d.setDate(d.getDate() - 7);
                  setCurrentDate(d);
                }}
                aria-label="Previous week"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-icon"
                onClick={() => {
                  const d = new Date(currentDate);
                  d.setDate(d.getDate() + 7);
                  setCurrentDate(d);
                }}
                aria-label="Next week"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
            {weekDays.map((d) => {
              const ymd = formatYMD(d);
              const dayExams = exams.filter((e) => e.date === ymd);
              return (
                <div
                  key={ymd}
                  style={{
                    minHeight: 160,
                    padding: 12,
                    borderRadius: 16,
                    background: 'rgba(255,255,255,0.6)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 13 }}>
                    {d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </div>
                  {dayExams.length === 0 ? (
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>No exams</span>
                  ) : (
                    dayExams.map((ex) => (
                      <div
                        key={ex._id}
                        onClick={() => openEdit(ex)}
                        style={{
                          background: 'var(--pill-green)',
                          padding: 8,
                          borderRadius: 10,
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ fontWeight: 700 }}>{ex.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                          {ex.startTime}–{ex.endTime} ({ex.session})
                        </div>
                      </div>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="glass-card" style={{ padding: 18 }}>
          {exams.length === 0 ? (
            <p style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>No exams scheduled yet.</p>
          ) : (
            <div className="table-wrap">
              <table className="mint-table">
                <thead>
                  <tr>
                    <th>Exam Name</th>
                    <th>Subject</th>
                    <th>Date & Session</th>
                    <th>Rooms</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {exams.map((ex) => (
                    <tr key={ex._id}>
                      <td style={{ fontWeight: 600 }}>{ex.name}</td>
                      <td><span className="pill pill-green">{ex.subject?.code}</span> {ex.subject?.name}</td>
                      <td>{ex.date} • {ex.startTime}–{ex.endTime} ({ex.session})</td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {(ex.rooms || []).map((r) => (
                            <span key={r._id} className="pill pill-green" style={{ fontSize: 11 }}>{r.roomNumber}</span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <span className={`pill ${ex.status === 'Allocated' ? 'pill-success' : 'pill-green'}`}>
                          {ex.status}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-icon" onClick={() => openEdit(ex)} aria-label="Edit exam">
                            <Edit3 size={15} />
                          </button>
                          <button type="button" className="btn btn-danger btn-icon" onClick={() => setDeleteTarget(ex)} aria-label="Delete exam">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {modalOpen && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 520, width: '100%', padding: 24, background: 'rgba(255,255,255,0.95)', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 16 }}>
              {editing ? 'Edit Exam' : 'Schedule Exam'}
            </h2>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="form-label">Exam Name</label>
                <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="End Sem DBMS Exam" required />
              </div>
              <div>
                <label className="form-label">Subject</label>
                <select className="select-field" value={form.subject} onChange={(e) => handleSubjectChange(e.target.value)} required>
                  <option value="">Select Subject</option>
                  {subjects.map((s) => (
                    <option key={s._id} value={s._id}>{s.code} — {s.name}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="form-label">Department</label>
                  <select className="select-field" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} required>
                    <option value="">Select Department</option>
                    {DEPARTMENT_GROUPS.map((g) => (
                      <optgroup key={g.group} label={g.group}>
                        {g.departments.map((d) => (
                          <option key={d.code} value={d.code}>{d.label}</option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">Semester</label>
                  <input type="number" min="1" max="10" className="input-field" value={form.semester} onChange={(e) => setForm({ ...form, semester: Number(e.target.value) })} required />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="form-label">Date</label>
                  <input type="date" className="input-field" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
                </div>
                <div>
                  <label className="form-label">Session</label>
                  <select className="select-field" value={form.session} onChange={(e) => setForm({ ...form, session: e.target.value })}>
                    <option value="Morning">Morning</option>
                    <option value="Afternoon">Afternoon</option>
                    <option value="Evening">Evening</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="form-label">Start Time</label>
                  <input type="time" className="input-field" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} required />
                </div>
                <div>
                  <label className="form-label">End Time</label>
                  <input type="time" className="input-field" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} required />
                </div>
              </div>
              <div>
                <label className="form-label">Assign Classrooms (optional — defaults to all available)</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, padding: 8, background: 'rgba(234,246,234,0.6)', borderRadius: 12 }}>
                  {classrooms.filter((c) => c.isAvailable).map((room) => {
                    const active = form.rooms.includes(room._id);
                    return (
                      <button
                        key={room._id}
                        type="button"
                        onClick={() => toggleRoom(room._id)}
                        className={`pill ${active ? 'pill-success' : 'pill-green'}`}
                        style={{ cursor: 'pointer', border: active ? '1px solid var(--success-text)' : '1px solid transparent' }}
                      >
                        {room.roomNumber} ({room.capacity})
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">{editing ? 'Update' : 'Schedule'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Exam"
        message={`Delete exam "${deleteTarget?.name}" and its seat allocations?`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
