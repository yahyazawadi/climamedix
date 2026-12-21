import { useState, useEffect } from 'preact/hooks';
import { supabase } from '../../../../utils/supabaseClient';
import { CertificateGenerator } from './CertificateGenerator';

export function CertificateVerificationPage({ lang = 'ar', certId }) {
  const [certRecord, setCertRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    setCertRecord(null);
    setError(null);

    const normalizedCertId = typeof certId === 'string' ? certId.trim() : '';

    async function verifyCert() {
      try {
        setLoading(true);
        // Calls non-PII SECURITY DEFINER RPC (checks approved certificate_requests + legacy certificates)
        const { data, error: dbError } = await supabase
          .rpc('verify_certificate', { p_cert_id: normalizedCertId });

        if (!active) return;
        const row = Array.isArray(data) ? data[0] : data;
        if (dbError || !row || typeof row !== 'object') {
          setError(lang === 'ar' ? 'لم يتم العثور على شهادة معتمدة بهذا المعرف' : 'No approved certificate found with this ID');
        } else if (String(row.status || '').toLowerCase() === 'revoked') {
          setError(lang === 'ar' ? 'تم إلغاء هذه الشهادة ولم تعد صالحة' : 'This certificate has been revoked and is no longer valid');
        } else if (row.status !== 'approved' || !row.id) {
          setError(lang === 'ar' ? 'لم يتم العثور على شهادة معتمدة بهذا المعرف' : 'No approved certificate found with this ID');
        } else {
          setCertRecord(row);
        }
      } catch (err) {
        if (!active) return;
        console.error('Verification error:', err);
        setError(lang === 'ar' ? 'حدث خطأ أثناء التحقق' : 'Error during verification');
      } finally {
        if (active) setLoading(false);
      }
    }

    if (normalizedCertId) {
      verifyCert();
    } else {
      setError(lang === 'ar' ? 'معرف الشهادة غير موجود' : 'Certificate ID is missing');
      setLoading(false);
    }

    return () => { active = false; };
  }, [certId, lang]);

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', color: '#0b2849' }}>
        <h2>{lang === 'ar' ? 'جاري التحقق من صحة الشهادة...' : 'Verifying certificate...'}</h2>
      </div>
    );
  }

  if (error || !certRecord) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f8fafc', direction: lang === 'ar' ? 'rtl' : 'ltr' }}>
        <div style={{ background: '#fff', padding: '40px', borderRadius: '20px', boxShadow: '0 10px 30px rgba(0,0,0,0.1)', textAlign: 'center', maxWidth: '500px' }}>
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="#ff4d4d" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ margin: '0 auto 20px auto' }}>
            <circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>
          </svg>
          <h2 style={{ color: '#0b2849', marginBottom: '16px', fontSize: '24px' }}>{lang === 'ar' ? 'شهادة غير صالحة' : 'Invalid Certificate'}</h2>
          <p style={{ color: 'rgba(11,40,73,0.7)', fontSize: '16px' }}>{error}</p>
        </div>
      </div>
    );
  }

  const courseTitle = lang === 'ar'
    ? (certRecord.course_title_ar || certRecord.course_title_en || 'مساق تدريبي')
    : (certRecord.course_title_en || certRecord.course_title_ar || 'Training Course');

  const name = lang === 'en'
    ? (certRecord.recipient_name_en || certRecord.recipient_name_ar || '')
    : (certRecord.recipient_name_ar || certRecord.recipient_name_en || '');

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', position: 'relative' }}>
      <CertificateGenerator
        recipientName={name}
        courseTitle={courseTitle}
        certId={certRecord.id || certId}
        onClose={() => { window.location.href = '/'; }}
      />
    </div>
  );
}
