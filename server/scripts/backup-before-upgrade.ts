/**
 * نسخة كاملة من بيانات القاعدة قبل آخر ترقية لبنيتها، داخل مخطط منفصل في القاعدة نفسها.
 * تعمل مرة واحدة، قبل migrate deploy: إن طُبقت الترقية أو وُجدت النسخة فلا تفعل شيئاً.
 * أي اختلاف في العدد يوقف البناء، فيبقى الإصدار السابق عاملاً. لا تُحذف النسخة هنا أبداً.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

export const UPGRADE = '20270115090000_textbooks', BACKUP = 'backup_before_textbooks';
/** صفحات الكتب ثابتة وأصلها محفوظ خارج القاعدة: نسخها يضاعف الحجم بلا فائدة */
const SKIP = `tablename <> 'TextbookPage'`;
const MAX_BYTES = 220 * 1024 * 1024; // نسخ قاعدة أكبر قد يملأ سعة الاستضافة

async function main() {
  const prisma = new PrismaClient();
  const rows = <T>(sql: string) => prisma.$queryRawUnsafe<T[]>(sql);
  try {
    const [has] = await rows<{ t: string | null }>(`select to_regclass('public._prisma_migrations')::text t`);
    if (!has.t) return console.log('• قاعدة جديدة — لا شيء لنسخه');
    if ((await rows(`select 1 from public._prisma_migrations where migration_name = '${UPGRADE}' and finished_at is not null`)).length) return console.log('• الترقية مطبّقة — تخطّي النسخة');
    if ((await rows(`select 1 from pg_namespace where nspname = '${BACKUP}'`)).length) return console.log('• النسخة موجودة من قبل');
    const [{ b }] = await rows<{ b: number }>(`select sum(pg_total_relation_size(quote_ident(schemaname) || '.' || quote_ident(tablename)))::float8 b from pg_tables where schemaname = 'public' and ${SKIP}`);
    if (b > MAX_BYTES) throw new Error(`حجم البيانات ${Math.round(b / 1048576)} م.ب: خذ نسخة من لوحة الاستضافة أولاً`);
    const tables = (await rows<{ t: string }>(`select tablename::text t from pg_tables where schemaname = 'public' and ${SKIP} order by 1`)).map((x) => x.t);
    const total = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('set transaction isolation level repeatable read');
      await tx.$executeRawUnsafe(`create schema "${BACKUP}"`);
      let n = 0;
      for (const t of tables) {
        await tx.$executeRawUnsafe(`create table "${BACKUP}"."${t}" as table public."${t}"`);
        const [c] = await tx.$queryRawUnsafe<{ a: number; b: number }[]>(`select (select count(*) from public."${t}")::int a, (select count(*) from "${BACKUP}"."${t}")::int b`);
        if (c.a !== c.b) throw new Error(`النسخة ناقصة في ${t}: ${c.b} من ${c.a}`);
        n += c.b;
      }
      return n;
    }, { timeout: 240_000, maxWait: 20_000 });
    console.log(`✔ نسخة كاملة قبل الترقية: ${tables.length} جدولاً، ${total} صفاً (${BACKUP})`);
  } finally { await prisma.$disconnect(); }
}
main().catch((e) => { console.error('✘ لم تكتمل النسخة الاحتياطية، ولم تبدأ الترقية:', (e as Error).message); process.exit(1); });
