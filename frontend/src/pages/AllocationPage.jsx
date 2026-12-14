import { useEffect, useState, useMemo } from 'react';
import { motion } from 'framer-motion';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Search,
  Download,
  RefreshCw,
  ArrowRightLeft,
  Grid3X3,
  UserCheck,
  UserX,
} from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';
import ConfirmDialog from '../components/ConfirmDialog';

export default function AllocationPage() {
  const [exams, setExams] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [mode, setMode] = useState('mixed');

  const [preview, setPreview] = useState(null);
  const [savedAllocations, setSavedAllocations] = useState([]);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [selectedSeat, setSelectedSeat] = useState(null);
  const [studentSearch, setStudentSearch] = useState('');

  // Live animation state for grey -> blue seat filling
  const [animatingCount, setAnimatingCount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [confirmRegenOpen, setConfirmRegenOpen] = useState(false);

  // Reassign state
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState({ classroomId: '', row: 1, col: 1 });

  const { showToast } = useToast();

  useEffect(() => {
    Promise.all([api.get('/exams'), api.get('/classrooms')])
      .then(([exRes, roomRes]) => {
        setExams(exRes.data);
        setClassrooms(roomRes.data);
        if (exRes.data.length > 0) {
          setSelectedExamId(exRes.data[0]._id);
        }
      })
      .catch(() => showToast('Failed to load exams or classrooms', 'error'));
  }, []);

  const loadSavedAllocations = async (examId) => {
    if (!examId) return;
    try {
      const res = await api.get('/allocations', { params: { examId } });
      setSavedAllocations(res.data);
      if (res.data.length > 0 && !selectedRoomId) {
        setSelectedRoomId(res.data[0].classroom?._id || '');
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    setPreview(null);
    setSelectedSeat(null);
    loadSavedAllocations(selectedExamId);
  }, [selectedExamId]);

  const handlePreview = async () => {
    if (!selectedExamId) return;
    setLoading(true);
    try {
      const res = await api.post('/allocations/preview', { examId: selectedExamId, mode });
      setPreview(res.data);
      setSelectedSeat(null);
      if (res.data.allocations.length > 0) {
        setSelectedRoomId(res.data.allocations[0].classroomId);
      }
      if (res.data.warnings?.length) {
        showToast(res.data.warnings[0], 'warning');
      } else {
        showToast(`Preview ready: ${res.data.allocations.length} seats planned`, 'success');
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Preview failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const executeConfirm = async (confirmRegenerate = false) => {
    setLoading(true);
    setConfirmRegenOpen(false);
    try {
      const res = await api.post('/allocations/confirm', {
        examId: selectedExamId,
        mode,
        confirmRegenerate,
      });

      // Animate seats turning grey -> blue one by one
      const total = res.data.allocatedCount;
      setAnimatingCount(0);
      for (let i = 1; i <= total; i++) {
        setTimeout(() => {
          setAnimatingCount(i);
          if (i === total) {
            setTimeout(() => setAnimatingCount(null), 500);
          }
        }, Math.min(i * 25, 1800));
      }

      showToast(res.data.message, res.data.hasInsufficientCapacity ? 'warning' : 'success');
      setPreview(null);
      await loadSavedAllocations(selectedExamId);
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.requiresConfirmation) {
        setConfirmRegenOpen(true);
      } else {
        showToast(err.response?.data?.message || 'Allocation failed', 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  // Active dataset: either preview or saved allocations
  const activeAllocations = useMemo(() => {
    if (preview) {
      return preview.allocations.map((a, idx) => ({
        _id: `preview-${idx}`,
        isPreview: true,
        classroomId: a.classroomId,
        roomNumber: a.roomNumber,
        row: a.row,
        col: a.col,
        seatNumber: a.seatNumber,
        studentName: a.studentName,
        usn: a.usn,
        subjectCode: a.subjectCode,
        subjectName: a.subjectName,
      }));
    }
    return savedAllocations.map((a) => ({
      _id: a._id,
      isPreview: false,
      classroomId: a.classroom?._id,
      roomNumber: a.classroom?.roomNumber,
      row: a.row,
      col: a.col,
      seatNumber: a.seatNumber,
      studentName: a.student?.name,
      usn: a.student?.usn,
      subjectCode: a.subject?.code,
      subjectName: a.subject?.name,
      attendance: a.attendance || 'Pending',
    }));
  }, [preview, savedAllocations]);

  const roomsInUse = useMemo(() => {
    const ids = new Set(activeAllocations.map((a) => String(a.classroomId)));
    const matched = classrooms.filter((c) => ids.has(String(c._id)));
    return matched.length > 0 ? matched : classrooms.filter((c) => c.isAvailable);
  }, [activeAllocations, classrooms]);

  const currentRoom = useMemo(() => {
    return (
      roomsInUse.find((r) => String(r._id) === String(selectedRoomId)) ||
      roomsInUse[0] ||
      null
    );
  }, [roomsInUse, selectedRoomId]);

  const roomAllocations = useMemo(() => {
    if (!currentRoom) return [];
    return activeAllocations.filter((a) => String(a.classroomId) === String(currentRoom._id));
  }, [activeAllocations, currentRoom]);

  // Search jump
  const handleStudentSearch = (q) => {
    setStudentSearch(q);
    if (!q.trim()) return;
    const match = activeAllocations.find(
      (a) =>
        a.usn?.toLowerCase().includes(q.toLowerCase()) ||
        a.studentName?.toLowerCase().includes(q.toLowerCase())
    );
    if (match) {
      setSelectedRoomId(match.classroomId);
      setSelectedSeat(match);
    }
  };

  const handleAttendanceChange = async (status) => {
    if (!selectedSeat || selectedSeat.isPreview) return;
    try {
      await api.patch(`/allocations/${selectedSeat._id}/attendance`, { attendance: status });
      setSelectedSeat((prev) => (prev ? { ...prev, attendance: status } : null));
      showToast(`Marked ${selectedSeat.studentName} as ${status}`, 'success');
      await loadSavedAllocations(selectedExamId);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update attendance', 'error');
    }
  };

  const handleReassignSubmit = async (e) => {
    e.preventDefault();
    if (!selectedSeat || selectedSeat.isPreview) return;
    try {
      await api.put(`/allocations/${selectedSeat._id}/reassign`, reassignTarget);
      showToast('Seat reassigned successfully', 'success');
      setReassignOpen(false);
      setSelectedSeat(null);
      await loadSavedAllocations(selectedExamId);
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to reassign seat', 'error');
    }
  };

  const exportChartExcel = () => {
    if (activeAllocations.length === 0) return;
    const rows = activeAllocations.map((a) => ({
      Room: a.roomNumber,
      Seat: a.seatNumber,
      Row: a.row,
      Column: a.col,
      USN: a.usn,
      Student: a.studentName,
      Subject: `${a.subjectCode} - ${a.subjectName}`,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Seating Chart');
    XLSX.writeFile(wb, 'seating-chart.xlsx');
  };

  const exportChartPDF = () => {
    if (activeAllocations.length === 0) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text('Exam Seating Chart', 14, 18);
    autoTable(doc, {
      startY: 26,
      head: [['Room', 'Seat', 'USN', 'Student Name', 'Subject']],
      body: activeAllocations.map((a) => [
        a.roomNumber,
        a.seatNumber,
        a.usn,
        a.studentName,
        a.subjectCode,
      ]),
    });
    doc.save('seating-chart.pdf');
  };

  const occupiedCount = roomAllocations.length;
  const emptyCount = currentRoom ? Math.max(0, currentRoom.capacity - occupiedCount) : 0;
  const presentCount = roomAllocations.filter((a) => a.attendance === 'Present').length;
  const absentCount = roomAllocations.filter((a) => a.attendance === 'Absent').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Header & Controls */}
      <div className="glass-card" style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14, marginBottom: 16 }}>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700 }}>Seat Allocation & Visual Chart</h1>
            <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
              Preview allocations, detect capacity warnings, and inspect or reassign seats visually.
            </p>
          </div>
          {animatingCount !== null && (
            <span className="pill pill-success" style={{ fontSize: 13 }}>
              <Sparkles size={15} />
              <span>Allocating seats: {animatingCount} seated...</span>
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, alignItems: 'end' }}>
          <div>
            <label className="form-label">Select Exam</label>
            <select
              className="select-field"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
            >
              <option value="">Choose an exam...</option>
              {exams.map((ex) => (
                <option key={ex._id} value={ex._id}>
                  {ex.name} ({ex.date} • {ex.session})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="form-label">Allocation Mode</label>
            <select className="select-field" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="mixed">Mixed Subjects</option>
              <option value="separate">Separate Subjects</option>
              <option value="anti-copying">Anti-Copying (No Adjacent Same Subject)</option>
            </select>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" onClick={handlePreview} disabled={loading || !selectedExamId}>
              <RefreshCw size={16} />
              <span>Preview Allocation</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => executeConfirm(false)} disabled={loading || !selectedExamId}>
              <CheckCircle2 size={16} />
              <span>Confirm & Save</span>
            </button>
          </div>
        </div>

        {/* Warnings */}
        {preview?.warnings?.length > 0 && (
          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {preview.warnings.map((w, i) => (
              <div key={i} className="pill pill-warning" style={{ padding: '8px 14px', borderRadius: 12, fontSize: 13 }}>
                <AlertTriangle size={16} />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Visual Chart + Side Detail Panel */}
      <div className="main-grid with-panel">
        <div className="glass-card" style={{ padding: 20 }}>
          {/* Room Tabs + Search + Export */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {roomsInUse.map((room) => (
                <button
                  key={room._id}
                  type="button"
                  onClick={() => {
                    setSelectedRoomId(room._id);
                    setSelectedSeat(null);
                  }}
                  className="btn"
                  style={{
                    minHeight: 38,
                    padding: '0 14px',
                    fontSize: 13,
                    background: String(currentRoom?._id) === String(room._id) ? 'var(--accent-dark)' : 'rgba(255,255,255,0.7)',
                    color: String(currentRoom?._id) === String(room._id) ? '#fff' : 'var(--text-primary)',
                  }}
                >
                  {room.roomNumber}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ position: 'relative', width: 200 }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                <input
                  type="text"
                  className="input-field"
                  placeholder="Find student USN/name"
                  value={studentSearch}
                  onChange={(e) => handleStudentSearch(e.target.value)}
                  style={{ paddingLeft: 32, minHeight: 38 }}
                />
              </div>
              <button type="button" className="btn btn-secondary" onClick={exportChartExcel} style={{ minHeight: 38, padding: '0 12px', fontSize: 12.5 }}>
                <Download size={14} />
                <span>Excel</span>
              </button>
              <button type="button" className="btn btn-secondary" onClick={exportChartPDF} style={{ minHeight: 38, padding: '0 12px', fontSize: 12.5 }}>
                <Download size={14} />
                <span>PDF</span>
              </button>
            </div>
          </div>

          {/* Room Stats & Legend */}
          {currentRoom && (
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span className="pill pill-green">Room: {currentRoom.roomNumber}</span>
                <span className="pill pill-green">Capacity: {currentRoom.capacity}</span>
                <span className="pill pill-green">Occupied: {occupiedCount}</span>
                <span className="pill pill-green">Empty: {emptyCount}</span>
                {!preview && (
                  <>
                    <span className="pill pill-success">Present: {presentCount}</span>
                    <span className="pill pill-error">Absent: {absentCount}</span>
                  </>
                )}
                {preview && <span className="pill pill-warning">Preview Mode</span>}
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 12, fontWeight: 600 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 4, background: 'var(--seat-occupied)' }} /> Occupied
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 4, background: 'var(--seat-empty)', border: '1px solid #cbd5e1' }} /> Empty
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 4, background: 'var(--seat-selected)' }} /> Selected
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 12, height: 12, borderRadius: 4, background: 'var(--seat-unavailable)' }} /> Unavailable
                </span>
              </div>
            </div>
          )}

          {/* Seat Grid */}
          {!currentRoom ? (
            <div style={{ padding: 48, textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Grid3X3 size={38} style={{ marginBottom: 10, opacity: 0.5 }} />
              <p>Select an exam and click Preview or Confirm to view the seating grid.</p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: currentRoom.columns * 68 }}>
                {Array.from({ length: currentRoom.rows }, (_, rIdx) => {
                  const r = rIdx + 1;
                  return (
                    <motion.div
                      key={r}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.25, delay: rIdx * 0.04 }}
                      style={{ display: 'grid', gridTemplateColumns: `repeat(${currentRoom.columns}, minmax(60px, 1fr))`, gap: 8 }}
                    >
                      {Array.from({ length: currentRoom.columns }, (_, cIdx) => {
                        const c = cIdx + 1;
                        const isUnavailable = (currentRoom.unavailableSeats || []).some(
                          (u) => u.row === r && u.col === c
                        );
                        const alloc = roomAllocations.find((a) => a.row === r && a.col === c);
                        const isSelected = selectedSeat && selectedSeat.row === r && selectedSeat.col === c && String(selectedSeat.classroomId) === String(currentRoom._id);

                        let bg = 'var(--seat-empty)';
                        let fg = 'var(--text-primary)';
                        let statusLabel = 'Empty';

                        if (isUnavailable) {
                          bg = 'var(--seat-unavailable)';
                          fg = '#fff';
                          statusLabel = 'Unavailable';
                        } else if (isSelected) {
                          bg = 'var(--seat-selected)';
                          fg = '#fff';
                          statusLabel = 'Selected';
                        } else if (alloc) {
                          bg = 'var(--seat-occupied)';
                          fg = '#fff';
                          statusLabel = 'Occupied';
                        }

                        return (
                          <button
                            key={`${r}-${c}`}
                            type="button"
                            onClick={() => alloc && setSelectedSeat(alloc)}
                            disabled={!alloc}
                            aria-label={`Seat R${r}-C${c} ${statusLabel}${alloc ? ` ${alloc.usn}` : ''}`}
                            style={{
                              minHeight: 54,
                              borderRadius: 12,
                              border: '1px solid rgba(20,32,26,0.1)',
                              background: bg,
                              color: fg,
                              padding: 6,
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: alloc ? 'pointer' : 'default',
                              transition: 'transform 0.15s ease, background-color 0.25s ease',
                              fontSize: 11,
                              fontWeight: 600,
                            }}
                          >
                            <span>R{r}-C{c}</span>
                            {alloc && (
                              <span style={{ fontSize: 10, opacity: 0.92, maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {alloc.usn}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </motion.div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Side Detail Panel */}
        <div className="glass-card" style={{ padding: 22, alignSelf: 'start' }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 14 }}>Seat Details</h2>
          {!selectedSeat ? (
            <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Click any occupied (blue) seat in the grid or search by USN to inspect student details and reassign seats.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="pill pill-green" style={{ alignSelf: 'flex-start' }}>
                Seat {selectedSeat.seatNumber} • {selectedSeat.roomNumber}
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Student Name</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>{selectedSeat.studentName}</div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>USN</div>
                <div style={{ fontSize: 14.5, fontWeight: 600 }}>{selectedSeat.usn}</div>
              </div>
              <div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Subject</div>
                <div style={{ fontSize: 14, fontWeight: 500 }}>
                  {selectedSeat.subjectCode} — {selectedSeat.subjectName}
                </div>
              </div>

              {!selectedSeat.isPreview && (
                <>
                  <div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 6 }}>Attendance</div>
                    <span
                      className={`pill ${
                        selectedSeat.attendance === 'Present'
                          ? 'pill-success'
                          : selectedSeat.attendance === 'Absent'
                          ? 'pill-error'
                          : 'pill-green'
                      }`}
                    >
                      {selectedSeat.attendance || 'Pending'}
                    </span>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ flex: 1, background: 'var(--success-bg)', color: 'var(--success-text)' }}
                        onClick={() => handleAttendanceChange('Present')}
                      >
                        <UserCheck size={15} />
                        <span>Present</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        style={{ flex: 1 }}
                        onClick={() => handleAttendanceChange('Absent')}
                      >
                        <UserX size={15} />
                        <span>Absent</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ marginTop: 8 }}
                    onClick={() => {
                      setReassignTarget({
                        classroomId: selectedSeat.classroomId,
                        row: selectedSeat.row,
                        col: selectedSeat.col,
                      });
                      setReassignOpen(true);
                    }}
                  >
                    <ArrowRightLeft size={16} />
                    <span>Reassign Seat</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Reassign Modal */}
      {reassignOpen && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 420, width: '100%', padding: 24, background: 'rgba(255,255,255,0.95)' }}>
            <h2 style={{ fontSize: 19, fontWeight: 700, marginBottom: 16 }}>
              Reassign {selectedSeat?.studentName}
            </h2>
            <form onSubmit={handleReassignSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="form-label">Classroom</label>
                <select
                  className="select-field"
                  value={reassignTarget.classroomId}
                  onChange={(e) => setReassignTarget({ ...reassignTarget, classroomId: e.target.value })}
                  required
                >
                  {classrooms.filter((c) => c.isAvailable).map((c) => (
                    <option key={c._id} value={c._id}>{c.roomNumber} ({c.rows}×{c.columns})</option>
                  ))}
                </select>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="form-label">Row</label>
                  <input
                    type="number"
                    min="1"
                    className="input-field"
                    value={reassignTarget.row}
                    onChange={(e) => setReassignTarget({ ...reassignTarget, row: Number(e.target.value) })}
                    required
                  />
                </div>
                <div>
                  <label className="form-label">Column</label>
                  <input
                    type="number"
                    min="1"
                    className="input-field"
                    value={reassignTarget.col}
                    onChange={(e) => setReassignTarget({ ...reassignTarget, col: Number(e.target.value) })}
                    required
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setReassignOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary">Save Seat</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmRegenOpen}
        title="Regenerate Seating?"
        message="This exam already has saved seat allocations. Regenerating will replace the existing seating plan."
        confirmLabel="Regenerate"
        variant="warning"
        onConfirm={() => executeConfirm(true)}
        onCancel={() => setConfirmRegenOpen(false)}
      />
    </div>
  );
}
