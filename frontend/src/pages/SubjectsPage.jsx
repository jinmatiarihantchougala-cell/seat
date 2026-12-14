import { useEffect, useState } from 'react';
import { Plus, Trash2, Edit3, Search, BookOpen } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';
import ConfirmDialog from '../components/ConfirmDialog';
import { DEPARTMENT_GROUPS } from '../constants/departments';

export default function SubjectsPage({ globalSearch = '' }) {
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(globalSearch);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ code: '', name: '', department: '', semester: 1 });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const { showToast } = useToast();

  useEffect(() => {
    setSearch(globalSearch);
  }, [globalSearch]);

  const fetchSubjects = async () => {
    setLoading(true);
    try {
      const res = await api.get('/subjects', { params: { search } });
      setSubjects(res.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load subjects', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSubjects();
  }, [search]);

  const openCreate = () => {
    setEditing(null);
    setForm({ code: '', name: '', department: '', semester: 1 });
    setModalOpen(true);
  };

  const openEdit = (sub) => {
    setEditing(sub);
    setForm({ code: sub.code, name: sub.name, department: sub.department, semester: sub.semester });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/subjects/${editing._id}`, form);
        showToast('Subject updated', 'success');
      } else {
        await api.post('/subjects', form);
        showToast('Subject created', 'success');
      }
      setModalOpen(false);
      fetchSubjects();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save subject', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/subjects/${deleteTarget._id}`);
      showToast('Subject deleted', 'success');
      setDeleteTarget(null);
      fetchSubjects();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete subject', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Subjects</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Manage course codes, names, departments, and semesters.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          <span>Add Subject</span>
        </button>
      </div>

      <div className="glass-card" style={{ padding: 16 }}>
        <div style={{ position: 'relative', maxWidth: 360 }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
          <input
            type="text"
            className="input-field"
            placeholder="Search by code or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: 36 }}
          />
        </div>
      </div>

      <div className="glass-card" style={{ padding: 18 }}>
        {loading ? (
          <p style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>Loading subjects...</p>
        ) : subjects.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
            <BookOpen size={36} style={{ marginBottom: 10, opacity: 0.5 }} />
            <p style={{ fontWeight: 600 }}>No subjects found</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="mint-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Subject Name</th>
                  <th>Department</th>
                  <th>Semester</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((sub) => (
                  <tr key={sub._id}>
                    <td><span className="pill pill-green">{sub.code}</span></td>
                    <td style={{ fontWeight: 600 }}>{sub.name}</td>
                    <td>{sub.department}</td>
                    <td>Sem {sub.semester}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <button type="button" className="btn btn-secondary btn-icon" onClick={() => openEdit(sub)} aria-label="Edit subject">
                          <Edit3 size={15} />
                        </button>
                        <button type="button" className="btn btn-danger btn-icon" onClick={() => setDeleteTarget(sub)} aria-label="Delete subject">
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
              {editing ? 'Edit Subject' : 'Add Subject'}
            </h2>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="form-label">Subject Code</label>
                <input className="input-field" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="21CS51" required />
              </div>
              <div>
                <label className="form-label">Subject Name</label>
                <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Database Management Systems" required />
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
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">{editing ? 'Update' : 'Create'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Subject"
        message={`Delete subject ${deleteTarget?.code} — ${deleteTarget?.name}?`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
