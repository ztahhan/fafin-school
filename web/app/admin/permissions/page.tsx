'use client';
import { tr, tx } from '@/lib/i18n';
import { Fragment, useEffect, useState } from 'react';
import { Lock, Save } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { ADMIN_ROLE_LABELS, ROLE_LABELS } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { canChange, Catalog, groupPerms, PermDef } from '@/components/permissions';
import { Badge, Button, Card, DataState, PageHeader, Table, Tabs, Td, Th } from '@/components/ui';

const ADMINS = ['ADMIN', 'ACADEMIC', 'FINANCIAL', 'SUPPORT', 'HR'], USERS = ['TEACHER', 'PARENT'];
const name = (r: string) => (r === 'TEACHER' ? tx('معلم') : ADMIN_ROLE_LABELS[r] ?? ROLE_LABELS[r]);

export default function PermissionsPage() {
  const fb = useFeedback();
  const q = useApi<Catalog>('/permissions/catalog');
  const [tab, setTab] = useState('admins'), [matrix, setMatrix] = useState<Record<string, Set<string>>>({}), [dirty, setDirty] = useState<Set<string>>(new Set()), [saving, setSaving] = useState(false);
  const load = (d: Catalog) => { setMatrix(Object.fromEntries([...Object.entries(d.roles), ...Object.entries(d.adminRoles)].map(([r, p]) => [r, new Set(p)]))); setDirty(new Set()); };
  useEffect(() => { if (q.data) load(q.data); }, [q.data]);
  const cols = tab === 'admins' ? ADMINS : USERS;
  const toggle = (role: string, key: string) => {
    const s = new Set(matrix[role]);
    if (s.has(key)) s.delete(key); else s.add(key);
    setMatrix({ ...matrix, [role]: s }); setDirty(new Set(dirty).add(role));
  };
  const save = async () => {
    if (!(await fb.confirm({ title: tx('حفظ الصلاحيات'), message: tx('سيُطبّق التغيير فوراً على جميع حسابات: {0}. يُسجّل التغيير في سجل العمليات.', [...dirty].map(name).join(tx('، '))) }))) return;
    setSaving(true);
    try {
      for (const r of dirty) await api.put(ADMINS.includes(r) ? `/permissions/admin-roles/${r}` : `/permissions/roles/${r}`, { permissions: [...matrix[r]] });
      fb.success(tx('تم حفظ صلاحيات الأدوار'));
    } catch (e) { fb.error(e); } finally { setSaving(false); q.reload(); }
  };
  /** سبب إقفال الخانة، أو فراغ إن كانت قابلة للتغيير */
  const why = (cat: Catalog, p: PermDef, r: string) =>
    r === 'ADMIN' && cat.locked.includes(p.key) ? tx('مقفلة') : USERS.includes(r) && p.adminOnly ? '—' : ADMINS.includes(r) && !canChange(cat, p, matrix[r]?.has(p.key) ?? false) ? tx('للمدير الأعلى') : '';
  return (
    <div>
      <PageHeader title={tx('الصلاحيات')} subtitle={tx('صلاحيات كل دور. يبقى نطاق البيانات مطبقاً دائماً: الأستاذ يرى مستوياته وموادّه فقط، وولي الأمر يرى أبناءه فقط.')} actions={<Button onClick={save} loading={saving} disabled={!dirty.size}><Save className="h-4 w-4" /> {tx('حفظ التغييرات')}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'admins', label: tx('أنواع حسابات الإدارة') }, { value: 'users', label: tx('المعلمون وأولياء الأمور') }]} />
      <DataState {...q}>
        {(cat) => (
          <Card padded={false}>
            <Table>
              <thead><tr><Th>{tx('الصلاحية')}</Th>{cols.map((r) => <Th key={r} className="text-center">{name(r)}</Th>)}</tr></thead>
              <tbody>
                {groupPerms(cat.permissions).map(([g, perms]) => (
                  <Fragment key={g}>
                    <tr><Td colSpan={cols.length + 1} className="bg-slate-50 text-xs font-bold text-slate-600">{tr(g)}</Td></tr>
                    {perms.map((p) => (
                      <tr key={p.key}>
                        <Td><div className="max-w-40 whitespace-normal sm:max-w-md">{tr(p.label)} {p.critical && <Badge color="purple">{tx('حرجة')}</Badge>} <span className="hidden text-[11px] text-slate-500 sm:inline" dir="ltr">{p.key}</span></div></Td>
                        {cols.map((r) => {
                          const on = matrix[r]?.has(p.key) ?? false, lock = why(cat, p, r);
                          return (
                            <Td key={r} className="text-center">
                              {lock === '—' ? <span className="text-slate-400">—</span> : lock ? <span title={lock} className="inline-flex items-center gap-1 text-slate-500"><Lock className="h-3.5 w-3.5" aria-label={lock} />{on ? '✓' : ''}</span>
                                : <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={on} onChange={() => toggle(r, p.key)} aria-label={`${tr(p.label)} — ${name(r)}`} />}
                            </Td>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </Table>
            <div className="space-y-1 border-t border-slate-100 p-3 text-xs text-slate-600">
              <p><Lock className="inline h-3 w-3" /> {tx('مقفلة: إما ضرورية لبقاء إدارة النظام، أو لا يغيّرها إلا المدير الأعلى، أو صلاحية لا تملكها فلا تستطيع منحها.')}</p>
              <p>{tx('المدير الأعلى يملك كل الصلاحيات دائماً، فلا عمود له. «—» صلاحية إدارية لا تُمنح لغير الإدارة.')}</p>
            </div>
          </Card>
        )}
      </DataState>
    </div>
  );
}
