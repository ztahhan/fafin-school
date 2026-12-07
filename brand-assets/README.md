# الهوية البصرية لتطبيقات مدرسة فافين (Brand Assets)

نظام أيقونات موحّد مبني حول **شعار المدرسة الأصلي دون أي تعديل** (`source/fafin-symbol.svg`، نسخة مطابقة من
`web/public/brand/symbol.svg`). كل تطبيق يتميّز بلون أساسي مختلف **ورمز مختلف في شكل الأيقونة نفسها**:

| التطبيق | الاسم | اللون | الرمز | الحالة |
|---|---|---|---|---|
| أولياء الأمور | مدرسة فافين – أولياء الأمور | أزرق | ولي أمر مع طفل (متابعة ورعاية) | مطبّقة على `mobile/` |
| المعلمون | مدرسة فافين – المعلمون | أخضر | كتاب مفتوح وقلم (تعليم وعمل أكاديمي) | مطبّقة على `mobile-teachers/` |
| الإدارة | مدرسة فافين – الإدارة | كحلي مع لمسات ذهبية | درع إداري يحمل مبنى المدرسة | جاهزة للاستخدام المستقبلي (الإدارة تستخدم منصة الويب حالياً) |

التصميم: خلفية متدرجة بلون التطبيق، لوحة بيضاء دائرية تحمل الشعار، وشارة دائرية بلون التطبيق تحمل الرمز.
الشارة كبيرة بما يكفي لتمييز التطبيق حتى عند التصغير على شاشة الهاتف.

## المحتوى
```
source/fafin-symbol.svg          الشعار الأصلي (دون تعديل)
app-icons/<parents|teachers|admin>/
  svg/icon.svg                   الأيقونة الكاملة (مربع بزوايا دائرية)
  svg/icon-round.svg             الأيقونة الدائرية
  svg/icon-square-play-store.svg للمتجر
  svg/adaptive-background.svg    طبقة الخلفية (Android Adaptive Icon، شبكة 108dp)
  svg/adaptive-foreground.svg    طبقة الشعار والرمز (ضمن المنطقة الآمنة 66dp)
  svg/adaptive-monochrome.svg    طبقة أحادية اللون لأيقونات أندرويد 13 «ذات السمة»
  png/play-store-512.png, icon-1024.png, icon-round-1024.png, adaptive-*-432.png
  android/res/mipmap-*/          كل الكثافات (mdpi → xxxhdpi) + mipmap-anydpi-v26
preview/app-icons-preview.png    معاينة الأيقونات الثلاث
```

## إعادة التوليد
```powershell
cd brand-assets
npm install
npm run build
```
يعيد توليد كل الملفات ويطبّق أيقونة أولياء الأمور على `mobile/android` وأيقونة المعلمين على `mobile-teachers/android`.
لتعديل الألوان أو الرموز: مصفوفة `APPS` و`GLYPHS` في `build-icons.mjs`.
