'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { Money } from '@/components/finance';
import { monthName, PayItem, PayrollDetails } from '@/components/payroll';
import { Badge, Button, Card, DataState, Empty, Modal, PageHeader } from '@/components/ui';

export default function EarningsPage() {
  const q = useApi<{ enabled: boolean; items: PayItem[] }>('/payroll/my');
  const [open, setOpen] = useState<PayItem | null>(null);
  return (
    <div>
      <PageHeader title={tx('مستحقاتي')} subtitle={tx('كشوفك الشهرية بعد اعتماد الإدارة')} />
      <DataState {...q}>
        {(d) => (
          <Card padded={false}>
            {!d.items.length ? <Empty text={d.enabled ? tx('لم يُعتمد كشف لك بعد') : tx('لم تفعّل الإدارة عرض المستحقات. تواصل معها لمعرفة التفاصيل')} /> : (
              <ul className="divide-y divide-slate-100">
                {d.items.map((i) => (
                  <li key={i.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
                    <b className="min-w-32 flex-1 font-semibold">{monthName(i.run.year, i.run.month)}</b>
                    <Money v={i.totalMinor} c={i.run.currency} className="font-semibold" />
                    <Badge color={i.dueMinor <= 0 ? 'green' : i.paidMinor ? 'amber' : 'gray'}>{i.dueMinor <= 0 ? tx('مدفوع') : i.paidMinor ? tx('مدفوع جزئياً') : tx('بانتظار الدفع')}</Badge>
                    <Button size="sm" variant="secondary" onClick={() => setOpen(i)}>{tx('التفاصيل')}</Button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </DataState>
      {open && <Modal open size="xl" onClose={() => setOpen(null)} title={monthName(open.run.year, open.run.month)}><PayrollDetails i={open} /></Modal>}
    </div>
  );
}
