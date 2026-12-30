import { Injectable, Logger } from '@nestjs/common';
import { emailHtml, Mail } from './mail-theme';

/**
 * إرسال البريد عبر واجهة Resend (HTTPS)، لأن Render المجاني يمنع منافذ SMTP.
 * بلا RESEND_API_KEY يبقى الإرسال معطلاً وتعمل بقية المنصة كالمعتاد.
 */
@Injectable()
export class MailService {
  private logger = new Logger('Mail');

  get enabled() {
    return !!process.env.RESEND_API_KEY;
  }

  /** يعيد سبب الفشل، أو null عند النجاح. لا يرمي خطأً أبداً: فشل البريد لا يوقف عمل الإدارة. key يمنع تكرار الرسالة نفسها */
  async send(to: string, subject: string, m: Mail, key: string): Promise<string | null> {
    if (!this.enabled) return 'خدمة البريد غير مفعّلة';
    try {
      const r = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({
          from: `${m.lang === 'en' ? 'HARF Educational Platform' : 'منصة حرف التعليمية'} <${m.from}@harfp.online>`,
          to: [to],
          reply_to: `${m.from === 'info' ? 'info' : 'support'}@harfp.online`,
          subject,
          html: `<!doctype html><html lang="${m.lang}" dir="${m.lang === 'en' ? 'ltr' : 'rtl'}"><meta charset="utf-8"><body style="margin:0">${emailHtml(m)}</body></html>`,
          text: mailText(m),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (r.ok) return null;
      const why = ((await r.json().catch(() => ({}))) as { message?: string }).message ?? '';
      this.logger.error(`HTTP ${r.status} ${why}`);
      return `رفضت خدمة البريد الإرسال (${r.status})`;
    } catch (e) {
      this.logger.error((e as Error).message);
      return 'تعذر الاتصال بخدمة البريد';
    }
  }
}

/** النص نفسه بلا تنسيق: للنسخة النصية من الإيميل ولرسالة واتساب */
export const mailText = (m: Mail) => [m.title, m.body, m.button && `${m.button.text}: ${m.button.url}`, m.closing].filter(Boolean).join('\n\n');
