import type { L } from './site-content';

/**
 * صفحات العائلات العربية خارج البلاد العربية. ما يخص مدارس كل بلد مأخوذ من مصدره الرسمي (source)، وراجعناه في كانون الأول 2026.
 * لا تُضف بلداً بنص منسوخ من غيره: صفحة بلا معلومة تخص البلد لا تفيد الأهل ولا محرك البحث.
 */
const b = (ar: string, en: string): L => ({ ar, en });
export interface Country { slug: string; tz: string; name: L; title: L; description: L; h1: L; intro: L; school: L[]; source: { label: L; url: string }; sounds: L[]; faq: [L, L][] }

export const COUNTRIES: Country[] = [
  {
    slug: 'germany', tz: 'Europe/Berlin', name: b('ألمانيا', 'Germany'),
    title: b('تعليم العربية لأطفال المغتربين في ألمانيا أونلاين | منصة حرف', 'Online Arabic lessons for children in Germany | HARF'),
    description: b('حصص عربية مباشرة لأطفال العائلات العربية في ألمانيا من 6 إلى 9 سنوات: مواعيد بتوقيت ألمانيا، وما تقدمه المدارس الألمانية من دروس اللغة الأم.', 'Live Arabic lessons for children aged 6 to 9 in Germany: times in German local time, and what German schools offer for home languages.'),
    h1: b('تعليم اللغة العربية لأطفالنا في ألمانيا', 'Arabic for our children in Germany'),
    intro: b('يتكلم الطفل الألمانية في المدرسة ومع أصدقائه، ويفهم العربية في البيت ولا يقرؤها. هذه الصفحة عن طريقة عملية لإضافة القراءة والكتابة.', 'Children speak German at school and with friends, and understand Arabic at home without reading it. This page is about a practical way to add reading and writing.'),
    school: [
      b('في بعض الولايات الألمانية دروس للغة الأم داخل المدرسة، اسمها Herkunftssprachlicher Unterricht أو HSU. التعليم في ألمانيا من شأن كل ولاية، فتختلف القواعد من ولاية إلى أخرى.', 'Some German states offer home-language lessons in school, called Herkunftssprachlicher Unterricht or HSU. Education is run by each state, so the rules differ.'),
      b('في نوردراين فيستفالن العربية من اللغات المتاحة، وتُفتح المجموعة في المرحلة الابتدائية حين يُسجَّل 15 تلميذاً على الأقل للغة نفسها.', 'In North Rhine-Westphalia Arabic is one of the languages offered, and a primary school group opens when at least 15 pupils register for the same language.'),
      b('اسأل سكرتارية المدرسة عن HSU بالعربية. إن وُجد فهو فرصة جيدة، وتستطيع حصصنا أن تكمله بالقراءة والمحادثة.', 'Ask the school office about HSU in Arabic. If it exists it is a good opportunity, and our lessons can add reading and conversation to it.'),
    ],
    source: { label: b('وزارة التعليم في نوردراين فيستفالن (بالألمانية)', 'Ministry of Education, North Rhine-Westphalia (in German)'), url: 'https://www.schulministerium.nrw/herkunftssprachlicher-unterricht' },
    sounds: [
      b('صوت الخاء ليس غريباً عليه: هو قريب من ch في كلمة Bach. ابدأ به ليشعر أن العربية قريبة.', 'The sound خ is not new: it is close to the ch in “Bach”. Start there so Arabic feels familiar.'),
      b('العين والحاء والقاف أصوات جديدة على من اعتاد الألمانية. تحتاج إلى سماع متكرر قبل أن يُطلب منه نطقها.', 'The sounds ع, ح and ق are new to a German speaker. They need a lot of listening before you ask for them.'),
      b('الألمانية تكتب الحركات حروفاً، والعربية تضعها علامات فوق الحرف وتحته. اختر له في البداية نصوصاً مشكولة.', 'German writes every vowel as a letter, while Arabic marks short vowels above and below. Choose fully vowelled texts at first.'),
    ],
    faq: [
      [b('هل تتعارض العربية مع تعلمه الألمانية؟', 'Will Arabic get in the way of German?'), b('يستطيع الأطفال أن يتعلموا أكثر من لغة. ما يساعد هو أن يكون لكل لغة وقتها: العربية في الحصة وفي حديث البيت، والألمانية في المدرسة.', 'Children can learn more than one language. It helps when each has its own time: Arabic in the lesson and at home, German at school.')],
      [b('هل تعطون شهادة تعترف بها المدرسة الألمانية؟', 'Do you give a certificate that German schools recognise?'), b('لا. شهادات منصة حرف داخلية وتبيّن ما تعلمه الطفل. هي ليست وثيقة مدرسية رسمية.', 'No. HARF certificates are our own and show what the child has learned. They are not official school documents.')],
    ],
  },
  {
    slug: 'sweden', tz: 'Europe/Stockholm', name: b('السويد', 'Sweden'),
    title: b('تعليم العربية للأطفال في السويد أونلاين | منصة حرف التعليمية', 'Online Arabic lessons for children in Sweden | HARF'),
    description: b('حصص عربية مباشرة للأطفال العرب في السويد من 6 إلى 9 سنوات، بتوقيت السويد، مع شرح شروط دروس اللغة الأم modersmål في المدرسة السويدية.', 'Live Arabic lessons for children aged 6 to 9 in Sweden, in Swedish local time, with the conditions for mother-tongue lessons (modersmål) at school.'),
    h1: b('تعليم اللغة العربية لأطفالنا في السويد', 'Arabic for our children in Sweden'),
    intro: b('في السويد حق معروف في دروس اللغة الأم، ومع ذلك تبقى القراءة بالعربية صعبة على كثير من الأطفال لأن الوقت المخصص لها قليل. هنا نشرح ما تقدمه المدرسة وكيف تكمله.', 'Sweden has a well-known right to mother-tongue lessons, yet reading Arabic stays hard for many children because there is little time for it. Here is what school offers and how to add to it.'),
    school: [
      b('دروس اللغة الأم في المدرسة السويدية اسمها modersmålsundervisning. بحسب بلدية مالمو يستطيع التلميذ من الصف الأول إلى التاسع أن يأخذها إن كانت لغة أحد الوالدين غير السويدية، وكان يستعملها كل يوم في البيت وعنده أساس فيها.', 'Mother-tongue lessons in Swedish schools are called modersmålsundervisning. According to the City of Malmö, pupils in years 1 to 9 can have them if a parent’s mother tongue is not Swedish, the child uses the language daily at home and has basic knowledge of it.'),
      b('ويُشترط أيضاً أن يطلبها خمسة تلاميذ على الأقل في البلدية وأن يتوفر معلم مناسب.', 'At least five pupils in the municipality must also ask for the language, and a suitable teacher must be available.'),
      b('سجّل طفلك في modersmål إن كان متاحاً له، فهو مجاني داخل المدرسة. ثم استعمل الحصة المباشرة لما ينقصه: قراءة أطول، وكتابة، ومحادثة.', 'Register your child for modersmål if it is available, since it is free at school. Then use live lessons for what is missing: longer reading, writing and conversation.'),
    ],
    source: { label: b('بلدية مالمو، دروس اللغة الأم (بالسويدية)', 'City of Malmö, mother-tongue lessons (in Swedish)'), url: 'https://malmo.se/Bo-och-leva/Utbildning-och-forskola/Grundskola/For-elever-och-vardnadshavare-i-grundskolan/Modersmalsundervisning-i-grundskolan.html' },
    sounds: [
      b('السويدية تفرّق بين الصوت الطويل والقصير، مثل tak (سقف) وtack (شكراً). استعمل هذا المثال لتشرح له الفرق بين الحركة والمد.', 'Swedish separates long and short vowels, as in “tak” (roof) and “tack” (thanks). Use this pair to explain the difference between short and long vowels in Arabic.'),
      b('الحروف å وä وö نقاطها فوق الحرف وتغيّر صوته، وكذلك نقاط ب وت وث. الفكرة نفسها بشكل جديد.', 'The marks on å, ä and ö change the sound, and so do the dots of ب, ت and ث. It is the same idea in a new shape.'),
      b('اتجاه الكتابة يربك في البداية. ارسم له سهماً صغيراً من اليمين في أعلى الصفحة لأسابيع قليلة.', 'The direction of writing is confusing at first. Draw a small arrow from the right at the top of the page for a few weeks.'),
    ],
    faq: [
      [b('طفلي يأخذ modersmål في المدرسة، هل يحتاج إلى حصص أخرى؟', 'My child already has modersmål at school. Are more lessons needed?'), b('انظر إلى قراءته لا إلى عدد الساعات. إن كان يقرأ نصاً قصيراً ويحكيه، فقد يكفيه أن تقرأ معه في البيت. وإن كان يتعثر في الكلمات، فالتدريب المنتظم مع معلم يساعده.', 'Look at the reading, not at the number of hours. If your child reads a short text and retells it, reading together at home may be enough. If words are a struggle, regular practice with a teacher helps.')],
      [b('هل حصصكم جزء من المدرسة السويدية؟', 'Are your lessons part of the Swedish school?'), b('لا. منصة حرف مستقلة عن المدارس والبلديات، وحصصها خارج وقت المدرسة.', 'No. HARF is independent of schools and municipalities, and its lessons take place outside school hours.')],
    ],
  },
  {
    slug: 'austria', tz: 'Europe/Vienna', name: b('النمسا', 'Austria'),
    title: b('تعليم العربية للأطفال العرب في النمسا أونلاين | منصة حرف', 'Online Arabic lessons for children in Austria | HARF'),
    description: b('حصص عربية مباشرة لأطفال العائلات العربية في النمسا من 6 إلى 9 سنوات، بتوقيت النمسا، مع معلومات عن دروس اللغة الأولى في المدرسة الابتدائية.', 'Live Arabic lessons for children aged 6 to 9 in Austria, in Austrian local time, with facts about first-language lessons in primary school.'),
    h1: b('تعليم اللغة العربية لأطفالنا في النمسا', 'Arabic for our children in Austria'),
    intro: b('كثير من الأطفال في فيينا وغراتس ولينتس يردّون بالألمانية حين نكلمهم بالعربية. لا يعني ذلك أنهم يرفضونها، بل أن مفرداتها أقل عندهم. نبدأ من الكلام ثم ننتقل إلى القراءة.', 'Many children in Vienna, Graz and Linz answer in German when we speak Arabic to them. They are not refusing it: they simply have fewer words. We begin with speaking and then move to reading.'),
    school: [
      b('دروس اللغة الأولى في النمسا اسمها Erstsprachenunterricht، وهي جزء من النظام المدرسي العادي. في المدرسة الابتدائية تُقدَّم تمريناً اختيارياً غير ملزم.', 'First-language lessons in Austria are called Erstsprachenunterricht and are part of the regular school system. In primary school they are offered as an optional exercise.'),
      b('تذكر البوابة الرسمية أن هذه الدروس قُدمت في أكثر من 25 لغة في العام الدراسي 2020/2021. لا تتوفر كل لغة في كل مدرسة، فاسأل إدارة مدرسة طفلك.', 'The official portal says these lessons were given in more than 25 languages in the 2020/21 school year. Not every language is available in every school, so ask your child’s school.'),
      b('المدرسة تحتاج إلى معرفة رغبتك مبكراً. اسأل قبل نهاية العام الدراسي عن التسجيل للعام التالي.', 'Schools need to know early. Ask before the end of the school year about registering for the next one.'),
    ],
    source: { label: b('البوابة الرسمية النمساوية oesterreich.gv.at (بالألمانية)', 'Austrian government portal oesterreich.gv.at (in German)'), url: 'https://www.oesterreich.gv.at/de/themen/bildung_und_ausbildung/schulen/Seite.110005' },
    sounds: [
      b('اجعل للعربية وقتاً ثابتاً في البيت، مثل العشاء. حين يرد بالألمانية، أعد جملته بالعربية ببساطة ولا تعاتبه.', 'Give Arabic a fixed time at home, such as dinner. When the answer comes in German, simply repeat it in Arabic without scolding.'),
      b('اختر كلمات يحتاجها هذا الأسبوع: ثلج، قطار، مدرسة. الكلمة التي يستعملها تبقى.', 'Choose words your child needs this week: snow, train, school. A word that is used stays.'),
      b('الحروف الألمانية منفصلة في الطباعة، والعربية متصلة ويتغير شكلها. أوراق الحروف المجانية تعرض أشكال كل حرف في الكلمة.', 'Printed German letters stand apart, while Arabic letters join and change shape. Our free letter worksheets show every shape.'),
    ],
    faq: [
      [b('طفلي يفهم العربية ولا يتكلمها، من أين نبدأ؟', 'My child understands Arabic but does not speak it. Where do we begin?'), b('من جمل قصيرة يحتاجها كل يوم، ثم من كلماتها ننتقل إلى القراءة. اكتب ذلك في الطلب حتى يعرف المعلم من أين يبدأ.', 'With short sentences needed every day, then from those words to reading. Write this in the request so the teacher knows where to start.')],
      [b('لهجتنا في البيت مختلفة عن الفصحى، هل هذا عائق؟', 'We speak a dialect at home. Is that a problem?'), b('لا. اللهجة تعطيه كلمات كثيرة يعرف معناها. نربط كلمة البيت بكلمة الكتاب، ونوضح متى نستعمل كل واحدة.', 'No. A dialect gives your child many words with known meanings. We link the word used at home to the word in the book, and show when each is used.')],
    ],
  },
  {
    slug: 'netherlands', tz: 'Europe/Amsterdam', name: b('هولندا', 'the Netherlands'),
    title: b('تعليم العربية للأطفال في هولندا أونلاين | منصة حرف التعليمية', 'Online Arabic lessons for children in the Netherlands | HARF'),
    description: b('حصص عربية مباشرة للأطفال العرب في هولندا من 6 إلى 9 سنوات، بتوقيت هولندا، وأفكار لتعليم العربية في البيت بعد توقف تمويل دروس اللغة الأم في المدارس.', 'Live Arabic lessons for children aged 6 to 9 in the Netherlands, in Dutch local time, with ideas for home now that schools no longer receive funding for mother-tongue lessons.'),
    h1: b('تعليم اللغة العربية لأطفالنا في هولندا', 'Arabic for our children in the Netherlands'),
    intro: b('في هولندا تقع العربية على عاتق البيت أكثر من بلاد أخرى. الخبر الجيد أن عشر دقائق منتظمة كل يوم مع حصص معلم بداية واقعية.', 'In the Netherlands Arabic depends on the home more than in other countries. The good news is that ten steady minutes a day together with lessons from a teacher are a realistic start.'),
    school: [
      b('كانت المدارس الهولندية تتلقى تمويلاً حكومياً لدروس لغات المهاجرين، واسمها OALT. أوقف قانون أُقر عام 2004 هذا التمويل.', 'Dutch schools used to receive government funding for lessons in immigrant languages, known as OALT. A law passed in 2004 ended that funding.'),
      b('لذلك يعتمد الأهل عادة على مدارس نهاية الأسبوع والمراكز الثقافية والدروس الخاصة. اسأل في مدينتك عن مجموعة قريبة، فاللعب مع أطفال يتكلمون العربية له قيمة لا تعوضها الشاشة.', 'Parents therefore usually rely on weekend schools, cultural centres and private lessons. Ask about a group in your city: playing with other Arabic-speaking children has a value no screen can replace.'),
      b('الحصة المباشرة من البيت تناسب من لا يجد مجموعة قريبة، أو يريد متابعة أكثر من يوم واحد في الأسبوع.', 'Live lessons at home suit families with no group nearby, or those who want more than one day a week.'),
    ],
    source: { label: b('مجلس الشيوخ الهولندي، القانون 29.019 (بالهولندية)', 'Dutch Senate, bill 29.019 (in Dutch)'), url: 'https://www.eerstekamer.nl/wetsvoorstel/29019_beeindiging_bekostiging' },
    sounds: [
      b('صوت g في الهولندية، كما في goed، قريب من الخاء في مناطق كثيرة. ابدأ بكلمات مثل خبز وخروف.', 'The Dutch g, as in “goed”, is close to خ in many regions. Start with words such as خبز (bread) and خروف (lamb).'),
      b('التفريق بين السين والصاد، وبين التاء والطاء، يحتاج إلى أذن مدربة. العب معه: ارفع يدك حين تسمع الصوت الثقيل.', 'Telling س from ص and ت from ط needs a trained ear. Play a game: raise your hand when you hear the heavy sound.'),
      b('استعمل ما حولكم: اكتبا قائمة السوق بالعربية، أو أسماء أفراد العائلة على الثلاجة.', 'Use what is around you: write the shopping list in Arabic, or family names on the fridge.'),
    ],
    faq: [
      [b('هل تكفي مدرسة نهاية الأسبوع؟', 'Is a weekend school enough?'), b('قد تكفي إن كان الطفل يقرأ قليلاً في بقية الأيام. أسبوع كامل بين درس ودرس مدة طويلة على طفل يتعلم الحروف.', 'It can be, if your child reads a little on other days. A whole week between lessons is long for a child learning letters.')],
      [b('هل تدرّسون القرآن الكريم أيضاً؟', 'Do you also teach the Quran?'), b('نعم، هو مادة مستقلة، وتستطيع أن تختاره وحده أو مع العربية.', 'Yes, as a separate subject. You can choose it alone or together with Arabic.')],
    ],
  },
];
/** موعد الشعبة محفوظ بتوقيت دمشق. يُعرض هنا بتوقيت البلد في الشتاء والصيف */
export function localTimes(hhmm: string, tz: string, year = new Date().getFullYear()) {
  const [h, m] = hhmm.split(':').map(Number), at = (month: number) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(Date.UTC(year, month, 15, h - 3, m)));
  return { winter: at(0), summer: at(6) };
}
