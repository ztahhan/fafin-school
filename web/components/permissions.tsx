'use client';
import { tx, tr } from '@/lib/i18n';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { ADMIN_ROLE_LABELS, ROLE_LABELS } from '@/lib/format';
import { useFeedback } from './feedback';
import { Badge, Button, DataState, Modal, Select, Table, Td, Th } from './ui';

export interface PermDef {
  key: string;
  group: string;
  label: string;
  adminOnly: boolean;
  /** لا يغيّرها إلا المدير الأعلى */
  critical: boolean;
  /** عند المستخدم الحالي، فلا يمنح أحد ما لا يملكه */
  mine: boolean;
  implies: string[];
}
export interface Catalog {
  permissions: PermDef[];
  roles: Record<string, string[]>;
  adminRoles: Record<string, string[]>;
  grantable: string[];
  superAdmin: boolean;
  locked: string[];
}

/** هل يستطيع المستخدم الحالي تغيير هذه الصلاحية لحساب إداري؟ القرار النهائي للخادم */
export const canChange = (cat: Catalog, p: PermDef, on: boolean) => cat.superAdmin || (!p.critical && (p.mine || on));

export function groupPerms(perms: PermDef[]) {
  const m = new Map<string, PermDef[]>();
  for (const p of perms) m.set(p.group, [...(m.get(p.group) ?? []), p]);
  return [...m.entries()];
}

interface UserPerms {
  user: { id: string; fullName: string; role: string; adminRole: string | null };
  rolePermissions: string[];
  overrides: { permission: string; granted: boolean }[];
  effective: string[];
}

/** صلاحيات استثنائية لمستخدم: منح أو سحب صلاحية بعينها فوق صلاحيات دوره */
export function UserPermissionsModal({ userId, onClose }: { userId: string; onClose: () => void }) {
  const fb = useFeedback();
  const cat = useApi<Catalog>('/permissions/catalog');
  const q = useApi<UserPerms>(`/users/${userId}/permissions`);
  const [ov, setOv] = useState<Record<string, '' | 'grant' | 'deny'>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (q.data) setOv(Object.fromEntries(q.data.overrides.map((o) => [o.permission, o.granted ? 'grant' : 'deny'])));
  }, [q.data]);
  const groups = useMemo(() => groupPerms((cat.data?.permissions ?? []).filter((p) => q.data?.user.role === 'ADMIN' || !p.adminOnly)), [cat.data, q.data]);

  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/users/${userId}/permissions`, {
        overrides: Object.entries(ov)
          .filter(([, v]) => v)
          .map(([permission, v]) => ({ permission, granted: v === 'grant' })),
      });
      fb.success(tx('تم حفظ الصلاحيات الاستثنائية'));
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} size="xl" title={q.data ? tx('صلاحيات {0} ({1})', q.data.user.fullName, q.data.user.adminRole ? ADMIN_ROLE_LABELS[q.data.user.adminRole] : ROLE_LABELS[q.data.user.role]) : tx('الصلاحيات')} footer={<><Button onClick={save} loading={saving}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <DataState {...q}>
        {(u) => (
          <div className="max-h-[60vh] overflow-y-auto">
            <p className="mb-3 text-sm text-slate-500">{tx('الافتراضي يتبع صلاحيات الدور. يمكن منح صلاحية إضافية أو سحب صلاحية لهذا المستخدم فقط. نطاق البيانات (المستويات والأبناء) يبقى مطبقاً دائماً.')}</p>
            <Table>
              <thead>
                <tr>
                  <Th>{tx('الصلاحية')}</Th>
                  <Th>{tx('حسب الدور')}</Th>
                  <Th>{tx('استثناء')}</Th>
                  <Th>{tx('الفعلي')}</Th>
                </tr>
              </thead>
              <tbody>
                {groups.map(([g, perms]) => (
                  <Fragment key={g}>
                    <tr>
                      <Td colSpan={4} className="bg-slate-50 text-xs font-bold text-slate-600">{tr(g)}</Td>
                    </tr>
                    {perms.map((p) => {
                      const fromRole = u.rolePermissions.includes(p.key);
                      const v = ov[p.key] ?? '';
                      const eff = v === 'grant' ? true : v === 'deny' ? false : fromRole;
                      return (
                        <tr key={p.key}>
                          <Td>{tr(p.label)} <span className="text-[11px] text-slate-400" dir="ltr">{p.key}</span></Td>
                          <Td>{fromRole ? <Badge color="green">{tx('نعم')}</Badge> : <Badge>{tx('لا')}</Badge>}</Td>
                          <Td>
                            <Select className="w-32" value={v} disabled={u.user.role === 'ADMIN' && !!cat.data && !canChange(cat.data, p, eff)} onChange={(e) => setOv({ ...ov, [p.key]: e.target.value as '' | 'grant' | 'deny' })} options={[{ value: '', label: tx('افتراضي') }, { value: 'grant', label: tx('منح') }, { value: 'deny', label: tx('سحب') }]} />
                          </Td>
                          <Td>{eff ? <Badge color="green">{tx('مسموح')}</Badge> : <Badge color="red">{tx('ممنوع')}</Badge>}</Td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </Table>
          </div>
        )}
      </DataState>
    </Modal>
  );
}
