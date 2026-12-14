import { useEffect, useState } from 'react';
import { Plus, Trash2, Edit3, UserCheck, Link2, X } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';
import ConfirmDialog from '../components/ConfirmDialog';
import { DEPARTMENT_GROUPS } from '../constants/departments';

export default function InvigilatorsPage({ globalSearch = '' }) {
  const [invigilators, setInvigilators] = useState([]);
  const [exams, setExams] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', department: '', phone: '' });

  const [assignTarget, setAssignTarget] = useState(null);
  const [assignForm, setAssignForm] = useState({ examId: '', classroomId: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const { showToast } = useToast();

  const fetchAll = async () => {
    setLoading(true);
    try {
      const [invRes, exRes, roomRes] = await Promise.all([
        api.get('/invigilators', { params: { search: globalSearch } }),
        api.get('/exams'),
        api.get('/classrooms'),
      ]);
      setInvigilators(invRes.data);
      setExams(exRes.data);
      setClassrooms(roomRes.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load invigilators', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
  }, [globalSearch]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', email: '', department: '', phone: '' });
    setModalOpen(true);
  };

  const openEdit = (inv) => {
    setEditing(inv);
    setForm({ name: inv.name, email: inv.email, department: inv.department, phone: inv.phone || '' });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/invigilators/${editing._id}`, form);
        showToast('Invigilator updated', 'success');
      } else {
        await api.post('/invigilators', form);
        showToast('Invigilator added', 'success');
      }
      setModalOpen(false);
      fetchAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save invigilator', 'error');
    }
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/invigilators/${assignTarget._id}/assign`, assignForm);
      showToast('Room assigned to invigilator', 'success');
      setAssignTarget(null);
      fetchAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Assignment conflict', 'error');
    }
  };

  const handleRemoveAssignment = async (invId, assignmentId) => {
    try {
      await api.delete(`/invigilators/${invId}/assignments/${assignmentId}`);
      showToast('Assignment removed', 'success');
      fetchAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to remove assignment', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/invigilators/${deleteTarget._id}`);
      showToast('Invigilator deleted', 'success');
      setDeleteTarget(null);
      fetchAll();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete invigilator', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Invigilators</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Manage faculty invigilators and assign rooms with conflict prevention.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          <span>Add Invigilator</span>
        </button>
      </div>

      <div className="glass-card" style={{ padding: 18 }}>
        {loading ? (
          <p style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>Loading invigilators...</p>
        ) : invigilators.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
            <UserCheck size={36} style={{ marginBottom: 10, opacity: 0.5 }} />
            <p style={{ fontWeight: 600 }}>No invigilators added yet</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="mint-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Department</th>
                  <th>Phone</th>
                  <th>Assigned Rooms</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {invigilators.map((inv) => (
                  <tr key={inv._id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{inv.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{inv.email}</div>
                    </td>
                    <td>{inv.department}</td>
                    <td>{inv.phone || '—'}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {(inv.assignments || []).map((a) => (
                          <span key={a._id} className="pill pill-green" style={{ fontSize: 11.5 }}>
                            {a.classroom?.roomNumber} • {a.date} ({a.session})
                            <button
                              type="button"
                              onClick={() => handleRemoveAssignment(inv._id, a._id)}
                              aria-label="Remove assignment"
                              style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'inline-flex', marginLeft: 4 }}
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ minHeight: 38, padding: '0 12px', fontSize: 12.5 }}
                          onClick={() => {
                            setAssignTarget(inv);
                            setAssignForm({ examId: exams[0]?._id || '', classroomId: classrooms[0]?._id || '' });
                          }}
                        >
                          <Link2 size={14} />
                          <span>Assign</span>
                        </button>
                        <button type="button" className="btn btn-secondary btn-icon" onClick={() => openEdit(inv)} aria-label="Edit invigilator">
                          <Edit3 size={15} />
                        </button>
                        <button type="button" className="btn btn-danger btn-icon" onClick={() => setDeleteTarget(inv)} aria-label="Delete invigilator">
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

      {modalOpen && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 440, width: '100%', padding: 24, background: 'rgba(255,255,255,0.95)' }}>
            <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 16 }}>
              {editing ? 'Edit Invigilator' : 'Add Invigilator'}
            </h2>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="form-label">Name</label>
                <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div>
                <label className="form-label">Email</label>
                <input type="email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </div>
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
                <label className="form-label">Phone</label>
                <input className="input-field" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">{editing ? 'Update' : 'Create'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {assignTarget && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 440, width: '100%', padding: 24, background: 'rgba(255,255,255,0.95)' }}>
            <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 16 }}>
              Assign Room to {assignTarget.name}
            </h2>
            <form onSubmit={handleAssign} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="form-label">Exam</label>
                <select className="select-field" value={assignForm.examId} onChange={(e) => setAssignForm({ ...assignForm, examId: e.target.value })} required>
                  <option value="">Select Exam</option>
                  {exams.map((ex) => (
                    <option key={ex._id} value={ex._id}>{ex.name} ({ex.date} • {ex.session})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="form-label">Classroom</label>
                <select className="select-field" value={assignForm.classroomId} onChange={(e) => setAssignForm({ ...assignForm, classroomId: e.target.value })} required>
                  <option value="">Select Classroom</option>
                  {classrooms.map((c) => (
                    <option key={c._id} value={c._id}>{c.roomNumber} ({c.building})</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setAssignTarget(null)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Assign</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Invigilator"
        message={`Remove ${deleteTarget?.name}?`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
