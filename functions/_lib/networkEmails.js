// Bilingual (Arabic first, then English) email templates for the Network.
import { escapeHtml, siteUrl } from './network.js';

const NAVY = '#0b2849';
const EMERALD = '#15b47a';

function layout(env, { arTitle, arBody, enTitle, enBody, ctaPath, ctaAr, ctaEn }) {
  const cta = ctaPath
    ? `<p style="margin:24px 0 0"><a href="${siteUrl(env)}${ctaPath}" style="background:${EMERALD};color:#fff;text-decoration:none;padding:10px 20px;border-radius:8px;font-weight:bold;display:inline-block">${ctaAr} · ${ctaEn}</a></p>`
    : '';
  return `<!doctype html><html><body style="margin:0;background:#f4f7fa;font-family:Tahoma,Arial,sans-serif;color:${NAVY}">
  <div style="max-width:600px;margin:0 auto;padding:24px">
    <div style="background:${NAVY};color:#fff;padding:18px 24px;border-radius:12px 12px 0 0;font-weight:bold">
      ClimaMedix Professionals Network · شبكة ClimaMedix للمهنيين
    </div>
    <div style="background:#fff;padding:24px;border:1px solid #e2e8f0;border-top:none;border-radius:0 0 12px 12px">
      <div dir="rtl" style="text-align:right;line-height:1.8">
        <h2 style="margin:0 0 12px;font-size:18px">${arTitle}</h2>${arBody}
      </div>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0">
      <div dir="ltr" style="text-align:left;line-height:1.6">
        <h2 style="margin:0 0 12px;font-size:18px">${enTitle}</h2>${enBody}
      </div>
      ${cta}
    </div>
    <p style="font-size:12px;color:#64748b;text-align:center;margin-top:16px">ClimaMedix · climamedix.org</p>
  </div></body></html>`;
}

const p = (s) => `<p style="margin:0 0 10px">${s}</p>`;

export function applicationReceivedEmail(env, app) {
  const name = escapeHtml(app.full_name);
  return {
    subject: 'تم استلام طلب العضوية · Membership application received',
    html: layout(env, {
      arTitle: `مرحباً ${name}،`,
      arBody: p('شكراً لتقديمك طلب الانضمام إلى شبكة ClimaMedix للمهنيين. استلمنا طلبك وسيراجعه فريق الشبكة، وسنراسلك فور اتخاذ القرار.'),
      enTitle: `Hello ${name},`,
      enBody: p('Thank you for applying to join the ClimaMedix Professionals Network. We have received your application; the Network team will review it and email you once a decision is made.'),
      ctaPath: '/network/membership',
      ctaAr: 'متابعة حالة الطلب',
      ctaEn: 'Check your status',
    }),
  };
}

export function applicationAdminNoticeEmail(env, app) {
  const rows = [
    ['Name', app.full_name],
    ['Email', app.email],
    ['Country / City', `${app.country} / ${app.city}`],
    ['Category', app.professional_category],
    ['Specialty', app.healthcare_specialty],
    ['Institution', app.institution],
    ['Position', app.current_position],
    ['Interests', (app.areas_of_interest || []).join(', ')],
  ]
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#64748b">${k}</td><td style="padding:4px 0">${escapeHtml(v)}</td></tr>`)
    .join('');
  const safeName = String(app.full_name ?? '').replace(/[\r\n]+/g, ' ').trim();
  return {
    subject: `New Network application: ${safeName}`,
    html: layout(env, {
      arTitle: 'طلب عضوية جديد',
      arBody: p('وصل طلب عضوية جديد إلى شبكة المهنيين وينتظر المراجعة.'),
      enTitle: 'New membership application',
      enBody: `<table style="font-size:14px;border-collapse:collapse">${rows}</table>`,
      ctaPath: '/admin/network',
      ctaAr: 'مراجعة الطلب',
      ctaEn: 'Review application',
    }),
  };
}

export function decisionEmail(env, app, action, message) {
  const name = escapeHtml(app.full_name);
  const note = message ? escapeHtml(message).replace(/\n/g, '<br>') : '';
  if (action === 'accept' || action === 'reactivate') {
    return {
      subject: 'مرحباً بك في شبكة ClimaMedix للمهنيين · Welcome to the Network',
      html: layout(env, {
        arTitle: `تهانينا ${name}!`,
        arBody: p('تمت الموافقة على طلب عضويتك في شبكة ClimaMedix للمهنيين. أصبحت الآن عضواً في الشبكة.') + (note ? p(note) : ''),
        enTitle: `Congratulations, ${name}!`,
        enBody: p('Your application to the ClimaMedix Professionals Network has been approved. You are now a Network member.') + (note ? p(note) : ''),
        ctaPath: '/network',
        ctaAr: 'زيارة الشبكة',
        ctaEn: 'Visit the Network',
      }),
    };
  }
  if (action === 'needs_info') {
    return {
      subject: 'نحتاج معلومات إضافية لطلبك · More information needed',
      html: layout(env, {
        arTitle: `مرحباً ${name}،`,
        arBody: p('راجع فريق الشبكة طلبك ويحتاج إلى بعض المعلومات الإضافية قبل اتخاذ القرار:') + (note ? p(`<strong>${note}</strong>`) : '') + p('يمكنك تحديث طلبك وإعادة إرساله من صفحة العضوية.'),
        enTitle: `Hello ${name},`,
        enBody: p('The Network team reviewed your application and needs a little more information before deciding:') + (note ? p(`<strong>${note}</strong>`) : '') + p('You can update and resubmit your application from the Membership page.'),
        ctaPath: '/network/membership?apply=1',
        ctaAr: 'تحديث الطلب',
        ctaEn: 'Update application',
      }),
    };
  }
  if (action === 'reject') {
    return {
      subject: 'بخصوص طلب عضويتك · About your membership application',
      html: layout(env, {
        arTitle: `مرحباً ${name}،`,
        arBody: p('شكراً لاهتمامك بشبكة ClimaMedix للمهنيين. بعد المراجعة، لم نتمكن من قبول طلبك في الوقت الحالي.') + (note ? p(note) : '') + p('يسعدنا أن تبقى على تواصل معنا عبر برامج ClimaMedix ودوراتها.'),
        enTitle: `Hello ${name},`,
        enBody: p('Thank you for your interest in the ClimaMedix Professionals Network. After review, we are unable to accept your application at this time.') + (note ? p(note) : '') + p('We would be glad to stay in touch through ClimaMedix programs and courses.'),
      }),
    };
  }
  return null;
}

export function contactAdminEmail(env, msg) {
  const safeSubject = String(msg.subject ?? '').replace(/[\r\n]+/g, ' ').trim();
  return {
    subject: `[Network contact] ${safeSubject}`,
    html: layout(env, {
      arTitle: 'رسالة جديدة من صفحة التواصل',
      arBody: p('وصلت رسالة جديدة عبر نموذج التواصل في شبكة المهنيين.'),
      enTitle: `From ${escapeHtml(msg.full_name)} &lt;${escapeHtml(msg.email)}&gt;`,
      enBody: p(`<strong>${escapeHtml(msg.subject)}</strong>`) + p(escapeHtml(msg.message).replace(/\n/g, '<br>')),
      ctaPath: '/admin/network?tab=messages',
      ctaAr: 'عرض الرسائل',
      ctaEn: 'Open messages',
    }),
  };
}
