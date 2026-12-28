import 'dotenv/config';
import { isDemo } from './core/demo';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from './setup';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>((await import('./app.module')).AppModule, { rawBody: true });
  configureApp(app, { swagger: !process.env.RENDER });
  const port = Number(process.env.PORT) || 4000;
  await app.listen(port);
  Logger.log(`خادم منصة حرف التعليمية يعمل على http://localhost:${port}/api — التوثيق: /api/docs`, 'Bootstrap');
  if (isDemo()) Logger.warn('يعمل الخادم على قاعدة البيانات التجريبية (DEMO)', 'Bootstrap');
}
bootstrap();
