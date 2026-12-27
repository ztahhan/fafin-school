/** آية التذييل، في الموقع وفي كل صفحات المنصة */
export function FooterVerse({ className = '' }: { className?: string }) {
  return <p className={`text-xl leading-loose ${className}`}>﴿ وَقُل رَّبِّ زِدْنِي عِلْمًا ﴾</p>;
}

/** تذييل المنصة: يظهر في جميع الصفحات ولجميع الحسابات (ولا يُطبع مع التقارير) */
export function SiteFooter({ className = 'border-brand-100 bg-white/70' }: { className?: string }) {
  return (
    <footer className={`no-print border-t px-4 py-4 text-center sm:px-6 ${className}`}>
      <FooterVerse className="text-brand-800" />
    </footer>
  );
}
