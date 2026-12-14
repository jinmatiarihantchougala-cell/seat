import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { Plus, Upload, Download, Trash2, Edit3, Search, Users } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';
import ConfirmDialog from '../components/ConfirmDialog';
import { DEPARTMENT_GROUPS } from '../constants/departments';

export default function StudentsPage({ globalSearch = '' }) {
  const [students, setStudents] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(globalSearch);
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    usn: '',
    name: '',
    department: '',
    semester: 1,
    email: '',
    registeredSubjects: [],
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const fileInputRef = useRef(null);
  const navigate = useNavigate();
  const { showToast } = useToast();

  useEffect(() => {
    setSearch(globalSearch);
  }, [globalSearch]);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [stRes, subRes] = await Promise.all([
        api.get('/students', { params: { search, department, semester } }),
        api.get('/subjects'),
      ]);
      setStudents(stRes.data);
      setSubjects(subRes.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load students', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [search, department, semester]);

  const openCreate = () => {
    setEditing(null);
    setForm({ usn: '', name: '', department: '', semester: 1, email: '', registeredSubjects: [] });
    setModalOpen(true);
  };

  const openEdit = (st) => {
    setEditing(st);
    setForm({
      usn: st.usn,
      name: st.name,
      department: st.department,
      semester: st.semester,
      email: st.email,
      registeredSubjects: (st.registeredSubjects || []).map((s) => s._id || s),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/students/${editing._id}`, form);
        showToast('Student updated successfully', 'success');
      } else {
        const res = await api.post('/students', form);
        const allocMsg = res.data.autoAllocatedCount
          ? ` & auto-allocated ${res.data.autoAllocatedCount} seat(s)`
          : '';
        showToast(`Student added${allocMsg}`, 'success');
      }
      setModalOpen(false);
      fetchData();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save student', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/students/${deleteTarget._id}`);
      showToast('Student deleted', 'success');
      setDeleteTarget(null);
      fetchData();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete student', 'error');
    }
  };

  const handleImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws);
      if (rows.length === 0) {
        showToast('The uploaded file is empty', 'warning');
        return;
      }
      const res = await api.post('/students/import', { students: rows });
      const skippedMsg =
        (res.data.duplicateCount ? ` ${res.data.duplicateCount} duplicates.` : '') +
        (res.data.invalidCount ? ` ${res.data.invalidCount} invalid rows.` : '');
      showToast(
        `Imported ${res.data.importedCount} students, auto-allocated ${res.data.autoAllocatedCount || 0} seats.${skippedMsg}`,
        res.data.importedCount === 0 || res.data.duplicateCount > 0 || res.data.invalidCount > 0
          ? 'warning'
          : 'success'
      );
      fetchData();
    } catch (err) {
      showToast(err.response?.data?.message || 'Import failed', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleExportExcel = () => {
    const rows =
      students.length > 0
        ? students.map((s) => ({
            USN: s.usn,
            Name: s.name,
            Department: s.department,
            Semester: s.semester,
            Email: s.email,
            Subjects: (s.registeredSubjects || []).map((sub) => sub.code).join(', '),
          }))
        : [
            {
              USN: '1MS21CS001',
              Name: 'Sample Student',
              Department: 'CSE',
              Semester: 1,
              Email: 'student@college.edu',
              Subjects: '21MAT11',
            },
          ];
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, 'students-list.xlsx');
    showToast('Students Excel exported', 'success');
  };

  const toggleSubject = (id) => {
    setForm((prev) => ({
      ...prev,
      registeredSubjects: prev.registeredSubjects.includes(id)
        ? prev.registeredSubjects.filter((s) => s !== id)
        : [...prev.registeredSubjects, id],
    }));
  };

  const departments = Array.from(new Set(students.map((s) => s.department))).sort();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Students</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Manage student records, registered subjects, and bulk Excel/CSV imports.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <button type="button" className="btn btn-secondary" onClick={handleExportExcel}>
            <Download size={16} />
            <span>Export Excel</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => navigate('/import-students')}>
            <Upload size={16} />
            <span>Import & Allocate Wizard</span>
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
            <Upload size={16} />
            <span>Quick Import</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} />
            <span>Add Student</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-card" style={{ padding: 16, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 220px' }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
          <input
            type="text"
            className="input-field"
            placeholder="Search by USN or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: 36 }}
          />
        </div>
        <select
          className="select-field"
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          style={{ flex: '0 1 220px' }}
        >
          <option value="">All Departments</option>
          {DEPARTMENT_GROUPS.map((g) => (
            <optgroup key={g.group} label={g.group}>
              {g.departments.map((d) => (
                <option key={d.code} value={d.code}>{d.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <select
          className="select-field"
          value={semester}
          onChange={(e) => setSemester(e.target.value)}
          style={{ flex: '0 1 150px' }}
        >
          <option value="">All Semesters</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
            <option key={s} value={s}>Semester {s}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="glass-card" style={{ padding: 18 }}>
        {loading ? (
          <p style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>Loading students...</p>
        ) : students.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Users size={36} style={{ marginBottom: 10, opacity: 0.5 }} />
            <p style={{ fontWeight: 600 }}>No students found</p>
            <p style={{ fontSize: 13, marginTop: 4 }}>Add a student manually or import from Excel/CSV.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="mint-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>USN</th>
                  <th>Department</th>
                  <th>Sem</th>
                  <th>Registered Subjects</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.map((st) => {
                  const initials = st.name
                    .split(' ')
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2);
                  return (
                    <tr key={st._id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: '50%',
                              background: 'var(--pill-green)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: 12,
                            }}
                          >
                            {initials}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600 }}>{st.name}</div>
                            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{st.email}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className="pill pill-green">{st.usn}</span></td>
                      <td>{st.department}</td>
                      <td>Sem {st.semester}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                          {(st.registeredSubjects || []).map((sub) => (
                            <span key={sub._id} className="pill pill-green" style={{ fontSize: 11 }}>
                              {sub.code}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="btn btn-secondary btn-icon" onClick={() => openEdit(st)} aria-label="Edit student">
                            <Edit3 size={15} />
                          </button>
                          <button type="button" className="btn btn-danger btn-icon" onClick={() => setDeleteTarget(st)} aria-label="Delete student">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 520, width: '100%', padding: 24, background: 'rgba(255,255,255,0.95)', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 16 }}>
              {editing ? 'Edit Student' : 'Add Student'}
            </h2>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="form-label">USN</label>
                <input className="input-field" value={form.usn} onChange={(e) => setForm({ ...form, usn: e.target.value })} required />
              </div>
              <div>
                <label className="form-label">Full Name</label>
                <input className="input-field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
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
              <div>
                <label className="form-label">Email</label>
                <input type="email" className="input-field" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </div>
              <div>
                <label className="form-label">Registered Subjects</label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 130, overflowY: 'auto', padding: 8, background: 'rgba(234,246,234,0.6)', borderRadius: 12 }}>
                  {subjects.length === 0 ? (
                    <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>No subjects available. Create subjects first.</span>
                  ) : (
                    subjects.map((sub) => {
                      const active = form.registeredSubjects.includes(sub._id);
                      return (
                        <button
                          key={sub._id}
                          type="button"
                          onClick={() => toggleSubject(sub._id)}
                          className={`pill ${active ? 'pill-success' : 'pill-green'}`}
                          style={{ cursor: 'pointer', border: active ? '1px solid var(--success-text)' : '1px solid transparent' }}
                        >
                          {sub.code} — {sub.name}
                        </button>
                      );
                    })
                  )}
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
        title="Delete Student"
        message={`Are you sure you want to delete ${deleteTarget?.name} (${deleteTarget?.usn})?`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
