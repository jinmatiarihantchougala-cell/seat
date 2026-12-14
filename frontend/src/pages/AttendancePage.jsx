import { useEffect, useState, useMemo, useRef } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ClipboardCheck,
  AlertTriangle,
  CheckCircle2,
  Upload,
  Download,
  Settings as SettingsIcon,
  Search,
  Users,
  X,
} from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';
import { DEPARTMENT_GROUPS } from '../constants/departments';
import AttendanceChart from '../components/AttendanceChart';

export default function AttendancePage() {
  const [overview, setOverview] = useState({
    minAttendancePct: 75,
    stats: { overallAvgPct: 0, studentsInShortageCount: 0, subjectsBelowMinCount: 0 },
    subjectChart: [],
    shortageList: [],
  });
  const [subjects, setSubjects] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [department, setDepartment] = useState('');
  const [semester, setSemester] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [shortageSearch, setShortageSearch] = useState('');
  const [sortField, setSortField] = useState('pct');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // Import preview state
  const [importPreview, setImportPreview] = useState(null);
  const [importRawRows, setImportRawRows] = useState([]);
  const [confirmingImport, setConfirmingImport] = useState(false);

  // Settings
  const [minPctInput, setMinPctInput] = useState(75);
  const [savingSettings, setSavingSettings] = useState(false);

  // Mark attendance modal/section
  const [markSubjectId, setMarkSubjectId] = useState('');
  const [markDate, setMarkDate] = useState(new Date().toISOString().split('T')[0]);
  const [classStudents, setClassStudents] = useState([]);
  const [markStatuses, setMarkStatuses] = useState({});
  const [savingMark, setSavingMark] = useState(false);

  // Subject drill-down modal
  const [drilldown, setDrilldown] = useState(null);
  const fileRef = useRef(null);
  const { showToast } = useToast();

  const fetchOverview = async () => {
    setLoading(true);
    try {
      const [ovRes, subRes] = await Promise.all([
        api.get('/attendance/admin/overview', {
          params: { department, semester, subjectId, startDate, endDate },
        }),
        api.get('/subjects'),
      ]);
      setOverview(ovRes.data);
      setMinPctInput(ovRes.data.minAttendancePct);
      setSubjects(subRes.data);
      if (!markSubjectId && subRes.data.length > 0) {
        setMarkSubjectId(subRes.data[0]._id);
      }
    } catch {
      showToast('Failed to load attendance overview', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverview();
  }, [department, semester, subjectId, startDate, endDate]);

  useEffect(() => {
    if (!markSubjectId) return;
    api
      .get(`/attendance/admin/subject-students/${markSubjectId}`)
      .then((res) => {
        const list = res.data.students || [];
        setClassStudents(list);
        const init = {};
        for (const s of list) init[s.studentId] = 'present';
        setMarkStatuses(init);
      })
      .catch(() => {});
  }, [markSubjectId]);

  const handleSaveMinPct = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await api.put('/attendance/settings', { minAttendancePct: Number(minPctInput) });
      showToast(`Minimum attendance updated to ${minPctInput}%`, 'success');
      fetchOverview();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to update threshold', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleMarkAllPresent = () => {
    const next = {};
    for (const s of classStudents) next[s.studentId] = 'present';
    setMarkStatuses(next);
  };

  const handleSaveAttendance = async () => {
    if (!markSubjectId || classStudents.length === 0) return;
    setSavingMark(true);
    try {
      const records = classStudents.map((s) => ({
        studentId: s.studentId,
        status: markStatuses[s.studentId] || 'present',
      }));
      const res = await api.post('/attendance/mark', {
        subjectId: markSubjectId,
        date: markDate,
        records,
      });
      showToast(res.data.message, 'success');
      fetchOverview();
    } catch (err) {
      showToast(err.response?.data?.message || 'Failed to save attendance', 'error');
    } finally {
      setSavingMark(false);
    }
  };

  const handleImportAttendance = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws);
      if (rows.length === 0) {
        showToast('The uploaded file is empty', 'warning');
        return;
      }
      const res = await api.post('/attendance/import', { records: rows, previewOnly: true });
      setImportRawRows(rows);
      setImportPreview(res.data);
    } catch (err) {
      showToast(err.response?.data?.message || 'Attendance preview failed', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmAttendanceImport = async () => {
    if (!importRawRows.length) return;
    setConfirmingImport(true);
    try {
      const res = await api.post('/attendance/import', { records: importRawRows, previewOnly: false });
      showToast(
        `${res.data.message}${res.data.skippedCount ? ` (${res.data.skippedCount} skipped)` : ''}`,
        res.data.skippedCount > 0 ? 'warning' : 'success'
      );
      setImportPreview(null);
      setImportRawRows([]);
      fetchOverview();
    } catch (err) {
      showToast(err.response?.data?.message || 'Attendance import failed', 'error');
    } finally {
      setConfirmingImport(false);
    }
  };

  const downloadSkippedAttendance = () => {
    if (!importPreview?.skippedRows?.length) return;
    const ws = XLSX.utils.json_to_sheet(importPreview.skippedRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Skipped');
    XLSX.writeFile(wb, 'skipped-attendance-rows.xlsx');
  };

  const openSubjectDrilldown = async (entry) => {
    if (!entry?.subjectId) return;
    try {
      const res = await api.get(`/attendance/admin/subject-students/${entry.subjectId}`);
      setDrilldown(res.data);
    } catch {
      showToast('Failed to load subject student list', 'error');
    }
  };

  const sortedShortages = useMemo(() => {
    const q = shortageSearch.toLowerCase().trim();
    return [...overview.shortageList]
      .filter(
        (r) =>
          !q ||
          r.usn.toLowerCase().includes(q) ||
          r.name.toLowerCase().includes(q) ||
          r.subjectCode.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const va = a[sortField];
        const vb = b[sortField];
        if (typeof va === 'number') return sortAsc ? va - vb : vb - va;
        return sortAsc ? String(va).localeCompare(String(vb)) : String(vb).localeCompare(String(va));
      });
  }, [overview.shortageList, shortageSearch, sortField, sortAsc]);

  const exportShortage = (fmt) => {
    if (sortedShortages.length === 0) {
      showToast('No shortage students to export', 'warning');
      return;
    }
    const headers = ['USN', 'Name', 'Subject', 'Percentage', 'Classes Needed'];
    const rows = sortedShortages.map((r) => [
      r.usn,
      r.name,
      `${r.subjectCode} - ${r.subjectName}`,
      `${r.pct}%`,
      r.classesNeeded,
    ]);
    if (fmt === 'excel') {
      const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Shortage');
      XLSX.writeFile(wb, 'attendance-shortage.xlsx');
    } else {
      const doc = new jsPDF();
      doc.setFontSize(16);
      doc.text(`Students in Attendance Shortage (< ${overview.minAttendancePct}%)`, 14, 18);
      autoTable(doc, { startY: 26, head: [headers], body: rows });
      doc.save('attendance-shortage.pdf');
    }
  };

  const toggleSort = (field) => {
    if (sortField === field) setSortAsc((a) => !a);
    else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Attendance Overview</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Subject-wise attendance tracking, shortage alerts, and Excel/CSV import.
          </p>
        </div>

        {/* Settings: Minimum Attendance % */}
        <form onSubmit={handleSaveMinPct} className="glass-card" style={{ padding: '8px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <SettingsIcon size={15} style={{ color: 'var(--text-secondary)' }} />
          <label htmlFor="min-pct" style={{ fontSize: 12.5, fontWeight: 600 }}>Min %:</label>
          <input
            id="min-pct"
            type="number"
            min="1"
            max="100"
            className="input-field"
            value={minPctInput}
            onChange={(e) => setMinPctInput(e.target.value)}
            style={{ width: 72, minHeight: 36, padding: '4px 8px' }}
          />
          <button type="submit" className="btn btn-primary" disabled={savingSettings} style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }}>
            Save
          </button>
        </form>
      </div>

      {/* Stat Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 16 }}>
        <div className="glass-card" style={{ padding: 20 }}>
          <span className="pill pill-green">Overall Average</span>
          <div style={{ fontSize: 30, fontWeight: 700, marginTop: 10 }}>{overview.stats.overallAvgPct}%</div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Across filtered subjects</div>
        </div>
        <div className="glass-card" style={{ padding: 20 }}>
          <span className={`pill ${overview.stats.studentsInShortageCount > 0 ? 'pill-error' : 'pill-success'}`}>
            {overview.stats.studentsInShortageCount > 0 ? 'Shortage Alert' : 'All Safe'}
          </span>
          <div style={{ fontSize: 30, fontWeight: 700, marginTop: 10 }}>{overview.stats.studentsInShortageCount}</div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Students below {overview.minAttendancePct}%</div>
        </div>
        <div className="glass-card" style={{ padding: 20 }}>
          <span className="pill pill-warning">Subjects Below Min</span>
          <div style={{ fontSize: 30, fontWeight: 700, marginTop: 10 }}>{overview.stats.subjectsBelowMinCount}</div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Average below {overview.minAttendancePct}%</div>
        </div>
      </div>

      {/* Filters */}
      <div className="glass-card" style={{ padding: 16, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
        <select className="select-field" value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">All Departments</option>
          {DEPARTMENT_GROUPS.map((g) => (
            <optgroup key={g.group} label={g.group}>
              {g.departments.map((d) => (
                <option key={d.code} value={d.code}>{d.label}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <select className="select-field" value={semester} onChange={(e) => setSemester(e.target.value)}>
          <option value="">All Semesters</option>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
            <option key={s} value={s}>Semester {s}</option>
          ))}
        </select>
        <select className="select-field" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
          <option value="">All Subjects</option>
          {subjects.map((s) => (
            <option key={s._id} value={s._id}>{s.code} — {s.name}</option>
          ))}
        </select>
        <input type="date" className="input-field" value={startDate} onChange={(e) => setStartDate(e.target.value)} aria-label="Start date" />
        <input type="date" className="input-field" value={endDate} onChange={(e) => setEndDate(e.target.value)} aria-label="End date" />
      </div>

      {/* Subject-wise Bar Chart */}
      <div className="glass-card" style={{ padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 700 }}>Subject-wise Average Attendance</h2>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Click any subject bar to view its student list. Green = Safe (&ge; {overview.minAttendancePct}%), Red = Shortage (&lt; {overview.minAttendancePct}%).
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <span className="pill pill-success"><CheckCircle2 size={13} /> Safe (&ge; {overview.minAttendancePct}%)</span>
            <span className="pill pill-error"><AlertTriangle size={13} /> Shortage (&lt; {overview.minAttendancePct}%)</span>
          </div>
        </div>

        {loading ? (
          <p style={{ padding: 36, textAlign: 'center', color: 'var(--text-secondary)' }}>Loading chart...</p>
        ) : overview.subjectChart.length === 0 ? (
          <p style={{ padding: 36, textAlign: 'center', color: 'var(--text-secondary)' }}>
            No attendance data for these filters.
          </p>
        ) : (
          <AttendanceChart
            data={overview.subjectChart}
            minPct={overview.minAttendancePct}
            onBarClick={openSubjectDrilldown}
          />
        )}
      </div>

      {/* Mark Attendance & Import */}
      <div className="glass-card" style={{ padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ClipboardCheck size={18} />
            <span>Mark Attendance by Subject & Date</span>
          </h2>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={handleImportAttendance} />
            <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}>
              <Upload size={15} />
              <span>Import Excel/CSV</span>
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleMarkAllPresent} disabled={classStudents.length === 0}>
              <CheckCircle2 size={15} />
              <span>Mark All Present</span>
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <select className="select-field" value={markSubjectId} onChange={(e) => setMarkSubjectId(e.target.value)} style={{ flex: '1 1 240px' }}>
            <option value="">Select Subject...</option>
            {subjects.map((s) => (
              <option key={s._id} value={s._id}>{s.code} — {s.name}</option>
            ))}
          </select>
          <input type="date" className="input-field" value={markDate} onChange={(e) => setMarkDate(e.target.value)} style={{ flex: '0 1 180px' }} />
          <button type="button" className="btn btn-primary" onClick={handleSaveAttendance} disabled={savingMark || classStudents.length === 0}>
            {savingMark ? 'Saving...' : 'Save Attendance'}
          </button>
        </div>

        {classStudents.length === 0 ? (
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            No students registered for this subject/department/semester yet.
          </p>
        ) : (
          <div className="table-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
            <table className="mint-table">
              <thead>
                <tr>
                  <th>USN</th>
                  <th>Name</th>
                  <th>Overall in Subject</th>
                  <th>Status for {markDate}</th>
                </tr>
              </thead>
              <tbody>
                {classStudents.map((s) => {
                  const st = markStatuses[s.studentId] || 'present';
                  return (
                    <tr key={s.studentId}>
                      <td><span className="pill pill-green">{s.usn}</span></td>
                      <td style={{ fontWeight: 600 }}>{s.name}</td>
                      <td>{s.total > 0 ? `${s.attended}/${s.total} (${s.pct}%)` : 'No classes yet'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <button
                            type="button"
                            onClick={() => setMarkStatuses((p) => ({ ...p, [s.studentId]: 'present' }))}
                            className="btn"
                            style={{
                              minHeight: 36,
                              padding: '0 14px',
                              fontSize: 12.5,
                              background: st === 'present' ? '#22C55E' : 'rgba(255,255,255,0.7)',
                              color: st === 'present' ? '#fff' : 'var(--text-primary)',
                            }}
                          >
                            Present
                          </button>
                          <button
                            type="button"
                            onClick={() => setMarkStatuses((p) => ({ ...p, [s.studentId]: 'absent' }))}
                            className="btn"
                            style={{
                              minHeight: 36,
                              padding: '0 14px',
                              fontSize: 12.5,
                              background: st === 'absent' ? '#EF4444' : 'rgba(255,255,255,0.7)',
                              color: st === 'absent' ? '#fff' : 'var(--text-primary)',
                            }}
                          >
                            Absent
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

      {/* Students in Shortage Table */}
      <div className="glass-card" style={{ padding: 22 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <h2 style={{ fontSize: 18, fontWeight: 700 }}>Students in Shortage (&lt; {overview.minAttendancePct}%)</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', width: 210 }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
              <input
                type="text"
                className="input-field"
                placeholder="Search USN, name, subject..."
                value={shortageSearch}
                onChange={(e) => setShortageSearch(e.target.value)}
                style={{ paddingLeft: 32, minHeight: 38 }}
              />
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => exportShortage('excel')} style={{ minHeight: 38, padding: '0 12px', fontSize: 12.5 }}>
              <Download size={14} /> Excel
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => exportShortage('pdf')} style={{ minHeight: 38, padding: '0 12px', fontSize: 12.5 }}>
              <Download size={14} /> PDF
            </button>
          </div>
        </div>

        {sortedShortages.length === 0 ? (
          <p style={{ padding: 24, textAlign: 'center', color: 'var(--text-secondary)' }}>
            No students are currently in attendance shortage.
          </p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="mint-table">
                <thead>
                  <tr>
                    <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('usn')}>USN</th>
                    <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('name')}>Name</th>
                    <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('subjectCode')}>Subject</th>
                    <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('pct')}>Percentage</th>
                    <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('classesNeeded')}>Classes Needed</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedShortages.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((r) => (
                    <tr key={`${r.studentId}-${r.subjectId}`}>
                      <td><span className="pill pill-green">{r.usn}</span></td>
                      <td style={{ fontWeight: 600 }}>{r.name}</td>
                      <td>{r.subjectCode} — {r.subjectName}</td>
                      <td>
                        <span className="pill pill-error">
                          <AlertTriangle size={12} />
                          <span>Shortage • {r.pct}%</span>
                        </span>
                      </td>
                      <td>Attend {r.classesNeeded} more</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {sortedShortages.length > PAGE_SIZE && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 }}>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  Page {page} of {Math.ceil(sortedShortages.length / PAGE_SIZE)} ({sortedShortages.length} records)
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }}>
                    Previous
                  </button>
                  <button type="button" className="btn btn-secondary" disabled={page >= Math.ceil(sortedShortages.length / PAGE_SIZE)} onClick={() => setPage((p) => p + 1)} style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }}>
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Attendance Import Preview Modal */}
      {importPreview && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 680, width: '100%', padding: 24, background: 'rgba(255,255,255,0.96)', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700 }}>Attendance Import Preview</h2>
              <button type="button" className="btn btn-secondary btn-icon" onClick={() => setImportPreview(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              <span className="pill pill-green">Total: {importPreview.totalCount}</span>
              <span className="pill pill-success">Valid: {importPreview.validCount}</span>
              <span className="pill pill-warning">Skipped: {importPreview.skippedCount}</span>
              {importPreview.skippedCount > 0 && (
                <button type="button" className="btn btn-secondary" onClick={downloadSkippedAttendance} style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}>
                  <Download size={13} /> Download Skipped
                </button>
              )}
            </div>
            <div className="table-wrap" style={{ maxHeight: 300, overflowY: 'auto', marginBottom: 16 }}>
              <table className="mint-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>USN</th>
                    <th>Subject</th>
                    <th>Date</th>
                    <th>Status</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.previewRows.map((r) => (
                    <tr key={r.row}>
                      <td>{r.row}</td>
                      <td>{r.usn}</td>
                      <td>{r.subjectCode}</td>
                      <td>{r.date}</td>
                      <td>{r.status}</td>
                      <td>
                        <span className={`pill ${r.valid ? 'pill-success' : 'pill-error'}`}>
                          {r.valid ? 'Valid' : r.reason}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setImportPreview(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={confirmingImport || importPreview.validCount === 0} onClick={handleConfirmAttendanceImport}>
                {confirmingImport ? 'Importing...' : `Confirm Import (${importPreview.validCount})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subject Drilldown Modal */}
      {drilldown && (
        <div className="modal-backdrop">
          <div className="glass-card" style={{ maxWidth: 640, width: '100%', padding: 24, background: 'rgba(255,255,255,0.96)', maxHeight: '85vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Users size={18} />
                <span>{drilldown.subject.code} — {drilldown.subject.name}</span>
              </h2>
              <button type="button" className="btn btn-secondary btn-icon" onClick={() => setDrilldown(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>
            <div className="table-wrap">
              <table className="mint-table">
                <thead>
                  <tr>
                    <th>USN</th>
                    <th>Name</th>
                    <th>Attended / Total</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {drilldown.students.map((s) => (
                    <tr key={s.studentId}>
                      <td>{s.usn}</td>
                      <td>{s.name}</td>
                      <td>{s.attended} / {s.total} ({s.pct}%)</td>
                      <td>
                        <span className={`pill ${s.isShortage ? 'pill-error' : 'pill-success'}`}>
                          {s.isShortage ? <AlertTriangle size={12} /> : <CheckCircle2 size={12} />}
                          <span>{s.isShortage ? `Shortage (${s.pct}%)` : `Safe (${s.pct}%)`}</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
