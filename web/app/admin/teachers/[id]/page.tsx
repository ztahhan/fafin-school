'use client';
import { tx } from '@/lib/i18n';
import { use, useState } from 'react';
import { Archive, FileSignature, KeyRound, ListChecks, Pencil, RotateCcw } from 'lucide-react';
import { TeacherAssignModal, TeacherAssignments } from '@/components/teacher-assign';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { EMPLOYMENT_LABELS, fmtDate, STAGE_LABELS } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { CredentialsModal } from '@/components/credentials';
import { TimetableGrid, TTData } from '@/components/timetable';
import { TeacherForm, TeacherRow } from '@/components/teacher-form';
import { TeacherSubjectsModal } from '@/components/staffing';
import { PhoneText } from '@/components/phone';
import { TeacherAnalytics } from '@/components/analytics';
import { Badge, Button, Card, DataState, LinkButton, PageHeader, StatCard, Table, Td, Th } from '@/components/ui';
import { sectionLabel } from '@/components/pickers';

interface TeacherFull extends TeacherRow {
  homeroomSections: { id: string; name: string; gradeLevel: { name: string }; year: { name: string } }[];
  assignments: (TeacherRow['assignments'][number] & { sectionSubject: TeacherRow['assignments'][number]['sectionSubject'] & { section: { year: { name: string; isCurrent: boolean } } } })[];
  _count: { timetable: number; assessments: number; homework: number };
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => <div className="flex justify-between gap-3"><dt className="shrink-0 text-slate-500">{label}</dt><dd className="text-end">{children}</dd></div>;

export default function TeacherPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const fb = useFeedback();
  const q = useApi<TeacherFull>(`/teachers/${id}`);
  const tt = useApi<TTData>(can('timetable.manage') ? `/timetable/teacher/${id}` : null);
  const subjects = useApi<{ id: string; name: string }[]>(`/teachers/${id}/subjects`);
  const [editSubjects, setEditSubjects] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [assignVersion, setAssignVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);

  return (
    <DataState {...q}>
      {(t) => (
        <div className="space-y-4">
          <PageHeader
            back="/admin/teachers"
            title={t.user.fullName}
            subtitle={tx('{0} · اسم المستخدم: {1}', t.specialization ?? '', t.user.username)}
            actions={
              can('teachers.manage') && (
                <>
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    <Pencil className="h-4 w-4" /> {tx('تعديل')}
                  </Button>
                  {can('contracts.manage') && !t.archivedAt && <LinkButton href={`/admin/contracts?new=${id}`}><FileSignature className="h-4 w-4" /> {tx('إنشاء عقد')}</LinkButton>}
                  {can('users.view') && <LinkButton href={`/admin/users/${t.user.id}`}>{tx('الحساب والدعوة')}</LinkButton>}
                  {can('users.edit') && !t.user.pendingInvite && (
                    <Button
                      variant="secondary"
                      onClick={async () => {
                        if (!(await fb.confirm({ title: tx('إعادة تعيين كلمة المرور'), message: tx('ستُنشأ كلمة مرور مؤقتة وتُنهى جميع جلسات الأستاذ الحالية.') }))) return;
                        try {
                          setCreds(await api.post<{ username: string; tempPassword: string }>(`/users/${t.user.id}/reset-password`));
                        } catch (e) {
                          fb.error(e);
                        }
                      }}
                    >
                      <KeyRound className="h-4 w-4" /> {tx('إعادة تعيين كلمة المرور')}
                    </Button>
                  )}
                  <Button
                    variant={t.archivedAt ? 'success' : 'ghost'}
                    className={t.archivedAt ? '' : 'text-red-600'}
                    onClick={async () => {
                      const archive = !t.archivedAt;
                      if (!(await fb.confirm({ title: archive ? tx('أرشفة الأستاذ') : tx('استعادة الأستاذ'), message: archive ? tx('سيُوقف حساب الأستاذ مع الاحتفاظ بجميع بياناته وعلاماته.') : tx('سيُعاد تفعيل حساب الأستاذ.'), danger: archive }))) return;
                      try {
                        const r = await api.post<{ message: string }>(`/teachers/${id}/${archive ? 'archive' : 'restore'}`);
                        fb.success(r.message);
                        q.reload();
                      } catch (e) {
                        fb.error(e);
                      }
                    }}
                  >
                    {t.archivedAt ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />} {t.archivedAt ? tx('استعادة') : tx('أرشفة')}
                  </Button>
                </>
              )
            }
          />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label={tx('إسنادات')} value={t.assignments.length} />
            <StatCard label={tx('حصص أسبوعية')} value={t._count.timetable} color="blue" />
            <StatCard label={tx('تقييمات')} value={t._count.assessments} color="purple" />
            <StatCard label={tx('واجبات')} value={t._count.homework} color="amber" />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card title={tx('البيانات')}>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-slate-500">{tx('الرقم الوظيفي')}</dt><dd>{t.employeeNumber ?? '—'}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">{tx('المؤهل')}</dt><dd>{t.qualification ?? '—'}</dd></div>
                <Row label={tx('سنوات الخبرة')}>{t.experienceYears ?? '—'}</Row>
                <Row label={tx('اللغات')}>{t.languages?.join(tx('، ')) || '—'}</Row>
                <Row label={tx('الأعمار')}>{t.stages?.map((s) => STAGE_LABELS[s] ?? s).join(tx('، ')) || '—'}</Row>
                <Row label={tx('نوع العمل')}>{t.employmentStatus ? EMPLOYMENT_LABELS[t.employmentStatus] : '—'}</Row>
                <Row label={tx('مرجع اتفاق الأجر')}>{t.agreementRef ?? '—'}</Row>
                <div className="flex justify-between"><dt className="text-slate-500">{tx('تاريخ التعيين')}</dt><dd>{fmtDate(t.hireDate)}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">{tx('الهاتف')}</dt><dd><PhoneText value={t.user.phone} /></dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">{tx('البريد')}</dt><dd dir="ltr">{t.user.email ?? '—'}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">{tx('الحساب')}</dt><dd>{t.archivedAt ? <Badge>{tx('مؤرشف')}</Badge> : t.user.isActive ? <Badge color="green">{tx('فعّال')}</Badge> : <Badge color="red">{tx('موقوف')}</Badge>}</dd></div>
                <div className="flex justify-between"><dt className="text-slate-500">{tx('مشرف صف')}</dt><dd>{t.homeroomSections.map((s) => `${sectionLabel(s)} (${s.year.name})`).join(tx('، ')) || '—'}</dd></div>
              </dl>
              <div className="mt-4 border-t border-slate-100 pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-700">{tx('المواد المعتمدة')}</span>
                  {can('assignments.manage') && !t.archivedAt && (
                    <Button size="sm" variant="ghost" onClick={() => setEditSubjects(true)}>
                      <Pencil className="h-3.5 w-3.5" /> {tx('تعديل')}
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(subjects.data ?? []).map((s) => (
                    <Badge key={s.id} color="green">{s.name}</Badge>
                  ))}
                  {subjects.data && !subjects.data.length && <span className="text-xs text-amber-700">{tx('لا مواد مرتبطة — لا يمكن إسناده لأي صف')}</span>}
                </div>
              </div>
            </Card>
            {editSubjects && <TeacherSubjectsModal teacherId={id} teacherName={t.user.fullName} onClose={() => setEditSubjects(false)} onSaved={subjects.reload} />}
            <Card
              title={tx('المهام المسندة — السنة الحالية')}
              padded={false}
              className="lg:col-span-2"
              actions={
                can('assignments.manage') &&
                !t.archivedAt && (
                  <Button size="sm" onClick={() => setAssigning(true)}>
                    <ListChecks className="h-3.5 w-3.5" /> {tx('توزيع المهام')}
                  </Button>
                )
              }
            >
              <TeacherAssignments key={assignVersion} teacherId={id} editable={can('assignments.manage')} />
            </Card>
          </div>
          {t.assignments.some((a) => !a.sectionSubject.section.year.isCurrent) && (
            <Card title={tx('إسنادات السنوات السابقة')} padded={false}>
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('المادة')}</Th>
                    <Th>{tx('الصف')}</Th>
                    <Th>{tx('السنة')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {t.assignments
                    .filter((a) => !a.sectionSubject.section.year.isCurrent)
                    .map((a) => (
                      <tr key={a.id}>
                        <Td>{a.sectionSubject.subject.name}</Td>
                        <Td>{sectionLabel(a.sectionSubject.section)}</Td>
                        <Td>{a.sectionSubject.section.year.name}</Td>
                      </tr>
                    ))}
                </tbody>
              </Table>
            </Card>
          )}
          {assigning && (
            <TeacherAssignModal
              teacherId={id}
              teacherName={t.user.fullName}
              onClose={() => setAssigning(false)}
              onSaved={() => {
                setAssignVersion((v) => v + 1);
                subjects.reload();
                q.reload();
                tt.reload();
              }}
            />
          )}
          {tt.data && (
            <Card title={tx('الجدول الأسبوعي')}>
              <TimetableGrid data={tt.data} mode="teacher" />
            </Card>
          )}
          {can('reports.view') && can('teachers.manage') && <details className="rounded-xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer font-semibold text-slate-800">{tx('مؤشرات العمل')}</summary><div className="mt-4"><TeacherAnalytics id={id} /></div></details>}
          {editing && <TeacherForm initial={t} onClose={() => setEditing(false)} onSaved={q.reload} />}
          <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
        </div>
      )}
    </DataState>
  );
}
