'use client';
import { tx } from '@/lib/i18n';
import { use, useState } from 'react';
import { Archive, ArrowLeftRight, Link2, Pencil, RotateCcw, Unlink } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useFeedback } from '@/components/feedback';
import { SectionSelect, sectionLabel } from '@/components/pickers';
import { NotesList, StudentAttendance, StudentFull, StudentGrades, StudentInfo } from '@/components/student';
import { StudentForm } from '@/components/student-form';
import { TranscriptReport } from '@/components/reports';
import { PhoneText } from '@/components/phone';
import { AchievementGallery } from '@/components/rewards';
import { StudentOverview } from '@/components/student-overview';
import { StudentLearning } from '@/components/learning/student';
import { StudentQuran } from '@/components/learning/quran';
import { StudentAnalytics } from '@/components/analytics';
import { StudentCredits } from '@/components/credits';
import { StudentBilling } from '@/components/finance';
import { StudentCertificates } from '@/components/certificate';
import { Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, SearchInput, Select, Tabs, Textarea } from '@/components/ui';

export default function StudentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const fb = useFeedback();
  const q = useApi<StudentFull>(`/students/${id}`);
  const [tab, setTab] = useState(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab')) ?? 'info');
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
                {tx('رقم الطالب {0} · {1}', s.studentNumber, s.enrollments.find((e) => e.year.isCurrent) ? `${sectionLabel(s.enrollments.find((e) => e.year.isCurrent)!.section)}` : tx('غير مسجل في مستوى'))}
              </span>
            }
            actions={
              <>
                {can('students.manage') && (
                  <>
                    <Button variant="secondary" onClick={() => setModal('edit')}>
                      <Pencil className="h-4 w-4" /> {tx('تعديل')}
                    </Button>
                    <Button variant="secondary" onClick={() => setModal('move')} disabled={s.status !== 'ACTIVE'}>
                      <ArrowLeftRight className="h-4 w-4" /> {tx('تسجيل / نقل مستوى')}
                    </Button>
                  </>
                )}
                {can('guardians.manage') && (
                  <Button variant="secondary" onClick={() => setModal('link')}>
                    <Link2 className="h-4 w-4" /> {tx('ربط ولي أمر')}
                  </Button>
                )}
                {can('students.archive') &&
                  (s.status === 'ACTIVE' ? (
                    <Button variant="ghost" className="text-red-600" onClick={() => setModal('archive')}>
                      <Archive className="h-4 w-4" /> {tx('أرشفة')}
                    </Button>
                  ) : (
                    <Button
                      variant="success"
                      onClick={async () => {
                        if (!(await fb.confirm({ title: tx('استعادة الطالب'), message: tx('سيعود الطالب إلى الحالة الفعّالة.') }))) return;
                        try {
                          await api.post(`/students/${id}/restore`);
                          fb.success(tx('تمت استعادة الطالب'));
                          q.reload();
                        } catch (e) {
                          fb.error(e);
                        }
                      }}
                    >
                      <RotateCcw className="h-4 w-4" /> {tx('استعادة')}
                    </Button>
                  ))}
              </>
            }
          />
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { value: 'info', label: tx('البيانات') },
              ...(can('learning.view') ? [{ value: 'overview', label: tx('ملخص التعلّم') }, { value: 'learning', label: tx('التعلّم') }, { value: 'achievements', label: tx('الإنجازات') }, { value: 'quran', label: tx('القرآن') }] : []),
              { value: 'grades', label: tx('العلامات') },
              { value: 'attendance', label: tx('الحضور') },
              { value: 'notes', label: tx('الملاحظات') },
              ...(can('reports.view') ? [{ value: 'progress', label: tx('تقرير التقدّم') }] : []),
              { value: 'transcript', label: tx('كشف العلامات') },
              ...(can('certificates.manage') ? [{ value: 'certificates', label: tx('الشهادات') }] : []),
              ...(can('finance.view') ? [{ value: 'billing', label: tx('الاشتراك') }] : []),
            ]}
          />
          {tab === 'info' && (
            <>
              <StudentInfo s={s} />
              {can('guardians.manage') && s.guardians.length > 0 && (
                <Card title={tx('إدارة ارتباط أولياء الأمور')} className="mt-4">
                  <div className="flex flex-wrap gap-2">
                    {s.guardians.map((g) => (
                      <span key={g.guardian.id} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm">
                        {g.guardian.user.fullName} <Badge>{g.relation}</Badge>
                        <button
                          className="text-red-500"
                          aria-label={tx('فك الارتباط')}
                          onClick={async () => {
                            if (!(await fb.confirm({ title: tx('فك الارتباط'), message: tx('لن يتمكن {0} من رؤية بيانات الطالب بعد الآن.', g.guardian.user.fullName), danger: true, confirmText: tx('فك الارتباط') }))) return;
                            try {
                              await api.del(`/students/${id}/guardians/${g.guardian.id}`);
                              fb.success(tx('تم فك الارتباط'));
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
          {tab === 'overview' && <StudentOverview studentId={id} />}
          {tab === 'achievements' && <AchievementGallery studentId={id} />}
          {tab === 'learning' && <StudentLearning studentId={id} />}
          {tab === 'quran' && <StudentQuran studentId={id} />}
          {tab === 'grades' && <StudentGrades studentId={id} />}
          {tab === 'attendance' && <StudentAttendance studentId={id} />}
          {tab === 'notes' && <NotesList query={qs({ studentId: id })} canAdd studentId={id} />}
          {tab === 'progress' && <StudentAnalytics id={id} />}
          {tab === 'certificates' && <StudentCertificates studentId={id} />}
          {tab === 'billing' && <div className="space-y-4"><StudentCredits studentId={id} /><StudentBilling studentId={id} /></div>}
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
      fb.success(tx('تمت أرشفة الطالب مع الاحتفاظ بجميع بياناته'));
      onDone();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('أرشفة الطالب')} size="sm" footer={<><Button variant="danger" onClick={save} disabled={!reason.trim()}>{tx('أرشفة')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{tx('الأرشفة لا تحذف أي بيانات: تبقى العلامات والحضور والملاحظات محفوظة ويمكن الاستعادة لاحقاً.')}</p>
      <div className="space-y-3">
        <Field label={tx('نوع الأرشفة')}>
          <Select value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: 'ARCHIVED', label: tx('أرشفة') }, { value: 'TRANSFERRED', label: tx('نقل إلى مدرسة أخرى') }, { value: 'GRADUATED', label: tx('تخرج') }]} />
        </Field>
        <Field label={tx('السبب')} required>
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
      fb.success(tx('تم ربط ولي الأمر بالطالب'));
      onDone();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('ربط ولي أمر بالطالب')} footer={<><Button onClick={save} disabled={!picked}>{tx('ربط')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-3">
        <SearchInput value={search} onChange={setSearch} placeholder={tx('ابحث باسم ولي الأمر أو هاتفه…')} />
        <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200">
          {(list.data?.items ?? []).map((g) => (
            <label key={g.id} className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-slate-50">
              <input type="radio" name="g" checked={picked === g.id} onChange={() => setPicked(g.id)} />
              {g.user.fullName} {g.user.phone && <span className="text-xs text-slate-400"><PhoneText value={g.user.phone} /></span>}
            </label>
          ))}
          {ds.length < 2 && <p className="p-3 text-sm text-slate-400">{tx('اكتب حرفين على الأقل للبحث. لإضافة ولي أمر جديد استخدم صفحة أولياء الأمور.')}</p>}
        </div>
        <Field label={tx('صلة القرابة')}>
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
    <Modal open onClose={onClose} title={tx('تسجيل / نقل إلى مستوى')} size="sm" footer={<><Button onClick={save} disabled={!sectionId}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <Field label={tx('المستوى في السنة الحالية')}>
        <SectionSelect value={sectionId} onChange={setSectionId} />
      </Field>
    </Modal>
  );
}
