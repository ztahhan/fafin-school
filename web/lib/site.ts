import { localizeNames } from './i18n';
import { getLang } from './i18n-server';

/** بيانات الموقع التعريفي من واجهة المنصة العامة (تُحدَّث كل دقيقة). v في الرابط يمنع استعمال نسخة مخزّنة بالبنية السابقة */
export interface SiteGrade { id: string; number: number; name: string; age: number; stage: { name: string; minAge: number; maxAge: number }; subjects: { name: string; weeklyPeriods: number }[] }
export interface SiteProgram { id: string; title: string; summary: string; audience: string | null; schedule: string | null }
export interface SiteData {
  school: { schoolName: string; address: string | null; phone: string | null; email: string | null; whatsapp: string | null; supportEmail: string | null; facebookUrl: string | null; instagramUrl: string | null };
  grades: SiteGrade[];
  programs: SiteProgram[];
  /** إعلانات للزوار، بلا تسجيل */
  news: SiteProgram[];
}

const API_URL = process.env.API_URL || 'http://localhost:4000';

/** يعيد null إن كان الخادم غير متاح (أثناء إقلاعه مثلاً) فتبقى الصفحة صالحة بلا الأقسام الحية */
export async function getSite(): Promise<SiteData | null> {
  try {
    const r = await fetch(`${API_URL}/api/public/site?v=news`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(5000) });
    return r.ok ? localizeNames((await r.json()) as SiteData, await getLang()) : null;
  } catch {
    return null;
  }
}
