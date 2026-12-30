'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Link2, RefreshCw, Unplug } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from './learning/action';
import { Badge, Button, Card, DataState, Field, Input, Select, Table, Td, Th } from './ui';

interface Provider { id: string; name: string; ready: boolean }
export interface MeetingAccount { id: string; provider: string; email: string | null; name: string | null; status: string; lastError: string | null; planType: number | null; maxMinutes: number | null; breakMinutes: number; isActive: boolean; checkedAt: string | null }
interface Overview { providers: Provider[]; redirectUri: string; accounts: (MeetingAccount & { upcoming: number; teachers: { id: string; name: string }[] })[]; teachers: { id: string; name: string; meetingProvider: string | null; meetingAccountId: string | null; meetingLink: string | null }[] }
export const MEETING_NAMES: Record<string, string> = { CENTRAL: 'Zoom', GOOGLE: 'Google Meet', ZOOM: 'Zoom', LINK: tx('رابط ثابت') };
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
export function MeetingAccounts() {
  const q = useApi<Overview>('/meetings/accounts'), a = useAction();
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-5">
          <Card title={tx('حسابات الاجتماعات المرتبطة')} actions={<ConnectButtons providers={d.providers} />}>
            {d.providers.some((p) => !p.ready) && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{tx('لم تُضف مفاتيح {0} إلى الخادم بعد، فلا يمكن ربط حساباته. عنوان الرجوع المطلوب عند إنشاء المفاتيح:', d.providers.filter((p) => !p.ready).map((p) => p.name).join(tx('، ')))} <bdi className="break-all font-mono text-xs">{d.redirectUri}</bdi></p>}
            {!d.accounts.length && <p className="text-sm text-slate-600">{tx('لا حسابات مرتبطة. يربط المعلم حسابه من صفحة «حسابي»، أو تربط الإدارة حساباً يستعمله أكثر من معلم.')}</p>}
            <ul className="divide-y divide-slate-100">{d.accounts.map((x) => <AccountRow key={`${x.id}${x.maxMinutes}${x.breakMinutes}`} x={x} reload={q.reload} />)}</ul>
          </Card>
          <Card title={tx('مزوّد اجتماعات كل معلم')} padded={false}>
            <p className="border-b border-slate-100 p-4 text-sm text-slate-600">{tx('تغيير المزوّد ينقل حصص المعلم القادمة إليه تلقائياً.')}</p>
            <Table>
              <thead><tr><Th>{tx('المعلم')}</Th><Th>{tx('المزوّد')}</Th><Th>{tx('الحساب أو الرابط')}</Th><Th /></tr></thead>
              <tbody>{d.teachers.map((t) => <TeacherRow key={`${t.id}${t.meetingProvider}${t.meetingAccountId}${t.meetingLink}`} t={t} accounts={d.accounts} save={(b) => a.run(() => api.put(`/meetings/teachers/${t.id}`, b), tx('حُفظت طريقة الاجتماعات'), q.reload)} />)}</tbody>
            </Table>
          </Card>
        </div>
      )}
    </DataState>
  );
}
function AccountRow({ x, reload }: { x: Overview['accounts'][number]; reload: () => void }) {
  const a = useAction(), [label, color] = state(x), [f, setF] = useState({ max: x.maxMinutes ? String(x.maxMinutes) : '', gap: String(x.breakMinutes) });
  const save = (p: object, ok = tx('حُفظ الحساب')) => a.run(() => api.patch(`/meetings/accounts/${x.id}`, p), ok, reload);
  const changed = f.max !== (x.maxMinutes ? String(x.maxMinutes) : '') || f.gap !== String(x.breakMinutes);
  return (
    <li className="flex flex-wrap items-end gap-3 py-4 text-sm">
      <div className="min-w-56 flex-1">
        <div className="flex flex-wrap items-center gap-2 font-semibold"><bdi>{x.email ?? x.name ?? '—'}</bdi> <Badge>{MEETING_NAMES[x.provider]}</Badge> <Badge color={color}>{label}</Badge>{x.provider === 'ZOOM' && x.planType === 1 && <Badge color="amber">Basic</Badge>}</div>
        <div className="mt-1 text-xs text-slate-500">{[tx('اجتماعات قادمة: {0}', x.upcoming), x.teachers.length && x.teachers.map((t) => t.name).join('، '), x.checkedAt && tx('آخر فحص: {0}', fmtDateTime(x.checkedAt))].filter(Boolean).join(' · ')}</div>
        {x.lastError && <div className="mt-1 text-xs text-red-700">{tr(x.lastError)}</div>}
      </div>
      <Field label={tx('أقصى مدة بالدقائق')}><Input className="w-28" type="number" min={5} max={1800} placeholder={tx('بلا حد')} value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /></Field>
      <Field label={tx('فاصل بين اجتماعين')}><Input className="w-28" type="number" min={0} max={120} value={f.gap} onChange={(e) => setF({ ...f, gap: e.target.value })} /></Field>
      {changed && <Button size="sm" onClick={() => save({ maxMinutes: f.max ? Number(f.max) : null, breakMinutes: Number(f.gap) })}>{tx('حفظ')}</Button>}
      <Button size="sm" variant="secondary" onClick={() => a.run(() => api.post(`/meetings/accounts/${x.id}/check`, {}), tx('الحساب يعمل'), reload)}><RefreshCw className="h-4 w-4" /> {tx('فحص')}</Button>
      {x.status === 'CONNECTED' && <Button size="sm" variant="ghost" onClick={() => save({ isActive: !x.isActive })}>{x.isActive ? tx('إيقاف') : tx('تشغيل')}</Button>}
      <Disconnect id={x.id} reload={reload} />
    </li>
  );
}
function Disconnect({ id, reload }: { id: string; reload: () => void }) {
  const a = useAction();
  return <Button size="sm" variant="ghost" className="text-red-600" onClick={async () => { if (await a.confirm({ title: tx('فصل الحساب'), message: tx('تنتقل الحصص القادمة على هذا الحساب إلى Zoom المركزي. الحصص السابقة لا تتأثر.'), danger: true, confirmText: tx('فصل') })) a.run(() => api.del(`/meetings/accounts/${id}`), tx('فُصل الحساب'), reload); }}><Unplug className="h-4 w-4" /> {tx('فصل')}</Button>;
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
const CHOICES = [{ value: 'CENTRAL', label: tx('Zoom المركزي للمنصة') }, { value: 'GOOGLE', label: 'Google Meet' }, { value: 'ZOOM', label: tx('حساب Zoom خاص') }, { value: 'LINK', label: tx('رابط ثابت') }];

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
            <p className="text-slate-600">{tx('اربط حسابك لتُنشأ روابط حصصك فيه تلقائياً. لا تحفظ المنصة كلمة مرورك، ويمكنك فصل الحساب متى شئت.')}</p>
            <ConnectButtons providers={d.providers} />
            {d.providers.some((p) => !p.ready) && <p className="text-xs text-slate-500">{tx('الزر المعطّل يعني أن الإدارة لم تفعّل هذا المزوّد بعد.')}</p>}
            <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
              <Field label={tx('أو رابط اجتماع ثابت')} className="min-w-64 flex-1"><Input dir="ltr" placeholder="https://meet.google.com/abc-defg-hij" value={link ?? d.link ?? ''} onChange={(e) => setLink(e.target.value)} /></Field>
              <Button size="sm" disabled={!(link ?? d.link)?.trim() || (link === null && d.provider === 'LINK')} onClick={() => save({ provider: 'LINK', link: link ?? d.link })}>{tx('استعمال هذا الرابط')}</Button>
              {d.provider !== 'CENTRAL' && <Button size="sm" variant="secondary" onClick={() => save({ provider: 'CENTRAL' })}>{tx('الرجوع إلى Zoom المركزي')}</Button>}
              {d.account && <Disconnect id={d.account.id} reload={q.reload} />}
            </div>
          </div>
        )}
      </DataState>
    </Card>
  );
}
