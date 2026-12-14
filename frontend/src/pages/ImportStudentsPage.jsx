import { useEffect, useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import {
  Upload,
  Download,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Sparkles,
  FileSpreadsheet,
  ArrowRight,
} from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';

const TARGET_FIELDS = [
  { key: 'usn', label: 'USN *', aliases: ['usn', 'regno', 'rollno', 'studentid', 'universityseatnumber'] },
  { key: 'name', label: 'Student Name *', aliases: ['studentname', 'name', 'fullname', 'student'] },
  { key: 'department', label: 'Department *', aliases: ['department', 'dept', 'branch', 'course'] },
  { key: 'semester', label: 'Semester *', aliases: ['semester', 'sem'] },
  { key: 'email', label: 'Email', aliases: ['email', 'mail', 'emailid'] },
  { key: 'subjects', label: 'Registered Subjects', aliases: ['registeredsubjects', 'subjects', 'subject', 'subjectcodes'] },
  { key: 'classroom', label: 'Classroom (Optional)', aliases: ['classroom', 'room', 'roomnumber'] },
];

function normalizeKey(k) {
  return String(k || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export default function ImportStudentsPage() {
  const [rawRows, setRawRows] = useState([]);
  const [headers, setHeaders] = useState([]);
  const [mapping, setMapping] = useState({});
  const [existingUsns, setExistingUsns] = useState(new Set());
  const [exams, setExams] = useState([]);
  const [dragOver, setDragOver] = useState(false);
  const [importing, setImporting] = useState(false);

  // Post-import state
  const [importResult, setImportResult] = useState(null);
  const [selectedExamId, setSelectedExamId] = useState('');
  const [mode, setMode] = useState('mixed');
  const [allocPreview, setAllocPreview] = useState(null);
  const [allocating, setAllocating] = useState(false);
  const [allocDone, setAllocDone] = useState(null);

  const { showToast } = useToast();

  useEffect(() => {
    Promise.all([api.get('/students'), api.get('/exams')])
      .then(([stRes, exRes]) => {
        setExistingUsns(new Set((stRes.data || []).map((s) => s.usn.toUpperCase())));
        setExams(exRes.data || []);
        if (exRes.data?.length > 0) setSelectedExamId(exRes.data[0]._id);
      })
      .catch(() => {});
  }, []);

  const downloadTemplate = () => {
    const sample = [
      {
        USN: '1MS21CS001',
        'Student Name': 'Asha Rao',
        Department: 'CSE',
        Semester: 5,
        Email: 'asha@college.edu',
        'Registered Subjects': '21CN51, 21CD52',
        Classroom: '',
      },
      {
        USN: '1MS21CS002',
        'Student Name': 'Vikram Sharma',
        Department: 'CSE',
        Semester: 5,
        Email: 'vikram@college.edu',
        'Registered Subjects': '21CN51, 21WT53',
        Classroom: '',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, 'student-import-template.xlsx');
  };

  const processFile = async (file) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
      if (rows.length === 0) {
        showToast('The uploaded file is empty', 'warning');
        return;
      }
      const cols = Object.keys(rows[0]);
      setHeaders(cols);
      setRawRows(rows);
      setImportResult(null);
      setAllocPreview(null);
      setAllocDone(null);

      // Auto-detect column mapping
      const autoMap = {};
      for (const field of TARGET_FIELDS) {
        const match = cols.find((c) => field.aliases.includes(normalizeKey(c)));
        if (match) autoMap[field.key] = match;
      }
      setMapping(autoMap);
      showToast(`Loaded ${rows.length} rows from ${file.name}`, 'success');
    } catch {
      showToast('Failed to read Excel/CSV file', 'error');
    }
  };

  // Build validated preview rows
  const previewRows = useMemo(() => {
    const seenInFile = new Set();
    return rawRows.map((row, idx) => {
      const usn = String(mapping.usn ? row[mapping.usn] : '').toUpperCase().trim();
      const name = String(mapping.name ? row[mapping.name] : '').trim();
      const department = String(mapping.department ? row[mapping.department] : '').trim();
      const rawSem = mapping.semester ? row[mapping.semester] : '';
      const semester = parseInt(String(rawSem).replace(/\D/g, ''), 10);
      const email = String(mapping.email ? row[mapping.email] : '').trim() || (usn ? `${usn.toLowerCase()}@student.edu` : '');
      const subjects = String(mapping.subjects ? row[mapping.subjects] : '').trim();
      const classroom = String(mapping.classroom ? row[mapping.classroom] : '').trim();

      let status = 'Valid';
      let reason = 'Ready to import';

      if (!usn || !name || !department || !semester) {
        status = 'Error';
        reason = 'Missing USN, Name, Department, or Semester';
      } else if (existingUsns.has(usn)) {
        status = 'Duplicate';
        reason = 'USN already exists in database';
      } else if (seenInFile.has(usn)) {
        status = 'Duplicate';
        reason = 'Duplicate USN in uploaded file';
      }

      if (usn) seenInFile.add(usn);

      return {
        rowNum: idx + 1,
        usn,
        name,
        department,
        semester: Number.isNaN(semester) ? '' : semester,
        email,
        subjects,
        classroom,
        status,
        reason,
      };
    });
  }, [rawRows, mapping, existingUsns]);

  const counts = useMemo(() => {
    const valid = previewRows.filter((r) => r.status === 'Valid').length;
    const duplicate = previewRows.filter((r) => r.status === 'Duplicate').length;
    const error = previewRows.filter((r) => r.status === 'Error').length;
    return { total: previewRows.length, valid, skipped: duplicate + error };
  }, [previewRows]);

  const handleConfirmImport = async () => {
    if (counts.valid === 0) {
      showToast('No valid rows to import', 'warning');
      return;
    }
    setImporting(true);
    try {
      const payload = previewRows.map((r) => ({
        usn: r.usn,
        name: r.name,
        department: r.department,
        semester: r.semester,
        email: r.email,
        subjects: r.subjects,
      }));
      const res = await api.post('/students/import', {
        students: payload,
        skipAutoAllocate: true,
      });
      setImportResult(res.data);
      // Refresh existing USNs
      const stRes = await api.get('/students');
      setExistingUsns(new Set((stRes.data || []).map((s) => s.usn.toUpperCase())));
      showToast(`Imported ${res.data.importedCount} students successfully!`, 'success');
    } catch (err) {
      showToast(err.response?.data?.message || 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const downloadSkippedReport = () => {
    const rows = importResult?.skippedReport || previewRows.filter((r) => r.status !== 'Valid');
    if (!rows.length) return;
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Skipped Rows');
    XLSX.writeFile(wb, 'skipped-students-report.xlsx');
  };

  const classroomOverrides = useMemo(() => {
    const map = {};
    for (const r of previewRows) {
      if (r.status === 'Valid' && r.classroom) {
        map[r.usn] = r.classroom;
      }
    }
    return map;
  }, [previewRows]);

  const runBatchAllocation = async (previewOnly) => {
    if (!importResult?.importedStudentIds?.length || !selectedExamId) return;
    setAllocating(true);
    try {
      const res = await api.post('/students/allocate-batch', {
        studentIds: importResult.importedStudentIds,
        examId: selectedExamId,
        mode,
        classroomOverrides,
        previewOnly,
      });
      if (previewOnly) {
        setAllocPreview(res.data);
        if (res.data.warnings?.length) {
          showToast(res.data.warnings[0], 'warning');
        }
      } else {
        setAllocDone(res.data);
        setAllocPreview(null);
        showToast(
          `Allocated ${res.data.allocatedCount} students across ${res.data.roomSummary.length} classroom(s)!`,
          res.data.unallocatedCount > 0 ? 'warning' : 'success'
        );
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'Allocation failed', 'error');
    } finally {
      setAllocating(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Import Students & Allocate Classrooms</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Upload Excel/CSV, verify column mapping, preview rows, bulk import, and place students in classrooms.
          </p>
        </div>
        <button type="button" className="btn btn-secondary" onClick={downloadTemplate}>
          <Download size={16} />
          <span>Download Sample Template</span>
        </button>
      </div>

      {/* Step 1: Drag & Drop Upload */}
      <div
        className="glass-card"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          processFile(e.dataTransfer.files?.[0]);
        }}
        style={{
          padding: 32,
          textAlign: 'center',
          border: dragOver ? '2px dashed #14201A' : '2px dashed rgba(20,32,26,0.2)',
          background: dragOver ? 'rgba(203, 232, 204, 0.55)' : 'var(--glass-bg)',
        }}
      >
        <FileSpreadsheet size={38} style={{ marginBottom: 10, color: 'var(--text-secondary)' }} />
        <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>
          Drag & drop your Excel (.xlsx, .xls) or CSV file here
        </h2>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
          Expected columns: USN, Student Name, Department, Semester, Email, Registered Subjects, Classroom (optional)
        </p>
        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          <Upload size={16} />
          <span>Choose File</span>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            style={{ display: 'none' }}
            onChange={(e) => processFile(e.target.files?.[0])}
          />
        </label>
      </div>

      {/* Column Mapping */}
      {headers.length > 0 && !importResult && (
        <div className="glass-card" style={{ padding: 20 }}>
          <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 12 }}>Column Mapping</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            {TARGET_FIELDS.map((field) => (
              <div key={field.key}>
                <label className="form-label">{field.label}</label>
                <select
                  className="select-field"
                  value={mapping[field.key] || ''}
                  onChange={(e) => setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                >
                  <option value="">-- Not mapped --</option>
                  {headers.map((h) => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Preview Table */}
      {previewRows.length > 0 && !importResult && (
        <div className="glass-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className="pill pill-green">Total: {counts.total}</span>
              <span className="pill pill-success">Valid: {counts.valid}</span>
              <span className="pill pill-warning">Skipped: {counts.skipped}</span>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmImport}
              disabled={importing || counts.valid === 0}
            >
              <CheckCircle2 size={16} />
              <span>{importing ? 'Importing...' : `Confirm & Import ${counts.valid} Students`}</span>
            </button>
          </div>

          <div className="table-wrap" style={{ maxHeight: 340, overflowY: 'auto' }}>
            <table className="mint-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>USN</th>
                  <th>Name</th>
                  <th>Dept</th>
                  <th>Sem</th>
                  <th>Status</th>
                  <th>Reason</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((r) => (
                  <tr key={r.rowNum}>
                    <td>{r.rowNum}</td>
                    <td><strong>{r.usn || '—'}</strong></td>
                    <td>{r.name || '—'}</td>
                    <td>{r.department || '—'}</td>
                    <td>{r.semester || '—'}</td>
                    <td>
                      <span
                        className={`pill ${
                          r.status === 'Valid'
                            ? 'pill-success'
                            : r.status === 'Duplicate'
                            ? 'pill-warning'
                            : 'pill-error'
                        }`}
                      >
                        {r.status === 'Valid' ? <CheckCircle2 size={12} /> : r.status === 'Duplicate' ? <AlertTriangle size={12} /> : <XCircle size={12} />}
                        <span>{r.status}</span>
                      </span>
                    </td>
                    <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{r.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Post-Import Summary + Allocate Classrooms Now */}
      {importResult && (
        <div className="glass-card" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div>
              <span className="pill pill-success" style={{ marginBottom: 8 }}>Import Complete</span>
              <h2 style={{ fontSize: 20, fontWeight: 700 }}>
                {importResult.importedCount} Students Saved to MongoDB
              </h2>
              <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                Student logins created (USN as username, temporary password: <strong>{importResult.tempPassword}</strong>, forced change on first login).
              </p>
            </div>
            {importResult.skippedReport?.length > 0 && (
              <button type="button" className="btn btn-secondary" onClick={downloadSkippedReport}>
                <Download size={15} />
                <span>Download Skipped Rows ({importResult.skippedReport.length})</span>
              </button>
            )}
          </div>

          {/* Step 2: Allocate Classrooms Now */}
          {importResult.importedStudentIds?.length > 0 && !allocDone && (
            <div style={{ padding: 18, borderRadius: 18, background: 'rgba(234, 246, 234, 0.7)' }}>
              <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                <Sparkles size={17} />
                <span>Allocate Classrooms Now</span>
              </h3>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12, alignItems: 'end' }}>
                <div>
                  <label className="form-label">Select Exam</label>
                  <select className="select-field" value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)}>
                    {exams.map((ex) => (
                      <option key={ex._id} value={ex._id}>{ex.name} ({ex.date} • {ex.session})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="form-label">Seating Mode</label>
                  <select className="select-field" value={mode} onChange={(e) => setMode(e.target.value)}>
                    <option value="mixed">Mixed Subjects</option>
                    <option value="separate">Separate Subjects</option>
                    <option value="anti-copying">Anti-Copying</option>
                  </select>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => runBatchAllocation(true)} disabled={allocating}>
                    <span>Preview Rooms</span>
                  </button>
                  <button type="button" className="btn btn-primary" onClick={() => runBatchAllocation(false)} disabled={allocating}>
                    <span>Confirm & Notify Students</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              </div>

              {allocPreview && (
                <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {allocPreview.warnings?.map((w, idx) => (
                    <div key={idx} className="pill pill-warning" style={{ padding: '8px 12px', borderRadius: 10 }}>
                      <AlertTriangle size={15} />
                      <span>{w}</span>
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span className="pill pill-success">Will Place: {allocPreview.allocatedCount}</span>
                    {allocPreview.unallocatedCount > 0 && (
                      <span className="pill pill-error">Unplaced: {allocPreview.unallocatedCount}</span>
                    )}
                    {allocPreview.roomSummary?.map((r) => (
                      <span key={r.roomNumber} className="pill pill-green">
                        {r.roomNumber}: {r.count} seats
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {allocDone && (
            <div className="pill pill-success" style={{ padding: '12px 16px', borderRadius: 14, fontSize: 14 }}>
              <CheckCircle2 size={17} />
              <span>
                Placed {allocDone.allocatedCount} student(s) across {allocDone.roomSummary?.length} room(s) and sent seat notifications!
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
