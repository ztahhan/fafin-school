import { cn } from './ui';

/** تذييل المنصة: يظهر في جميع الصفحات ولجميع الحسابات (ولا يُطبع مع التقارير) */
export function SiteFooter({ className }: { className?: string }) {
  return (
    <footer className={cn('no-print border-t border-brand-100 bg-white/70 px-4 py-5 text-center sm:px-6', className)}>
      <div className="mx-auto max-w-3xl space-y-1.5 text-sm leading-relaxed text-slate-600">
        <p>
          تمت البرمجة والتصميم بواسطة <span className="font-bold text-brand-700">زياد طحان</span>.
        </p>
        <p className="text-xs text-slate-500 sm:text-[13px]">
          وقد قُدّمت هذه الخدمة مجاناً لأهالي بلدة فافين الكرام وطلابها الأعزاء، مساهمةً في دعم التعليم وتطوير العملية التعليمية.
        </p>
        <p className="font-semibold text-brand-800">
          مع خالص التمنيات لكم بالنجاح والتوفيق. <span aria-hidden>❤️</span>
        </p>
      </div>
    </footer>
  );
}
