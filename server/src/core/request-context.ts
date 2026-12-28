import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** رقم الطلب وعنوانه، ليصلا إلى سجل العمليات من أي خدمة دون تمريرهما يدوياً */
export const requestContext = new AsyncLocalStorage<{ requestId: string; ip: () => string | undefined }>();

export function trackRequest(req: Request, res: Response, next: NextFunction) {
  const requestId = randomUUID();
  res.setHeader('X-Request-Id', requestId);
  requestContext.run({ requestId, ip: () => req.ip }, next);
}
