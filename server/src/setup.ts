import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger, ValidationPipe, BadRequestException } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { NextFunction, Request, Response } from 'express';
import { isIP } from 'node:net';
import { trackRequest } from './core/request-context';

/** يحوّل أخطاء قاعدة البيانات الشائعة إلى رسائل عربية واضحة */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private logger = new Logger('Exceptions');
  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      let message: string | string[] = typeof body === 'string' ? body : ((body as { message?: string | string[] }).message ?? exception.message);
      if (status === 404 && message === 'Not Found') message = 'المورد المطلوب غير موجود';
      if (status === 429) message = 'محاولات كثيرة، يرجى الانتظار قليلاً';
      const { code, details } = typeof body === 'object' ? (body as { code?: string; details?: object }) : ({} as { code?: string; details?: object });
      return res.status(status).json({ statusCode: status, message: Array.isArray(message) ? message.join('، ') : message, ...(code ? { code } : {}), ...(details ? { details } : {}) });
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const map: Record<string, [number, string]> = {
        P2002: [409, 'هذا السجل موجود مسبقاً (قيمة مكررة)'],
        P2003: [409, 'لا يمكن تنفيذ العملية لارتباط السجل ببيانات أخرى'],
        P2025: [404, 'السجل المطلوب غير موجود'],
      };
      const [status, message] = map[exception.code] ?? [400, 'تعذر تنفيذ العملية على قاعدة البيانات'];
      return res.status(status).json({ statusCode: status, message });
    }
    this.logger.error(exception);
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, message: 'حدث خطأ غير متوقع في الخادم' });
  }
}

export function configureApp(app: NestExpressApplication, opts: { swagger?: boolean } = {}) {
  app.setGlobalPrefix('api');
  // /api/v1 هو العنوان الثابت لتطبيقات الهاتف. يؤدي إلى المسارات نفسها، ويبقى /api للموقع والتطبيقات الصادرة
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (req.url.startsWith('/api/v1/')) req.url = `/api/${req.url.slice(8)}`;
    next();
  });
  app.useBodyParser('json', { limit: '400kb' }); // درس كامل بأسئلته أكبر من الحد الافتراضي
  app.set('trust proxy', 'loopback');
  // على Render تمر الطلبات عبر Cloudflare، فيبدو كل الزوار بعنوان واحد ويتشاركون حد المحاولات.
  // Cloudflare تكتب هذه الترويسة بنفسها ولا تقبلها من الزائر، ولا نثق بها خارج Render
  if (process.env.RENDER) {
    app.use((req: Request, _res: Response, next: NextFunction) => {
      const ip = req.headers['cf-connecting-ip'];
      if (typeof ip === 'string' && isIP(ip)) Object.defineProperty(req, 'ip', { value: ip, configurable: true });
      next();
    });
  }
  app.use(trackRequest);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());
  app.enableCors({ origin: (process.env.WEB_ORIGIN || 'http://localhost:3000').split(','), credentials: true });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        const msgs = errors.flatMap((e) => Object.values(e.constraints ?? {}).concat(e.children?.length ? ['بيانات فرعية غير صالحة'] : []));
        return new BadRequestException(msgs.length ? msgs : 'البيانات المدخلة غير صالحة');
      },
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());

  if (opts.swagger) {
    const config = new DocumentBuilder()
      .setTitle('واجهة برمجة منصة حرف التعليمية')
      .setDescription('توثيق API لإدارة منصة حرف التعليمية (التأسيس والبناء والتمكين). جميع المسارات تتطلب تسجيل الدخول ما عدا /auth/login.')
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth('fafin_token')
      .build();
    const doc = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, doc, { swaggerOptions: { persistAuthorization: true } });
  }
}
