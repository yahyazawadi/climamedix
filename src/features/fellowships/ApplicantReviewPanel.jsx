import { useState, useEffect, useRef } from 'preact/hooks';
import {
  fetchCohortApplications,
  updateFellowshipApplication,
  downloadCohortApplicationsCsv,
} from './fellowshipsService';

const STATUS_OPTS = ['all', 'draft', 'submitted', 'under_review', 'waitlisted', 'accepted', 'rejected', 'withdrawn'];
const REVIEW_OPTS = ['under_review', 'waitlisted', 'accepted', 'rejected'];

const STATUS_LABELS = {
  all: { ar: 'الكل', en: 'All' },
  draft: { ar: 'مسودة', en: 'Draft' },
  submitted: { ar: 'مُقدّم', en: 'Submitted' },
  under_review: { ar: 'قيد المراجعة', en: 'Under Review' },
  waitlisted: { ar: 'قائمة الانتظار', en: 'Waitlisted' },
  accepted: { ar: 'مقبول', en: 'Accepted' },
  rejected: { ar: 'مرفوض', en: 'Rejected' },
  withdrawn: { ar: 'منسحب', en: 'Withdrawn' },
};

export function ApplicantReviewPanel({ cohort, lang = 'en' }) {
  const isAr = lang === 'ar';
  const [apps, setApps] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkStatus, setBulkStatus] = useState('under_review');
  const [draftEdits, setDraftEdits] = useState({});
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const loadReqIdRef = useRef(0);
  const load = async () => {
    if (!cohort?.id) return;
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    setErr('');
    try {
      const list = await fetchCohortApplications(cohort.id, statusFilter);
      if (reqId !== loadReqIdRef.current) return;
      setApps(list);
      setSelectedIds([]);
      const map = {};
      list.forEach((a) => {
        map[a.id] = {
          status: REVIEW_OPTS.includes(a.status) ? a.status : 'under_review',
          score: a.score ?? '',
          internal_notes: a.internal_notes || '',
        };
      });
      setDraftEdits(map);
    } catch (error) {
      if (reqId !== loadReqIdRef.current) return;
      setApps([]);
      setSelectedIds([]);
      setDraftEdits({});
      setErr(error?.message || (isAr ? 'تعذر تحميل الطلبات.' : 'Failed to load applications.'));
    } finally {
      if (reqId === loadReqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [cohort?.id, statusFilter]);

  if (!cohort) return null;

  const toggleSelect = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkUpdate = async () => {
    if (selectedIds.length === 0) return;
    setErr('');
    setMsg('');
    try {
      const res = await updateFellowshipApplication({
        action: 'bulk_status',
        ids: selectedIds,
        status: bulkStatus,
      });
      setMsg(isAr ? `تم تحديث ${res.count || selectedIds.length} طلب.` : `Updated ${res.count || selectedIds.length} applications.`);
      await load();
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل التحديث الجماعي.' : 'Bulk update failed.'));
    }
  };

  const handleSaveReview = async (id) => {
    const edit = draftEdits[id];
    if (!edit) return;
    setErr('');
    setMsg('');
    if (edit.score !== '') {
      const numScore = Number(edit.score);
      if (!Number.isFinite(numScore) || numScore < 0 || numScore > 100) {
        setErr(isAr ? 'يجب أن تكون الدرجة بين 0 و 100.' : 'Score must be between 0 and 100.');
        return;
      }
    }
    try {
      await updateFellowshipApplication({
        action: 'review',
        id,
        status: edit.status,
        score: edit.score === '' ? null : Number(edit.score),
        internal_notes: edit.internal_notes,
      });
      setMsg(isAr ? 'تم حفظ التقييم.' : 'Review saved.');
      await load();
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل حفظ التقييم.' : 'Failed to save review.'));
    }
  };

  const handleExportCsv = async () => {
    setErr('');
    try {
      const csv = await downloadCohortApplicationsCsv(cohort.id, statusFilter);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fellowship-applications-${cohort.cohort_label || cohort.id}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل تصدير CSV.' : 'CSV export failed.'));
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            aria-label={isAr ? 'تصفية حسب الحالة' : 'Filter by status'}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={inpStyle}
          >
            {STATUS_OPTS.map((st) => (
              <option key={st} value={st}>{isAr ? STATUS_LABELS[st].ar : STATUS_LABELS[st].en}</option>
            ))}
          </select>

          {selectedIds.length > 0 && (
            <>
              <select
                aria-label={isAr ? 'قرار جماعي' : 'Bulk decision'}
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value)}
                style={inpStyle}
              >
                {REVIEW_OPTS.map((st) => (
                  <option key={st} value={st}>{isAr ? STATUS_LABELS[st].ar : STATUS_LABELS[st].en}</option>
                ))}
              </select>
              <button type="button" onClick={handleBulkUpdate} style={priBtnStyle}>
                {isAr ? `تطبيق على (${selectedIds.length})` : `Apply to (${selectedIds.length})`}
              </button>
            </>
          )}
        </div>

        <button type="button" onClick={handleExportCsv} style={secBtnStyle}>
          {isAr ? 'تصدير CSV' : 'Export CSV'}
        </button>
      </div>

      {msg && <div style={{ padding: '8px 12px', borderRadius: '8px', background: '#dcfce7', color: '#166534', fontSize: '13px', fontWeight: 600 }}>{msg}</div>}
      {err && <div role="alert" style={{ padding: '8px 12px', borderRadius: '8px', background: '#fee2e2', color: '#991b1b', fontSize: '13px', fontWeight: 600 }}>{err}</div>}

      {loading ? (
        <div style={{ padding: '18px', color: '#475569' }}>{isAr ? 'جاري التحميل...' : 'Loading...'}</div>
      ) : apps.length === 0 ? (
        <div style={{ padding: '18px', borderRadius: '12px', background: '#f8fafc', border: '1px dashed #cbd5e1', color: '#475569', fontSize: '13.5px' }}>
          {isAr ? 'لا توجد طلبات مطابقة.' : 'No applications found.'}
        </div>
      ) : (
        apps.map((a) => {
          const edit = draftEdits[a.id] || { status: 'under_review', score: '', internal_notes: '' };
          return (
            <div key={a.id} style={{ padding: '14px', borderRadius: '12px', border: '1px solid #cbd5e1', background: '#fff', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontWeight: 700, color: '#0b2849', fontSize: '13.5px' }}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(a.id)}
                    onChange={() => toggleSelect(a.id)}
                  />
                  <span>{a.user_id}</span>
                </label>
                <span style={{ padding: '3px 10px', borderRadius: '999px', background: '#e1f0e8', color: '#164b40', fontSize: '12px', fontWeight: 700 }}>
                  {isAr ? (STATUS_LABELS[a.status]?.ar || a.status) : (STATUS_LABELS[a.status]?.en || a.status)}
                </span>
              </div>

              {a.responses && typeof a.responses === 'object' && Object.keys(a.responses).length > 0 && (
                <div style={{ background: '#f8fafc', borderRadius: '8px', padding: '10px', fontSize: '12.5px', color: '#334155', display: 'grid', gap: '4px' }}>
                  {Object.entries(a.responses).map(([k, v]) => (
                    <div key={k}><strong>{k}:</strong> {String(v ?? '')}</div>
                  ))}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px', alignItems: 'end' }}>
                <select
                  aria-label={`Status for ${a.id}`}
                  value={edit.status}
                  onChange={(e) => setDraftEdits((prev) => ({ ...prev, [a.id]: { ...(prev[a.id] || edit), status: e.target.value } }))}
                  style={inpStyle}
                >
                  {REVIEW_OPTS.map((st) => (
                    <option key={st} value={st}>{isAr ? STATUS_LABELS[st].ar : STATUS_LABELS[st].en}</option>
                  ))}
                </select>
                <input
                  type="number"
                  min="0"
                  max="100"
                  placeholder={isAr ? 'الدرجة (0-100)' : 'Score (0-100)'}
                  value={edit.score}
                  onInput={(e) => setDraftEdits((prev) => ({ ...prev, [a.id]: { ...(prev[a.id] || edit), score: e.target.value } }))}
                  style={inpStyle}
                />
                <input
                  type="text"
                  placeholder={isAr ? 'ملاحظات داخلية' : 'Internal notes'}
                  value={edit.internal_notes}
                  onInput={(e) => setDraftEdits((prev) => ({ ...prev, [a.id]: { ...(prev[a.id] || edit), internal_notes: e.target.value } }))}
                  style={inpStyle}
                />
                <button type="button" onClick={() => handleSaveReview(a.id)} style={priBtnStyle}>
                  {isAr ? 'حفظ التقييم' : 'Save Review'}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

const inpStyle = { padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontFamily: 'inherit', background: '#fff' };
const priBtnStyle = { padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#167568', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' };
const secBtnStyle = { padding: '8px 14px', borderRadius: '8px', border: '1px solid #167568', background: '#e1f0e8', color: '#164b40', fontWeight: 700, fontSize: '13px', cursor: 'pointer' };

