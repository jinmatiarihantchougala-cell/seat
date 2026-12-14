import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CalendarDays, Check, Plus, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { getError, request } from './api.js';

function Header({ eyebrow, title, description, action }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function RecordForm({ title, fields, values, onChange, onClose, onSubmit, saving }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card"><div className="modal-head"><div><div className="eyebrow">EXAM SCHEDULE</div><h2>{title}</h2></div><button className="icon-btn" onClick={onClose} aria-label="Close dialog"><X size={19} /></button></div><form className="form-stack modal-form" onSubmit={onSubmit}>{fields.map((field) => <label key={field.key}>{field.label}{field.options ? <select required value={values[field.key] || ''} onChange={(event) => onChange(field.key, event.target.value)}><option value="">Select {field.label.toLowerCase()}…</option>{field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <input required type={field.type || 'text'} value={values[field.key] ?? ''} onChange={(event) => onChange(field.key, event.target.value)} min={field.type === 'number' ? 1 : undefined} />}</label>)}<div className="modal-actions"><button type="button" className="button button-outline" onClick={onClose}>Cancel</button><button className="button button-dark" disabled={saving}>{saving ? <span className="spinner" /> : <Check size={16} />} Save exam</button></div></form></section></div>;
}

function dateOnly(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function ExamsPage({ notify }) {
  const [exams, setExams] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mode, setMode] = useState('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [examData, subjectData] = await Promise.all([request('/exams'), request('/subjects')]);
      setExams(examData.items || []);
      setSubjects(subjectData.items || []);
    } catch (requestError) { setError(getError(requestError)); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  const dates = useMemo(() => {
    if (mode === 'week') {
      const start = new Date(cursor);
      start.setDate(start.getDate() - start.getDay());
      return Array.from({ length: 7 }, (_, index) => {
        const date = new Date(start);
        date.setDate(start.getDate() + index);
        return date;
      });
    }
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    first.setDate(first.getDate() - first.getDay());
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(first);
      date.setDate(first.getDate() + index);
      return date;
    });
  }, [cursor, mode]);

  function moveCursor(amount) {
    const next = new Date(cursor);
    if (mode === 'week') next.setDate(next.getDate() + amount * 7);
    else next.setMonth(next.getMonth() + amount);
    setCursor(next);
  }
  function create() {
    setForm({ name: '', date: dateOnly(cursor), subject: '', department: '', semester: '', startTime: '09:00', endTime: '12:00', session: 'Morning' });
    setModal({ mode: 'create' });
  }
  function edit(exam) {
    setForm({ name: exam.name, date: dateOnly(new Date(exam.date)), subject: exam.subject?.code || '', department: exam.department, semester: exam.semester, startTime: exam.startTime, endTime: exam.endTime, session: exam.session });
    setModal({ mode: 'edit', id: exam._id });
  }
  function updateField(key, value) {
    if (key === 'subject') {
      const subject = subjects.find((item) => item.code === value);
      setForm((current) => ({ ...current, subject: value, department: subject?.department || current.department, semester: subject?.semester || current.semester }));
    } else setForm((current) => ({ ...current, [key]: value }));
  }
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await request(modal.mode === 'edit' ? `/exams/${modal.id}` : '/exams', { method: modal.mode === 'edit' ? 'PUT' : 'POST', data: { ...form, semester: Number(form.semester) } });
      notify(`Exam ${modal.mode === 'edit' ? 'updated' : 'scheduled'} successfully.`);
      setModal(null);
      await load();
    } catch (requestError) { notify(getError(requestError), 'error'); }
    finally { setSaving(false); }
  }
  async function remove(exam) {
    if (!window.confirm(`Delete “${exam.name}”? This cannot be undone.`)) return;
    try {
      await request(`/exams/${exam._id}`, { method: 'DELETE' });
      notify('Exam deleted.');
      await load();
    } catch (requestError) { notify(getError(requestError), 'error'); }
  }

  const eventsOn = (date) => exams.filter((exam) => dateOnly(new Date(exam.date)) === dateOnly(date));
  const periodLabel = mode === 'month'
    ? cursor.toLocaleDateString('en', { month: 'long', year: 'numeric' })
    : `${dates[0]?.toLocaleDateString('en', { month: 'short', day: 'numeric' })} – ${dates[6]?.toLocaleDateString('en', { month: 'short', day: 'numeric', year: 'numeric' })}`;
  const fields = [
    { key: 'name', label: 'Exam name' },
    { key: 'subject', label: 'Subject', options: subjects.map((subject) => ({ value: subject.code, label: `${subject.code} · ${subject.name}` })) },
    { key: 'department', label: 'Department' },
    { key: 'semester', label: 'Semester', type: 'number' },
    { key: 'date', label: 'Exam date', type: 'date' },
    { key: 'startTime', label: 'Start time', type: 'time' },
    { key: 'endTime', label: 'End time', type: 'time' },
    { key: 'session', label: 'Session' },
  ];

  return <><Header eyebrow="EXAM CALENDAR" title="Exams" description="Schedule exams and keep your exam calendar in sync." action={<button className="button button-dark" onClick={create}><Plus size={17} /> Schedule exam</button>} /><section className="glass-card calendar-card"><div className="calendar-toolbar"><div className="calendar-nav"><button className="icon-btn" onClick={() => moveCursor(-1)} aria-label="Previous period"><ArrowLeft size={17} /></button><button className="button button-outline small" onClick={() => setCursor(new Date())}>Today</button><button className="icon-btn" onClick={() => moveCursor(1)} aria-label="Next period"><ArrowRight size={17} /></button><h2>{periodLabel}</h2></div><div className="view-switch"><button className={mode === 'month' ? 'selected' : ''} onClick={() => setMode('month')}>Month</button><button className={mode === 'week' ? 'selected' : ''} onClick={() => setMode('week')}>Week</button></div></div>{error ? <div className="empty-state"><div className="empty-icon error"><AlertCircle size={23} /></div><h3>Couldn’t load the exam schedule</h3><p>{error}</p><button className="button button-outline" onClick={load}>Try again</button></div> : loading ? <div className="loading-state"><span className="spinner" /> Loading exam calendar…</div> : <div className={`calendar-grid ${mode === 'week' ? 'week-view' : ''}`}>{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div className="calendar-day-label" key={day}>{day}</div>)}{dates.map((date) => {
    const dayEvents = eventsOn(date);
    const inCurrentMonth = date.getMonth() === cursor.getMonth() || mode === 'week';
    const today = dateOnly(date) === dateOnly(new Date());
    return <div className={`calendar-cell ${inCurrentMonth ? '' : 'outside-month'} ${today ? 'is-today' : ''}`} key={date.toISOString()}><div className="calendar-date">{date.getDate()}{today && <span>Today</span>}</div><div className="calendar-events">{dayEvents.map((exam) => <div key={exam._id} className="calendar-event" title={`${exam.name} · ${exam.startTime}–${exam.endTime}`}><button className="calendar-event-open" onClick={() => edit(exam)}><b>{exam.name}</b><span>{exam.startTime} · {exam.subject?.code || 'Subject'}</span></button><button className="event-delete" aria-label={`Delete ${exam.name}`} onClick={() => remove(exam)}><Trash2 size={12} /></button></div>)}</div></div>;
  })}</div>}{!loading && !error && !exams.length && <div className="calendar-empty"><CalendarDays size={17} /> Your schedule is clear. Add an exam to get started.</div>}</section>{modal && <RecordForm title={modal.mode === 'edit' ? 'Edit exam' : 'Schedule an exam'} fields={fields} values={form} onChange={updateField} onClose={() => setModal(null)} onSubmit={save} saving={saving} />}</>;
}

export function InvigilatorsPage({ notify }) {
  const [items, setItems] = useState([]);
  const [exams, setExams] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [assignment, setAssignment] = useState({ examId: '', roomId: '' });
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [invigilatorData, examData, roomData] = await Promise.all([request('/invigilators'), request('/exams'), request('/classrooms')]);
      setItems(invigilatorData.items || []);
      setExams(examData.items || []);
      setRooms(roomData.items || []);
    } catch (requestError) { setError(getError(requestError)); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  function startCreate(item) {
    setForm(item ? { name: item.name, email: item.email || '', department: item.department || '', phone: item.phone || '' } : { name: '', email: '', department: '', phone: '' });
    setModal(item ? { mode: 'edit', id: item._id } : { mode: 'create' });
  }
  async function save(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await request(modal.mode === 'edit' ? `/invigilators/${modal.id}` : '/invigilators', { method: modal.mode === 'edit' ? 'PUT' : 'POST', data: form });
      notify(`Invigilator ${modal.mode === 'edit' ? 'updated' : 'added'} successfully.`);
      setModal(null);
      await load();
    } catch (requestError) { notify(getError(requestError), 'error'); }
    finally { setSaving(false); }
  }
  async function remove(item) {
    if (!window.confirm(`Delete ${item.name}? This cannot be undone.`)) return;
    try { await request(`/invigilators/${item._id}`, { method: 'DELETE' }); notify('Invigilator deleted.'); await load(); }
    catch (requestError) { notify(getError(requestError), 'error'); }
  }
  async function assign(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await request(`/invigilators/${modal.id}/assign`, { method: 'POST', data: assignment });
      notify('Invigilator assigned to the room.');
      setModal(null);
      await load();
    } catch (requestError) { notify(getError(requestError), 'error'); }
    finally { setSaving(false); }
  }
  async function unassign(item, assignmentId) {
    if (!window.confirm('Remove this room assignment?')) return;
    try { await request(`/invigilators/${item._id}/assignments/${assignmentId}`, { method: 'DELETE' }); notify('Room assignment removed.'); await load(); }
    catch (requestError) { notify(getError(requestError), 'error'); }
  }
  const fields = [['name', 'Full name'], ['email', 'Email address'], ['department', 'Department'], ['phone', 'Phone number']];
  const activeRooms = rooms.filter((room) => room.availability === 'available');
  return <><Header eyebrow="PEOPLE & DUTY ROSTER" title="Invigilators" description="Manage exam supervisors and assign them to rooms." action={<button className="button button-dark" onClick={() => startCreate()}><Plus size={17} /> Add invigilator</button>} /><section className="glass-card table-card"><div className="table-toolbar"><div className="table-count"><b>{items.length}</b> invigilators <span className="tiny-pill">Live data</span></div></div>{error ? <div className="empty-state"><div className="empty-icon error"><AlertCircle size={23} /></div><h3>Couldn’t load invigilators</h3><p>{error}</p><button className="button button-outline" onClick={load}>Try again</button></div> : loading ? <div className="loading-state"><span className="spinner" /> Loading invigilators…</div> : !items.length ? <div className="empty-state"><div className="empty-icon"><ShieldCheck size={23} /></div><h3>No invigilators yet</h3><p>Add your invigilator roster to assign staff to exam rooms.</p><button className="button button-dark" onClick={() => startCreate()}><Plus size={16} /> Add invigilator</button></div> : <div className="invigilator-list">{items.map((item) => <article className="invigilator-card" key={item._id}><div className="invigilator-main"><div className="invigilator-avatar">{item.name.slice(0, 1).toUpperCase()}</div><div><h3>{item.name}</h3><p>{item.email || 'No email'}{item.department ? ` · ${item.department}` : ''}{item.phone ? ` · ${item.phone}` : ''}</p></div></div><div className="invigilator-assignments">{item.assignments?.length ? item.assignments.map((entry) => <div className="assignment-chip" key={entry._id}><span><b>{entry.room?.roomNumber || 'Room'}</b> · {entry.exam?.name || 'Exam'} · {entry.exam?.date ? new Date(entry.exam.date).toLocaleDateString() : ''}</span><button aria-label="Remove assignment" onClick={() => unassign(item, entry._id)}><X size={13} /></button></div>) : <span className="muted no-assignments">No room assignments</span>}</div><div className="invigilator-actions"><button className="button button-soft small" onClick={() => { setAssignment({ examId: '', roomId: '' }); setModal({ mode: 'assign', id: item._id }); }}><Users size={14} /> Assign room</button><button className="text-button" onClick={() => startCreate(item)}>Edit</button><button className="text-button text-danger" onClick={() => remove(item)}>Delete</button></div></article>)}</div>}</section>{modal && modal.mode === 'assign' ? <div className="modal-backdrop"><section className="modal-card"><div className="modal-head"><div><div className="eyebrow">ROOM DUTY</div><h2>Assign an exam room</h2></div><button className="icon-btn" onClick={() => setModal(null)} aria-label="Close dialog"><X size={19} /></button></div><form className="form-stack" onSubmit={assign}><label>Exam<select required value={assignment.examId} onChange={(event) => setAssignment({ ...assignment, examId: event.target.value })}><option value="">Select an exam…</option>{exams.map((exam) => <option value={exam._id} key={exam._id}>{exam.name} · {new Date(exam.date).toLocaleDateString()} · {exam.startTime}</option>)}</select></label><label>Available classroom<select required value={assignment.roomId} onChange={(event) => setAssignment({ ...assignment, roomId: event.target.value })}><option value="">Select a room…</option>{activeRooms.map((room) => <option value={room._id} key={room._id}>{room.roomNumber} · {room.building}</option>)}</select></label><div className="modal-actions"><button className="button button-outline" type="button" onClick={() => setModal(null)}>Cancel</button><button className="button button-dark" disabled={saving}>{saving ? <span className="spinner" /> : <Check size={16} />} Confirm assignment</button></div></form></section></div> : modal && <div className="modal-backdrop"><section className="modal-card"><div className="modal-head"><div><div className="eyebrow">STAFF DIRECTORY</div><h2>{modal.mode === 'edit' ? 'Edit invigilator' : 'Add invigilator'}</h2></div><button className="icon-btn" onClick={() => setModal(null)} aria-label="Close dialog"><X size={19} /></button></div><form className="form-stack modal-form" onSubmit={save}>{fields.map(([key, label]) => <label key={key}>{label}<input required={key === 'name'} type={key === 'email' ? 'email' : 'text'} value={form[key] || ''} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>)}<div className="modal-actions"><button className="button button-outline" type="button" onClick={() => setModal(null)}>Cancel</button><button className="button button-dark" disabled={saving}>{saving ? <span className="spinner" /> : <Check size={16} />} Save invigilator</button></div></form></section></div>}</>;
}
