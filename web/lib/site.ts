import { localizeNames } from './i18n';
import { getLang } from './i18n-server';

/** بيانات الموقع التعريفي من واجهة المنصة العامة (تُحدَّث كل دقيقة). v في الرابط يمنع استعمال نسخة مخزّنة بالبنية السابقة */
export interface SiteGrade { id: string; number: number; name: string; age: number; stage: { name: string; minAge: number; maxAge: number }; subjects: { id: string; name: string; weeklyPeriods: number; minutes: number | null }[]; sections: { name: string; shift: string | null; startTime: string | null; full: boolean }[] }
/** لا سعر ولا نسبة خصم هنا: تُطلب بالتواصل */
export interface SitePricing { trial: boolean; subjects: { id: string; name: string }[]; siblings: boolean; offer: boolean }
export interface SiteLibraryItem { id: string; title: string; type: string; source: string; url: string; thumbnailUrl: string | null }
export interface SiteProgram { id: string; title: string; summary: string; audience: string | null; schedule: string | null }
export interface SiteData {
  school: { schoolName: string; address: string | null; phone: string | null; email: string | null; whatsapp: string | null; supportEmail: string | null; facebookUrl: string | null; instagramUrl: string | null; youtubeUrl: string | null; tiktokUrl: string | null; slogan: string | null };
  pricing: SitePricing;
  grades: SiteGrade[];
  programs: SiteProgram[];
  /** إعلانات للزوار، بلا تسجيل */
  news: SiteProgram[];
}

const API_URL = process.env.API_URL || 'http://localhost:4000';

/** يعيد null إن كان الخادم غير متاح (أثناء إقلاعه مثلاً) فتبقى الصفحة صالحة بلا الأقسام الحية */
export async function getSite(): Promise<SiteData | null> {
  try {
    const r = await fetch(`${API_URL}/api/public/site?v=ask`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(5000) });
    return r.ok ? localizeNames((await r.json()) as SiteData, await getLang()) : null;
  } catch {
    return null;
  }
}

export async function getSiteLibrary(): Promise<SiteLibraryItem[]> {
  try {
    const r = await fetch(`${API_URL}/api/public/library`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(5000) });
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
}
