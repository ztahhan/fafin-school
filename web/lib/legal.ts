/**
 * نصوص الخصوصية والشروط وحذف الحساب، للموقع ولتطبيق أندرويد معاً. تصف ما يفعله النظام فعلاً.
 * الاسم القانوني والمدد وسياسة الاسترداد والقانون المطبق تنتظر قرار الإدارة ومراجعة قانونية، ولا تُكتب هنا قبل ذلك.
 */
export type LegalDoc = { title: string; intro: string; updated: string; sections: [string, string[]][] };
const UPDATED = '2026-12-30';

export const LEGAL: Record<'privacy' | 'terms' | 'deletion', { ar: LegalDoc; en: LegalDoc }> = {
  privacy: {
    ar: { title: 'سياسة الخصوصية', updated: UPDATED, intro: 'تشرح هذه الصفحة البيانات التي تعالجها منصة حرف التعليمية في الموقع harfp.online وفي تطبيق «حرف» لأندرويد. للأسئلة: info@harfp.online.', sections: [
      ['من يستخدم التطبيق', ['التطبيق للبالغين: الإدارة والمعلمون وأولياء الأمور. لا ينشئ الأطفال حسابات ولا يدخلون التطبيق.', 'تعالج المنصة مع ذلك بيانات تعليمية لأطفال (الصفوف المفتوحة الآن من 6 إلى 9 سنوات)، يضيفها ولي الأمر أو الإدارة لتقديم الدروس.']],
      ['البيانات التي نعالجها', ['حساب البالغ: الاسم، واسم المستخدم، والهاتف، والبريد الإلكتروني، وكلمة مرور مشفّرة لا نستطيع قراءتها. وقد يُسجل لولي الأمر العنوان والمهنة.', 'الطفل: الاسم، وتاريخ الميلاد، والجنس، والصف، والحضور، والعلامات، والواجبات، والاختبارات، والملاحظات، والشهادات. وقد تُسجل بيانات اختيارية مثل ملاحظة صحية يذكرها ولي الأمر لسلامة الطفل.', 'الرسائل والمرفقات بين ولي الأمر والمعلم والإدارة.', 'صور الواجبات وملفاتها التي يرفعها ولي الأمر، ويراها معلم المادة والإدارة فقط.', 'الاشتراكات والفواتير والدفعات، وصورة إثبات التحويل إن دفعت به، ويراها من يراجع الدفعات في الإدارة. لا نستقبل أرقام البطاقات ولا نحفظها.', 'المعلم: بيانات عقده ومستحقاته. وإن ربط حساب Google أو Zoom نحفظ بريد الحساب ومفتاح ربط مشفّراً نستعمله لإنشاء اجتماعات حصصه وإدارتها فقط، ويحذفه إلغاء الربط.', 'سجل أمان فيه العمليات المهمة ووقتها وعنوان الشبكة (IP).', 'رمز إشعارات الجهاز إن فعّلت الإشعارات في التطبيق.', 'تسجيل صوتي لتلاوة الطفل، من الموقع فقط وبعد موافقة ولي الأمر، ويمكن سحبها.']],
      ['لماذا', ['لتقديم الدروس ومتابعة الطفل، والتواصل معك، وإدارة الاشتراك، وحماية الحسابات.', 'لا نبيع البيانات، ولا نعرض إعلانات في التطبيق، ولا نتتبعك في تطبيقات أخرى، ولا نستعمل بيانات الأطفال لتدريب نماذج ذكاء اصطناعي.', 'رسائل العروض تصلك فقط إن وافقت عليها، وتستطيع إيقافها من صفحة الحساب.']],
      ['من يراها', ['يرى ولي الأمر أبناءه فقط، ويرى المعلم طلاب صفوفه فقط، وترى الإدارة ما تحتاجه للعمل. الخادم هو من يطبق ذلك.', 'تعالج البيانات لأجلنا شركات تقنية: Render للاستضافة، وNeon لقاعدة البيانات، وResend وHostinger للبريد، وZoom وGoogle Meet للحصص المباشرة، وGoogle لإشعارات أندرويد وللشراء عبر المتجر عند تفعيلهما.', 'رقم الشهادة يفتح صفحة تحقق عامة تعرض صحة الشهادة.']],
      ['إشعارات الهاتف', ['نص الإشعار عام ولا يتضمن اسم الطالب ولا علاماته. التفاصيل تظهر بعد فتح التطبيق وتسجيل الدخول.']],
      ['الحصص المباشرة', ['لا تسجل المنصة الحصص. تُدار الحصص عبر Zoom أو Google Meet بحسب المعلم، وتخضع أيضاً لسياسة خصوصية الخدمة المستعملة.']],
      ['ما يُحفظ على هاتفك', ['رمز الدخول واللغة في مخزن أندرويد المشفّر. لا يحفظ التطبيق سجلات الطلاب على الجهاز. الملف الذي تفتحه يُنزّل مؤقتاً ويُحذف عند تسجيل الخروج.']],
      ['الأذونات', ['الإنترنت، وحالة الشبكة، والإشعارات (اختياري). لا يطلب التطبيق الموقع الجغرافي ولا الكاميرا ولا الميكروفون ولا جهات الاتصال.']],
      ['الأمان', ['ينتقل كل شيء عبر اتصال مشفّر (HTTPS). تستطيع الإدارة إنهاء جلسات أي حساب، وتغيير كلمة المرور يُخرج الأجهزة الأخرى.']],
      ['مدة الحفظ', ['تبقى البيانات ما دام الحساب قائماً. بعد المحو تبقى الفواتير وسجلات الدراسة بلا هوية. تُحذف روابط استعادة كلمة المرور خلال 30 يوماً.']],
      ['حقوقك', ['من التطبيق أو الموقع، في صفحة إعدادات الحساب: نزّل نسخة من بياناتك، أو أوقف الإشعارات، أو اطلب حذف الحساب. لتصحيح بيانات راسلنا على info@harfp.online.']],
    ] },
    en: { title: 'Privacy policy', updated: UPDATED, intro: 'This page explains the data that Harf Educational Platform processes on harfp.online and in the Harf app for Android. Questions: info@harfp.online.', sections: [
      ['Who uses the app', ['The app is for adults: administrators, teachers and parents. Children do not create accounts and do not sign in to the app.', 'The platform does process educational data about children (the grades open now are for ages 6 to 9), added by a parent or the administration in order to teach them.']],
      ['Data we process', ['Adult account: name, username, phone, email and an encrypted password that we cannot read. A parent’s address and occupation may also be recorded.', 'Child: name, date of birth, gender, level, attendance, grades, homework, exams, notes and certificates. Optional details may be recorded, such as a health note a parent gives for the child’s safety.', 'Messages and attachments between parents, teachers and the administration.', 'Homework photos and files a parent uploads, seen only by the subject teacher and the administration.', 'Subscriptions, invoices and payments, and the image of a transfer if you pay that way, seen by the staff who review payments. We do not receive or store card numbers.', 'Teachers: contract and pay details. If a teacher links a Google or Zoom account, we store its email and an encrypted connection key, used only to create and manage their lesson meetings and deleted when the account is unlinked.', 'A security log of important actions with their time and network (IP) address.', 'A device notification token, if you turn on notifications in the app.', 'Voice recordings of a child’s recitation, on the website only and after a parent agrees. Consent can be withdrawn.']],
      ['Why', ['To teach and follow the child’s progress, contact you, manage the subscription and protect accounts.', 'We do not sell data, show ads in the app, track you across other apps or use children’s data to train AI models.', 'Offers are sent only if you agree, and you can stop them on the account page.']],
      ['Who sees it', ['A parent sees only their own children, a teacher sees only the students of their levels, and the administration sees what it needs to work. The server enforces this.', 'Technology companies process data for us: Render (hosting), Neon (database), Resend and Hostinger (email), Zoom and Google Meet (live lessons), and Google for Android notifications and store purchases once those are enabled.', 'A certificate number opens a public page that shows whether the certificate is valid.']],
      ['Phone notifications', ['Notification text is general and never includes the student’s name or grades. Details appear after you open the app and sign in.']],
      ['Live lessons', ['The platform does not record lessons. Lessons run on Zoom or Google Meet, depending on the teacher, and are also subject to that service’s privacy policy.']],
      ['What stays on your phone', ['The sign-in token and language, in Android’s encrypted storage. The app does not store student records on the device. A file you open is downloaded temporarily and deleted when you sign out.']],
      ['Permissions', ['Internet, network state and notifications (optional). The app does not ask for location, camera, microphone or contacts.']],
      ['Security', ['Everything travels over an encrypted connection (HTTPS). The administration can end the sessions of any account, and changing the password signs other devices out.']],
      ['How long we keep it', ['Data is kept while the account exists. After erasure, invoices and study records remain without an identity. Password-reset links are deleted within 30 days.']],
      ['Your rights', ['In the app or on the website, under account settings: download a copy of your data, turn off notifications, or ask for your account to be deleted. To correct data, write to info@harfp.online.']],
    ] },
  },
  terms: {
    ar: { title: 'شروط الاستخدام', updated: UPDATED, intro: 'تنطبق على موقع منصة حرف التعليمية وتطبيق «حرف». باستخدامك لهما توافق على ما يلي.', sections: [
      ['الخدمة', ['تعليم عن بعد للأطفال في صفوف حرف (المفتوحة الآن من 6 إلى 9 سنوات)، ومتابعته من ولي الأمر والمعلم والإدارة.', 'تصدر الشهادات عن المنصة ولا تمثل اعتماداً رسمياً من جهة حكومية.']],
      ['الحساب', ['الحساب للبالغين، وتنشئه الإدارة. لا تشارك كلمة المرور مع أحد، وأبلغنا إن شككت في استخدام غيرك لحسابك.', 'ولي الأمر مسؤول عن الإشراف على الطفل أثناء الحصص والاختبارات.']],
      ['الاشتراك والدفع', ['السعر والمدة كما في الفاتورة. الاشتراك الذي تصدره الإدارة لا يتجدد تلقائياً.', 'إن أُتيح الشراء عبر Google Play فتطبق عليه شروط المتجر، ويتجدد تلقائياً حتى تلغيه منه.']],
      ['السلوك', ['الاحترام واجب في الرسائل والحصص. لا يجوز تصوير الحصص أو تسجيلها أو نشر صور الأطفال.', 'يستطيع أي مستخدم الإبلاغ عن رسالة. للإدارة إخفاء المخالف وإيقاف الحساب.']],
      ['المحتوى', ['الدروس والمواد للاستعمال الشخصي ضمن المنصة، ولا يجوز بيعها أو إعادة نشرها.']],
      ['الخصومات والإحالات', ['مكافأة الإحالة رصيد داخل المنصة لا يُصرف نقداً، وتُستحق بعد دفعة فعلية.']],
      ['الحذف', ['تستطيع طلب حذف حسابك في أي وقت من صفحة إعدادات الحساب.']],
      ['التواصل', ['info@harfp.online أو support@harfp.online، والهاتف ‎+40 771 060 949.']],
    ] },
    en: { title: 'Terms of use', updated: UPDATED, intro: 'These terms apply to the Harf Educational Platform website and the Harf app. By using them you agree to the following.', sections: [
      ['The service', ['Remote teaching for children in the Harf grades (now open for ages 6 to 9), followed by parents, teachers and the administration.', 'Certificates are issued by the platform and are not an official government accreditation.']],
      ['Your account', ['Accounts are for adults and are created by the administration. Do not share your password, and tell us if you suspect someone else uses your account.', 'Parents are responsible for supervising the child during lessons and exams.']],
      ['Subscription and payment', ['The price and duration are those on the invoice. A subscription issued by the administration does not renew automatically.', 'If purchase through Google Play is offered, the store’s terms apply and it renews automatically until you cancel it there.']],
      ['Conduct', ['Messages and lessons must be respectful. Filming or recording lessons, or publishing pictures of children, is not allowed.', 'Any user can report a message. The administration may hide offending content and suspend an account.']],
      ['Content', ['Lessons and materials are for personal use within the platform. They may not be sold or republished.']],
      ['Discounts and referrals', ['A referral reward is credit inside the platform. It is not paid in cash and is earned after an actual payment.']],
      ['Deletion', ['You can ask for your account to be deleted at any time from account settings.']],
      ['Contact', ['info@harfp.online or support@harfp.online, phone ‎+40 771 060 949.']],
    ] },
  },
  deletion: {
    ar: { title: 'حذف حساب حرف وبياناته', updated: UPDATED, intro: 'لأصحاب حسابات منصة حرف التعليمية وتطبيق «حرف» لأندرويد.', sections: [
      ['من التطبيق', ['افتح «حسابي» ثم «إعدادات الحساب» ثم «طلب حذف حسابي».']],
      ['من الموقع', ['سجّل الدخول في harfp.online ثم افتح صفحة «حسابي» واختر طلب حذف الحساب.']],
      ['بلا دخول إلى الحساب', ['راسلنا على info@harfp.online من البريد المسجل في حسابك، واكتب اسم المستخدم. قد نتحقق من هويتك قبل المحو.']],
      ['ما يُمحى', ['الاسم، والهاتف، والبريد، والعنوان، وبقية بياناتك الشخصية، وإشعاراتك ورمز جهازك. ويُغلق الحساب.', 'تُمحى بيانات الطفل الشخصية وملاحظاته وتسجيلاته إن لم يكن له ولي أمر آخر على المنصة.']],
      ['ما يبقى', ['الفواتير والدفعات لأغراض محاسبية، وسجلات الدراسة، ونصوص المحادثات لدى الطرف الآخر، كلها دون اسمك أو وسائل التواصل معك في الحساب.']],
      ['متى', ['تراجع الإدارة كل طلب. تستطيع سحب الطلب قبل تنفيذه، ولا يمكن التراجع بعد المحو.']],
      ['اشتراك Google Play', ['حذف الحساب لا يلغي اشتراكاً اشتريته من المتجر. ألغه من Google Play أولاً.']],
    ] },
    en: { title: 'Delete your Harf account and data', updated: UPDATED, intro: 'For account holders of Harf Educational Platform and the Harf app for Android.', sections: [
      ['In the app', ['Open “My account”, then “Account settings”, then “Request account deletion”.']],
      ['On the website', ['Sign in at harfp.online, open the account page and request account deletion.']],
      ['Without signing in', ['Write to info@harfp.online from the email registered on your account and include your username. We may verify your identity before erasing anything.']],
      ['What is erased', ['Your name, phone, email, address and other personal data, your notifications and your device token. The account is closed.', 'The child’s personal data, notes and recordings are erased if the child has no other guardian on the platform.']],
      ['What remains', ['Invoices and payments for accounting, study records, and message text held by the other party, all without your name or contact details on the account.']],
      ['When', ['The administration reviews each request. You can withdraw it before it is carried out. Erasure cannot be undone.']],
      ['Google Play subscription', ['Deleting the account does not cancel a subscription bought in the store. Cancel it in Google Play first.']],
    ] },
  },
};
