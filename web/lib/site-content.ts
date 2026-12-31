import type { SiteGrade } from './site';

/**
 * محتوى صفحات الموقع التعريفية باللغتين. المحاور من خطة المنصة نفسها (server/prisma/curriculum)،
 * وعدد الحصص والشعب والأسعار تأتي حية من الخادم ولا تُكتب هنا.
 */
export type L = { ar: string; en: string };
const b = (ar: string, en: string): L => ({ ar, en });

export type SubjectKey = 'math' | 'arabic' | 'english' | 'quran';
export const SUBJECT_KEYS: SubjectKey[] = ['math', 'arabic', 'english', 'quran'];
const MATCH: Record<SubjectKey, RegExp> = { math: /رياض|math/i, arabic: /عربي|arabic/i, english: /نجليزي|english/i, quran: /قرآن|quran/i };
export const liveSubject = (g: SiteGrade | undefined, k: SubjectKey) => g?.subjects.find((s) => MATCH[k].test(s.name));
export const subjectOf = (name: string) => SUBJECT_KEYS.find((k) => MATCH[k].test(name));

export interface SubjectPage { name: L; title: L; description: L; h1: L; intro: L; tone: string; why: L[]; perGrade: L[]; lesson: [L, L][]; home: L[]; faq: [L, L][] }
export const SUBJECTS: Record<SubjectKey, SubjectPage> = {
  math: {
    name: b('الرياضيات', 'Mathematics'), tone: 'bg-sun',
    title: b('رياضيات للأطفال أونلاين من 4 إلى 12 سنة | منصة حرف التعليمية', 'Online maths lessons for children aged 4 to 12 | HARF'),
    description: b('حصص رياضيات مباشرة للأطفال من عمر 4 إلى 12 سنة: الجمع والطرح، والضرب، والكسور، وحل المسائل خطوة بخطوة مع معلم، ومتابعة واضحة للأهل.', 'Live online maths for children aged 4 to 12: adding and subtracting, multiplication, fractions and word problems, step by step with a teacher.'),
    h1: b('رياضيات للأطفال أونلاين، تبدأ بما تلمسه اليد', 'Online maths for children that starts with things they can touch'),
    intro: b('يعدّ الطفل أشياء من حوله أولاً، ثم يرسمها، ثم يكتبها أرقاماً. بهذا الترتيب يفهم لماذا يصح الجواب، ولا يكتفي بحفظه.', 'Children first count real things around them, then draw them, then write the numbers. In that order they understand why an answer is right instead of only memorising it.'),
    why: [
      b('كل عملية جديدة تبدأ بمثال من البيت أو السوق: أزرار في صحنين، أو ثمن سلعتين.', 'Every new operation starts with an example from home or the shop: buttons on two plates, or the price of two items.'),
      b('يشرح الطفل طريقته بصوته، فيرى المعلم أين اختلطت عليه الخطوة.', 'Children explain their method out loud, so the teacher sees exactly which step confused them.'),
      b('المسألة الكلامية تُقرأ على مهل: ما المعطى؟ وما المطلوب؟ ثم نحسب.', 'Word problems are read slowly: what do we know, what is asked, and only then we calculate.'),
    ],
    perGrade: [
      b('الجمع والطرح ضمن 10، وقراءة الساعة الكاملة، والقياس بالكف والخطوة.', 'Adding and subtracting within 10, telling the full hour, and measuring with hands and steps.'),
      b('الجمع مع الحمل والطرح مع الاستلاف حتى 100، ونصف الساعة وربعها، وحساب الباقي عند الشراء.', 'Adding and subtracting to 100 with carrying and borrowing, half and quarter hours, and working out change.'),
      b('الضرب جمعاً متكرراً، والقسمة توزيعاً بالتساوي، والقياس بالمسطرة، ومحيط الأشكال.', 'Multiplication as repeated addition, division as equal sharing, measuring with a ruler, and perimeter.'),
      b('الكسور وجدول الضرب حتى 10، ومسائل من خطوتين، ومساحة المستطيل.', 'Fractions, times tables to 10, two-step problems, and the area of a rectangle.'),
    ],
    lesson: [
      [b('نراجع', 'Review'), b('سؤال أو اثنان مما سبق، ليعرف المعلم من أين يكمل.', 'One or two questions on earlier work, so the teacher knows where to continue.')],
      [b('نجرّب', 'Try'), b('نشاط بأشياء قريبة من الطفل قبل كتابة أي رقم.', 'An activity with everyday objects before any number is written.')],
      [b('نحلّ', 'Solve'), b('تمارين متدرجة، يشرح فيها الطفل كيف وصل إلى الجواب.', 'Exercises that grow in difficulty, with the child explaining each answer.')],
    ],
    home: [
      b('اطلب من طفلك أن يعدّ الملاعق وهو يجهّز المائدة، ثم اسأله: كم ينقصنا؟', 'Ask your child to count the spoons while setting the table, then ask: how many more do we need?'),
      b('حين يخطئ، قل له: أرني كيف فكرت. الطريقة أهم من الجواب.', 'When an answer is wrong, say: show me how you thought about it. The method matters more than the answer.'),
      b('عشر دقائق كل يوم أنفع من ساعة في آخر الأسبوع.', 'Ten minutes a day helps more than one hour at the end of the week.'),
    ],
    faq: [
      [b('طفلي يحفظ جدول الضرب ولا يعرف متى يستعمله، ماذا نفعل؟', 'My child knows the times tables but not when to use them. What can we do?'), b('نعود إلى معنى الضرب: مجموعات متساوية. يرسم الطفل ثلاثة أطباق في كل منها خمس حبات، فيرى أن 3 × 5 هي 5 + 5 + 5، ثم ينتقل إلى المسألة.', 'We go back to what multiplication means: equal groups. The child draws three plates with five pieces each, sees that 3 × 5 is 5 + 5 + 5, and then moves to the word problem.')],
      [b('هل يحتاج إلى أدوات خاصة؟', 'Does my child need special equipment?'), b('لا. دفتر وقلم ومسطرة، وأشياء صغيرة للعد مثل الأزرار أو حبات الفاصولياء.', 'No. A notebook, a pencil, a ruler and small things to count, such as buttons or beans.')],
    ],
  },
  arabic: {
    name: b('اللغة العربية', 'Arabic'), tone: 'bg-mint',
    title: b('تعليم اللغة العربية للأطفال أونلاين من 4 إلى 12 سنة | منصة حرف', 'Online Arabic lessons for children aged 4 to 12 | HARF'),
    description: b('حصص عربية مباشرة للأطفال: قراءة الكلمات والنصوص، والإملاء، والتعبير، وأول القواعد، من عمر 4 إلى 12 سنة مع معلم ومتابعة للأهل.', 'Live online Arabic for children aged 4 to 12: reading words and texts, spelling, speaking and writing, and first grammar, with a teacher.'),
    h1: b('اللغة العربية للأطفال، من صوت الحرف إلى الفقرة', 'Arabic for children, from the sound of a letter to a full paragraph'),
    intro: b('يسمع الطفل الصوت، ثم يراه مكتوباً، ثم يقرأه في كلمة يعرفها. وحين تثبت القراءة تأتي الكتابة والتعبير والقواعد.', 'Children hear a sound, see it written, then read it inside a word they already know. Once reading is steady, writing, expression and grammar follow.'),
    why: [
      b('نفرّق بين الحركة القصيرة والمد مبكراً، لأن تطويل الصوت يغيّر المعنى.', 'We separate short vowels from long ones early, because length changes meaning in Arabic.'),
      b('يقرأ الطفل نصاً قصيراً ثم يحكيه بكلماته، فنعرف أنه فهم ولم يكتفِ بالنطق.', 'Children read a short text and retell it in their own words, so we know they understood and did not only pronounce it.'),
      b('الإملاء يأتي من كلمات قرأها الطفل، لا من قوائم غريبة عنه.', 'Spelling practice uses words the child has read, not unfamiliar lists.'),
    ],
    perGrade: [
      b('المد بالألف والواو والياء، والحروف المتصلة والمنفصلة، وأول جملة، ونص من ثلاث جمل.', 'Long vowels, connected and separate letters, a first sentence, and a text of three sentences.'),
      b('قراءة نص قصير وفهمه، والوقف عند علامات الترقيم، وأل الشمسية والقمرية.', 'Reading and understanding a short text, pausing at punctuation, and the sun and moon letters.'),
      b('الاسم والفعل والحرف، والجملة الاسمية والفعلية، وكتابة فقرة، والتاء المربوطة والمفتوحة.', 'Nouns, verbs and particles, the two sentence types, writing a paragraph, and the two forms of final “ta”.'),
      b('المفرد والمثنى والجمع، والضمائر المنفصلة، ورسالة شكر، وعناصر القصة.', 'Singular, dual and plural, pronouns, a thank-you letter, and the parts of a story.'),
    ],
    lesson: [
      [b('نسمع', 'Listen'), b('يبدأ الدرس بصوت أو قصة قصيرة قبل فتح النص.', 'The lesson opens with a sound or a short story before the text.')],
      [b('نقرأ', 'Read'), b('قراءة بصوت مسموع، ويصحّح المعلم النطق في وقته.', 'Reading aloud, with pronunciation corrected on the spot.')],
      [b('نكتب أو نحكي', 'Write or tell'), b('جملة أو رسم أو حكاية بكلمات الطفل.', 'A sentence, a drawing, or the story in the child’s own words.')],
    ],
    home: [
      b('اقرأ لطفلك بصوتك كل مساء ولو صفحة واحدة، واترك له آخر كلمة في السطر ليقرأها.', 'Read to your child every evening, even one page, and let them read the last word of each line.'),
      b('اطلب منه أن يكتب لك قائمة المشتريات، فالكتابة لغرض حقيقي أمتع.', 'Ask your child to write the shopping list. Writing for a real purpose is more fun.'),
      b('إن كنتم خارج بلد عربي، فخصصوا وقتاً ثابتاً للحديث بالعربية في البيت.', 'If you live outside an Arabic-speaking country, keep a fixed time for speaking Arabic at home.'),
    ],
    faq: [
      [b('طفلي يتكلم العربية ولا يقرؤها، من أين يبدأ؟', 'My child speaks Arabic but cannot read it. Where do we start?'), b('من أصوات الحروف والحركات، ثم الكلمات القصيرة. اذكر ذلك في طلب التسجيل، وتتفق الإدارة معك على الشعبة المناسبة بعد الحصة التجريبية.', 'With letter sounds and vowels, then short words. Mention it in the enrolment request, and the team will agree the right section with you after the trial lesson.')],
      [b('هل تُعلَّم بالفصحى أم بالعامية؟', 'Is it standard Arabic or a dialect?'), b('القراءة والكتابة بالفصحى المبسطة، ويستطيع الطفل أن يجيب كما يتكلم في بيته ثم يعيد جملته بالفصحى.', 'Reading and writing are in simple standard Arabic. Children may answer the way they speak at home, then repeat the sentence in standard Arabic.')],
    ],
  },
  english: {
    name: b('اللغة الإنجليزية', 'English'), tone: 'bg-brand-100',
    title: b('إنجليزي للأطفال أونلاين من 4 إلى 12 سنة | منصة حرف التعليمية', 'Online English lessons for children aged 4 to 12 | HARF'),
    description: b('حصص إنجليزية مباشرة للأطفال من عمر 4 إلى 12 سنة: أصوات الحروف، والقراءة الأولى، والتعريف بالنفس، والمحادثة اليومية، مع معلم ومتابعة للأهل.', 'Live online English for Arabic-speaking children aged 4 to 12: letter sounds, first reading, introducing yourself and everyday conversation.'),
    h1: b('الإنجليزية للأطفال، كلمة تُقال قبل أن تُحفظ', 'English for children: words to say before words to memorise'),
    intro: b('يتكلم الطفل في الحصة من الدقائق الأولى: يحيّي، ويسمّي، ويسأل. ثم يتعلم قراءة ما قاله وكتابته.', 'Children speak from the first minutes of the lesson: greeting, naming, asking. Then they learn to read and write what they said.'),
    why: [
      b('القراءة تبدأ بدمج الأصوات: c-a-t تصبح cat، فيقرأ الطفل كلمات لم يرها من قبل.', 'Reading starts by blending sounds: c-a-t becomes cat, so children can read words they have never seen.'),
      b('القاعدة تأتي بعد الجملة: يقول الطفل I am six مرات كثيرة، ثم نسمّي ما فعله.', 'Grammar comes after the sentence: children say “I am six” many times before we name the rule.'),
      b('يسأل المعلم بالإنجليزية البسيطة ويستعين بالعربية حين يحتاج الطفل إليها.', 'Lessons use simple English, with Arabic to help when a child needs it.'),
    ],
    perGrade: [
      b('قراءة كلمات من ثلاثة حروف بأصوات a وe وi القصيرة، والحديث عن اليوم.', 'Reading three-letter words with short a, e and i, and talking about the day.'),
      b('التعريف بالنفس والأسرة باستعمال am وis وare، والتعبير عما يحب، والجمع بحرف s.', 'Introducing yourself and your family with am, is and are, saying what you like, and plurals with s.'),
      b('العادات اليومية بالمضارع البسيط، والسؤال عن الوقت، ووصف مكان الأشياء، وقراءة نص قصير.', 'Daily routines in the present simple, asking the time, saying where things are, and reading a short text.'),
      b('ما يحدث الآن وما نفعله عادةً، ووصف الناس، ومحادثة الشراء، وفقرة من خمس جمل.', 'What is happening now and what we usually do, describing people, shopping talk, and a five-sentence paragraph.'),
    ],
    lesson: [
      [b('نتكلم', 'Speak'), b('سؤال وجواب ولعبة قصيرة بكلمات الدرس.', 'Question and answer and a short game with the new words.')],
      [b('نقرأ', 'Read'), b('كلمات أو جمل من نفس ما قيل قبل قليل.', 'Words or sentences taken from what was just said.')],
      [b('نستعمل', 'Use it'), b('بطاقة تعريف، أو سؤال لأحد أفراد الأسرة، أو جملة مكتوبة.', 'An “about me” card, a question for someone in the family, or a written sentence.')],
    ],
    home: [
      b('الصقا كلمات إنجليزية على أشياء البيت، وغيّراها كل أسبوع.', 'Put English word labels on things at home and change them every week.'),
      b('اسأل طفلك سؤالاً واحداً كل يوم بالإنجليزية، ولا تقاطعه لتصحيح كل خطأ.', 'Ask one question in English every day, and do not interrupt to correct every mistake.'),
      b('شاهدا مقطعاً قصيراً معاً، ثم اطلب منه ثلاث كلمات سمعها.', 'Watch one short clip together, then ask for three words your child heard.'),
    ],
    faq: [
      [b('طفلي لا يعرف أي كلمة إنجليزية، هل يستطيع أن يبدأ؟', 'My child knows no English at all. Can they start?'), b('نعم. اذكر ذلك في الطلب، لتتفق الإدارة معك على نقطة البداية بعد الحصة التجريبية.', 'Yes. Mention it in the request, and the team will agree the starting point with you after the trial lesson.')],
      [b('كم مرة في الأسبوع؟', 'How many lessons a week?'), b('العدد الحالي لكل صف ظاهر في صفحة الصف، ويأتي مباشرة من الخطة الدراسية.', 'The current number for each grade is on its page and comes straight from the study plan.')],
    ],
  },
  quran: {
    name: b('القرآن الكريم', 'The Holy Quran'), tone: 'bg-mint',
    title: b('تعليم القرآن الكريم للأطفال أونلاين من 4 إلى 12 سنة | منصة حرف', 'Online Quran lessons for children aged 4 to 12 | HARF'),
    description: b('حصص قرآن مباشرة للأطفال من عمر 4 إلى 12 سنة: قراءة صحيحة، وحفظ بحسب قدرة الطفل، ومراجعة منتظمة، وتجويد متدرج مع معلم.', 'Live online Quran lessons for children aged 4 to 12: correct reading, memorising at the child’s own pace, regular review and gradual tajweed.'),
    h1: b('القرآن الكريم للأطفال: قراءة صحيحة، ثم حفظ على مهل', 'The Holy Quran for children: correct reading first, then memorising without rush'),
    intro: b('يستمع الطفل ويردد، ثم يقرأ، ثم يحفظ بقدر ما يستطيع. لا يوجد مقدار يومي واحد لكل الأطفال.', 'Children listen and repeat, then read, then memorise as much as they can. There is no single daily amount for every child.'),
    why: [
      b('تصحيح النطق قبل الحفظ، لأن الخطأ المحفوظ أصعب من الخطأ الجديد.', 'Pronunciation is corrected before memorising, because a memorised mistake is harder to change.'),
      b('المراجعة جزء من كل حصة، وليست درساً يؤجل.', 'Review is part of every lesson, not something to postpone.'),
      b('تُسجَّل السور التي حفظها الطفل وما راجعه، ويراها ولي الأمر في حسابه.', 'What a child has memorised and reviewed is recorded, and parents can see it in their account.'),
    ],
    perGrade: [
      b('الحركات والتنوين والسكون والشدة والمد الطبيعي، وقراءة الكلمات القرآنية، وسور قصيرة.', 'Short vowels, tanween, sukun, shaddah and the natural madd, reading Quranic words, and short surahs.'),
      b('مراجعة الحروف والحركات، وقصار السور من جزء عمّ، ومخارج الحروف.', 'Reviewing letters and vowels, the shortest surahs of Juz Amma, and where each letter is pronounced.'),
      b('قراءة الآيات وتحسين النطق، ومتابعة جزء عمّ، وأول أحكام النون الساكنة والتنوين.', 'Reading verses with better pronunciation, more of Juz Amma, and the first rules of noon sakinah and tanween.'),
      b('قراءة أكثر طلاقة، وإكمال سور جزء عمّ، وأحكام الميم الساكنة والقلقلة والمدود.', 'More fluent reading, the remaining surahs of Juz Amma, and the rules of meem sakinah, qalqalah and madd.'),
    ],
    lesson: [
      [b('نراجع', 'Review'), b('يسمّع الطفل ما حفظه سابقاً.', 'The child recites what was memorised earlier.')],
      [b('نستمع ونردد', 'Listen and repeat'), b('يقرأ المعلم ويردد الطفل، آية بعد آية.', 'The teacher recites and the child repeats, verse by verse.')],
      [b('نحفظ', 'Memorise'), b('مقدار يناسب الطفل، مع حكم تجويد واحد يطبّقه.', 'An amount that suits the child, with one tajweed rule to apply.')],
    ],
    home: [
      b('اختر وقتاً ثابتاً قصيراً للمراجعة، مثل ما بعد صلاة المغرب.', 'Choose a short fixed time for review, such as after the Maghrib prayer.'),
      b('اجعل طفلك يسمّع لك وأنت تمسك المصحف، وامدح ثباته قبل سرعته.', 'Let your child recite to you while you hold the mushaf, and praise steadiness before speed.'),
      b('شغّل السورة التي يحفظها بصوت قارئ واحد حتى تثبت في أذنه.', 'Play the surah being memorised by one reciter until it settles in the ear.'),
    ],
    faq: [
      [b('هل يجب أن يقرأ العربية قبل أن يبدأ؟', 'Must my child read Arabic before starting?'), b('لا. يبدأ بالاستماع والترديد، ويتعلم الحروف والحركات بالتوازي.', 'No. Children start by listening and repeating, and learn letters and vowels alongside.')],
      [b('كم سورة سيحفظ في السنة؟', 'How many surahs will my child memorise in a year?'), b('لا نعد برقم، لأن كل طفل يحفظ بسرعة تختلف عن غيره. ما نتابعه معك هو ما حفظه فعلاً وثباته عند المراجعة.', 'We do not promise a number, because every child memorises at a different pace. We follow with you what has actually been memorised and how well it holds.')],
    ],
  },
};

export interface GradePage { slug: string; number: number; age: number; name: L; title: L; description: L; h1: L; intro: L; child: L; plan: Record<SubjectKey, [L, L][]>; ready: L[] }
export const GRADES: GradePage[] = [
  {
    slug: 'grade-1', number: 1, age: 6, name: b('الصف الأول', 'Grade 1'),
    title: b('دروس أونلاين للأطفال بعمر 6 سنوات: الصف الأول | منصة حرف', 'Online lessons for 6-year-olds: Grade 1 | HARF'),
    description: b('ماذا يدرس طفلك بعمر 6 سنوات في منصة حرف؟ محاور الرياضيات والعربية والإنجليزية والقرآن للصف الأول، وعدد الحصص المباشرة في الأسبوع.', 'What a 6-year-old studies at HARF: Grade 1 topics in maths, Arabic, English and Quran, and the number of live lessons a week.'),
    h1: b('الصف الأول: دروس مباشرة لأطفال بعمر 6 سنوات', 'Grade 1: live lessons for 6-year-olds'),
    intro: b('في هذه السنة يقرأ الطفل كلماته الأولى، ويجمع بأصابعه ثم بالأرقام، ويكتشف أنه يستطيع التعلّم وحده.', 'This is the year children read their first words, add on their fingers and then with numbers, and find out that they can learn on their own.'),
    child: b('ينتبه الطفل في السادسة لوقت قصير، ويتعلم باللمس والحركة. لذلك تتبدل الأنشطة داخل الحصة، ويعود الدرس كثيراً إلى أشياء يراها في غرفته.', 'Six-year-olds focus for short stretches and learn by touching and moving. Activities change within the lesson, and often return to things in the child’s own room.'),
    plan: {
      math: [[b('الجمع والطرح حتى 10', 'Adding and subtracting to 10'), b('يضم مجموعتين ويأخذ من مجموعة، ثم يكتب ما فعله جملةً بالأرقام.', 'Joins two groups, takes away from one, then writes it as a number sentence.')], [b('الوقت والقياس', 'Time and measuring'), b('يقرأ الساعة الكاملة، ويقيس الطاولة بكفه.', 'Reads the full hour and measures the table with a hand span.')]],
      arabic: [[b('المدود والكلمات', 'Long vowels and words'), b('يميّز المد من الحركة القصيرة، ويكوّن جملته الأولى.', 'Tells long vowels from short ones and builds a first sentence.')], [b('أقرأ وأفهم', 'Read and understand'), b('يقرأ نصاً من ثلاث جمل ويجيب: من؟ وأين؟', 'Reads three sentences and answers who and where.')]],
      english: [[b('قراءة الكلمات القصيرة', 'Reading short words'), b('يدمج ثلاثة أصوات ليقرأ كلمات مثل cat وpen وpig.', 'Blends three sounds to read words such as cat, pen and pig.')], [b('يومي', 'My day'), b('يقول ثلاثة أفعال من يومه، ويسأل عن الحال ويجيب.', 'Says three things from the day, and asks and answers “How are you?”')]],
      quran: [[b('القراءة والتأسيس', 'Reading foundations'), b('الحركات والتنوين والسكون والشدة والمد الطبيعي.', 'Short vowels, tanween, sukun, shaddah and natural madd.')], [b('الحفظ والمراجعة', 'Memorising and review'), b('سور قصيرة مثل الكوثر والعصر، مع مراجعة ما سبق.', 'Short surahs such as Al-Kawthar and Al-Asr, with review.')]],
    },
    ready: [b('مكان ثابت للجلوس، بعيد عن التلفاز.', 'A fixed place to sit, away from the television.'), b('دفتر كبير السطور وقلم رصاص وألوان.', 'A wide-lined notebook, a pencil and colours.'), b('شخص بالغ قريب في الأسابيع الأولى ليساعده على الدخول إلى الحصة.', 'An adult nearby in the first weeks to help with joining the lesson.')],
  },
  {
    slug: 'grade-2', number: 2, age: 7, name: b('الصف الثاني', 'Grade 2'),
    title: b('دروس أونلاين للأطفال بعمر 7 سنوات: الصف الثاني | منصة حرف', 'Online lessons for 7-year-olds: Grade 2 | HARF'),
    description: b('الصف الثاني في منصة حرف لأطفال بعمر 7 سنوات: الجمع والطرح حتى 100، وقراءة النصوص القصيرة، والتعريف بالنفس بالإنجليزية، وقصار السور.', 'Grade 2 at HARF for 7-year-olds: numbers to 100, reading short texts, introducing yourself in English, and the shortest surahs.'),
    h1: b('الصف الثاني: دروس مباشرة لأطفال بعمر 7 سنوات', 'Grade 2: live lessons for 7-year-olds'),
    intro: b('ينتقل الطفل من قراءة الكلمة إلى فهم النص، ومن العد إلى الحساب بعددين من منزلتين.', 'Children move from reading words to understanding a text, and from counting to working with two-digit numbers.'),
    child: b('في السابعة يحب الطفل أن يشرح ويحكي. نستعمل ذلك: يعيد القصة بكلماته، ويشرح لماذا حمل الواحد إلى العشرات.', 'Seven-year-olds love to explain and tell stories. We use that: they retell the text in their own words and explain why they carried the one.'),
    plan: {
      math: [[b('الجمع والطرح حتى 100', 'Adding and subtracting to 100'), b('الجمع مع الحمل والطرح مع الاستلاف، مع فهم الآحاد والعشرات.', 'Carrying and borrowing, with an understanding of tens and ones.')], [b('نقود وساعات', 'Money and clocks'), b('نصف الساعة وربعها، وحساب الباقي عند الشراء.', 'Half and quarter hours, and working out change.')]],
      arabic: [[b('أقرأ نصاً وأفهمه', 'Reading a text'), b('يقرأ قراءة صحيحة، ويقف عند النقطة، ويستخرج معلومة من النص.', 'Reads correctly, pauses at full stops, and finds information in the text.')], [b('إملاء وجمل', 'Spelling and sentences'), b('أل الشمسية والقمرية، والنقطة وعلامة الاستفهام.', 'Sun and moon letters, full stops and question marks.')]],
      english: [[b('هذا أنا', 'This is me'), b('يستعمل am وis وare ليعرّف بنفسه وأسرته.', 'Uses am, is and are to introduce themselves and their family.')], [b('أشياء أحبها', 'Things I like'), b('يعبّر عما يحب وما لا يحب، ويجمع الأسماء بحرف s.', 'Says what they like and do not like, and makes plurals with s.')]],
      quran: [[b('القراءة', 'Reading'), b('مراجعة الحروف والحركات، وقراءة الكلمات القرآنية.', 'Reviewing letters and vowels, and reading Quranic words.')], [b('الحفظ والتجويد', 'Memorising and tajweed'), b('قصار السور من سورة الناس صعوداً، ومخارج الحروف.', 'The shortest surahs from An-Nas onwards, and letter articulation.')]],
    },
    ready: [b('يقرأ كلمات قصيرة، ولو ببطء.', 'Reads short words, even slowly.'), b('يجمع ويطرح أعداداً صغيرة باستعمال أصابعه أو أشياء.', 'Adds and takes away small numbers with fingers or objects.'), b('إن كان ينقصه شيء من ذلك فاذكره في الطلب، ولا مشكلة في البدء من نقطة أسبق.', 'If something is missing, mention it in the request. Starting from an earlier point is fine.')],
  },
  {
    slug: 'grade-3', number: 3, age: 8, name: b('الصف الثالث', 'Grade 3'),
    title: b('دروس أونلاين للأطفال بعمر 8 سنوات: الصف الثالث | منصة حرف', 'Online lessons for 8-year-olds: Grade 3 | HARF'),
    description: b('الصف الثالث في منصة حرف لأطفال بعمر 8 سنوات: معنى الضرب والقسمة، وأقسام الكلمة وكتابة الفقرة، والعادات اليومية بالإنجليزية، وقراءة الآيات.', 'Grade 3 at HARF for 8-year-olds: multiplication and division, parts of speech and paragraphs, daily routines in English, and reading verses.'),
    h1: b('الصف الثالث: دروس مباشرة لأطفال بعمر 8 سنوات', 'Grade 3: live lessons for 8-year-olds'),
    intro: b('هنا يبدأ الطفل بربط ما تعلّمه: الجمع يصبح ضرباً، والجملة تصبح فقرة، والكلمات تصبح حديثاً عن يومه.', 'This is where children connect what they know: adding becomes multiplying, sentences become a paragraph, and words become talk about their day.'),
    child: b('في الثامنة يستطيع الطفل أن يعمل على مهمة من عدة خطوات. نعوّده على أن يخطط قبل أن يبدأ، وأن يراجع عمله بنفسه.', 'Eight-year-olds can work through a task with several steps. We help them plan before starting and check their own work.'),
    plan: {
      math: [[b('معنى الضرب', 'What multiplication means'), b('الضرب جمع متكرر، والقسمة توزيع بالتساوي، وجداول 2 و5 و10.', 'Repeated addition, equal sharing, and the 2, 5 and 10 times tables.')], [b('هندسة وقياس', 'Shapes and measuring'), b('القياس بالسنتيمتر والمتر، ومحيط المستطيل.', 'Centimetres and metres, and the perimeter of a rectangle.')]],
      arabic: [[b('قواعد أولى', 'First grammar'), b('الاسم والفعل والحرف، والجملة الاسمية والفعلية.', 'Noun, verb and particle, and the two kinds of sentence.')], [b('أكتب فقرة', 'Writing a paragraph'), b('جملة رئيسة وجمل داعمة، والتاء المربوطة والمفتوحة.', 'A main sentence with supporting ones, and the two forms of final “ta”.')]],
      english: [[b('المضارع البسيط', 'Present simple'), b('يصف عاداته كل يوم، ويسأل عن الوقت.', 'Describes daily routines and asks the time.')], [b('أماكن وقراءة', 'Places and reading'), b('يستعمل in وon وunder، ويقرأ نصاً قصيراً ويجيب عنه.', 'Uses in, on and under, and reads and answers questions on a short text.')]],
      quran: [[b('قراءة الآيات', 'Reading verses'), b('قراءة الآية كاملة مع تحسين النطق.', 'Reading whole verses with better pronunciation.')], [b('الحفظ والتجويد', 'Memorising and tajweed'), b('سور من جزء عمّ، وأحكام النون الساكنة والتنوين.', 'Surahs from Juz Amma, and the rules of noon sakinah and tanween.')]],
    },
    ready: [b('يقرأ نصاً قصيراً ويخبرك عمّ يتحدث.', 'Reads a short text and tells you what it is about.'), b('يجمع ويطرح أعداداً من منزلتين.', 'Adds and subtracts two-digit numbers.'), b('يعتاد كتابة واجبه في وقت ثابت.', 'Is getting used to doing homework at a fixed time.')],
  },
  {
    slug: 'grade-4', number: 4, age: 9, name: b('الصف الرابع', 'Grade 4'),
    title: b('دروس أونلاين للأطفال بعمر 9 سنوات: الصف الرابع | منصة حرف', 'Online lessons for 9-year-olds: Grade 4 | HARF'),
    description: b('الصف الرابع في منصة حرف لأطفال بعمر 9 سنوات: الكسور وجدول الضرب، والمثنى والجمع وعناصر القصة، ومحادثات إنجليزية، وإكمال سور جزء عمّ.', 'Grade 4 at HARF for 9-year-olds: fractions and times tables, dual and plural, story writing, English conversation, and Juz Amma.'),
    h1: b('الصف الرابع: دروس مباشرة لأطفال بعمر 9 سنوات', 'Grade 4: live lessons for 9-year-olds'),
    intro: b('آخر صفوف مرحلة بناء. يحل الطفل مسائل من خطوتين، ويكتب رسالة وقصة، ويتحدث بالإنجليزية في موقف حقيقي.', 'The last grade of the Binaa stage. Children solve two-step problems, write a letter and a story, and use English in a real situation.'),
    child: b('في التاسعة يسأل الطفل: لماذا؟ نجيبه بالدليل لا بالقاعدة وحدها، ونطلب منه أن يبرر جوابه.', 'Nine-year-olds ask why. We answer with evidence, not only the rule, and ask them to justify their own answers.'),
    plan: {
      math: [[b('الكسور الأساسية', 'Basic fractions'), b('النصف والثلث والربع، والبسط والمقام، وجدول الضرب حتى 10.', 'Halves, thirds and quarters, numerator and denominator, and times tables to 10.')], [b('مسائل بخطوتين', 'Two-step problems'), b('يحدد المعطيات والمطلوب، ويحسب مساحة المستطيل.', 'Finds what is given and what is asked, and works out the area of a rectangle.')]],
      arabic: [[b('المفرد والمثنى والجمع', 'Singular, dual and plural'), b('يغيّر الكلمة بحسب العدد، ويستعمل الضمائر المنفصلة.', 'Changes words by number and uses separate pronouns.')], [b('تعبير وتلخيص', 'Writing and summarising'), b('رسالة شكر، وعناصر القصة، وتلخيص قصة في ثلاث جمل.', 'A thank-you letter, the parts of a story, and a three-sentence summary.')]],
      english: [[b('الآن وعادةً', 'Now and usually'), b('يفرّق بين ما يحدث الآن وما يتكرر، ويصف شخصاً.', 'Tells what is happening now from what usually happens, and describes a person.')], [b('أكتب وأتحدث', 'Write and speak'), b('محادثة في متجر، وفقرة من خمس جمل.', 'A conversation in a shop and a five-sentence paragraph.')]],
      quran: [[b('الطلاقة', 'Fluency'), b('قراءة الآيات بطلاقة مع تطبيق ما تعلمه من أحكام.', 'Reading verses fluently while applying the rules learned.')], [b('الحفظ والتجويد', 'Memorising and tajweed'), b('السور الأطول من جزء عمّ، والميم الساكنة والقلقلة والمدود.', 'The longer surahs of Juz Amma, meem sakinah, qalqalah and madd.')]],
    },
    ready: [b('يفهم أن الضرب مجموعات متساوية.', 'Understands multiplication as equal groups.'), b('يكتب ثلاث جمل مترابطة عن موضوع يعرفه.', 'Writes three connected sentences on a familiar topic.'), b('يدخل إلى الحصة ويرفع سؤاله بنفسه، وأنت قريب عند الحاجة.', 'Joins the lesson and asks questions alone, with you nearby if needed.')],
  },
];

/** أسئلة الأهل: في الرئيسية أول ثلاثة، وكلها في صفحتها */
export const FAQ: [L, L][] = [
  [b('ما هي منصة حرف التعليمية؟', 'What is HARF Educational Platform?'), b('منصة تعليم مباشر عبر الإنترنت للأطفال من عمر 4 إلى 12 سنة. يحضر الطفل حصصاً مع معلم في الرياضيات والعربية والإنجليزية والقرآن الكريم، ويتابع ولي الأمر الحضور والواجبات والعلامات من حسابه.', 'A live online learning platform for children aged 4 to 12. Children attend lessons with a teacher in maths, Arabic, English and the Holy Quran, and parents follow attendance, homework and grades from their account.')],
  [b('كيف تُعطى الحصص؟', 'How are the lessons given?'), b('حصص مباشرة عبر الإنترنت مع معلم، في شعبة صغيرة صباحية أو مسائية. تدخل إلى الحصة من حسابك في المنصة.', 'Live online lessons with a teacher, in a small morning or evening section. You join the lesson from your account on the platform.')],
  [b('هل أستطيع اختيار مادة واحدة؟', 'Can I choose one subject?'), b('نعم. اختر مادة أو أكثر، أو الباقة الكاملة. وللأسعار تواصل معنا.', 'Yes. Choose one or more subjects, or the full plan. Contact us for prices.')],
  [b('ماذا نحتاج لحضور الحصة؟', 'What do we need for a lesson?'), b('حاسوب أو جهاز لوحي أو هاتف فيه كاميرا وميكروفون، واتصال إنترنت مستقر، ومكان هادئ. الشاشة الأكبر أريح للطفل.', 'A computer, tablet or phone with a camera and microphone, a steady internet connection, and a quiet place. A larger screen is easier for children.')],
  [b('أي صف يناسب طفلي؟', 'Which grade suits my child?'), b('الأول لعمر 6 سنوات، والثاني لعمر 7، والثالث لعمر 8، والرابع لعمر 9. ولعمر 4 و5 ومن 10 إلى 12 اختر العمر في الطلب، وتحدد الإدارة معك المستوى المناسب. إن كان مستواه أعلى أو أقل من عمره فاكتب ذلك في الطلب.', 'Grade 1 for age 6, Grade 2 for 7, Grade 3 for 8 and Grade 4 for 9. For ages 4, 5 and 10 to 12, choose the age in the request and the administration helps you find the right level. If your child is ahead or behind, mention it in the request.')],
  [b('هل إرسال الطلب يعني أن طفلي قُبل؟', 'Does sending a request mean my child is accepted?'), b('لا. الطلب يفتح التواصل مع الإدارة، والقبول يتم معها مباشرة.', 'No. The request opens contact with the administration, and acceptance is agreed with them directly.')],
  [b('لديّ أكثر من طفل في المنصة، هل أحتاج إلى أكثر من حساب؟', 'I have more than one child here. Do I need more than one account?'), b('لا. تربط الإدارة أبناءك كلهم بحساب واحد، وتنتقل بينهم من داخله.', 'No. The administration links all your children to one account, and you switch between them inside it.')],
  [b('من يستطيع رؤية علامات طفلي؟', 'Who can see my child’s grades?'), b('أنت ومعلمو طفلك والإدارة. حساب أي ولي أمر آخر لا يعرض إلا أبناءه.', 'You, your child’s teachers and the administration. Any other parent’s account shows only their own children.')],
  [b('هل تُسجَّل الحصص؟', 'Are lessons recorded?'), b('لا تسجل المنصة الحصص. إن غاب طفلك فتواصل مع المعلم من حسابك لتعرف ما فاته.', 'The platform does not record lessons. If your child is absent, message the teacher from your account to find out what was missed.')],
  [b('نسيت كلمة المرور، ماذا أفعل؟', 'I forgot my password. What do I do?'), b('تواصل مع الإدارة لتعطيك كلمة مرور جديدة، وستختار غيرها عند أول دخول.', 'Contact the administration for a new password. You will choose your own at the first sign-in.')],
  [b('أنا معلم في المنصة، لماذا أربط حساب Google؟', 'I teach on the platform. Why link a Google account?'), b('لتُنشأ روابط Google Meet لحصصك وتتغير مع مواعيدها تلقائياً. تضيف المنصة أحداث حصصك إلى تقويمك وتعدّلها وتحذفها، ولا تقرأ أحداثك الأخرى. الربط اختياري، وتستطيع فصله متى شئت.', 'So that Google Meet links for your lessons are created and change with their times automatically. The platform adds, updates and deletes your lesson events in your calendar and does not read your other events. Linking is optional, and you can unlink at any time.')],
];
