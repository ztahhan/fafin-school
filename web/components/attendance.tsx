'use client';
import { tx } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { CheckCheck, Save } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { ATTENDANCE_LABELS, fmtDate, fmtDateTime, isoDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { periodLabel, time } from './lessons';
import { sectionLabel, SectionSelect } from './pickers';
import { Badge, Button, Card, DataState, Empty, Field, Input, Select, Table, Td, Th, cn } from './ui';

interface Sheet {
  startsAt?: string | null;
  section: { id: string; name: string; gradeLevel: { name: string } };
  session: { id: string; updatedAt: string; takenBy: { fullName: string } | null } | null;
  timetableEntry: { sectionSubjectId: string; sectionSubject: { subject: { name: string } }; teacher: { user: { fullName: string } } } | null;
  students: { id: string; fullName: string; studentNumber: string; status: string; note: string | null; recorded: boolean }[];
}

const STATUS_STYLE: Record<string, string> = {
  PRESENT: 'bg-emerald-700 text-white border-emerald-600',
  ABSENT: 'bg-red-600 text-white border-red-600',
  LATE: 'bg-amber-700 text-white border-amber-500',
  EXCUSED: 'bg-sky-600 text-white border-sky-600',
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
  const [rows, setRows] = useState<Record<string, { status: string; note: string }>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    setRows(Object.fromEntries(q.data.students.map((s) => [s.id, { status: s.status, note: s.note ?? '' }])));
  }, [q.data]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    Object.values(rows).forEach((r) => c[r.status]++);
    return c;
  }, [rows]);

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/attendance/sheet', {
        sectionId,
        date,
        periodNo: Number(periodNo),
        sectionSubjectId: q.data?.timetableEntry?.sectionSubjectId,
        records: Object.entries(rows).map(([studentId, r]) => ({ studentId, status: r.status, note: r.note || undefined })),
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
              {d.students.length === 0 ? (
                <Empty text={tx('لا يوجد طلاب في هذا المستوى')} />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th className="w-10">#</Th>
                      <Th>{tx('الطالب')}</Th>
                      <Th>{tx('الحالة')}</Th>
                      <Th>{tx('ملاحظة')}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.students.map((s, i) => {
                      const r = rows[s.id] ?? { status: 'PRESENT', note: '' };
                      return (
                        <tr key={s.id} className={cn(r.status === 'ABSENT' && 'bg-red-50/50')}>
                          <Td className="text-slate-400 tabular">{i + 1}</Td>
                          <Td className="font-medium">{s.fullName}</Td>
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
