import type { L } from './site-content';

/**
 * أوراق العمل المجانية. الملفات في public/worksheets/<المجموعة>/<الورقة>.pdf ومعاينتها .webp بالاسم نفسه،
 * ويولّدها brand-assets/harf/worksheets.mjs من هذه القوائم. all.pdf هو الكتيب كاملاً.
 */
export type SheetKey = 'letters' | 'english-letters' | 'numbers' | 'times-tables' | 'coloring';
export const SHEET_KEYS: SheetKey[] = ['letters', 'english-letters', 'numbers', 'times-tables', 'coloring'];
export interface Sheet { id: string; ar: string; en: string }
export interface LetterSheet extends Sheet { c: string; words: [string, string, string]; join: boolean }

const l = (id: string, c: string, ar: string, words: [string, string, string], join = true): LetterSheet => ({ id, c, ar: `حرف ${ar}`, en: `Letter ${id[0].toUpperCase()}${id.slice(1).split('-')[0]} (${c})`, words, join });
/** الكلمات: الحرف في أولها ثم وسطها ثم آخرها */
export const LETTERS: LetterSheet[] = [
  l('alif', 'ا', 'الألف', ['أرنب', 'باب', 'عصا'], false), l('baa', 'ب', 'الباء', ['بيت', 'حبل', 'كتاب']), l('taa', 'ت', 'التاء', ['تفاح', 'كتاب', 'بيت']), l('thaa', 'ث', 'الثاء', ['ثعلب', 'كثير', 'مثلث']),
  l('jeem', 'ج', 'الجيم', ['جمل', 'شجرة', 'ثلج']), l('haa', 'ح', 'الحاء', ['حصان', 'بحر', 'ملح']), l('khaa', 'خ', 'الخاء', ['خروف', 'نخلة', 'بطيخ']), l('dal', 'د', 'الدال', ['دب', 'مدرسة', 'ولد'], false),
  l('dhal', 'ذ', 'الذال', ['ذئب', 'حذاء', 'قنفذ'], false), l('raa', 'ر', 'الراء', ['رمان', 'كرة', 'قمر'], false), l('zay', 'ز', 'الزاي', ['زرافة', 'غزال', 'خبز'], false), l('seen', 'س', 'السين', ['سمك', 'مسجد', 'شمس']),
  l('sheen', 'ش', 'الشين', ['شمس', 'مشط', 'ريش']), l('saad', 'ص', 'الصاد', ['صندوق', 'عصفور', 'مقص']), l('daad', 'ض', 'الضاد', ['ضفدع', 'أخضر', 'بيض']), l('taa-heavy', 'ط', 'الطاء', ['طائرة', 'بطة', 'مشط']),
  l('zaa', 'ظ', 'الظاء', ['ظرف', 'نظارة', 'حافظ']), l('ayn', 'ع', 'العين', ['عنب', 'لعبة', 'إصبع']), l('ghayn', 'غ', 'الغين', ['غيمة', 'ببغاء', 'صمغ']), l('faa', 'ف', 'الفاء', ['فيل', 'سفينة', 'خروف']),
  l('qaf', 'ق', 'القاف', ['قلم', 'بقرة', 'طبق']), l('kaf', 'ك', 'الكاف', ['كتاب', 'سكر', 'سمك']), l('lam', 'ل', 'اللام', ['ليمون', 'قلم', 'جبل']), l('meem', 'م', 'الميم', ['موز', 'نملة', 'قلم']),
  l('noon', 'ن', 'النون', ['نجمة', 'عنب', 'عين']), l('ha', 'ه', 'الهاء', ['هلال', 'نهر', 'وجه']), l('waw', 'و', 'الواو', ['وردة', 'موز', 'دلو'], false), l('yaa', 'ي', 'الياء', ['يد', 'سيارة', 'كرسي']),
];
/** كلمة لكل حرف يُسمع صوته فيها بوضوح. حرف X وحده في آخر كلمته، لأن الطفل لا يلقاه في أول كلمة يعرفها */
export const ENGLISH = ([
  ['apple', 'تفاحة'], ['ball', 'كرة'], ['cat', 'قطة'], ['dog', 'كلب'], ['egg', 'بيضة'], ['fish', 'سمكة'], ['grapes', 'عنب'], ['house', 'بيت'], ['insect', 'حشرة'], ['jam', 'مربى'], ['kite', 'طائرة ورقية'], ['lemon', 'ليمون'], ['moon', 'قمر'],
  ['nest', 'عش'], ['orange', 'برتقالة'], ['pen', 'قلم'], ['queen', 'ملكة'], ['rabbit', 'أرنب'], ['sun', 'شمس'], ['tree', 'شجرة'], ['umbrella', 'مظلة'], ['van', 'شاحنة صغيرة'], ['water', 'ماء'], ['box', 'صندوق'], ['yo-yo', 'يويو'], ['zebra', 'حمار وحشي'],
] as [string, string][]).map(([word, meaning], i) => { const id = String.fromCharCode(97 + i), U = id.toUpperCase(); return { id, word, meaning, ar: `حرف ${U} ${id}`, en: `Letter ${U} ${id} (${word})` }; });
const N: [string, string][] = [['واحد', 'One'], ['اثنان', 'Two'], ['ثلاثة', 'Three'], ['أربعة', 'Four'], ['خمسة', 'Five'], ['ستة', 'Six'], ['سبعة', 'Seven'], ['ثمانية', 'Eight'], ['تسعة', 'Nine'], ['عشرة', 'Ten']];
export const NUMBERS = N.map(([ar, en], i) => ({ id: String(i + 1), n: i + 1, word: ar, ar: `الرقم ${i + 1}`, en: `Number ${i + 1} (${en})` }));
export const TABLES: Sheet[] = [
  { id: 'chart', ar: 'جدول الضرب كاملاً', en: 'Full times table chart' }, { id: 'blank', ar: 'جدول الضرب فارغاً', en: 'Blank times table grid' },
  ...N.map((_, i) => ({ id: String(i + 1), ar: `جدول ضرب ${i + 1}`, en: `${i + 1} times table` })),
];
export const COLORING: Sheet[] = [
  ['nuqta', 'نقطة تلعب', 'Nuqta, the Harf dot'], ['house', 'بيت من الأشكال', 'A house made of shapes'], ['apple', 'تفاحة', 'Apple'], ['banana', 'موز', 'Banana'], ['orange', 'برتقالة', 'Orange'], ['grapes', 'عنب', 'Grapes'],
  ['watermelon', 'بطيخ', 'Watermelon'], ['strawberry', 'فراولة', 'Strawberry'], ['pear', 'كمثرى', 'Pear'], ['mango', 'مانجو', 'Mango'], ['pineapple', 'أناناس', 'Pineapple'], ['pomegranate', 'رمان', 'Pomegranate'],
].map(([id, ar, en]) => ({ id, ar, en }));
export const ITEMS: Record<SheetKey, Sheet[]> = { letters: LETTERS, 'english-letters': ENGLISH, numbers: NUMBERS, 'times-tables': TABLES, coloring: COLORING };
export const file = (k: SheetKey, id: string, ext: 'pdf' | 'webp' = 'pdf') => `/worksheets/${k}/${id}.${ext}`;

const b = (ar: string, en: string): L => ({ ar, en });
export interface SheetPage { name: L; title: L; description: L; h1: L; intro: L; tone: string; age: L; use: L[]; subject: 'arabic' | 'math' | 'english' }
export const SHEETS: Record<SheetKey, SheetPage> = {
  letters: {
    name: b('أوراق الحروف العربية', 'Arabic alphabet worksheets'), tone: 'bg-mint', subject: 'arabic', age: b('من 5 إلى 7 سنوات', 'Ages 5 to 7'),
    title: b('أوراق عمل الحروف العربية للأطفال PDF مجاناً للطباعة | منصة حرف', 'Free Arabic alphabet worksheets PDF to print | HARF'),
    description: b('28 ورقة عمل مجانية للحروف العربية: تتبع الحرف، وأشكاله في أول الكلمة ووسطها وآخرها، ولعبة البحث عن الحرف. ملفات PDF جاهزة للطباعة.', '28 free Arabic letter worksheets: trace the letter, its shapes at the start, middle and end of a word, and a find-the-letter game. PDF files ready to print.'),
    h1: b('أوراق عمل الحروف العربية، ورقة لكل حرف', 'Arabic alphabet worksheets, one page for every letter'),
    intro: b('يلوّن الطفل الحرف، ثم يتتبعه، ثم يراه في أول الكلمة ووسطها وآخرها، ثم يبحث عنه بين حروف تشبهه.', 'Children colour the letter, trace it, see it at the start, middle and end of a word, then look for it among similar letters.'),
    use: [
      b('ابدأ بصوت الحرف قبل كتابته: قل «بَـ» واسأل عن كلمة تبدأ به.', 'Start with the sound before writing: say “ba” and ask for a word that begins with it.'),
      b('ورقة واحدة في اليوم تكفي. حرف يتقنه الطفل أفضل من ثلاثة ينساها.', 'One page a day is enough. One letter that stays is better than three that are forgotten.'),
      b('يمرر إصبعه على الحرف مرة، ثم يتتبعه بالقلم من اليمين إلى اليسار.', 'Let the child follow the letter with a finger once, then trace it with a pencil from right to left.'),
    ],
  },
  'english-letters': {
    name: b('أوراق الحروف الإنجليزية', 'English alphabet worksheets'), tone: 'bg-sun', subject: 'english', age: b('من 5 إلى 8 سنوات', 'Ages 5 to 8'),
    title: b('أوراق عمل الحروف الإنجليزية للأطفال PDF مجاناً للطباعة | منصة حرف', 'Free English alphabet worksheets for Arabic speakers, PDF | HARF'),
    description: b('26 ورقة عمل مجانية للحروف الإنجليزية: الحرف الكبير والصغير، وكلمة مرسومة مع معناها بالعربية، ولعبة البحث عن الحرف. ملفات PDF جاهزة للطباعة.', '26 free English letter worksheets with instructions in Arabic: trace the capital and small letter, learn a word with its meaning, and find the letter. PDF.'),
    h1: b('أوراق عمل الحروف الإنجليزية، ورقة لكل حرف', 'English alphabet worksheets, one page for every letter'),
    intro: b('يلوّن الطفل الحرف الكبير والصغير، ثم يتتبعهما على أسطر الكتابة الإنجليزية، ويتعلم كلمة مع رسمتها ومعناها بالعربية.', 'Children colour the capital and the small letter, trace both on English handwriting lines, and learn a word with its picture and its meaning in Arabic.'),
    use: [
      b('قل صوت الحرف لا اسمه فقط: في ball نسمع صوتاً قصيراً في أول الكلمة، فاطلب كلمة أخرى تبدأ به.', 'Say the sound, not only the name: ball begins with a short sound, so ask for another word that starts with it.'),
      b('ذكّره بالاتجاه: الإنجليزية من اليسار إلى اليمين. ضع نقطة ملوّنة في أول السطر من اليسار ليبدأ منها.', 'Remind your child of the direction: English goes from left to right. Put a coloured dot at the left end of the line as a starting point.'),
      b('لا تعلّمه b وd في اليوم نفسه. أتقنا الأول، ثم انتقلا إلى الثاني بعد أيام.', 'Do not teach b and d on the same day. Learn the first one well, then move to the second a few days later.'),
    ],
  },
  numbers: {
    name: b('أوراق الأرقام', 'Number worksheets'), tone: 'bg-sun', subject: 'math', age: b('من 4 إلى 6 سنوات', 'Ages 4 to 6'),
    title: b('أوراق عمل الأرقام من 1 إلى 10 للأطفال PDF مجاناً | منصة حرف', 'Free number worksheets 1 to 10 in Arabic, PDF to print | HARF'),
    description: b('10 أوراق عمل مجانية للأرقام من 1 إلى 10: عدّ وتلوين وتتبع الرقم بشكليه 3 و٣ وكتابة اسمه. ملفات PDF جاهزة للطباعة.', '10 free worksheets for numbers 1 to 10: count, colour, trace the number in both forms used in Arabic, and write its name. PDF files ready to print.'),
    h1: b('أوراق عمل الأرقام من 1 إلى 10', 'Number worksheets from 1 to 10'),
    intro: b('يعدّ الطفل ثماراً ويلوّنها، ثم يتتبع الرقم بالشكلين المستعملين في بلادنا، ثم يكتب اسمه.', 'Children count and colour fruit, trace the number in both forms used in Arabic-speaking countries, then trace its name.'),
    use: [
      b('ضع أمامه العدد نفسه من الأزرار قبل أن يمسك القلم.', 'Put the same number of buttons in front of your child before the pencil comes out.'),
      b('اطلب منه أن يلمس كل ثمرة وهو يعدّها، حتى لا يعدّ واحدة مرتين.', 'Ask your child to touch each fruit while counting, so none is counted twice.'),
      b('بعد الورقة ابحثا عن الرقم في البيت: على الساعة أو الباب أو الهاتف.', 'After the page, look for the number at home: on the clock, the door or the phone.'),
    ],
  },
  'times-tables': {
    name: b('أوراق جدول الضرب', 'Times table worksheets'), tone: 'bg-sun', subject: 'math', age: b('من 8 إلى 9 سنوات', 'Ages 8 to 9'),
    title: b('جدول الضرب للأطفال PDF للطباعة مع تمارين مجاناً | منصة حرف', 'Free times table worksheets PDF to print, 1 to 10 | HARF'),
    description: b('جدول الضرب كاملاً وفارغاً، وورقة تمارين لكل جدول من 1 إلى 10: مجموعات مرسومة، وعمليات، وعدد ناقص. ملفات PDF مجانية للطباعة.', 'A full and a blank times table, and a practice page for each table from 1 to 10: drawn groups, sums and missing numbers. Free PDF files to print.'),
    h1: b('جدول الضرب للطباعة، مع ورقة تمارين لكل جدول', 'Printable times tables, with a practice page for each table'),
    intro: b('يرى الطفل معنى الضرب في مجموعات متساوية، ثم يكمل الجدول، ثم يبحث عن العدد الناقص.', 'Children see multiplication as equal groups, complete the table, then look for the missing number.'),
    use: [
      b('ابدأ بجداول 2 و5 و10، فأنماطها أوضح.', 'Begin with the 2, 5 and 10 times tables, because their patterns are easiest to see.'),
      b('علّق الجدول الكامل قرب مكتبه، ودعه ينظر إليه حين ينسى.', 'Hang the full chart near the desk and let your child look at it when needed.'),
      b('أعد الورقة نفسها بعد ثلاثة أيام. التذكر بعد مدة يثبّت الحفظ.', 'Repeat the same page three days later. Remembering after a gap makes it stick.'),
    ],
  },
  coloring: {
    name: b('أوراق التلوين', 'Colouring pages'), tone: 'bg-mint', subject: 'arabic', age: b('من 4 إلى 7 سنوات', 'Ages 4 to 7'),
    title: b('رسومات تلوين للأطفال مع أسمائها بالعربية PDF مجاناً | منصة حرف', 'Free colouring pages with Arabic words, PDF to print | HARF'),
    description: b('12 ورقة تلوين مجانية للأطفال: فواكه وأشكال، ومع كل رسمة اسمها بالعربية ليتتبعه الطفل ويكتبه. ملفات PDF جاهزة للطباعة.', '12 free colouring pages for children: fruit and shapes, each with its Arabic name to trace and write. PDF files ready to print.'),
    h1: b('أوراق تلوين مع الكلمة العربية', 'Colouring pages with the Arabic word'),
    intro: b('رسمة كبيرة بخطوط واضحة، وتحتها اسمها ليتتبعه الطفل. يلوّن ويتعلم كلمة في الوقت نفسه.', 'One large drawing with clear lines, and its Arabic name below to trace. Children colour and learn a word at the same time.'),
    use: [
      b('اسأله عن الرسمة قبل التلوين: ما اسمها؟ ما لونها؟ أين نراها؟', 'Ask about the picture first: what is it called, what colour is it, where do we see it?'),
      b('دعه يختار ألوانه، حتى لو كانت التفاحة زرقاء.', 'Let your child choose the colours, even if the apple turns out blue.'),
      b('التلوين تدريب لليد على الإمساك بالقلم قبل الكتابة.', 'Colouring trains the hand to hold a pencil before writing.'),
    ],
  },
};
