'use client';
import { tr, tx } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CalendarClock, Mic, Pencil, Plus, Repeat, RotateCcw, Square, Trash2 } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtDate, isoDate } from '@/lib/format';
import { ContentStatus, MASTERY, masteryOptions, TajweedTier, TIERS } from '@/lib/learning';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Select, StatCard, Tabs, Textarea } from '../ui';
import { useAction } from './action';
import { AudioFile, RichText, StatusBadge } from './content';

export interface Narration { id: string; code: string; name: string; imam: string; narrator: string; path: string | null; mushafSource: string | null; scriptType: string | null; notes: string | null; isActive: boolean; isDefault: boolean; status: ContentStatus; reviewerName: string | null; _count: { verses: number; tajweedRules: number; audio: number; tracks: number } }
export interface Surah { number: number; surah: string; ayahCount: number | null; verses: number; audio: number }
export interface Rule { id: string; narrationId: string; tier: TajweedTier; title: string; explanation: string | null; examples: string | null; source: string | null; status: ContentStatus; reviewerName: string | null }
interface Mem { id: string; surahNumber: number; surah: string; narration: string; fromAyah: number; toAyah: number; startedOn: string; completedOn: string | null; mastery: number | null; teacherNote: string | null; nextReviewOn: string | null; due: boolean; reviews: { id: string; reviewedOn: string; mastery: number; note: string | null }[] }
interface Recitation { id: string; surah: string; narration: string; fromAyah: number; toAyah: number; attachmentId: string; pronunciation: number | null; makharij: number | null; tajweed: number | null; feedback: string | null; reviewedAt: string | null; createdAt: string }
interface StudentQ { track: { narrationId: string; narration: string; narrationStatus: ContentStatus; tajweedTier: TajweedTier; plan: string | null }; canAssess: boolean; consent: { grantedAt: string } | null; memorization: Mem[]; recitations: Recitation[] }

export const useSurahs = (narrationId: string) => useApi<Surah[]>(narrationId ? `/quran/narrations/${narrationId}/surahs` : null);
export const surahOptions = (list: Surah[] | null) => (list ?? []).map((s) => ({ value: String(s.number), label: `${s.number}. ${s.surah}${s.ayahCount ? ` (${s.ayahCount})` : ''}` }));
const range = (m: { surah: string; fromAyah: number; toAyah: number }) => `${m.surah} ${m.fromAyah}–${m.toAyah}`;
const mColor = (m: number) => (m >= 4 ? 'green' : m >= 3 ? 'brand' : 'amber');

/** متابعة القرآن لطفل: ولي الأمر يستمع ويسجّل، ومعلم القرآن يتابع الحفظ ويقيّم */
export function StudentQuran({ studentId }: { studentId: string }) {
  const { me } = useSession();
  const parent = me.role === 'PARENT';
  const q = useApi<StudentQ>(`/quran/students/${studentId}`);
  const [tab, setTab] = useState('memorization');
  const [edit, setEdit] = useState(false);
  return (
    <DataState {...q}>
      {(d) => {
        const done = d.memorization.filter((m) => m.completedOn);
        const upcoming = d.memorization.filter((m) => m.nextReviewOn).sort((a, b) => a.nextReviewOn!.localeCompare(b.nextReviewOn!));
        return (
          <div className="space-y-4">
            <Card title={tx('خطة القرآن')} actions={d.canAssess ? <Button size="sm" variant="secondary" onClick={() => setEdit(true)}><Pencil className="h-3.5 w-3.5" /> {tx('تعديل الخطة')}</Button> : undefined}>
              <p className="flex flex-wrap items-center gap-2 font-semibold">{tr(d.track.narration)} <Badge color="brand">{tx('التجويد: {0}', TIERS[d.track.tajweedTier])}</Badge></p>
              <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{d.track.plan ?? tx('لم يكتب المعلم خطة بعد.')}</p>
            </Card>
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <StatCard label={tx('مقاطع محفوظة')} value={done.length} hint={tx('من {0} سورة', new Set(done.map((m) => m.surahNumber)).size)} color="green" />
              <StatCard label={tx('قيد الحفظ')} value={d.memorization.length - done.length} />
              <StatCard label={tx('مراجعات مستحقة')} value={upcoming.filter((m) => m.due).length} color="amber" hint={upcoming[0] ? tx('أقربها {0}', fmtDate(upcoming[0].nextReviewOn!)) : undefined} />
            </div>
            <Tabs value={tab} onChange={setTab} tabs={[{ value: 'memorization', label: tx('الحفظ والمراجعة') }, { value: 'recitation', label: tx('التلاوة') }, { value: 'read', label: tx('القراءة والاستماع') }, { value: 'tajweed', label: tx('التجويد') }]} />
            {tab === 'memorization' && <Memorization d={d} studentId={studentId} upcoming={upcoming} reload={q.reload} />}
            {tab === 'recitation' && (
              <div className="space-y-4">
                {parent && <Recorder key={studentId} studentId={studentId} narrationId={d.track.narrationId} consent={d.consent} reload={q.reload} />}
                {!parent && !d.consent && <p className="rounded-lg bg-slate-100 p-3 text-sm text-slate-700">{tx('لم يوافق ولي الأمر على تسجيل صوت الطفل، فلا تسجيلات.')}</p>}
                <Recitations list={d.recitations} parent={parent} canGrade={d.canAssess} reload={q.reload} />
              </div>
            )}
            {tab === 'read' && <Reader narrationId={d.track.narrationId} />}
            {tab === 'tajweed' && <Rules narrationId={d.track.narrationId} tier={d.track.tajweedTier} />}
            {edit && <TrackModal d={d} studentId={studentId} onClose={() => setEdit(false)} onSaved={q.reload} />}
          </div>
        );
      }}
    </DataState>
  );
}

function TrackModal({ d, studentId, onClose, onSaved }: { d: StudentQ; studentId: string; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const n = useApi<Narration[]>('/quran/narrations');
  const [f, setF] = useState({ narrationId: d.track.narrationId, tajweedTier: d.track.tajweedTier, plan: d.track.plan ?? '' });
  return (
    <Modal open onClose={onClose} title={tx('خطة القرآن')} footer={<Button onClick={() => fb.run(() => api.put(`/quran/students/${studentId}/track`, f), tx('تم حفظ الخطة وإبلاغ ولي الأمر'), () => { onSaved(); onClose(); })}>{tx('حفظ')}</Button>}>
      <div className="space-y-4">
        <Field label={tx('الرواية')} required hint={tx('ما حفظه الطفل سابقاً يبقى مسجلاً على روايته.')}><Select value={f.narrationId} onChange={(e) => setF({ ...f, narrationId: e.target.value })} options={(n.data ?? []).filter((x) => x.isActive).map((x) => ({ value: x.id, label: x.name }))} /></Field>
        <Field label={tx('مستوى التجويد')} required><Select value={f.tajweedTier} onChange={(e) => setF({ ...f, tajweedTier: e.target.value as TajweedTier })} options={Object.entries(TIERS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('خطة الحفظ والمراجعة')}><Textarea rows={5} maxLength={2000} value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function Memorization({ d, studentId, upcoming, reload }: { d: StudentQ; studentId: string; upcoming: Mem[]; reload: () => void }) {
  const fb = useAction();
  const [edit, setEdit] = useState<Mem | 'new' | null>(null);
  const [review, setReview] = useState<Mem | null>(null);
  return (
    <div className="space-y-4">
      {!!upcoming.length && (
        <Card title={<span className="flex items-center gap-2"><CalendarClock className="h-5 w-5 text-brand-600" /> {tx('المراجعات القادمة')}</span>}>
          <ul className="space-y-2 text-sm">{upcoming.slice(0, 8).map((m) => <li key={m.id} className="flex flex-wrap items-center gap-2"><b>{range(m)}</b> {fmtDate(m.nextReviewOn!)} {m.due && <Badge color="amber">{tx('حان وقتها')}</Badge>}</li>)}</ul>
        </Card>
      )}
      <Card title={tx('سجل الحفظ')} actions={d.canAssess ? <Button size="sm" onClick={() => setEdit('new')}><Plus className="h-3.5 w-3.5" /> {tx('حفظ جديد')}</Button> : undefined}>
        {!d.memorization.length ? <Empty text={tx('لا حفظ مسجلاً بعد')} /> : (
          <ul className="divide-y divide-slate-100">
            {d.memorization.map((m) => (
              <li key={m.id} className="py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{range(m)} {m.mastery != null && <Badge color={mColor(m.mastery)}>{MASTERY[m.mastery]}</Badge>} {!m.completedOn && <Badge>{tx('قيد الحفظ')}</Badge>}</p>
                  {d.canAssess && (
                    <span>
                      <Button size="sm" variant="secondary" onClick={() => setReview(m)}><Repeat className="h-3.5 w-3.5" /> {tx('سجّل مراجعة')}</Button>
                      <Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setEdit(m)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف')} onClick={async () => (await fb.confirm({ title: tx('حذف سجل الحفظ'), message: tx('يُحذف «{0}» ومراجعاته نهائياً.', range(m)), danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/quran/students/${studentId}/memorization/${m.id}`), tx('تم الحذف'), reload)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-600">{tr(m.narration)} · {tx('بدأ {0}', fmtDate(m.startedOn))}{m.completedOn && ` · ${tx('أتم {0}', fmtDate(m.completedOn))}`}</p>
                {m.teacherNote && <p className="mt-1 text-sm text-slate-700">{m.teacherNote}</p>}
                {!!m.reviews.length && <details className="mt-1 text-sm"><summary className="cursor-pointer text-brand-700">{tx('المراجعات ({0})', m.reviews.length)}</summary><ul className="mt-1 space-y-1">{m.reviews.map((r) => <li key={r.id}>{fmtDate(r.reviewedOn)} — {MASTERY[r.mastery]}{r.note && ` · ${r.note}`}</li>)}</ul></details>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {edit && <MemModal m={edit === 'new' ? null : edit} studentId={studentId} narrationId={d.track.narrationId} onClose={() => setEdit(null)} onSaved={reload} />}
      {review && <ReviewModal m={review} studentId={studentId} onClose={() => setReview(null)} onSaved={reload} />}
    </div>
  );
}

function MemModal({ m, studentId, narrationId, onClose, onSaved }: { m: Mem | null; studentId: string; narrationId: string; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const surahs = useSurahs(narrationId);
  const [f, setF] = useState({ surahNumber: String(m?.surahNumber ?? ''), fromAyah: String(m?.fromAyah ?? 1), toAyah: String(m?.toAyah ?? ''), startedOn: m?.startedOn.slice(0, 10) ?? isoDate(), completedOn: m?.completedOn?.slice(0, 10) ?? '', mastery: String(m?.mastery ?? ''), teacherNote: m?.teacherNote ?? '', nextReviewOn: m?.nextReviewOn?.slice(0, 10) ?? '' });
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const save = () => {
    const body = { ...f, surahNumber: Number(f.surahNumber), fromAyah: Number(f.fromAyah), toAyah: Number(f.toAyah), completedOn: f.completedOn || null, mastery: f.mastery ? Number(f.mastery) : null, nextReviewOn: f.nextReviewOn || null };
    return fb.run(() => (m ? api.put(`/quran/students/${studentId}/memorization/${m.id}`, body) : api.post(`/quran/students/${studentId}/memorization`, body)), tx('تم الحفظ'), () => { onSaved(); onClose(); });
  };
  return (
    <Modal open onClose={onClose} title={m ? tx('تعديل سجل الحفظ') : tx('حفظ جديد')} footer={<Button disabled={!f.surahNumber || !f.toAyah} onClick={save}>{tx('حفظ')}</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field className="sm:col-span-2" label={tx('السورة')} required><Select value={f.surahNumber} placeholder={tx('اختر السورة')} onChange={(e) => { const s = surahs.data?.find((x) => String(x.number) === e.target.value); set({ surahNumber: e.target.value, fromAyah: '1', toAyah: s?.ayahCount ? String(s.ayahCount) : '' }); }} options={surahOptions(surahs.data)} /></Field>
        <Field label={tx('من الآية')} required><Input type="number" min={1} max={286} value={f.fromAyah} onChange={(e) => set({ fromAyah: e.target.value })} /></Field>
        <Field label={tx('إلى الآية')} required><Input type="number" min={1} max={286} value={f.toAyah} onChange={(e) => set({ toAyah: e.target.value })} /></Field>
        <Field label={tx('تاريخ البدء')} required><Input type="date" value={f.startedOn} onChange={(e) => set({ startedOn: e.target.value })} /></Field>
        <Field label={tx('تاريخ الإتمام')} hint={tx('اتركه فارغاً ما دام يحفظ')}><Input type="date" value={f.completedOn} onChange={(e) => set({ completedOn: e.target.value })} /></Field>
        <Field label={tx('درجة الإتقان')}><Select value={f.mastery} placeholder={tx('لم تُحدد')} onChange={(e) => set({ mastery: e.target.value })} options={masteryOptions} /></Field>
        <Field label={tx('موعد المراجعة القادمة')}><Input type="date" value={f.nextReviewOn} onChange={(e) => set({ nextReviewOn: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('ملاحظة المعلم')}><Textarea rows={2} maxLength={1000} value={f.teacherNote} onChange={(e) => set({ teacherNote: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function ReviewModal({ m, studentId, onClose, onSaved }: { m: Mem; studentId: string; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const next = new Date();
  next.setDate(next.getDate() + 7);
  const [f, setF] = useState({ reviewedOn: isoDate(), mastery: '', note: '', nextReviewOn: isoDate(next) });
  return (
    <Modal open onClose={onClose} title={tx('مراجعة {0}', range(m))} footer={<Button disabled={!f.mastery} onClick={() => fb.run(() => api.post(`/quran/students/${studentId}/memorization/${m.id}/reviews`, { ...f, mastery: Number(f.mastery), nextReviewOn: f.nextReviewOn || null }), tx('تم تسجيل المراجعة'), () => { onSaved(); onClose(); })}>{tx('حفظ')}</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('تاريخ المراجعة')} required><Input type="date" value={f.reviewedOn} onChange={(e) => setF({ ...f, reviewedOn: e.target.value })} /></Field>
        <Field label={tx('درجة الإتقان')} required><Select value={f.mastery} placeholder={tx('اختر الدرجة')} onChange={(e) => setF({ ...f, mastery: e.target.value })} options={masteryOptions} /></Field>
        <Field label={tx('موعد المراجعة القادمة')}><Input type="date" value={f.nextReviewOn} onChange={(e) => setF({ ...f, nextReviewOn: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('ملاحظة')}><Textarea rows={2} maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ التلاوة

const MAX_SECONDS = 300;

function Recorder({ studentId, narrationId, consent, reload }: { studentId: string; narrationId: string; consent: StudentQ['consent']; reload: () => void }) {
  const fb = useAction();
  const surahs = useSurahs(narrationId);
  const [agree, setAgree] = useState(false);
  const [f, setF] = useState({ surahNumber: '', fromAyah: '1', toAyah: '' });
  const [state, setState] = useState<'idle' | 'on' | 'sending'>('idle');
  const [sec, setSec] = useState(0);
  const [clip, setClip] = useState<{ blob: Blob; url: string } | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  useEffect(() => {
    if (state !== 'on') return;
    const t = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [state]);
  useEffect(() => { if (sec >= MAX_SECONDS && rec.current?.state === 'recording') rec.current.stop(); }, [sec]);
  // مغادرة الصفحة توقف الميكروفون فوراً
  useEffect(() => () => rec.current?.stream.getTracks().forEach((t) => t.stop()), []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  if (!consent)
    return (
      <Card title={tx('موافقتك قبل تسجيل صوت طفلك')}>
        <ul className="mb-4 list-disc space-y-1.5 ps-5 text-sm text-slate-700">
          <li>{tx('يسمع التسجيل معلم القرآن المسؤول عن طفلك والإدارة وأنت فقط.')}</li>
          <li>{tx('الغرض تقييم التلاوة فقط. لا يُنشر التسجيل ولا يُستخدم لتدريب الذكاء الاصطناعي.')}</li>
          <li>{tx('تستطيع سحب موافقتك متى شئت، وعندها تُحذف كل تسجيلات طفلك نهائياً.')}</li>
        </ul>
        <div className="space-y-4"><Checkbox label={tx('أنا ولي أمر الطفل، وأوافق على تسجيل صوته لهذا الغرض')} checked={agree} onChange={setAgree} /><div><Button disabled={!agree} onClick={() => fb.run(() => api.post(`/quran/students/${studentId}/consent`), tx('تم حفظ موافقتك'), reload)}>{tx('أوافق')}</Button></div></div>
      </Card>
    );

  const start = async () => {
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined') return fb.error(new Error(tx('المتصفح لا يدعم التسجيل. جرّب متصفحاً أحدث.')));
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 48_000 });
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: r.mimeType.split(';')[0] });
        setClip({ blob, url: URL.createObjectURL(blob) });
        setState('idle');
      };
      rec.current = r;
      setClip(null);
      setSec(0);
      r.start(1000);
      setState('on');
    } catch {
      fb.error(new Error(tx('لم نتمكن من استخدام الميكروفون. اسمح به من إعدادات المتصفح.')));
    }
  };
  const send = async () => {
    if (!clip) return;
    const fd = new FormData();
    Object.entries(f).forEach(([k, v]) => fd.append(k, v));
    fd.append('file', clip.blob, `recitation.${clip.blob.type.split('/')[1] ?? 'webm'}`);
    setState('sending');
    await fb.run(() => api.post(`/quran/students/${studentId}/recitations`, fd), tx('وصلت التلاوة إلى المعلم'), () => { setClip(null); reload(); });
    setState('idle');
  };
  const revoke = async () => {
    if (!(await fb.confirm({ title: tx('سحب الموافقة'), message: tx('تُحذف كل تسجيلات طفلك وتقييماتها نهائياً، ولا يمكن استعادتها.'), danger: true, confirmText: tx('اسحب واحذف') }))) return;
    await fb.run(() => api.del(`/quran/students/${studentId}/consent`), tx('سُحبت الموافقة وحُذفت التسجيلات'), reload);
  };
  const time = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  return (
    <Card title={tx('سجّل تلاوة')}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={tx('السورة')} required><Select value={f.surahNumber} placeholder={tx('اختر السورة')} onChange={(e) => setF({ surahNumber: e.target.value, fromAyah: '1', toAyah: String(surahs.data?.find((s) => String(s.number) === e.target.value)?.ayahCount ?? '') })} options={surahOptions(surahs.data)} /></Field>
        <Field label={tx('من الآية')} required><Input type="number" min={1} max={286} value={f.fromAyah} onChange={(e) => setF({ ...f, fromAyah: e.target.value })} /></Field>
        <Field label={tx('إلى الآية')} required><Input type="number" min={1} max={286} value={f.toAyah} onChange={(e) => setF({ ...f, toAyah: e.target.value })} /></Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {state === 'on' ? <Button variant="danger" onClick={() => rec.current?.stop()}><Square className="h-4 w-4" /> {tx('إنهاء التسجيل')} <span className="tabular">{time}</span></Button> : <Button variant={clip ? 'secondary' : 'primary'} disabled={!f.surahNumber || !f.toAyah || state === 'sending'} onClick={start}>{clip ? <RotateCcw className="h-4 w-4" /> : <Mic className="h-4 w-4" />} {clip ? tx('أعد التسجيل') : tx('ابدأ التسجيل')}</Button>}
        {clip && <><audio controls src={clip.url} className="h-10 max-w-full" /><Button loading={state === 'sending'} onClick={send}>{tx('أرسل إلى المعلم')}</Button></>}
      </div>
      <p className="mt-3 text-sm text-slate-600">{tx('حتى خمس دقائق. استمعا إلى التسجيل قبل إرساله.')} <button type="button" onClick={revoke} className="text-red-700 underline">{tx('سحب موافقتي وحذف التسجيلات')}</button></p>
    </Card>
  );
}

function Recitations({ list, parent, canGrade, reload }: { list: (Recitation & { student?: { id: string; fullName: string } })[]; parent?: boolean; canGrade: boolean; reload: () => void }) {
  const { base, me } = useSession();
  const fb = useAction();
  const [grade, setGrade] = useState<Recitation | null>(null);
  if (!list.length) return <Empty text={tx('لا تلاوات')} />;
  return (
    <div className="space-y-3">
      {list.map((r) => (
        <Card key={r.id}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              {r.student && <Link href={`${base}/students/${r.student.id}?tab=quran`} className="font-semibold text-brand-700 hover:underline">{r.student.fullName}</Link>}
              <p className="font-semibold">{range(r)}</p>
              <p className="text-xs text-slate-600">{tr(r.narration)} · {fmtDate(r.createdAt)}</p>
            </div>
            <span className="flex items-center gap-1">
              {!r.reviewedAt && <Badge color="amber">{tx('بانتظار التقييم')}</Badge>}
              {canGrade && <Button size="sm" variant={r.reviewedAt ? 'secondary' : 'primary'} onClick={() => setGrade(r)}>{r.reviewedAt ? tx('تعديل التقييم') : tx('قيّم')}</Button>}
              {(parent || me.role === 'ADMIN') && <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف التسجيل')} onClick={async () => (await fb.confirm({ title: tx('حذف التسجيل'), message: tx('يُحذف التسجيل وتقييمه نهائياً.'), danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/quran/recitations/${r.id}`), tx('تم الحذف'), reload)}><Trash2 className="h-3.5 w-3.5" /></Button>}
            </span>
          </div>
          <div className="mt-3"><AudioFile id={r.attachmentId} /></div>
          {r.reviewedAt && <p className="mt-3 flex flex-wrap gap-2">{([[tx('النطق'), r.pronunciation], [tx('المخارج'), r.makharij], [tx('التجويد'), r.tajweed]] as const).map(([k, v]) => <Badge key={k} color={mColor(v ?? 0)}>{k}: {v}/5</Badge>)}</p>}
          {r.feedback && <p className="mt-2 whitespace-pre-line text-sm text-slate-700">{r.feedback}</p>}
        </Card>
      ))}
      {grade && <GradeModal r={grade} onClose={() => setGrade(null)} onSaved={reload} />}
    </div>
  );
}

function GradeModal({ r, onClose, onSaved }: { r: Recitation; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const [f, setF] = useState({ pronunciation: String(r.pronunciation ?? ''), makharij: String(r.makharij ?? ''), tajweed: String(r.tajweed ?? ''), feedback: r.feedback ?? '' });
  const sel = (k: 'pronunciation' | 'makharij' | 'tajweed', label: string) => <Field label={label} required><Select value={f[k]} placeholder={tx('اختر الدرجة')} onChange={(e) => setF({ ...f, [k]: e.target.value })} options={masteryOptions} /></Field>;
  return (
    <Modal open onClose={onClose} title={tx('تقييم {0}', range(r))} footer={<Button disabled={!f.pronunciation || !f.makharij || !f.tajweed} onClick={() => fb.run(() => api.patch(`/quran/recitations/${r.id}`, { pronunciation: Number(f.pronunciation), makharij: Number(f.makharij), tajweed: Number(f.tajweed), feedback: f.feedback }), tx('تم حفظ التقييم وإبلاغ ولي الأمر'), () => { onSaved(); onClose(); })}>{tx('حفظ التقييم')}</Button>}>
      <div className="space-y-4">
        <AudioFile id={r.attachmentId} />
        <div className="grid gap-4 sm:grid-cols-3">{sel('pronunciation', tx('النطق'))}{sel('makharij', tx('المخارج'))}{sel('tajweed', tx('التجويد'))}</div>
        <Field label={tx('ملاحظات للطفل وولي أمره')}><Textarea maxLength={2000} value={f.feedback} onChange={(e) => setF({ ...f, feedback: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/** التلاوات الواردة لمعلم القرآن والإدارة */
export function RecitationQueue() {
  const [tab, setTab] = useState('new');
  const q = useApi<(Recitation & { student: { id: string; fullName: string } })[]>(`/quran/recitations${qs({ reviewed: tab === 'done' })}`);
  return (
    <div>
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'new', label: tx('بانتظار التقييم') }, { value: 'done', label: tx('قُيّمت') }]} />
      <DataState {...q}>{(l) => <Recitations list={l} canGrade reload={q.reload} />}</DataState>
    </div>
  );
}

// ------------------------------------------------------------------ القراءة والاستماع والتجويد

interface SurahData { number: number; surah: string; narration: string; mushafSource: string | null; textStatus: ContentStatus; ayahCount: number | null; verses: { ayah: number; text: string }[]; audio: { id: string; ayah: number | null; reciter: string; license: string; status: ContentStatus; reviewerName: string | null; attachmentId: string }[] }

export function Reader({ narrationId }: { narrationId: string }) {
  const surahs = useSurahs(narrationId);
  const [n, setN] = useState('1');
  const [times, setTimes] = useState('1');
  const q = useApi<SurahData>(`/quran/narrations/${narrationId}/surahs/${n}`);
  return (
    <Card>
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <Field label={tx('السورة')}><Select value={n} onChange={(e) => setN(e.target.value)} options={surahOptions(surahs.data)} /></Field>
        <Field label={tx('تكرار المقطع')} hint={tx('التكرار يعين على الحفظ')}><Select value={times} onChange={(e) => setTimes(e.target.value)} options={['1', '3', '5', '10'].map((v) => ({ value: v, label: v === '1' ? tx('مرة واحدة') : tx('{0} مرات', v) }))} /></Field>
      </div>
      <DataState {...q}>
        {(d) => (
          <div className="space-y-5">
            {d.audio.map((a) => <div key={a.id}><p className="mb-1 flex flex-wrap items-center gap-2 text-sm text-slate-700">{a.reciter}{a.ayah && ` · ${tx('الآية {0}', a.ayah)}`} {a.status !== 'APPROVED' && <StatusBadge status={a.status} />}</p><RepeatAudio id={a.attachmentId} times={Number(times)} /></div>)}
            {d.verses.length ? (
              <>
                <p dir="rtl" lang="ar" className="text-justify text-2xl leading-[2.6]">{d.verses.map((v) => <span key={v.ayah}>{v.text} <span className="text-lg text-brand-700">﴿{v.ayah.toLocaleString('ar-EG')}﴾</span> </span>)}</p>
                <p className="flex flex-wrap items-center gap-2 text-xs text-slate-600">{tr(d.narration)}{d.mushafSource && ` · ${tx('المصدر: {0}', d.mushafSource)}`} {d.textStatus !== 'APPROVED' && <StatusBadge status={d.textStatus} />}</p>
              </>
            ) : <Empty text={tx('نص هذه السورة برواية {0} ينتظر اعتماد مختص. اقرأ من المصحف المعتمد لديك.', tr(d.narration))} />}
            {!d.audio.length && <p className="text-sm text-slate-600">{tx('لا تسجيل معتمداً لهذه السورة بعد.')}</p>}
          </div>
        )}
      </DataState>
    </Card>
  );
}

function RepeatAudio({ id, times }: { id: string; times: number }) {
  const left = useRef(0);
  return (
    <audio
      controls
      preload="none"
      src={`/api/files/${id}`}
      className="h-10 w-full max-w-md"
      onPlay={(e) => { if (e.currentTarget.currentTime < 0.5 && left.current <= 0) left.current = times; }}
      onEnded={(e) => { left.current -= 1; if (left.current > 0) { e.currentTarget.currentTime = 0; e.currentTarget.play(); } }}
    />
  );
}

export function Rules({ narrationId, tier }: { narrationId: string; tier: TajweedTier }) {
  const q = useApi<Rule[]>(`/quran/rules${qs({ narrationId })}`);
  return (
    <DataState {...q}>
      {(all) => (
        <div className="space-y-4">
          {(Object.keys(TIERS) as TajweedTier[]).map((t) => {
            const list = all.filter((r) => r.tier === t);
            return !!list.length && (
              <Card key={t} title={<span className="flex items-center gap-2">{TIERS[t]} {t === tier && <Badge color="brand">{tx('مستوى الطفل')}</Badge>}</span>}>
                <ul className="divide-y divide-slate-100">
                  {list.map((r) => (
                    <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                      <p className="flex flex-wrap items-center justify-between gap-2 font-semibold">{tr(r.title)} {r.status !== 'APPROVED' && <StatusBadge status={r.status} />}</p>
                      {r.explanation && <RichText text={r.explanation} className="mt-2 text-slate-700" />}
                      {r.examples && <RichText text={r.examples} className="mt-2 rounded-lg bg-slate-50 p-3" />}
                      {r.source && <p className="mt-2 text-xs text-slate-600">{tx('المصدر: {0}', r.source)}{r.reviewerName && ` · ${tx('راجعه {0}', r.reviewerName)}`}</p>}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </DataState>
  );
}
