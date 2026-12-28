import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { requestContext } from './request-context';

export interface AuditEntry {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  ip?: string;
}

/** عنوان الجهاز يُحفظ لعمليات الحسابات والصلاحيات والدخول وحدها، لا لكل عملية */
const WITH_IP = ['User', 'Role', 'Invitation'];
const json = (x?: Record<string, unknown>) => x as Prisma.InputJsonValue | undefined;

/** سجل العمليات الحساسة. القاعدة نفسها ترفض تعديله أو حذفه */
@Injectable()
export class AuditService {
  private logger = new Logger('Audit');
  constructor(private prisma: PrismaService) {}

  async log(entry: AuditEntry, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma, ctx = requestContext.getStore();
    try {
      await client.auditLog.create({
        data: {
          userId: entry.userId ?? null,
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId ?? null,
          details: json(entry.details),
          before: json(entry.before),
          after: json(entry.after),
          requestId: ctx?.requestId,
          ip: entry.ip ?? (WITH_IP.includes(entry.entity) ? ctx?.ip() : undefined),
        },
      });
    } catch (e) {
      // داخل معاملة يجب أن يفشل كل شيء، خارجها نسجل الخطأ فقط
      if (tx) throw e;
      this.logger.error(`تعذر تسجيل العملية ${entry.action}`, e as Error);
    }
  }
}
