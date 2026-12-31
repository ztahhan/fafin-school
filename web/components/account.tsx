'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Download, KeyRound } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useAction } from './learning/action';
import { MyMeetings } from './meetings';
import { MySessions } from './sessions';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, LinkButton, PageHeader, Textarea } from './ui';

interface Prefs { mutedTypes: string[]; email: boolean; reminders: boolean; marketing: boolean; phone: string | null; address: string | null; emailVerified: boolean; mailEnabled: boolean; types: string[] }
interface Deletion { status: 'PENDING' | 'DONE' | 'REJECTED' | 'WITHDRAWN'; note: string | null; createdAt: string }
const TYPES: Record<string, string> = { LESSON: tx('مواعيد الحصص'), REMINDER: tx('التذكير بالحصص'), MESSAGE: tx('الرسائل'), ANNOUNCEMENT: tx('الإعلانات'), ATTENDANCE: tx('الحضور والغياب'), GRADES: tx('العلامات'), HOMEWORK: tx('الواجبات'), NOTE: tx('الملاحظات'), LEARNING: tx('التعلّم'), EXAM: tx('الاختبارات'), REPORT: tx('تقارير الحصص'), ACHIEVEMENT: tx('الإنجازات'), CERTIFICATE: tx('الشهادات'), BILLING: tx('الاشتراك والفواتير'), MARKETING: tx('العروض'), WORK: tx('العقود والمستحقات') };

export function AccountPage() {
  const { me, can } = useSession();
  const q = useApi<Prefs>('/account/preferences');
  return (
    <div className="max-w-4xl">
      <PageHeader title={tx('حسابي')} subtitle={`${me.fullName} · ${me.username}`} actions={<LinkButton href="/change-password"><KeyRound className="h-4 w-4" /> {tx('تغيير كلمة المرور')}</LinkButton>} />
      <DataState {...q}>{(d) => <div className="space-y-5"><SignIn d={d} /><Email d={d} onSaved={q.reload} /><Notify d={d} onSaved={q.setData} /></div>}</DataState>
      {me.role === 'TEACHER' && can('lessons.manage') && <div className="mt-5"><MyMeetings /></div>}
      <div className="mt-5"><MySessions /></div>
      {me.role !== 'ADMIN' && <Privacy />}
    </div>
  );
}

function SignIn({ d }: { d: Prefs }) {
  const { me, update } = useSession();
  const a = useAction();
  const [f, setF] = useState({ username: me.username, password: '' }), [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post<{ message: string; username: string }>('/account/username', f);
      update({ username: r.username });
      setF({ username: r.username, password: '' });
      a.success(tr(r.message));
    } catch (x) { a.error(x); } finally { setBusy(false); }
  };
  const ways: [string, string | null, string][] = [[tx('اسم المستخدم'), me.username, ''], [tx('الهاتف'), d.phone, tx('غير مسجل. اطلب من الإدارة إضافته')], [tx('البريد'), d.address, tx('غير مسجل. أضفه أدناه')]];
  return (
    <Card title={tx('بيانات الدخول')}>
      <p className="mb-3 text-sm text-slate-600">{tx('ادخل بأي واحد منها مع كلمة مرورك.')}</p>
      <dl className="mb-5 grid gap-3 sm:grid-cols-3">{ways.map(([label, value, none]) => <div key={label} className="min-w-0"><dt className="text-xs text-slate-500">{label}</dt><dd className="break-words text-sm font-medium text-slate-800">{value ? <bdi dir="ltr">{value}</bdi> : <span className="font-normal text-slate-500">{none}</span>}</dd></div>)}</dl>
      <form onSubmit={save} className="grid items-start gap-4 border-t border-slate-100 pt-4 sm:grid-cols-[1fr_1fr_auto]">
        <Field label={tx('اسم المستخدم الجديد')} required hint={tx('أحرف إنجليزية وأرقام، 3 خانات على الأقل')}><Input dir="ltr" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={40} value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
        <Field label={tx('كلمة المرور الحالية')} required><Input type="password" dir="ltr" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Button type="submit" loading={busy} disabled={f.username.trim().toLowerCase() === me.username} className="sm:mt-6">{tx('تغيير')}</Button>
      </form>
    </Card>
  );
}

function Email({ d, onSaved }: { d: Prefs; onSaved: () => void }) {
  const a = useAction();
  const [f, setF] = useState({ email: d.address ?? '', password: '' });
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); try { a.success(tr((await api.post<{ message: string }>('/account/email', f)).message)); setF({ ...f, password: '' }); onSaved(); } catch (x) { a.error(x); } finally { setBusy(false); } };
  return (
    <Card title={<>{tx('البريد الإلكتروني')} {d.address && <Badge color={d.emailVerified ? 'green' : 'amber'}>{d.emailVerified ? tx('مؤكد') : tx('غير مؤكد')}</Badge>}</>}>
      <p className="mb-4 text-sm text-slate-600">{tx('يفيدك في استعادة كلمة المرور وفي استلام الإشعارات. نرسل إليه رابطاً لتأكيده.')}</p>
      <form onSubmit={save} className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
        <Field label={tx('البريد')} required><Input type="email" dir="ltr" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={tx('كلمة المرور الحالية')} required><Input type="password" dir="ltr" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Button type="submit" loading={busy}>{d.address && !d.emailVerified && f.email === d.address ? tx('إعادة إرسال التأكيد') : tx('حفظ')}</Button>
      </form>
    </Card>
  );
}

function Notify({ d, onSaved }: { d: Prefs; onSaved: (p: Prefs) => void }) {
  const { me } = useSession();
  const a = useAction();
  const [f, setF] = useState({ mutedTypes: d.mutedTypes, email: d.email, reminders: d.reminders, marketing: d.marketing });
  const parentOnly = ['REPORT', 'ACHIEVEMENT', 'CERTIFICATE', 'BILLING', 'MARKETING', 'GRADES', 'ATTENDANCE'];
  const types = d.types.filter((t) => t !== 'REMINDER' && TYPES[t] && (me.role === 'PARENT' || !parentOnly.includes(t)));
  const save = () => a.run(async () => onSaved(await api.put<Prefs>('/account/preferences', f)), tx('تم الحفظ'));
  return (
    <Card title={tx('الإشعارات')}>
      <div className="grid gap-3 sm:grid-cols-3">{types.map((t) => <Checkbox key={t} label={TYPES[t]} checked={!f.mutedTypes.includes(t)} onChange={(v) => setF({ ...f, mutedTypes: v ? f.mutedTypes.filter((x) => x !== t) : [...f.mutedTypes, t] })} />)}</div>
      <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
        <div><Checkbox label={tx('تذكير قبل الحصة بساعة')} checked={f.reminders} onChange={(reminders) => setF({ ...f, reminders })} /></div>
        <div><Checkbox label={tx('إرسال نسخة من الإشعارات إلى بريدي')} disabled={!d.emailVerified && !f.email} checked={f.email} onChange={(email) => setF({ ...f, email })} />{!d.emailVerified && <p className="mt-1 text-xs text-slate-500">{tx('أكّد بريدك أولاً لتفعيل هذا الخيار.')}</p>}</div>
        {me.role === 'PARENT' && <div><Checkbox label={tx('أوافق على استلام العروض والأخبار التسويقية')} checked={f.marketing} onChange={(marketing) => setF({ ...f, marketing })} /></div>}
      </div>
      <Button className="mt-4" onClick={save}>{tx('حفظ')}</Button>
    </Card>
  );
}

function Privacy() {
  const { me } = useSession();
  const a = useAction();
  const q = useApi<Deletion | null>('/account/deletion');
  const [open, setOpen] = useState(false), [f, setF] = useState({ password: '', reason: '' });
  const download = () => a.run(async () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(await api.get('/account/export'), null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'harf-my-data.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, tx('جُهزت النسخة'));
  const d = q.data;
  return (
    <Card className="mt-5" title={tx('بياناتي وخصوصيتي')}>
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">{me.role === 'PARENT' ? tx('نسخة من بيانات حسابك وبيانات أبنائك المسجلة لدينا.') : tx('نسخة من بيانات حسابك المسجلة لدينا.')}</p><Button variant="secondary" onClick={download}><Download className="h-4 w-4" /> {tx('تنزيل نسخة من بياناتي')}</Button></div>
      <div className="mt-4 border-t border-slate-100 pt-4">
        {d?.status === 'PENDING' ? (
          <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-700">{tx('طلب حذف حسابك قيد المراجعة منذ {0}.', fmtDate(d.createdAt))}</p><Button variant="secondary" onClick={() => a.run(() => api.del('/account/deletion'), tx('سُحب الطلب'), q.reload)}>{tx('سحب الطلب')}</Button></div>
        ) : (
          <>
            {d?.status === 'REJECTED' && <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{tx('رد الإدارة على طلب الحذف السابق: {0}', d.note ?? '')}</p>}
            {!open ? <Button variant="ghost" className="text-red-600" onClick={() => setOpen(true)}>{tx('طلب حذف حسابي')}</Button> : (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); a.run(() => api.post('/account/deletion', { password: f.password, ...(f.reason ? { reason: f.reason } : {}) }), tx('وصل طلبك إلى الإدارة'), () => { setOpen(false); setF({ password: '', reason: '' }); q.reload(); }); }}>
                <p className="text-sm text-slate-700">{me.role === 'PARENT' ? tx('تراجع الإدارة الطلب ثم تمحو بياناتك الشخصية وبيانات أبنائك الذين لا ولي أمر آخر لهم. لا يمكن استرجاعها بعد ذلك. وتبقى الفواتير بلا بيانات شخصية لأن القانون يلزم بحفظها.') : tx('تراجع الإدارة الطلب ثم تمحو بياناتك الشخصية. لا يمكن استرجاعها بعد ذلك، ويبقى سجل الحصص والأجور بلا اسمك.')}</p>
                <Field label={tx('كلمة المرور الحالية')} required className="max-w-sm"><Input type="password" dir="ltr" required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
                <Field label={tx('السبب (اختياري)')}><Textarea maxLength={500} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
                <div className="flex gap-2"><Button type="submit" variant="danger">{tx('إرسال طلب الحذف')}</Button><Button type="button" variant="secondary" onClick={() => setOpen(false)}>{tx('إلغاء')}</Button></div>
              </form>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
