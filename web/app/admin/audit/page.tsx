'use client';
import { useState } from 'react';
import { qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { AUDIT_ACTIONS, fmtDateTime, ROLE_LABELS } from '@/lib/format';
import { Badge, Card, DataState, Field, Input, Modal, PageHeader, Pagination, Select, Table, Td, Th } from '@/components/ui';

interface Log {
  id: string;
  action: string;
  entity: string | null;
  entityId: string | null;
  details: unknown;
  ip: string | null;
  createdAt: string;
  user: { fullName: string; role: string; username: string } | null;
}

const ENTITIES = ['User', 'Student', 'Teacher', 'Guardian', 'Section', 'Subject', 'Assessment', 'Homework', 'AttendanceSession', 'StudentNote', 'Announcement', 'TimetableEntry', 'TeachingAssignment', 'AcademicYear', 'Term', 'Role', 'SchoolSettings'];

const reasonOf = (l: Log) => (l.details && typeof l.details === 'object' && 'reason' in l.details ? String((l.details as { reason: unknown }).reason) : null);

const isSensitive = (a: string) => /GRADES|SCORES|ASSESSMENT_APPROVED|PERMISSIONS|PASSWORD|DELETED|ARCHIVED/.test(a);

export default function AuditPage() {
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const q = useApi<{ items: Log[]; total: number; page: number; pageSize: number }>(`/audit${qs({ entity, action, from, to, page })}`);
  const [detail, setDetail] = useState<Log | null>(null);
  return (
    <div>
      <PageHeader title="سجل العمليات" subtitle="سجل غير قابل للتعديل لجميع العمليات الحساسة: تعديل العلامات واعتمادها، الصلاحيات، الحسابات، الحذف والأرشفة" />
      <Card padded={false}>
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
          <Field label="النوع">
            <Select className="w-44" value={entity} onChange={(e) => { setEntity(e.target.value); setPage(1); }} placeholder="الكل" options={ENTITIES.map((e) => ({ value: e, label: e }))} />
          </Field>
          <Field label="العملية">
            <Select className="w-56" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} placeholder="الكل" options={Object.entries(AUDIT_ACTIONS).map(([value, label]) => ({ value, label }))} />
          </Field>
          <Field label="من">
            <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
          </Field>
          <Field label="إلى">
            <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
          </Field>
        </div>
        <DataState {...q} empty={(d) => d.items.length === 0}>
          {(d) => (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>الوقت</Th>
                    <Th>المستخدم</Th>
                    <Th>العملية</Th>
                    <Th>العنصر</Th>
                    <Th>السبب</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50">
                      <Td className="whitespace-nowrap text-xs text-slate-500">{fmtDateTime(l.createdAt)}</Td>
                      <Td>
                        {l.user ? (
                          <>
                            {l.user.fullName} <span className="text-xs text-slate-400">({ROLE_LABELS[l.user.role]})</span>
                          </>
                        ) : (
                          <span className="text-slate-400">النظام</span>
                        )}
                      </Td>
                      <Td>
                        <Badge color={isSensitive(l.action) ? 'amber' : 'gray'}>{AUDIT_ACTIONS[l.action] ?? l.action}</Badge>
                      </Td>
                      <Td className="text-xs text-slate-500">{l.entity}</Td>
                      <Td className="max-w-xs truncate text-xs">{reasonOf(l) ?? '—'}</Td>
                      <Td>
                        {l.details != null && (
                          <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setDetail(l)}>
                            التفاصيل
                          </button>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={setPage} />
            </>
          )}
        </DataState>
      </Card>
      {detail && (
        <Modal open onClose={() => setDetail(null)} title={AUDIT_ACTIONS[detail.action] ?? detail.action} size="lg">
          <div className="space-y-2 text-sm">
            <div>المستخدم: {detail.user?.fullName ?? 'النظام'} · {fmtDateTime(detail.createdAt)} {detail.ip && <span dir="ltr">· {detail.ip}</span>}</div>
            {reasonOf(detail) && <div className="rounded bg-amber-50 p-2">السبب: {reasonOf(detail)}</div>}
            <div className="text-xs text-slate-500" dir="ltr">{detail.entity} {detail.entityId}</div>
            <pre className="max-h-[50vh] overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100" dir="ltr">{JSON.stringify(detail.details, null, 2)}</pre>
          </div>
        </Modal>
      )}
    </div>
  );
}
