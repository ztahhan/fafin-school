import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { googleToken, serviceAccount } from './google';

const EN: Record<string, string> = {
  'تحديث في العقود والمستحقات': 'Contracts and earnings update',
  'إشعار جديد': 'New notification', 'تغيير في مواعيد الحصص': 'Lesson times changed', 'تذكير بحصة قريبة': 'A lesson is coming up', 'رسالة جديدة في المنصة': 'New message', 'إعلان جديد': 'New announcement',
  'تحديث في الحضور': 'Attendance update', 'علامات جديدة': 'New grades', 'تحديث في الواجبات': 'Homework update', 'ملاحظة جديدة': 'New note', 'تحديث في التعلم': 'Learning update', 'تحديث في الاختبارات': 'Exam update',
  'شهادة جديدة': 'New certificate', 'تحديث في الفواتير والاشتراك': 'Billing update', 'خبر من برنامج الإحالة': 'Referral news',
};

/**
 * إشعارات الهاتف عبر FCM. العنوان عام والنص بلا أسماء أو علامات، لأنه يمر بخوادم Google ويظهر على شاشة القفل.
 * بلا FCM_SERVICE_ACCOUNT لا يُرسل شيء، وتبقى الإشعارات داخل التطبيق.
 */
@Injectable()
export class PushService {
  private logger = new Logger('Push');
  constructor(private prisma: PrismaService) {}
  get enabled() { return !!serviceAccount('FCM_SERVICE_ACCOUNT'); }

  async send(userIds: string[], title: string, link?: string) {
    const a = serviceAccount('FCM_SERVICE_ACCOUNT');
    if (!a) return;
    const devices = await this.prisma.pushDevice.findMany({ where: { userId: { in: userIds }, user: { isActive: true } }, include: { user: { select: { tokenVersion: true } } } });
    const live = devices.filter((d) => d.ver === d.user.tokenVersion);
    if (!live.length) return;
    const auth = `Bearer ${await googleToken(a, 'https://www.googleapis.com/auth/firebase.messaging')}`;
    // عشرون في المرة: إعلان لكل المنصة لا يفتح مئات الاتصالات دفعة واحدة
    for (let i = 0; i < live.length; i += 20) await Promise.all(live.slice(i, i + 20).map((d) => this.one(a.project_id, auth, d, title, link).catch((e) => this.logger.warn((e as Error).message))));
  }

  private async one(project: string, auth: string, d: { id: string; token: string; lang: string }, title: string, link?: string) {
    const en = d.lang === 'en';
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${project}/messages:send`, {
      method: 'POST', headers: { Authorization: auth, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ message: { token: d.token, notification: { title: en ? (EN[title] ?? 'New notification') : title, body: en ? 'Open Harf to see the details.' : 'افتح حرف لقراءة التفاصيل.' }, data: { link: link ?? '/' }, android: { priority: 'HIGH', notification: { channel_id: 'default', visibility: 'PRIVATE' } } } }),
    });
    if (r.ok) return;
    const text = await r.text();
    // التطبيق حُذف من الجهاز أو تغيّر رمزه
    if (r.status === 404 || text.includes('UNREGISTERED')) await this.prisma.pushDevice.deleteMany({ where: { id: d.id } });
    else this.logger.warn(`FCM ${r.status}`);
  }
}
