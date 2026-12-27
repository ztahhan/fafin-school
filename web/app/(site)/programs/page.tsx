import type { Metadata } from 'next';
import Link from 'next/link';
import { ProgramCard } from '@/components/site/program-card';
import { getSite } from '@/lib/site';

export const metadata: Metadata = { title: 'الدورات', description: 'الدورات المتاحة حالياً في مدرسة حرف' };

export default async function ProgramsPage() {
  const programs = (await getSite())?.programs ?? [];
  return (
    <div className="mx-auto max-w-6xl px-5 py-14 md:py-20">
      <h1 className="site-h2">الدورات</h1>
      {programs.length ? (
        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">{programs.map((p, i) => <ProgramCard key={p.id} p={p} i={i} />)}</div>
      ) : (
        <div className="mt-6 max-w-lg text-lg text-slate-600">
          <p>لا توجد دورات معلنة الآن. اترك رقمك ونخبرك حين نفتح التسجيل.</p>
          <Link href="/join" className="site-btn mt-6 bg-brand-700 text-white hover:bg-brand-800">اترك رقمك</Link>
        </div>
      )}
    </div>
  );
}
