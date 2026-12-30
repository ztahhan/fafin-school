/** ترجمة ملفات Excel حين تكون لغة المستخدم الإنجليزية. ما لا يوجد هنا (أسماء الأشخاص مثلاً) يبقى كما هو */
const LABELS: Record<string, string> = {
  'المادة': 'Subject', 'المعامل': 'Coefficient', 'المعدل السنوي': 'Annual average', 'المعدل العام': 'Overall average', 'الترتيب': 'Rank',
  'كشف العلامات': 'Transcript', 'رقم الطالب': 'Student number', 'اسم الطالب': 'Student name', 'النتيجة': 'Result', 'ناجح': 'Pass', 'راسب': 'Fail',
  'النتائج': 'Results', 'إحصائيات المواد': 'Subject statistics', 'المتوسط': 'Average', 'نسبة النجاح': 'Pass rate', 'نسبة النجاح %': 'Pass rate %', 'الأعلى': 'Highest', 'الأدنى': 'Lowest',
  'الحضور والغياب': 'Attendance', 'تقرير الحضور والغياب': 'Attendance report', 'الاسم': 'Name', 'الصف': 'Grade', 'حضور': 'Present', 'غياب': 'Absent', 'تأخر': 'Late', 'مبرر': 'Excused', 'نسبة الحضور %': 'Attendance rate %',
  'أداء الأساتذة': 'Teacher performance', 'تقرير أداء الأساتذة': 'Teacher performance report', 'الأستاذ': 'Teacher', 'الاختصاص': 'Specialization', 'عدد الإسنادات': 'Assignments', 'حصص أسبوعية': 'Weekly periods',
  'تقييمات مسودة': 'Draft assessments', 'بانتظار الاعتماد': 'Awaiting approval', 'معتمدة': 'Approved', 'الواجبات': 'Homework', 'جلسات حضور': 'Attendance sessions', 'متوسط علامات الطلاب %': "Students' average %", 'المواد والصفوف': 'Subjects and grades',
  'أداء المواد': 'Subject performance', 'تقرير أداء المواد (العلامات المعتمدة)': 'Subject performance report (approved marks)', 'عدد الطلاب': 'Number of students',
  'تقرير الواجبات': 'Homework report', 'الواجب': 'Homework', 'موعد التسليم': 'Due date', 'الطلاب': 'Students', 'سلّموا': 'Handed in', 'متأخر': 'Late', 'لم يسلّم': 'Not handed in', 'نسبة الإنجاز %': 'Completion rate %',
  'الصفوف': 'Grades', 'السعة': 'Capacity', 'المواد': 'Subjects', 'مشرف الصف': 'Grade supervisor', 'الأكثر غياباً': 'Most absences', 'الطلاب الأكثر غياباً': 'Students with the most absences', 'الطالب': 'Student', 'عدد الغيابات': 'Absences',
  'التقرير الإداري': 'Administrative report',
  'تقرير-الحضور': 'attendance-report', 'أداء-الأساتذة': 'teacher-performance', 'أداء-المواد': 'subject-performance', 'تقرير-الواجبات': 'homework-report', 'التقرير-الإداري': 'administrative-report',
  'الفصل الأول': 'First semester', 'الفصل الثاني': 'Second semester', 'الفصل الثالث': 'Third semester',
  'اللغة العربية': 'Arabic', 'اللغة الإنجليزية': 'English', 'اللغة الفرنسية': 'French', 'الرياضيات': 'Mathematics', 'العلوم': 'Science', 'الفيزياء': 'Physics', 'الكيمياء': 'Chemistry', 'علم الأحياء': 'Biology',
  'الدراسات الاجتماعية': 'Social Studies', 'التربية الدينية': 'Religious Education', 'التربية الرياضية': 'Physical Education', 'التربية الفنية': 'Art', 'التربية الموسيقية': 'Music', 'المعلوماتية': 'Computer Science', 'الأخلاق والمهارات الحياتية': 'Ethics and Life Skills', 'الثقافة المالية': 'Financial Literacy', 'القرآن الكريم': 'Holy Quran',
  'لغة إنجليزية': 'English', 'لغة عربية': 'Arabic', 'لغة فرنسية': 'French', 'علوم': 'Science', 'دراسات اجتماعية': 'Social Studies', 'فيزياء': 'Physics', 'علم أحياء': 'Biology', 'رياضيات': 'Mathematics',
  'تربية دينية': 'Religious Education', 'تربية فنية وموسيقية': 'Art and Music', 'معلوماتية': 'Computer Science', 'تربية رياضية': 'Physical Education', 'كيمياء': 'Chemistry',
};
for (const [ar, en] of [['التأسيس', 'Foundation'], ['البناء', 'Building'], ['التمكين', 'Empowerment']]) ['الأول', 'الثاني', 'الثالث'].forEach((o, i) => { LABELS[ar] = en; LABELS[`المستوى ${o}`] = `Level ${i + 1}`; LABELS[`${ar} — المستوى ${o}`] = `${en} — Level ${i + 1}`; });
['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس'].forEach((o, i) => (LABELS[`الصف ${o}`] = `Grade ${i + 1}`));
Object.assign(LABELS, { 'مرحلة بناء': 'Building Stage', 'الشعبة الصباحية': 'Morning section', 'الشعبة المسائية': 'Evening section', 'الصباحية': 'Morning', 'المسائية': 'Evening' });
['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل'].forEach((c, i) => (LABELS[c] = 'ABCDEFGHIJKL'[i]));

const SEPARATORS = /( - | — |، | ?\(|\) ?|(?<=\S)-(?=\S))/;

export function excelEn(text: string): string {
  if (LABELS[text]) return LABELS[text];
  let m: RegExpExecArray | null;
  if ((m = /^كشف علامات الطالب: ([\s\S]*)$/.exec(text))) return `Transcript: ${m[1]}`;
  if ((m = /^كشف-علامات-([\s\S]*)$/.exec(text))) return `transcript-${m[1]}`;
  if ((m = /^نتائج-([\s\S]*)$/.exec(text))) return `results-${excelEn(m[1])}`;
  if ((m = /^نتائج ([\s\S]*)$/.exec(text))) return `Results: ${excelEn(m[1])}`;
  if ((m = /^(?:مجموعة|شعبة|الشعبة) ([\s\S]*)$/.exec(text))) return `Section ${excelEn(m[1])}`;
  if ((m = /^من (\S+) إلى (\S+)$/.exec(text))) return `${m[1]} to ${m[2]}`;
  if ((m = /^(\d+) من (\d+)$/.exec(text))) return `${m[1]} of ${m[2]}`;
  const parts = text.split(SEPARATORS);
  return parts.length === 1 ? text : parts.map((p, i) => (i % 2 ? (p === '، ' ? ', ' : p) : p && excelEn(p))).join('');
}
