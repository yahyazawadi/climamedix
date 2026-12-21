import { useState, useEffect } from 'preact/hooks';
import { fetchCourses } from '../learning-hub/services/lmsService';
import { fellowshipAction, removeCohortCourse } from './fellowshipsService';

const REQ_TYPES = [
  { value: 'general_required', ar: 'إلزامي عام', en: 'General Required' },
  { value: 'discipline_required', ar: 'إلزامي حسب التخصص', en: 'Discipline Required' },
  { value: 'elective', ar: 'اختياري', en: 'Elective' },
  { value: 'fellowship_only', ar: 'للزمالة فقط', en: 'Fellowship Only' },
];

export function CourseReuseLinker({ cohort, disciplines = [], lang = 'en', onUpdated }) {
  const isAr = lang === 'ar';
  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState('');
  const [reqType, setReqType] = useState('general_required');
  const [disciplineId, setDisciplineId] = useState('');
  const [recognizePrior, setRecognizePrior] = useState(true);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    fetchCourses()
      .then((list) => setCourses(Array.isArray(list) ? list : []))
      .catch(() => setCourses([]));
  }, []);

  if (!cohort) return null;

  const requirements = Array.isArray(cohort.course_requirements) ? cohort.course_requirements : [];

  const handleLink = async () => {
    if (!courseId) return;
    setSaving(true);
    setErr('');
    setMsg('');
    try {
      await fellowshipAction('POST', {
        action: 'link_course',
        cohort_id: cohort.id,
        course_id: courseId,
        requirement_type: reqType,
        discipline_id: disciplineId || null,
        recognize_prior: recognizePrior,
      });
      setCourseId('');
      setMsg(isAr ? 'تم ربط المساق بالدفعة.' : 'Course linked to cohort.');
      onUpdated?.();
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل ربط المساق.' : 'Failed to link course.'));
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async (reqId) => {
    setErr('');
    setMsg('');
    try {
      await removeCohortCourse(reqId);
      setMsg(isAr ? 'تم فك ارتباط المساق.' : 'Course unlinked.');
      onUpdated?.();
    } catch (error) {
      setErr(error?.message || (isAr ? 'فشل فك الارتباط.' : 'Failed to unlink course.'));
    }
  };

  const courseName = (id) => {
    const found = courses.find((c) => c.id === id);
    if (!found) return id;
    return isAr ? (found.title_ar || found.title_en) : (found.title_en || found.title_ar);
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <h3 style={{ margin: 0, color: '#0b2849', fontSize: '16px', fontWeight: 800 }}>
        {isAr ? `ربط مساقات الأكاديمية — دفعة ${cohort.cohort_label}` : `Linked Academy Courses — ${cohort.cohort_label} Cohort`}
      </h3>

      {msg && <div style={{ padding: '8px 12px', borderRadius: '8px', background: '#dcfce7', color: '#166534', fontSize: '13px', fontWeight: 600 }}>{msg}</div>}
      {err && <div role="alert" style={{ padding: '8px 12px', borderRadius: '8px', background: '#fee2e2', color: '#991b1b', fontSize: '13px', fontWeight: 600 }}>{err}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px', alignItems: 'center' }}>
        <select aria-label="Select course" value={courseId} onChange={(e) => setCourseId(e.target.value)} style={inpStyle}>
          <option value="">{isAr ? 'اختر مساقاً...' : 'Select course...'}</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>{isAr ? (c.title_ar || c.title_en) : (c.title_en || c.title_ar)}</option>
          ))}
        </select>

        <select aria-label="Requirement type" value={reqType} onChange={(e) => setReqType(e.target.value)} style={inpStyle}>
          {REQ_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{isAr ? t.ar : t.en}</option>
          ))}
        </select>

        {disciplines.length > 0 && (
          <select aria-label="Discipline" value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)} style={inpStyle}>
            <option value="">{isAr ? 'كل التخصصات' : 'All disciplines'}</option>
            {disciplines.map((d) => (
              <option key={d.id} value={d.id}>{isAr ? (d.name_ar || d.name_en) : (d.name_en || d.name_ar)}</option>
            ))}
          </select>
        )}

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
          <input type="checkbox" checked={recognizePrior} onChange={(e) => setRecognizePrior(e.target.checked)} />
          {isAr ? 'الاعتراف بالإتمام السابق (بتأكيد المراجع)' : 'Recognize prior (reviewer-confirmed)'}
        </label>

        <button type="button" onClick={handleLink} disabled={!courseId || saving} style={priBtnStyle}>
          {isAr ? 'ربط المساق' : 'Link Course'}
        </button>
      </div>

      {requirements.length === 0 ? (
        <div style={{ padding: '14px', borderRadius: '10px', background: '#f8fafc', border: '1px dashed #cbd5e1', fontSize: '13px', color: '#475569' }}>
          {isAr ? 'لا توجد مساقات مرتبطة بعد.' : 'No linked courses yet.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {requirements.map((r) => (
            <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#fff' }}>
              <div>
                <strong style={{ color: '#0b2849', fontSize: '13.5px' }}>{courseName(r.course_id)}</strong>
                <div style={{ fontSize: '12px', color: '#475569' }}>
                  {r.requirement_type} · {r.recognize_prior ? (isAr ? 'إعفاء بتأكيد المراجع' : 'Reviewer-confirmed waiver') : (isAr ? 'مطلوب ضمن الدفعة' : 'Required in cohort')}
                </div>
              </div>
              <button type="button" onClick={() => handleUnlink(r.id)} style={{ padding: '5px 10px', borderRadius: '8px', border: '1px solid #fecaca', background: '#fef2f2', color: '#991b1b', cursor: 'pointer', fontSize: '12px', fontWeight: 700 }}>
                {isAr ? 'إزالة' : 'Remove'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const inpStyle = { padding: '8px 10px', borderRadius: '8px', border: '1px solid #cbd5e1', fontSize: '13px', fontFamily: 'inherit', background: '#fff' };
const priBtnStyle = { padding: '8px 14px', borderRadius: '8px', border: 'none', background: '#167568', color: '#fff', fontWeight: 700, fontSize: '13px', cursor: 'pointer' };

