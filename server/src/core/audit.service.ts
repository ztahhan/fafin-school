import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ip?: string;
}

/** سجل العمليات الحساسة */
@Injectable()
export class AuditService {
  private logger = new Logger('Audit');
  constructor(private prisma: PrismaService) {}

  async log(entry: AuditEntry, tx?: Prisma.TransactionClient) {
    const client = tx ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          userId: entry.userId ?? null,
          action: entry.action,
          entity: entry.entity,
          entityId: entry.entityId ?? null,
          details: (entry.details ?? undefined) as Prisma.InputJsonValue | undefined,
          ip: entry.ip,
        },
      });
    } catch (e) {
      // داخل معاملة يجب أن يفشل كل شيء، خارجها نسجل الخطأ فقط
      if (tx) throw e;
      this.logger.error(`تعذر تسجيل العملية ${entry.action}`, e as Error);
    }
  }
}
