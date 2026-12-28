'use client';
import { tx } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { CheckCheck, Save } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { ATTENDANCE_COLORS, ATTENDANCE_LABELS, fmtDate, fmtDateTime, isoDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { periodLabel, time } from './lessons';
import { sectionLabel, SectionSelect } from './pickers';
import { Badge, Button, Card, DataState, Empty, Field, Input, Pagination, Select, Table, Td, Th, cn } from './ui';

interface Sheet {
  startsAt?: string | null;
  section: { id: string; name: string; gradeLevel: { name: string } };
  session: { id: string; updatedAt: string; takenBy: { fullName: string } | null } | null;
  timetableEntry: { sectionSubjectId: string; sectionSubject: { subject: { name: string } }; teacher: { user: { fullName: string } } } | null;
  students: { id: string; fullName: string; studentNumber: string; status: string; note: string | null; recorded: boolean; corrected: number; zoomKey: string | null; joined: { firstJoinAt: string; lastLeaveAt: string | null; minutes: number | null; sessions: number } | null }[];
  zoom: { key: string; name: string; minutes: number; sessions: number }[];
}

const STATUS_STYLE: Record<string, string> = {
  PRESENT: 'bg-emerald-700 text-white border-emerald-600',
  ABSENT: 'bg-red-600 text-white border-red-600',
  LATE: 'bg-amber-700 text-white border-amber-500',
  LEFT_EARLY: 'bg-orange-700 text-white border-orange-600',
  EXCUSED: 'bg-sky-700 text-white border-sky-600',
  REVIEW: 'bg-violet-700 text-white border-violet-600',
};

/** ورقة الحضور: تحديد المستوى والتاريخ والحصة ثم تسجيل حالة كل طالب */
export function AttendanceSheet({ initial }: { initial?: { sectionId?: string; date?: string; periodNo?: number } }) {
  const fb = useFeedback();
  const periods = useApi<{ number: number; startTime: string; endTime: string }[]>('/periods');
  const [sectionId, setSectionId] = useState(initial?.sectionId ?? '');
  const [date, setDate] = useState(initial?.date ?? isoDate());
  const [periodNo, setPeriodNo] = useState(String(initial?.periodNo ?? 1));
  const path = sectionId && date && periodNo ? `/attendance/sheet${qs({ sectionId, date, periodNo })}` : null;
  const q = useApi<Sheet>(path);
  const [rows, setRows] = useState<Record<string, { status: string; note: string; zoomKey: string }>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    setRows(Object.fromEntries(q.data.students.map((s) => [s.id, { status: s.status, note: s.note ?? '', zoomKey: s.zoomKey ?? '' }])));
  }, [q.data]);

  const counts = useMemo(() => {
    const c: Record<string, number> = Object.fromEntries(Object.keys(ATTENDANCE_LABELS).map((k) => [k, 0]));
    Object.values(rows).forEach((r) => c[r.status]++);
    return c;
  }, [rows]);

  const save = async () => {
    // تصحيح ما سُجّل من قبل يحتاج إلى سبب يبقى في السجل
    const fixed = q.data?.students.some((s) => s.recorded && rows[s.id] && rows[s.id].status !== s.status);
    let reason: string | undefined;
    if (fixed) {
      const r = await fb.confirm({ title: tx('تصحيح الحضور'), message: tx('سُجّل الحضور من قبل. اكتب سبب التصحيح، وتبقى الحالة السابقة محفوظة في السجل.'), reason: { label: tx('السبب'), minLength: 3 } });
      if (!r) return;
      reason = r.reason;
    }
    setSaving(true);
    try {
      await api.put('/attendance/sheet', {
        sectionId,
        date,
        periodNo: Number(periodNo),
        sectionSubjectId: q.data?.timetableEntry?.sectionSubjectId,
        records: Object.entries(rows).map(([studentId, r]) => ({ studentId, status: r.status, note: r.note || undefined, zoomKey: r.zoomKey || undefined })),
        reason,
      });
      fb.success(tx('تم حفظ الحضور والغياب وإشعار أولياء أمور الغائبين'));
      q.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tx('المستوى')}>
            <SectionSelect value={sectionId} onChange={setSectionId} />
          </Field>
          <Field label={tx('التاريخ')}>
            <Input type="date" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label={tx('الحصة')}>
            <Select value={periodNo} onChange={(e) => setPeriodNo(e.target.value)} options={[...(periods.data ?? []).map((p) => ({ value: String(p.number), label: tx('الحصة {0} ({1} - {2})', p.number, p.startTime, p.endTime) })), ...(Number(periodNo) > 100 ? [{ value: periodNo, label: q.data?.startsAt ? tx('حصة الساعة {0}', time(q.data.startsAt)) : tx('حصة بوقت محدد') }] : [])]} />
          </Field>
        </div>
      </Card>
      {!path ? (
        <Card>
          <Empty text={tx('اختر المستوى والتاريخ والحصة لعرض قائمة الطلاب')} />
        </Card>
      ) : (
        <DataState {...q}>
          {(d) => (
            <Card
              padded={false}
              title={
                <span>
                  {d.startsAt ? `${sectionLabel(d.section)} — ${fmtDate(date)} — ${time(d.startsAt)}` : tx('{0} — {1} — الحصة {2}', sectionLabel(d.section), fmtDate(date), periodNo)}
                  {d.timetableEntry && <span className="ms-2 text-sm font-normal text-slate-500">({d.timetableEntry.sectionSubject.subject.name} · {d.timetableEntry.teacher.user.fullName})</span>}
                </span>
              }
              actions={
                <>
                  <Button variant="secondary" size="sm" onClick={() => setRows(Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, { ...v, status: 'PRESENT' }])))}>
                    <CheckCheck className="h-4 w-4" /> {tx('الكل حاضر')}
                  </Button>
                  <Button onClick={save} loading={saving} disabled={!d.students.length}>
                    <Save className="h-4 w-4" /> {tx('حفظ الحضور')}
                  </Button>
                </>
              }
            >
              <div className="flex flex-wrap gap-2 border-b border-slate-100 px-4 py-2 text-xs">
                {d.session ? (
                  <Badge color="green">
                    {tx('مسجل مسبقاً بواسطة {0} — {1} (الحفظ يحدّث السجل نفسه دون تكرار)', d.session.takenBy?.fullName, fmtDateTime(d.session.updatedAt))}
                  </Badge>
                ) : (
                  <Badge color="amber">{tx('لم يُسجل الحضور لهذه الحصة بعد')}</Badge>
                )}
                {Object.entries(counts).map(([k, v]) => (
                  <Badge key={k}>
                    {ATTENDANCE_LABELS[k]}: {v}
                  </Badge>
                ))}
              </div>
              {d.zoom.length > 0 && <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-600">{tx('دخول Zoom دليل مساعد فقط: الأسماء كما كتبها أصحابها، والقرار لك.')}</p>}
              {d.students.length === 0 ? (
                <Empty text={tx('لا يوجد طلاب في هذا المستوى')} />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th className="w-10">#</Th>
                      <Th>{tx('الطالب')}</Th>
                      <Th>{tx('الحالة')}</Th>
                      {d.zoom.length > 0 && <Th>{tx('دخوله إلى Zoom')}</Th>}
                      <Th>{tx('ملاحظة')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.students.map((s, i) => {
                      const r = rows[s.id] ?? { status: 'PRESENT', note: '', zoomKey: '' };
                      return (
                        <tr key={s.id} className={cn(r.status === 'ABSENT' && 'bg-red-50/50')}>
                          <Td className="text-slate-400 tabular">{i + 1}</Td>
                          <Td className="font-medium">{s.fullName}{s.corrected > 0 && <div className="text-xs font-normal text-slate-500">{tx('صُحّح {0} مرة', s.corrected)}</div>}</Td>
                          <Td>
                            <div className="flex flex-wrap gap-1">
                              {Object.keys(ATTENDANCE_LABELS).map((st) => (
                                <button
                                  key={st}
                                  type="button"
                                  onClick={() => setRows({ ...rows, [s.id]: { ...r, status: st } })}
                                  className={cn('rounded-md border px-2.5 py-1 text-xs font-medium transition', r.status === st ? STATUS_STYLE[st] : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50')}
                                >
                                  {ATTENDANCE_LABELS[st]}
                                </button>
                              ))}
                            </div>
                          </Td>
                          {d.zoom.length > 0 && (
                            <Td>
                              <Select aria-label={tx('اسمه في Zoom')} className="!w-52" value={r.zoomKey} onChange={(e) => setRows({ ...rows, [s.id]: { ...r, zoomKey: e.target.value } })} placeholder={s.joined ? tx('مسجل: {0} دقيقة', s.joined.minutes ?? 0) : tx('لم يُربط')} options={d.zoom.map((z) => ({ value: z.key, label: tx('{0} ({1} دقيقة)', z.name, z.minutes) }))} />
                            </Td>
                          )}
                          <Td>
                            <Input value={r.note} onChange={(e) => setRows({ ...rows, [s.id]: { ...r, note: e.target.value } })} placeholder={tx('اختياري')} className="min-w-[140px]" />
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              )}
            </Card>
          )}
        </DataState>
      )}
    </div>
  );
}

/** كل تصحيح للحضور: من غيّره ومتى ولماذا */
export function AttendanceChanges() {
  const [page, setPage] = useState(1);
  const q = useApi<{ page: number; pageSize: number; total: number; items: { id: string; from: string; to: string; reason: string | null; createdAt: string; by: string | null; date: string; subject: string | null; student: { id: string; fullName: string }; section: { name: string; gradeLevel: { name: string } } }[] }>(`/attendance/changes${qs({ page })}`);
  return (
    <Card padded={false} title={tx('تصحيحات الحضور')}>
      <DataState {...q} empty={(d) => !d.items.length}>
        {(d) => (
          <>
            <Table>
              <thead><tr><Th>{tx('الطالب')}</Th><Th>{tx('الحصة')}</Th><Th>{tx('التغيير')}</Th><Th>{tx('السبب')}</Th><Th>{tx('غيّره')}</Th></tr></thead>
              <tbody>{d.items.map((r) => (
                <tr key={r.id}>
                  <Td className="font-medium">{r.student.fullName}<div className="text-xs font-normal text-slate-500">{sectionLabel(r.section)}</div></Td>
                  <Td>{r.subject ?? '—'}<div className="text-xs text-slate-500">{fmtDate(r.date)}</div></Td>
                  <Td><Badge color={ATTENDANCE_COLORS[r.from]}>{ATTENDANCE_LABELS[r.from]}</Badge> {tx('ثم')} <Badge color={ATTENDANCE_COLORS[r.to]}>{ATTENDANCE_LABELS[r.to]}</Badge></Td>
                  <Td className="max-w-xs whitespace-normal">{r.reason ?? '—'}</Td>
                  <Td>{r.by ?? '—'}<div className="text-xs text-slate-500">{fmtDateTime(r.createdAt)}</div></Td>
                </tr>
              ))}</tbody>
            </Table>
            <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={setPage} />
          </>
        )}
      </DataState>
    </Card>
  );
}

interface SessionRow {
  startsAt?: string | null;
  id: string;
  date: string;
  periodNo: number;
  section: { id: string; name: string; gradeLevel: { name: string } };
  sectionSubject: { subject: { name: string } } | null;
  takenBy: { fullName: string } | null;
  counts: { total: number; absent: number; late: number; excused: number };
}
export function AttendanceSessions({ onOpen }: { onOpen: (s: SessionRow) => void }) {
  const [sectionId, setSectionId] = useState('');
  const q = useApi<SessionRow[]>(`/attendance/sessions${qs({ sectionId })}`);
  return (
    <Card padded={false} title={tx('جلسات الحضور المسجلة (آخر أسبوعين)')} actions={<SectionSelect value={sectionId} onChange={setSectionId} placeholder={tx('كل المستويات')} className="w-56" />}>
      <DataState {...q} empty={(d) => d.length === 0}>
        {(rows) => (
          <Table>
            <thead>
              <tr>
                <Th>{tx('التاريخ')}</Th>
                <Th>{tx('الحصة')}</Th>
                <Th>{tx('المستوى')}</Th>
                <Th>{tx('المادة')}</Th>
                <Th>{tx('سجّلها')}</Th>
                <Th>{tx('الطلاب')}</Th>
                <Th>{tx('غياب')}</Th>
                <Th>{tx('تأخر')}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td>{fmtDate(s.date)}</Td>
                  <Td className="tabular">{periodLabel(s.periodNo, s.startsAt)}</Td>
                  <Td>{sectionLabel(s.section)}</Td>
                  <Td>{s.sectionSubject?.subject.name ?? '—'}</Td>
                  <Td className="text-slate-500">{s.takenBy?.fullName ?? '—'}</Td>
                  <Td className="tabular">{s.counts.total}</Td>
                  <Td className="tabular text-red-600">{s.counts.absent}</Td>
                  <Td className="tabular text-amber-600">{s.counts.late}</Td>
                  <Td>
                    <Button size="sm" variant="secondary" onClick={() => onOpen(s)}>
                      {tx('فتح / تعديل')}
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </DataState>
    </Card>
  );
}
