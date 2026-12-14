import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FileText, Download, FileSpreadsheet } from 'lucide-react';
import api from '../api/client';
import { useToast } from '../components/Toast';

export default function ReportsPage() {
  const [exams, setExams] = useState([]);
  const [selectedExamId, setSelectedExamId] = useState('all');
  const [allocations, setAllocations] = useState([]);
  const [invigilators, setInvigilators] = useState([]);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    api
      .get('/reports/summary')
      .then((res) => {
        const list = res.data.exams || [];
        setExams(list);
        const firstAllocated = list.find((e) => e.allocationCount > 0);
        if (firstAllocated) {
          setSelectedExamId(firstAllocated._id);
        } else {
          setSelectedExamId('all');
        }
      })
      .catch(() => showToast('Failed to load report summary', 'error'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!selectedExamId) return;
    api
      .get('/reports/data', { params: { examId: selectedExamId } })
      .then((res) => {
        setAllocations(res.data.allocations || []);
        setInvigilators(res.data.invigilators || []);
      })
      .catch(() => showToast('Failed to load report data', 'error'));
  }, [selectedExamId]);

  const selectedExam = exams.find((e) => e._id === selectedExamId);

  const generateReport = (type, format) => {
    let title = '';
    let headers = [];
    let rows = [];

    if (type === 'classroom') {
      title = 'Classroom-wise Seating Report';
      headers = ['Room', 'Building', 'Seat', 'USN', 'Student Name', 'Subject'];
      rows = [...allocations]
        .sort((a, b) => (a.classroom?.roomNumber || '').localeCompare(b.classroom?.roomNumber || ''))
        .map((a) => [
          a.classroom?.roomNumber || '',
          a.classroom?.building || '',
          a.seatNumber,
          a.student?.usn || '',
          a.student?.name || '',
          a.subject?.code || '',
        ]);
    } else if (type === 'student') {
      title = 'Student-wise Seating Report';
      headers = ['USN', 'Student Name', 'Department', 'Room', 'Seat', 'Subject'];
      rows = [...allocations]
        .sort((a, b) => (a.student?.usn || '').localeCompare(b.student?.usn || ''))
        .map((a) => [
          a.student?.usn || '',
          a.student?.name || '',
          a.student?.department || '',
          a.classroom?.roomNumber || '',
          a.seatNumber,
          a.subject?.code || '',
        ]);
    } else if (type === 'subject') {
      title = 'Subject-wise Seating Report';
      headers = ['Subject Code', 'Subject Name', 'Room', 'Seat', 'USN', 'Student Name'];
      rows = allocations.map((a) => [
        a.subject?.code || '',
        a.subject?.name || '',
        a.classroom?.roomNumber || '',
        a.seatNumber,
        a.student?.usn || '',
        a.student?.name || '',
      ]);
    } else if (type === 'attendance') {
      title = 'Exam Attendance Sheet';
      headers = ['Room', 'Seat', 'USN', 'Student Name', 'Attendance', 'Signature'];
      rows = allocations.map((a) => [
        a.classroom?.roomNumber || '',
        a.seatNumber,
        a.student?.usn || '',
        a.student?.name || '',
        a.attendance || 'Pending',
        '',
      ]);
    } else if (type === 'invigilator') {
      title = 'Invigilator Allocation Report';
      headers = ['Invigilator', 'Department', 'Exam', 'Room', 'Date', 'Session'];
      rows = [];
      for (const inv of invigilators) {
        for (const asg of inv.assignments || []) {
          rows.push([
            inv.name,
            inv.department,
            asg.exam?.name || '',
            asg.classroom?.roomNumber || '',
            asg.date,
            asg.session,
          ]);
        }
      }
    }

    if (rows.length === 0) {
      showToast('No records available for this report yet', 'warning');
      return;
    }

    if (format === 'excel') {
      const sheetData = [headers, ...rows];
      const ws = XLSX.utils.aoa_to_sheet(sheetData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Report');
      XLSX.writeFile(wb, `${type}-report.xlsx`);
    } else {
      const doc = new jsPDF();
      doc.setFontSize(16);
      doc.text(title, 14, 18);
      if (selectedExam && type !== 'invigilator') {
        doc.setFontSize(10);
        doc.text(`${selectedExam.name} • ${selectedExam.date} (${selectedExam.session})`, 14, 25);
      }
      autoTable(doc, {
        startY: 30,
        head: [headers],
        body: rows,
      });
      doc.save(`${type}-report.pdf`);
    }
    showToast(`${title} downloaded (${format.toUpperCase()})`, 'success');
  };

  const reportCards = [
    { key: 'classroom', title: 'Classroom-wise Seating', desc: 'Room-by-room seat breakdown with building and student details.' },
    { key: 'student', title: 'Student-wise Seating', desc: 'Alphabetical/USN-sorted list of every student and their assigned seat.' },
    { key: 'subject', title: 'Subject-wise Allocation', desc: 'Allocation grouped by subject code and exam room.' },
    { key: 'attendance', title: 'Attendance Sheet', desc: 'Printable exam-hall attendance sheet with signature column.' },
    { key: 'invigilator', title: 'Invigilator Allocation', desc: 'Complete schedule of invigilator room duties and sessions.' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700 }}>Reports & Exports</h1>
          <p style={{ fontSize: 14, color: 'var(--text-secondary)' }}>
            Download classroom, student, subject, attendance, and invigilator reports in PDF or Excel.
          </p>
        </div>

        <div style={{ minWidth: 260 }}>
          <select
            className="select-field"
            value={selectedExamId}
            onChange={(e) => setSelectedExamId(e.target.value)}
            aria-label="Select exam for reports"
          >
            <option value="all">All Allocated Exams</option>
            {exams.map((ex) => (
              <option key={ex._id} value={ex._id}>
                {ex.name} ({ex.date}) — {ex.allocationCount || 0} seated
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="glass-card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-secondary)' }}>
          Loading reports...
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 18 }}>
          {reportCards.map((card) => (
            <div key={card.key} className="glass-card glass-card-hover" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14, justifyContent: 'space-between' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                  <span className="pill pill-green"><FileText size={14} /> Report</span>
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>{card.title}</h3>
                <p style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>{card.desc}</p>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => generateReport(card.key, 'pdf')}>
                  <Download size={15} />
                  <span>PDF</span>
                </button>
                <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => generateReport(card.key, 'excel')}>
                  <FileSpreadsheet size={15} />
                  <span>Excel</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
