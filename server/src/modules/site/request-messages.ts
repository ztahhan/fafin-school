import type { InquiryStatus } from '@prisma/client';
import type { Mail } from '../../core/mail-theme';

export type RequestKind = 'inquiry' | 'application';
export interface RequestInfo { kind: RequestKind; name: string; subject: string; lang: 'ar' | 'en' }

/** الاسم يكتبه زائر مجهول وقد يضع بريد شخص آخر: نزيل ما يصنع رابطاً حتى لا تُستغل رسائلنا */
const safe = (s: string) => s.replace(/https?:|www\.|[\\/@<>\r\n]|\.(?=\S)/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);

type Text = Pick<Mail, 'title' | 'body'> & { subject: string };
type Stages = Record<InquiryStatus, (n: string, s: string) => Text>;
const TEXTS: Record<RequestKind, { ar: Stages; en: Stages }> = {
  inquiry: {
    ar: {
      NEW: (n, s) => ({ subject: `وصلنا طلب تسجيل ${s}`, title: `وصلنا طلب تسجيل ${s}`, body: `أهلاً ${n}، شكراً لاختيارك حرف.\n\nسنراجع الطلب ثم نتصل بك على رقمك لإكمال التسجيل.` }),
      CONTACTED: (n, s) => ({ subject: `طلب تسجيل ${s} قيد المتابعة`, title: `طلب تسجيل ${s} قيد المتابعة`, body: `أهلاً ${n}، راجعنا الطلب وبدأنا التواصل معك على رقم هاتفك.\n\nإن لم تصلك مكالمتنا أو رسالتنا، راسلنا وسنعاود الاتصال.` }),
      ENROLLED: (n, s) => ({ subject: `قُبل تسجيل ${s} في حرف`, title: `أهلاً بـ${s} في حرف`, body: `أهلاً ${n}، قُبل طلب التسجيل.\n\nسيرسل لك فريقنا بيانات الدخول إلى حسابك. لا تشارك كلمة المرور مع أحد.` }),
      CLOSED: (n, s) => ({ subject: `أُغلق طلب تسجيل ${s}`, title: `أُغلق طلب تسجيل ${s}`, body: `أهلاً ${n}، أغلقنا هذا الطلب حالياً.\n\nإن أردت المتابعة أو كان الإغلاق بالخطأ، راسلنا ونفتحه من جديد.` }),
    },
    en: {
      NEW: (n, s) => ({ subject: `We received ${s}'s enrolment request`, title: `We received ${s}'s request`, body: `Hello ${n}, thank you for choosing Harf.\n\nWe will review the request, then call you to complete the enrolment.` }),
      CONTACTED: (n, s) => ({ subject: `${s}'s enrolment request is in progress`, title: `${s}'s request is in progress`, body: `Hello ${n}, we reviewed the request and started contacting you on your phone number.\n\nIf you have not received our call or message, write to us and we will try again.` }),
      ENROLLED: (n, s) => ({ subject: `${s} is accepted at Harf`, title: `Welcome to Harf, ${s}`, body: `Hello ${n}, the enrolment request is accepted.\n\nOur team will send you the sign-in details for your account. Please do not share the password with anyone.` }),
      CLOSED: (n, s) => ({ subject: `${s}'s enrolment request is closed`, title: `${s}'s request is closed`, body: `Hello ${n}, we have closed this request for now.\n\nIf you want to continue, or it was closed by mistake, write to us and we will reopen it.` }),
    },
  },
  application: {
    ar: {
      NEW: (n) => ({ subject: 'وصلنا طلب انضمامك إلى حرف', title: 'شكراً لاهتمامك بالتعليم في حرف', body: `أهلاً ${n}، وصلنا طلب انضمامك كمعلم.\n\nسنراجع خبرتك واختصاصك، ثم نتواصل معك بشأن الخطوة التالية.` }),
      CONTACTED: (n) => ({ subject: 'طلب انضمامك إلى حرف قيد المتابعة', title: 'طلبك قيد المتابعة', body: `أهلاً ${n}، راجعنا طلبك وبدأنا التواصل معك على رقم هاتفك.\n\nإن لم تصلك مكالمتنا أو رسالتنا، راسلنا وسنعاود الاتصال.` }),
      ENROLLED: (n) => ({ subject: 'قُبل طلب انضمامك إلى حرف', title: 'أهلاً بك في فريق حرف', body: `أهلاً ${n}، قُبل طلب انضمامك كمعلم.\n\nسيتواصل معك فريقنا لترتيب البدء وإرسال بيانات الدخول إلى حسابك.` }),
      CLOSED: (n) => ({ subject: 'بخصوص طلب انضمامك إلى حرف', title: 'أُغلق طلب انضمامك', body: `أهلاً ${n}، نشكرك على وقتك واهتمامك بالتعليم في حرف.\n\nأغلقنا الطلب حالياً، ويسعدنا أن تتقدم من جديد في وقت لاحق.` }),
    },
    en: {
      NEW: (n) => ({ subject: 'We received your application to teach at Harf', title: 'Thank you for your interest in teaching at Harf', body: `Hello ${n}, we received your application to join as a teacher.\n\nWe will review your experience and specialty, then contact you about the next step.` }),
      CONTACTED: (n) => ({ subject: 'Your Harf application is in progress', title: 'Your application is in progress', body: `Hello ${n}, we reviewed your application and started contacting you on your phone number.\n\nIf you have not received our call or message, write to us and we will try again.` }),
      ENROLLED: (n) => ({ subject: 'Your application to Harf is accepted', title: 'Welcome to the Harf team', body: `Hello ${n}, your application to join as a teacher is accepted.\n\nOur team will contact you to arrange the start and send your sign-in details.` }),
      CLOSED: (n) => ({ subject: 'About your application to Harf', title: 'Your application is closed', body: `Hello ${n}, thank you for your time and interest in teaching at Harf.\n\nWe have closed the application for now, and you are welcome to apply again later.` }),
    },
  },
};
const CLOSING = { ar: 'فريق منصة حرف التعليمية', en: 'The Harf team' };

/** رسالة المرحلة: النص نفسه للإيميل ولواتساب */
export function stageMail(q: RequestInfo, stage: InquiryStatus): { subject: string; mail: Mail } {
  const { subject, ...text } = TEXTS[q.kind][q.lang][stage](safe(q.name), safe(q.subject));
  return { subject, mail: { ...text, lang: q.lang, from: 'no-reply', closing: CLOSING[q.lang] } };
}

/** رسالة تكتبها الإدارة بنفسها، من info حتى يستطيع صاحب الطلب الرد عليها */
export function customMail(q: RequestInfo, text: string): { subject: string; mail: Mail } {
  const ar = q.lang === 'ar', s = safe(q.subject);
  const subject = q.kind === 'inquiry' ? (ar ? `بخصوص طلب تسجيل ${s}` : `About ${s}'s enrolment request`) : ar ? 'بخصوص طلب انضمامك إلى حرف' : 'About your application to Harf';
  return { subject, mail: { lang: q.lang, from: 'info', title: subject, body: `${ar ? 'أهلاً' : 'Hello'} ${safe(q.name)}${ar ? '،' : ','}\n\n${text}`, closing: CLOSING[q.lang] } };
}
