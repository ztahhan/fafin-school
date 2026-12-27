'use client';
import { use, useState } from 'react';
import { Archive, ArrowLeftRight, Link2, Pencil, RotateCcw, Unlink } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useFeedback } from '@/components/feedback';
import { SectionSelect } from '@/components/pickers';
import { NotesList, StudentAttendance, StudentFull, StudentGrades, StudentInfo } from '@/components/student';
import { StudentForm } from '@/components/student-form';
import { TranscriptReport } from '@/components/reports';
import { PhoneText } from '@/components/phone';
import { Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, SearchInput, Select, Tabs, Textarea } from '@/components/ui';

export default function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const fb = useFeedback();
  const q = useApi<StudentFull>(`/students/${id}`);
  const [tab, setTab] = useState('info');
  const [modal, setModal] = useState<'' | 'edit' | 'archive' | 'link' | 'move'>('');

  return (
    <DataState {...q}>
      {(s) => (
        <div>
          <PageHeader
            back="/admin/students"
            title={s.fullName}
            subtitle={
              <span>
                رقم الطالب {s.studentNumber} · {s.enrollments.find((e) => e.year.isCurrent) ? `${s.enrollments.find((e) => e.year.isCurrent)!.section.gradeLevel.name} — ${s.enrollments.find((e) => e.year.isCurrent)!.section.name}` : 'غير مسجل في شعبة'}
              </span>
            }
            actions={
              <>
                {can('students.manage') && (
                  <>
                    <Button variant="secondary" onClick={() => setModal('edit')}>
                      <Pencil className="h-4 w-4" /> تعديل
                    </Button>
                    <Button variant="secondary" onClick={() => setModal('move')} disabled={s.status !== 'ACTIVE'}>
                      <ArrowLeftRight className="h-4 w-4" /> تسجيل / نقل شعبة
                    </Button>
                  </>
                )}
                {can('guardians.manage') && (
                  <Button variant="secondary" onClick={() => setModal('link')}>
                    <Link2 className="h-4 w-4" /> ربط ولي أمر
                  </Button>
                )}
                {can('students.archive') &&
                  (s.status === 'ACTIVE' ? (
                    <Button variant="ghost" className="text-red-600" onClick={() => setModal('archive')}>
                      <Archive className="h-4 w-4" /> أرشفة
                    </Button>
                  ) : (
                    <Button
                      variant="success"
                      onClick={async () => {
                        if (!(await fb.confirm({ title: 'استعادة الطالب', message: 'سيعود الطالب إلى الحالة الفعّالة.' }))) return;
                        try {
                          await api.post(`/students/${id}/restore`);
                          fb.success('تمت استعادة الطالب');
                          q.reload();
                        } catch (e) {
                          fb.error(e);
                        }
                      }}
                    >
                      <RotateCcw className="h-4 w-4" /> استعادة
                    </Button>
                  ))}
              </>
            }
          />
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'info', label: 'البيانات' },
              { value: 'grades', label: 'العلامات' },
              { value: 'attendance', label: 'الحضور' },
              { value: 'notes', label: 'الملاحظات' },
              { value: 'transcript', label: 'كشف العلامات' },
            ]}
          />
          {tab === 'info' && (
            <>
              <StudentInfo s={s} />
              {can('guardians.manage') && s.guardians.length > 0 && (
                <Card title="إدارة ارتباط أولياء الأمور" className="mt-4">
                  <div className="flex flex-wrap gap-2">
                    {s.guardians.map((g) => (
                      <span key={g.guardian.id} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
                        {g.guardian.user.fullName} <Badge>{g.relation}</Badge>
                        <button
                          className="text-red-500"
                          aria-label="فك الارتباط"
                          onClick={async () => {
                            if (!(await fb.confirm({ title: 'فك الارتباط', message: `لن يتمكن ${g.guardian.user.fullName} من رؤية بيانات الطالب بعد الآن.`, danger: true, confirmText: 'فك الارتباط' }))) return;
                            try {
                              await api.del(`/students/${id}/guardians/${g.guardian.id}`);
                              fb.success('تم فك الارتباط');
                              q.reload();
                            } catch (e) {
                              fb.error(e);
                            }
                          }}
                        >
                          <Unlink className="h-4 w-4" />
                        </button>
                      </span>
                    ))}
                  </div>
                </Card>
              )}
            </>
          )}
          {tab === 'grades' && <StudentGrades studentId={id} />}
          {tab === 'attendance' && <StudentAttendance studentId={id} />}
          {tab === 'notes' && <NotesList query={qs({ studentId: id })} canAdd studentId={id} />}
          {tab === 'transcript' && <TranscriptReport studentId={id} />}

          {modal === 'edit' && <StudentForm initial={s} onClose={() => setModal('')} onSaved={() => q.reload()} />}
          {modal === 'archive' && <ArchiveModal id={id} onClose={() => setModal('')} onDone={q.reload} />}
          {modal === 'link' && <LinkGuardianModal studentId={id} onClose={() => setModal('')} onDone={q.reload} />}
          {modal === 'move' && <MoveModal studentId={id} onClose={() => setModal('')} onDone={q.reload} />}
        </div>
      )}
    </DataState>
  );
}

function ArchiveModal({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const fb = useFeedback();
  const [status, setStatus] = useState('ARCHIVED');
  const [reason, setReason] = useState('');
  const save = async () => {
    try {
      await api.post(`/students/${id}/archive`, { status, reason });
      fb.success('تمت أرشفة الطالب مع الاحتفاظ بجميع بياناته');
      onDone();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title="أرشفة الطالب" size="sm" footer={<><Button variant="danger" onClick={save} disabled={!reason.trim()}>أرشفة</Button><Button variant="secondary" onClick={onClose}>إلغاء</Button></>}>
      <p className="mb-3 text-sm text-slate-600">الأرشفة لا تحذف أي بيانات: تبقى العلامات والحضور والملاحظات محفوظة ويمكن الاستعادة لاحقاً.</p>
      <div className="space-y-3">
        <Field label="نوع الأرشفة">
          <Select value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: 'ARCHIVED', label: 'أرشفة' }, { value: 'TRANSFERRED', label: 'نقل إلى مدرسة أخرى' }, { value: 'GRADUATED', label: 'تخرج' }]} />
        </Field>
        <Field label="السبب" required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function LinkGuardianModal({ studentId, onClose, onDone }: { studentId: string; onClose: () => void; onDone: () => void }) {
  const fb = useFeedback();
  const [search, setSearch] = useState('');
  const ds = useDebounced(search);
  const list = useApi<{ items: { id: string; user: { fullName: string; phone: string | null } }[] }>(ds.length >= 2 ? `/guardians${qs({ search: ds, pageSize: 20 })}` : null);
  const [picked, setPicked] = useState<string>('');
  const [relation, setRelation] = useState('الأب');
  const save = async () => {
    try {
      await api.post(`/students/${studentId}/guardians`, { guardianId: picked, relation });
      fb.success('تم ربط ولي الأمر بالطالب');
      onDone();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title="ربط ولي أمر بالطالب" footer={<><Button onClick={save} disabled={!picked}>ربط</Button><Button variant="secondary" onClick={onClose}>إلغاء</Button></>}>
      <div className="space-y-3">
        <SearchInput value={search} onChange={setSearch} placeholder="ابحث باسم ولي الأمر أو هاتفه…" />
        <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200">
          {(list.data?.items ?? []).map((g) => (
            <label key={g.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50">
              <input type="radio" name="g" checked={picked === g.id} onChange={() => setPicked(g.id)} />
              {g.user.fullName} {g.user.phone && <span className="text-xs text-slate-400"><PhoneText value={g.user.phone} /></span>}
            </label>
          ))}
          {ds.length < 2 && <p className="p-3 text-sm text-slate-400">اكتب حرفين على الأقل للبحث. لإضافة ولي أمر جديد استخدم صفحة أولياء الأمور.</p>}
        </div>
        <Field label="صلة القرابة">
          <Input value={relation} onChange={(e) => setRelation(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function MoveModal({ studentId, onClose, onDone }: { studentId: string; onClose: () => void; onDone: () => void }) {
  const fb = useFeedback();
  const [sectionId, setSectionId] = useState('');
  const save = async () => {
    try {
      const r = await api.post<{ message: string }>('/enrollments', { studentIds: [studentId], sectionId });
      fb.success(r.message);
      onDone();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title="تسجيل / نقل إلى شعبة" size="sm" footer={<><Button onClick={save} disabled={!sectionId}>حفظ</Button><Button variant="secondary" onClick={onClose}>إلغاء</Button></>}>
      <Field label="الشعبة في السنة الحالية">
        <SectionSelect value={sectionId} onChange={setSectionId} />
      </Field>
    </Modal>
  );
}
