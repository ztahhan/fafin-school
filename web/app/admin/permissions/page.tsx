'use client';
import { tx, tr } from '@/lib/i18n';
import { Fragment, useEffect, useState } from 'react';
import { Lock, Save } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { ROLE_LABELS } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { Catalog, groupPerms } from '@/components/permissions';
import { Button, Card, DataState, PageHeader, Table, Td, Th } from '@/components/ui';

const ROLES = ['ADMIN', 'TEACHER', 'PARENT'] as const;

export default function PermissionsPage() {
  const fb = useFeedback();
  const q = useApi<Catalog>('/permissions/catalog');
  const [matrix, setMatrix] = useState<Record<string, Set<string>>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (q.data) {
      setMatrix(Object.fromEntries(ROLES.map((r) => [r, new Set(q.data!.roles[r] ?? [])])));
      setDirty(new Set());
    }
  }, [q.data]);

  const toggle = (role: string, key: string) => {
    const s = new Set(matrix[role]);
    if (s.has(key)) s.delete(key);
    else s.add(key);
    setMatrix({ ...matrix, [role]: s });
    setDirty(new Set(dirty).add(role));
  };

  const save = async () => {
    if (!(await fb.confirm({ title: tx('حفظ الصلاحيات'), message: tx('سيُطبّق التغيير فوراً على جميع حسابات: {0}. يُسجّل التغيير في سجل العمليات.', [...dirty].map((r) => ROLE_LABELS[r]).join(tx('، '))) }))) return;
    setSaving(true);
    try {
      for (const role of dirty) await api.put(`/permissions/roles/${role}`, { permissions: [...matrix[role]] });
      fb.success(tx('تم حفظ صلاحيات الأدوار'));
      q.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <PageHeader
        title={tx('الصلاحيات')}
        subtitle={tx('صلاحيات كل دور. يبقى نطاق البيانات مطبقاً دائماً: الأستاذ يرى مستوياته وموادّه فقط، وولي الأمر يرى أبناءه فقط.')}
        actions={<Button onClick={save} loading={saving} disabled={!dirty.size}><Save className="h-4 w-4" /> {tx('حفظ التغييرات')}</Button>}
      />
      <DataState {...q}>
        {(cat) => (
          <Card padded={false}>
            <Table>
              <thead>
                <tr>
                  <Th>{tx('الصلاحية')}</Th>
                  {ROLES.map((r) => (
                    <Th key={r} className="text-center">{ROLE_LABELS[r]}</Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groupPerms(cat.permissions).map(([g, perms]) => (
                  <Fragment key={g}>
                    <tr>
                      <Td colSpan={4} className="bg-slate-50 text-xs font-bold text-slate-600">{tr(g)}</Td>
                    </tr>
                    {perms.map((p) => (
                      <tr key={p.key}>
                        <Td>
                          {tr(p.label)} <span className="text-[11px] text-slate-400" dir="ltr">{p.key}</span>
                        </Td>
                        {ROLES.map((r) => {
                          const locked = r === 'ADMIN' && cat.locked.includes(p.key);
                          const blocked = r !== 'ADMIN' && p.adminOnly;
                          return (
                            <Td key={r} className="text-center">
                              {locked ? (
                                <Lock className="mx-auto h-4 w-4 text-slate-400" aria-label={tx('مقفلة')} />
                              ) : blocked ? (
                                <span className="text-xs text-slate-300">—</span>
                              ) : (
                                <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={matrix[r]?.has(p.key) ?? false} onChange={() => toggle(r, p.key)} aria-label={`${tr(p.label)} — ${ROLE_LABELS[r]}`} />
                              )}
                            </Td>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </Table>
            <div className="border-t border-slate-100 p-3 text-xs text-slate-500">
              <Lock className="inline h-3 w-3" /> {tx('صلاحيات مقفلة للإدارة لضمان عدم فقدان التحكم بالنظام. «—» صلاحية إدارية لا تُمنح لغير الإدارة.')}
            </div>
          </Card>
        )}
      </DataState>
    </div>
  );
}
