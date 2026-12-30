'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Link2, RefreshCw, Unplug } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from './learning/action';
import { PLATFORM_NAMES, PlatformIcon } from './meeting-platform';
import { Badge, Button, Card, DataState, Field, Input, Select, Table, Td, Th } from './ui';

interface Provider { id: string; name: string; ready: boolean; enabled?: boolean }
export interface MeetingAccount { id: string; provider: string; email: string | null; name: string | null; status: string; lastError: string | null; planType: string | null; maxMinutes: number | null; breakMinutes: number; isActive: boolean; checkedAt: string | null; lastSyncAt: string | null; token: 'VALID' | 'AUTO' | 'RECONNECT' }
interface Overview { providers: Provider[]; redirectUri: string; accounts: (MeetingAccount & { upcoming: number; teachers: { id: string; name: string }[] })[]; teachers: { id: string; name: string; meetingProvider: string | null; meetingAccountId: string | null; meetingLink: string | null }[] }
export const MEETING_NAMES = PLATFORM_NAMES;
const TOKEN: Record<MeetingAccount['token'], [string, string]> = { VALID: [tx('صالح'), 'text-emerald-700'], AUTO: [tx('يتجدد تلقائياً'), 'text-emerald-700'], RECONNECT: [tx('انتهى، أعد الربط'), 'text-red-700'] };
const KEYS: Record<string, string[]> = { GOOGLE: ['GOOGLE_OAUTH_CLIENT_ID', 'GOOGLE_OAUTH_CLIENT_SECRET'], ZOOM: ['ZOOM_OAUTH_CLIENT_ID', 'ZOOM_OAUTH_CLIENT_SECRET', 'ZOOM_OAUTH_WEBHOOK_SECRET'] };
const state = (a: MeetingAccount): [string, 'green' | 'red' | 'gray'] => (!a.isActive ? [tx('متوقف'), 'gray'] : a.status === 'CONNECTED' ? [tx('مرتبط'), 'green'] : [tx('يلزم إعادة ربطه'), 'red']);

function useConnect() {
  const a = useAction(), [busy, setBusy] = useState('');
  const connect = async (provider: string) => {
    setBusy(provider);
    try { window.location.href = (await api.post<{ url: string }>('/meetings/connect', { provider })).url; } catch (e) { a.error(e); setBusy(''); }
  };
  return { connect, busy };
}
function ConnectButtons({ providers }: { providers: Provider[] }) {
  const { connect, busy } = useConnect();
  return <div className="flex flex-wrap gap-2">{providers.map((p) => <Button key={p.id} variant="secondary" size="sm" loading={busy === p.id} disabled={!p.ready || !!busy} title={p.ready ? undefined : tx('غير مفعّل بعد')} onClick={() => connect(p.id)}><Link2 className="h-4 w-4" /> {tx('ربط حساب {0}', p.name)}</Button>)}</div>;
}

/** الإدارة: حسابات Google Meet وZoom المرتبطة، ومزوّد كل معلم */
export function MeetingAccounts({ part }: { part: 'accounts' | 'teachers' }) {
  const q = useApi<Overview>('/meetings/accounts'), a = useAction();
  return (
    <DataState {...q}>
      {(d) => (
        part === 'accounts' ? <div className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">{[...d.providers].reverse().map((p) => <ProviderCard key={p.id} p={p} d={d} />)}</div>
          <Card title={tx('حسابات الاجتماعات المرتبطة')}>
            {!d.accounts.length && <p className="text-sm text-slate-600">{tx('لا حسابات مرتبطة. يربط المعلم حسابه من صفحة «حسابي»، أو تربط الإدارة حساباً يستعمله أكثر من معلم.')}</p>}
            <ul className="divide-y divide-slate-100">{d.accounts.map((x) => <AccountRow key={`${x.id}${x.maxMinutes}${x.breakMinutes}`} x={x} reload={q.reload} />)}</ul>
          </Card>
        </div> : (
          <Card title={tx('منصة اجتماعات كل معلم')} padded={false}>
            <p className="border-b border-slate-100 p-4 text-sm text-slate-600">{tx('تُستعمل لحصصه ما لم تُختر منصة للحصة نفسها. التغيير ينقل حصصه القادمة تلقائياً.')}</p>
            <Table>
              <thead><tr><Th>{tx('المعلم')}</Th><Th>{tx('المنصة')}</Th><Th>{tx('الحساب أو الرابط')}</Th><Th /></tr></thead>
              <tbody>{d.teachers.map((t) => <TeacherRow key={`${t.id}${t.meetingProvider}${t.meetingAccountId}${t.meetingLink}`} t={t} accounts={d.accounts} save={(b) => a.run(() => api.put(`/meetings/teachers/${t.id}`, b), tx('حُفظت طريقة الاجتماعات'), q.reload)} />)}</tbody>
            </Table>
          </Card>
        )
      )}
    </DataState>
  );
}
/** حال كل منصة وخطوة ربطها */
function ProviderCard({ p, d }: { p: Provider; d: Overview }) {
  const { connect, busy } = useConnect(), own = d.accounts.filter((x) => x.provider === p.id && x.isActive), ok = own.filter((x) => x.status === 'CONNECTED'), last = own.flatMap((x) => x.lastSyncAt ?? []).sort().at(-1);
  const [label, color]: [string, 'green' | 'red' | 'amber' | 'gray'] = p.enabled === false ? [tx('متوقفة من الإعدادات'), 'gray'] : ok.length ? [tx('مربوطة'), 'green'] : own.length ? [tx('يلزم إعادة ربطه'), 'red'] : [tx('غير مربوطة بعد'), 'amber'];
  return (
    <Card>
      <div className="flex items-center gap-3"><PlatformIcon id={p.id} className="h-12 w-12" /><div className="min-w-0 flex-1"><h3 className="font-display text-lg font-bold"><bdi>{p.name}</bdi></h3><Badge color={color}>{label}</Badge></div></div>
      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"><dt className="text-slate-500">{tx('الحسابات العاملة')}</dt><dd className="tabular font-medium">{ok.length}</dd><dt className="text-slate-500">{tx('اجتماعات قادمة')}</dt><dd className="tabular font-medium">{own.reduce((n, x) => n + x.upcoming, 0)}</dd><dt className="text-slate-500">{tx('آخر مزامنة')}</dt><dd className="font-medium">{last ? fmtDateTime(last) : '—'}</dd></dl>
      {p.ready ? <Button className="mt-4" loading={busy === p.id} disabled={!!busy} onClick={() => connect(p.id)}><Link2 className="h-4 w-4" /> {tx('ربط حساب {0}', p.name)}</Button> : (
        <div className="mt-4 rounded-lg bg-[#fff6da] p-3 text-xs text-ink">
          <p>{tx('الربط متوقف على خطوة واحدة خارج المنصة: أنشئ تطبيق OAuth لدى المزوّد، وأضف هذه المتغيرات إلى إعدادات الخادم.')}</p>
          <ul dir="ltr" className="mt-2 font-mono leading-5">{KEYS[p.id]?.map((k) => <li key={k}>{k}</li>)}</ul>
          <p className="mt-2">{tx('عنوان الرجوع:')} <bdi className="break-all font-mono">{d.redirectUri}</bdi></p>
          {p.id === 'ZOOM' ? <p className="mt-2">{tx('عنوان إشعارات Zoom:')} <bdi className="break-all font-mono">{d.redirectUri.replace('/meetings/callback', '/api/public/zoom/webhook')}</bdi></p> : <p className="mt-2">{tx('فعّل Google Calendar API، واجعل حالة شاشة الموافقة Production، وإلا انتهى الربط كل سبعة أيام.')}</p>}
          <p className="mt-2">{tx('لا تكتب هذه القيم في المنصة ولا ترسلها إلى أحد.')}</p>
        </div>
      )}
    </Card>
  );
}
function AccountRow({ x, reload }: { x: Overview['accounts'][number]; reload: () => void }) {
  const a = useAction(), [label, color] = state(x), [f, setF] = useState({ max: x.maxMinutes ? String(x.maxMinutes) : '', gap: String(x.breakMinutes) });
  const save = (p: object, ok = tx('حُفظ الحساب')) => a.run(() => api.patch(`/meetings/accounts/${x.id}`, p), ok, reload);
  const changed = f.max !== (x.maxMinutes ? String(x.maxMinutes) : '') || f.gap !== String(x.breakMinutes);
  // فُصل عمداً: يبقى اسمه لسجل الاجتماعات السابقة، ولا يُدار حتى يُربط من جديد
  if (!x.isActive && x.status === 'EXPIRED') return <li className="flex flex-wrap items-center gap-2 py-4 text-sm text-slate-600"><bdi className="font-semibold">{x.email ?? x.name ?? '—'}</bdi> <Badge>{MEETING_NAMES[x.provider]}</Badge> <Badge>{tx('مفصول')}</Badge><span className="text-xs">{tx('لإعادته اضغط «ربط حساب {0}» وادخل بالحساب نفسه.', MEETING_NAMES[x.provider])}</span></li>;
  return (
    <li className="flex flex-wrap items-end gap-3 py-4 text-sm">
      <div className="min-w-56 flex-1">
        <div className="flex flex-wrap items-center gap-2 font-semibold"><bdi>{x.email ?? x.name ?? '—'}</bdi> <Badge>{MEETING_NAMES[x.provider]}</Badge> <Badge color={color}>{label}</Badge>{x.provider === 'ZOOM' && x.planType === 'BASIC' && <Badge color="amber">Basic</Badge>}</div>
        <div className="mt-1 text-xs text-slate-500">{[tx('اجتماعات قادمة: {0}', x.upcoming), x.teachers.length && x.teachers.map((t) => t.name).join('، '), x.checkedAt && tx('آخر فحص: {0}', fmtDateTime(x.checkedAt)), x.lastSyncAt && tx('آخر مزامنة: {0}', fmtDateTime(x.lastSyncAt))].filter(Boolean).join(' · ')}</div>
        <div className="mt-1 text-xs text-slate-500">{tx('صلاحية الربط:')} <span className={`font-medium ${TOKEN[x.token][1]}`}>{TOKEN[x.token][0]}</span></div>
        {x.lastError && <div className="mt-1 text-xs text-red-700">{tr(x.lastError)}</div>}
      </div>
      <Field label={tx('أقصى مدة بالدقائق')}><Input className="w-28" type="number" min={5} max={1800} placeholder={tx('بلا حد')} value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /></Field>
      <Field label={tx('فاصل بين اجتماعين')}><Input className="w-28" type="number" min={0} max={120} value={f.gap} onChange={(e) => setF({ ...f, gap: e.target.value })} /></Field>
      {changed && <Button size="sm" onClick={() => save({ maxMinutes: f.max ? Number(f.max) : null, breakMinutes: Number(f.gap) })}>{tx('حفظ')}</Button>}
      <Button size="sm" variant="secondary" onClick={() => a.run(() => api.post(`/meetings/accounts/${x.id}/check`, {}), tx('الحساب يعمل'), reload)}><RefreshCw className="h-4 w-4" /> {tx('اختبار الاتصال')}</Button>
      {x.status === 'CONNECTED' && <Button size="sm" variant="ghost" onClick={() => save({ isActive: !x.isActive })}>{x.isActive ? tx('إيقاف') : tx('تشغيل')}</Button>}
      <Disconnect id={x.id} reload={reload} />
    </li>
  );
}
function Disconnect({ id, reload }: { id: string; reload: () => void }) {
  const a = useAction();
  return <Button size="sm" variant="ghost" className="text-red-600" onClick={async () => { if (await a.confirm({ title: tx('فصل الحساب'), message: tx('تُحذف اجتماعات الحصص القادمة من هذا الحساب، وتُنشأ في حساب آخر إن وُجد. الحصص السابقة لا تتأثر.'), danger: true, confirmText: tx('فصل') })) a.run(() => api.del(`/meetings/accounts/${id}`), tx('فُصل الحساب'), reload); }}><Unplug className="h-4 w-4" /> {tx('فصل')}</Button>;
}
function TeacherRow({ t, accounts, save }: { t: Overview['teachers'][number]; accounts: MeetingAccount[]; save: (b: object) => Promise<boolean> }) {
  const [f, setF] = useState({ provider: t.meetingProvider ?? 'CENTRAL', accountId: t.meetingAccountId ?? '', link: t.meetingLink ?? '' });
  const own = accounts.filter((x) => x.provider === f.provider && x.isActive && x.status === 'CONNECTED'), acc = f.provider === 'GOOGLE' || f.provider === 'ZOOM';
  const changed = f.provider !== (t.meetingProvider ?? 'CENTRAL') || (acc && f.accountId !== (t.meetingAccountId ?? '')) || (f.provider === 'LINK' && f.link !== (t.meetingLink ?? ''));
  return (
    <tr>
      <Td className="font-medium">{t.name}</Td>
      <Td><Select aria-label={tx('المزوّد')} value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value, accountId: '' })} options={CHOICES} /></Td>
      <Td>{acc ? <Select aria-label={tx('الحساب')} value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })} placeholder={own.length ? tx('أي حساب متاح') : tx('لا حساب مرتبط')} options={own.map((x) => ({ value: x.id, label: x.email ?? x.name ?? x.id }))} /> : f.provider === 'LINK' ? <Input dir="ltr" aria-label={tx('الرابط')} placeholder="https://meet.google.com/abc-defg-hij" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} /> : <span className="text-slate-400">—</span>}</Td>
      <Td>{changed && <Button size="sm" disabled={(acc && !own.length) || (f.provider === 'LINK' && !f.link.trim())} onClick={() => save({ provider: f.provider, accountId: f.accountId || null, ...(f.provider === 'LINK' ? { link: f.link } : {}) })}>{tx('حفظ')}</Button>}</Td>
    </tr>
  );
}
const CHOICES = [{ value: 'CENTRAL', label: tx('المعتاد في المنصة') }, { value: 'GOOGLE', label: 'Google Meet' }, { value: 'ZOOM', label: tx('حساب Zoom خاص') }, { value: 'LINK', label: tx('رابط ثابت') }];

/** المعلم: حساب اجتماعاته */
export function MyMeetings() {
  const q = useApi<{ provider: string; link: string | null; account: MeetingAccount | null; providers: Provider[] }>('/meetings/mine'), a = useAction();
  const [link, setLink] = useState<string | null>(null);
  const save = (b: object) => a.run(() => api.put('/meetings/mine', b), tx('حُفظت طريقة الاجتماعات'), () => { setLink(null); q.reload(); });
  return (
    <Card title={tx('اجتماعات حصصي')}>
      <DataState {...q}>
        {(d) => (
          <div className="space-y-4 text-sm">
            <p>{tx('الطريقة الحالية:')} <b>{CHOICES.find((c) => c.value === d.provider)?.label}</b> {d.account && <><bdi className="text-slate-600">{d.account.email}</bdi> <Badge color={state(d.account)[1]}>{state(d.account)[0]}</Badge></>}{d.provider === 'LINK' && <bdi className="break-all text-slate-600">{d.link}</bdi>}</p>
            {d.account?.lastError && <p className="rounded-lg bg-red-50 p-3 text-red-900">{tr(d.account.lastError)}</p>}
            <p className="text-slate-600">{tx('اربط حسابك لتُنشأ روابط حصصك فيه تلقائياً. لا تحفظ المنصة كلمة مرورك، ويمكنك فصل الحساب متى شئت.')} {tx('في Google Meet يلزم أن يكون الحساب لك، لأن صاحبه هو من يقبل دخول الطلاب.')}</p>
            <ConnectButtons providers={d.providers} />
            {d.providers.some((p) => !p.ready) && <p className="text-xs text-slate-500">{tx('الزر المعطّل يعني أن الإدارة لم تفعّل هذا المزوّد بعد.')}</p>}
            <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
              <Field label={tx('أو رابط اجتماع ثابت')} className="min-w-64 flex-1"><Input dir="ltr" placeholder="https://meet.google.com/abc-defg-hij" value={link ?? d.link ?? ''} onChange={(e) => setLink(e.target.value)} /></Field>
              <Button size="sm" disabled={!(link ?? d.link)?.trim() || (link === null && d.provider === 'LINK')} onClick={() => save({ provider: 'LINK', link: link ?? d.link })}>{tx('استعمال هذا الرابط')}</Button>
              {d.provider !== 'CENTRAL' && <Button size="sm" variant="secondary" onClick={() => save({ provider: 'CENTRAL' })}>{tx('الرجوع إلى المعتاد في المنصة')}</Button>}
              {d.account && <Disconnect id={d.account.id} reload={q.reload} />}
            </div>
          </div>
        )}
      </DataState>
    </Card>
  );
}
