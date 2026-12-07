# نشر النسخة التجريبية على الإنترنت (مجاناً)

المنصة تُنشر كخدمة واحدة على **Render** (الخادم والواجهة معاً) مع قاعدة بيانات PostgreSQL مجانية من **Neon**.
الإعدادات جاهزة في المشروع: `render.yaml` و `package.json` و `start.mjs` في جذر المشروع.

عند أول نشر يحدث تلقائياً: تطبيق الترحيلات ← البيانات الأساسية ← البيانات التجريبية (26 شعبة، 35 معلماً، ~470 طالباً).
إعادة النشر لاحقاً **لا تحذف ولا تعدّل** أي بيانات (`server/scripts/seed-if-empty.ts`).

## 1) قاعدة البيانات — Neon
1. أنشئ حساباً مجانياً على https://neon.tech
2. **Create project**: اختر المنطقة `AWS Europe Central 1 (Frankfurt)` واجعل اسم قاعدة البيانات **`fafin_demo`**
   (إن أُنشئت باسم `neondb`، أضف قاعدة جديدة باسم `fafin_demo` من تبويب *Databases*).
   > الاسم `fafin_demo` شرط أمان: البيانات التجريبية ترفض العمل على أي قاعدة أخرى.
3. من **Connect** اختر قاعدة `fafin_demo`، وأوقف خيار *Connection pooling*، وانسخ الرابط. شكله:
   `postgresql://USER:PASSWORD@ep-xxxx.eu-central-1.aws.neon.tech/fafin_demo?sslmode=require`

## 2) رفع المشروع إلى GitHub
1. ثبّت Git (مرة واحدة): `winget install --id Git.Git -e` ثم افتح نافذة PowerShell جديدة.
2. أنشئ مستودعاً **خاصاً (Private)** فارغاً على https://github.com/new باسم `fafin-school`.
3. من مجلد المشروع:
   ```powershell
   git init -b main
   git add .
   git commit -m "Fafin school platform"
   git remote add origin https://github.com/<اسم-المستخدم>/fafin-school.git
   git push -u origin main
   ```
   ملف `.gitignore` يستبعد `node_modules` و `.env` وملف كلمة المرور `DEPLOY-SECRETS.local.txt`.

## 3) النشر — Render
1. أنشئ حساباً على https://render.com (يمكن الدخول بحساب GitHub).
2. **New ← Blueprint**، اختر مستودع `fafin-school`؛ يقرأ Render ملف `render.yaml`.
3. أدخل القيمتين المطلوبتين:
   - `DATABASE_URL`: رابط Neon من الخطوة 1.
   - `DEMO_ADMIN_PASSWORD`: القيمة الموجودة في الملف المحلي `DEPLOY-SECRETS.local.txt` (أو أي كلمة مرور قوية من 10 أحرف فأكثر).
4. **Apply**. أول بناء يستغرق نحو 10 دقائق. بعدها يكون الرابط مثل: `https://fafin-school.onrender.com`

## الحسابات في النسخة المنشورة
| الحساب | اسم المستخدم | كلمة المرور |
|---|---|---|
| الإدارة | `admin` و `secretary` | كلمة مؤقتة `Fafin@2026` — يُطلب تغييرها عند أول دخول |
| أستاذ | `teacher1` … | `Demo@1234` |
| ولي أمر | `parent1` … | `Demo@1234` |

> الكلمة المؤقتة تُعيَّن مرة واحدة فقط (السكربت `server/scripts/reset-admin-temp-password.ts`، مُسجّلة في سجل التدقيق)،
> ولا تُلغي عمليات النشر اللاحقة كلمة المرور التي يختارها المدير. `DEMO_ADMIN_PASSWORD` تُستخدم فقط عند إنشاء البيانات التجريبية لأول مرة.

## حدود الخطة المجانية
- تتوقف الخدمة بعد 15 دقيقة دون زيارات، وأول فتح بعدها يستغرق نحو دقيقة.
- الملفات المرفوعة (المرفقات) تُحذف عند إعادة التشغيل أو النشر؛ البيانات نفسها محفوظة في Neon.
- Neon المجانية: 0.5 GB، وهي كافية للنسخة التجريبية.

## التحديث لاحقاً
أي `git push` إلى `main` يعيد النشر تلقائياً مع تطبيق الترحيلات الجديدة، دون المساس بالبيانات.
