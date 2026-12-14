import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Trash2, Edit3, Building2 } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';
import ConfirmDialog from '../components/ConfirmDialog';

export default function ClassroomsPage({ globalSearch = '' }) {
  const [classrooms, setClassrooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({
    roomNumber: '',
    building: '',
    floor: '',
    rows: 5,
    columns: 6,
    isAvailable: true,
  });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const { showToast } = useToast();

  const fetchClassrooms = async () => {
    setLoading(true);
    try {
      const res = await api.get('/classrooms', { params: { search: globalSearch } });
      setClassrooms(res.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to load classrooms', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchClassrooms();
  }, [globalSearch]);

  const openCreate = () => {
    setEditing(null);
    setForm({ roomNumber: '', building: '', floor: '1st Floor', rows: 5, columns: 6, isAvailable: true });
    setModalOpen(true);
  };

  const openEdit = (room) => {
    setEditing(room);
    setForm({
      roomNumber: room.roomNumber,
      building: room.building,
      floor: room.floor,
      rows: room.rows,
      columns: room.columns,
      isAvailable: room.isAvailable,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editing) {
        await api.put(`/classrooms/${editing._id}`, form);
        showToast('Classroom updated', 'success');
      } else {
        await api.post('/classrooms', form);
        showToast('Classroom added', 'success');
      }
      setModalOpen(false);
      fetchClassrooms();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save classroom', 'error');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/classrooms/${deleteTarget._id}`);
      showToast('Classroom deleted', 'success');
      setDeleteTarget(null);
      fetchClassrooms();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to delete classroom', 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Classrooms</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Capacity is calculated automatically from rows × columns.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <Plus size={16} />
          <span>Add Classroom</span>
        </button>
      </div>

      {loading ? (
        <div className="glass-card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>
          Loading classrooms...
        </div>
      ) : classrooms.length === 0 ? (
        <div className="glass-card" style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)' }}>
          <Building2 size={38} style={{ marginBottom: 10, opacity: 0.5 }} />
          <p style={{ fontWeight: 600 }}>No classrooms added yet</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 18 }}>
          {classrooms.map((room, idx) => {
            const totalSeats = room.rows * room.columns;
            const pct = totalSeats > 0 ? Math.round((room.capacity / totalSeats) * 100) : 0;
            return (
              <motion.div
                key={room._id}
                className="glass-card glass-card-hover"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: idx * 0.04 }}
                style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <h3 style={{ fontSize: 18, fontWeight: 700 }}>{room.roomNumber}</h3>
                    <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                      {room.building} • {room.floor}
                    </p>
                  </div>
                  <span className={`pill ${room.isAvailable ? 'pill-success' : 'pill-error'}`}>
                    {room.isAvailable ? 'Available' : 'Unavailable'}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <span className="pill pill-green">{room.rows} Rows × {room.columns} Cols</span>
                  <span className="pill pill-green">{room.capacity} Seats</span>
                </div>

                {/* Capacity progress bar */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>
                    <span>Usable Capacity</span>
                    <span>{room.capacity} / {totalSeats}</span>
                  </div>
                  <div style={{ height: 8, borderRadius: 99, background: 'rgba(20,32,26,0.08)', overflow: 'hidden' }}>
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.6, ease: 'easeOut' }}
                      style={{ height: '100%', background: '#2E7D32', borderRadius: 99 }}
                    />
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                  <button type="button" className="btn btn-secondary btn-icon" onClick={() => openEdit(room)} aria-label="Edit classroom">
                    <Edit3 size={15} />
                  </button>
                  <button type="button" className="btn btn-danger btn-icon" onClick={() => setDeleteTarget(room)} aria-label="Delete classroom">
                    <Trash2 size={15} />
                  </button>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 460, width: '100%', padding: 24, background: 'rgba(255,255,255,0.95)' }}>
            <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 16 }}>
              {editing ? 'Edit Classroom' : 'Add Classroom'}
            </h2>
            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="form-label">Room Number</label>
                <input className="input-field" value={form.roomNumber} onChange={(e) => setForm({ ...form, roomNumber: e.target.value })} placeholder="CS-101" required />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="form-label">Building</label>
                  <input className="input-field" value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} placeholder="Main Block" required />
                </div>
                <div>
                  <label className="form-label">Floor</label>
                  <input className="input-field" value={form.floor} onChange={(e) => setForm({ ...form, floor: e.target.value })} placeholder="1st Floor" required />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="form-label">Rows</label>
                  <input type="number" min="1" max="30" className="input-field" value={form.rows} onChange={(e) => setForm({ ...form, rows: Number(e.target.value) })} required />
                </div>
                <div>
                  <label className="form-label">Columns</label>
                  <input type="number" min="1" max="30" className="input-field" value={form.columns} onChange={(e) => setForm({ ...form, columns: Number(e.target.value) })} required />
                </div>
              </div>
              <div className="pill pill-green" style={{ alignSelf: 'flex-start' }}>
                Computed Capacity: {(form.rows || 0) * (form.columns || 0)} seats
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.isAvailable}
                  onChange={(e) => setForm({ ...form, isAvailable: e.target.checked })}
                />
                <span>Available for exam allocation</span>
              </label>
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
        title="Delete Classroom"
        message={`Delete classroom ${deleteTarget?.roomNumber}?`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
