/** بيانات الموقع التعريفي من واجهة المنصة العامة (تُحدَّث كل دقيقة) */
export interface SiteGrade { id: string; number: number; name: string; stage: 'CYCLE1' | 'CYCLE2'; subjects: { name: string; weeklyPeriods: number }[] }
export interface SiteProgram { id: string; title: string; summary: string; audience: string | null; schedule: string | null }
export interface SiteData {
  school: { schoolName: string; address: string | null; phone: string | null; email: string | null; whatsapp: string | null };
  grades: SiteGrade[];
  programs: SiteProgram[];
}

const API_URL = process.env.API_URL || 'http://localhost:4000';

/** يعيد null إن كان الخادم غير متاح (أثناء إقلاعه مثلاً) فتبقى الصفحة صالحة بلا الأقسام الحية */
export async function getSite(): Promise<SiteData | null> {
  try {
    const r = await fetch(`${API_URL}/api/public/site`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(5000) });
    return r.ok ? ((await r.json()) as SiteData) : null;
  } catch {
    return null;
  }
}

export const periodsLabel = (n: number) => (n === 1 ? 'حصة واحدة' : n === 2 ? 'حصتان' : n <= 10 ? `${n} حصص` : `${n} حصة`);
