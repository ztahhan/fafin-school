# نشر المنصة على الإنترنت

المنصة تُنشر كخدمة واحدة على **Render** (الخادم والواجهة معاً) مع قاعدة بيانات PostgreSQL مجانية من **Neon**.
الإعدادات جاهزة في المشروع: `render.yaml` و `package.json` و `start.mjs` في جذر المشروع.

عند أول نشر يحدث تلقائياً: تطبيق الترحيلات ← البيانات الأساسية. لا تُنشر أي بيانات تجريبية.
إعادة النشر لاحقاً **لا تحذف ولا تعدّل** أي بيانات (`server/scripts/seed-if-empty.ts`).

## 1) قاعدة البيانات — Neon
1. أنشئ حساباً مجانياً على https://neon.tech
2. **Create project**: اختر المنطقة `AWS Europe Central 1 (Frankfurt)`.
   > قاعدة الموقع الحالي اسمها `fafin_demo` من أيام التجربة. الاسم لا يؤثر على العمل، فلا تغيّره.
3. من **Connect** اختر القاعدة، وأوقف خيار *Connection pooling*، وانسخ الرابط. شكله:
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
3. أدخل القيم المطلوبة:
   - `DATABASE_URL`: رابط Neon من الخطوة 1.
   - `INITIAL_ADMIN_PASSWORD`: كلمة مرور قوية لأول دخول لحساب `admin` (لقاعدة جديدة فقط، ويُطلب تغييرها).
4. **Apply**. أول بناء يستغرق نحو 10 دقائق. بعدها يكون الرابط مثل: `https://fafin-school.onrender.com`

## الحسابات
لا تُكتب أي كلمة مرور في هذا المستودع. تدخل الإدارة بكلمة مرورها، وتعيد كلمات مرور بقية الحسابات من **المستخدمون ← إعادة تعيين كلمة المرور**.

> كلمات المرور القديمة التي ظهرت في المستودع تُغلق تلقائياً عند النشر (`server/scripts/close-published-passwords.ts`)، ولا يقبلها النظام لأي حساب.
> وضع التجربة (`DEMO_MODE`) يعمل على الجهاز المحلي فقط، وتتجاهله المنصة المنشورة.

## حدود الخطة المجانية
- تتوقف الخدمة بعد 15 دقيقة دون زيارات، وأول فتح بعدها يستغرق نحو دقيقة.
- المرفقات محفوظة في قاعدة البيانات (Neon)، فلا تضيع مع إعادة النشر.
- Neon المجانية: 0.5 GB، وتمتلئ مع كثرة المرفقات والتلاوات.

## التحديث لاحقاً
أي `git push` إلى `main` يعيد النشر تلقائياً مع تطبيق الترحيلات الجديدة، دون المساس بالبيانات.
