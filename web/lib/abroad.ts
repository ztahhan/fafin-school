import type { L } from './site-content';

/**
 * صفحات العائلات العربية خارج البلاد العربية. ما يخص مدارس كل بلد مأخوذ من مصدره الرسمي (source)، وراجعناه في كانون الأول 2026، وفرنسا وبريطانيا والنرويج في كانون الثاني 2027.
 * لا تُضف بلداً بنص منسوخ من غيره: صفحة بلا معلومة تخص البلد لا تفيد الأهل ولا محرك البحث.
 */
const b = (ar: string, en: string): L => ({ ar, en });
export interface Country { slug: string; tz: string; name: L; title: L; description: L; h1: L; intro: L; school: L[]; sources: { label: L; url: string }[]; sounds: L[]; faq: [L, L][] }

export const COUNTRIES: Country[] = [
  {
    slug: 'germany', tz: 'Europe/Berlin', name: b('ألمانيا', 'Germany'),
    title: b('تعليم العربية لأطفال المغتربين في ألمانيا أونلاين | منصة حرف', 'Online Arabic lessons for children in Germany | HARF'),
    description: b('حصص عربية مباشرة لأطفال العائلات العربية في ألمانيا من 4 إلى 12 سنة: مواعيد بتوقيت ألمانيا، وما تقدمه المدارس الألمانية من دروس اللغة الأم.', 'Live Arabic lessons for children aged 4 to 12 in Germany: times in German local time, and what German schools offer for home languages.'),
    h1: b('تعليم اللغة العربية لأطفالنا في ألمانيا', 'Arabic for our children in Germany'),
    intro: b('يتكلم الطفل الألمانية في المدرسة ومع أصدقائه، ويفهم العربية في البيت ولا يقرؤها. هذه الصفحة عن طريقة عملية لإضافة القراءة والكتابة.', 'Children speak German at school and with friends, and understand Arabic at home without reading it. This page is about a practical way to add reading and writing.'),
    school: [
      b('في بعض الولايات الألمانية دروس للغة الأم داخل المدرسة، اسمها Herkunftssprachlicher Unterricht أو HSU. التعليم في ألمانيا من شأن كل ولاية، فتختلف القواعد من ولاية إلى أخرى.', 'Some German states offer home-language lessons in school, called Herkunftssprachlicher Unterricht or HSU. Education is run by each state, so the rules differ.'),
      b('في نوردراين فيستفالن العربية من اللغات المتاحة، وتُفتح المجموعة في المرحلة الابتدائية حين يُسجَّل 15 تلميذاً على الأقل للغة نفسها.', 'In North Rhine-Westphalia Arabic is one of the languages offered, and a primary school group opens when at least 15 pupils register for the same language.'),
      b('اسأل سكرتارية المدرسة عن HSU بالعربية. إن وُجد فهو فرصة جيدة، وتستطيع حصصنا أن تكمله بالقراءة والمحادثة.', 'Ask the school office about HSU in Arabic. If it exists it is a good opportunity, and our lessons can add reading and conversation to it.'),
    ],
    sources: [{ label: b('وزارة التعليم في نوردراين فيستفالن (بالألمانية)', 'Ministry of Education, North Rhine-Westphalia (in German)'), url: 'https://www.schulministerium.nrw/herkunftssprachlicher-unterricht' }],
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
    description: b('حصص عربية مباشرة للأطفال العرب في السويد من 4 إلى 12 سنة، بتوقيت السويد، مع شرح شروط دروس اللغة الأم modersmål في المدرسة السويدية.', 'Live Arabic lessons for children aged 4 to 12 in Sweden, in Swedish local time, with the conditions for mother-tongue lessons (modersmål) at school.'),
    h1: b('تعليم اللغة العربية لأطفالنا في السويد', 'Arabic for our children in Sweden'),
    intro: b('في السويد حق معروف في دروس اللغة الأم، ومع ذلك تبقى القراءة بالعربية صعبة على كثير من الأطفال لأن الوقت المخصص لها قليل. هنا نشرح ما تقدمه المدرسة وكيف تكمله.', 'Sweden has a well-known right to mother-tongue lessons, yet reading Arabic stays hard for many children because there is little time for it. Here is what school offers and how to add to it.'),
    school: [
      b('دروس اللغة الأم في المدرسة السويدية اسمها modersmålsundervisning. بحسب بلدية مالمو يستطيع التلميذ من الصف الأول إلى التاسع أن يأخذها إن كانت لغة أحد الوالدين غير السويدية، وكان يستعملها كل يوم في البيت وعنده أساس فيها.', 'Mother-tongue lessons in Swedish schools are called modersmålsundervisning. According to the City of Malmö, pupils in years 1 to 9 can have them if a parent’s mother tongue is not Swedish, the child uses the language daily at home and has basic knowledge of it.'),
      b('ويُشترط أيضاً أن يطلبها خمسة تلاميذ على الأقل في البلدية وأن يتوفر معلم مناسب.', 'At least five pupils in the municipality must also ask for the language, and a suitable teacher must be available.'),
      b('سجّل طفلك في modersmål إن كان متاحاً له، فهو مجاني داخل المدرسة. ثم استعمل الحصة المباشرة لما ينقصه: قراءة أطول، وكتابة، ومحادثة.', 'Register your child for modersmål if it is available, since it is free at school. Then use live lessons for what is missing: longer reading, writing and conversation.'),
    ],
    sources: [{ label: b('بلدية مالمو، دروس اللغة الأم (بالسويدية)', 'City of Malmö, mother-tongue lessons (in Swedish)'), url: 'https://malmo.se/Bo-och-leva/Utbildning-och-forskola/Grundskola/For-elever-och-vardnadshavare-i-grundskolan/Modersmalsundervisning-i-grundskolan.html' }],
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
    description: b('حصص عربية مباشرة لأطفال العائلات العربية في النمسا من 4 إلى 12 سنة، بتوقيت النمسا، مع معلومات عن دروس اللغة الأولى في المدرسة الابتدائية.', 'Live Arabic lessons for children aged 4 to 12 in Austria, in Austrian local time, with facts about first-language lessons in primary school.'),
    h1: b('تعليم اللغة العربية لأطفالنا في النمسا', 'Arabic for our children in Austria'),
    intro: b('كثير من الأطفال في فيينا وغراتس ولينتس يردّون بالألمانية حين نكلمهم بالعربية. لا يعني ذلك أنهم يرفضونها، بل أن مفرداتها أقل عندهم. نبدأ من الكلام ثم ننتقل إلى القراءة.', 'Many children in Vienna, Graz and Linz answer in German when we speak Arabic to them. They are not refusing it: they simply have fewer words. We begin with speaking and then move to reading.'),
    school: [
      b('دروس اللغة الأولى في النمسا اسمها Erstsprachenunterricht، وهي جزء من النظام المدرسي العادي. في المدرسة الابتدائية تُقدَّم تمريناً اختيارياً غير ملزم.', 'First-language lessons in Austria are called Erstsprachenunterricht and are part of the regular school system. In primary school they are offered as an optional exercise.'),
      b('تذكر البوابة الرسمية أن هذه الدروس قُدمت في أكثر من 25 لغة في العام الدراسي 2020/2021. لا تتوفر كل لغة في كل مدرسة، فاسأل إدارة مدرسة طفلك.', 'The official portal says these lessons were given in more than 25 languages in the 2020/21 school year. Not every language is available in every school, so ask your child’s school.'),
      b('المدرسة تحتاج إلى معرفة رغبتك مبكراً. اسأل قبل نهاية العام الدراسي عن التسجيل للعام التالي.', 'Schools need to know early. Ask before the end of the school year about registering for the next one.'),
    ],
    sources: [{ label: b('البوابة الرسمية النمساوية oesterreich.gv.at (بالألمانية)', 'Austrian government portal oesterreich.gv.at (in German)'), url: 'https://www.oesterreich.gv.at/de/themen/bildung_und_ausbildung/schulen/Seite.110005' }],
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
    description: b('حصص عربية مباشرة للأطفال العرب في هولندا من 4 إلى 12 سنة، بتوقيت هولندا، وأفكار لتعليم العربية في البيت بعد توقف تمويل دروس اللغة الأم في المدارس.', 'Live Arabic lessons for children aged 4 to 12 in the Netherlands, in Dutch local time, with ideas for home now that schools no longer receive funding for mother-tongue lessons.'),
    h1: b('تعليم اللغة العربية لأطفالنا في هولندا', 'Arabic for our children in the Netherlands'),
    intro: b('في هولندا تقع العربية على عاتق البيت أكثر من بلاد أخرى. الخبر الجيد أن عشر دقائق منتظمة كل يوم مع حصص معلم بداية واقعية.', 'In the Netherlands Arabic depends on the home more than in other countries. The good news is that ten steady minutes a day together with lessons from a teacher are a realistic start.'),
    school: [
      b('كانت المدارس الهولندية تتلقى تمويلاً حكومياً لدروس لغات المهاجرين، واسمها OALT. أوقف قانون أُقر عام 2004 هذا التمويل.', 'Dutch schools used to receive government funding for lessons in immigrant languages, known as OALT. A law passed in 2004 ended that funding.'),
      b('لذلك يعتمد الأهل عادة على مدارس نهاية الأسبوع والمراكز الثقافية والدروس الخاصة. اسأل في مدينتك عن مجموعة قريبة، فاللعب مع أطفال يتكلمون العربية له قيمة لا تعوضها الشاشة.', 'Parents therefore usually rely on weekend schools, cultural centres and private lessons. Ask about a group in your city: playing with other Arabic-speaking children has a value no screen can replace.'),
      b('الحصة المباشرة من البيت تناسب من لا يجد مجموعة قريبة، أو يريد متابعة أكثر من يوم واحد في الأسبوع.', 'Live lessons at home suit families with no group nearby, or those who want more than one day a week.'),
    ],
    sources: [{ label: b('مجلس الشيوخ الهولندي، القانون 29.019 (بالهولندية)', 'Dutch Senate, bill 29.019 (in Dutch)'), url: 'https://www.eerstekamer.nl/wetsvoorstel/29019_beeindiging_bekostiging' }],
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
  {
    slug: 'france', tz: 'Europe/Paris', name: b('فرنسا', 'France'),
    title: b('تعليم العربية للأطفال في فرنسا أونلاين | منصة حرف التعليمية', 'Online Arabic lessons for children in France | HARF'),
    description: b('حصص عربية مباشرة للأطفال العرب في فرنسا من 4 إلى 12 سنة، بتوقيت باريس، مع شرح دروس EILE الاختيارية بالعربية في المدرسة الابتدائية الحكومية.', 'Live Arabic lessons for children aged 4 to 12 in France, in Paris time, with an explanation of the optional EILE Arabic lessons in state primary schools.'),
    h1: b('تعليم اللغة العربية لأطفالنا في فرنسا', 'Arabic for our children in France'),
    intro: b('في فرنسا قد يجد طفلك درساً بالعربية داخل مدرسته نفسها، وكثير من الأهل لا يعرفون ذلك. نشرح هنا كيف تسأل عنه، وماذا تضيف إليه في البيت.', 'In France your child may find an Arabic lesson inside their own school, and many parents do not know about it. Here is how to ask, and what to add at home.'),
    school: [
      b('في بعض المدارس الابتدائية الحكومية دروس اختيارية اسمها EILE، والعربية من لغاتها. تقوم على اتفاقات مع دول شريكة، منها الجزائر والمغرب وتونس.', 'Some state primary schools have optional lessons called EILE, and Arabic is one of the languages. They rest on agreements with partner countries, including Algeria, Morocco and Tunisia.'),
      b('هي للتلاميذ من صف CE1 إلى CM2، ومدتها ساعة ونصف في الأسبوع في حصة واحدة، تُضاف إلى وقت المدرسة العادي.', 'They are for pupils from CE1 to CM2 and last an hour and a half a week in a single session, on top of normal school time.'),
      b('لا توجد في كل مدرسة، فاسأل مدير مدرسة طفلك عن EILE بالعربية وعن موعد التسجيل. أما قبل CE1 فالبداية من البيت.', 'Not every school has them, so ask the head teacher about EILE in Arabic and when to register. Before CE1 the start is at home.'),
    ],
    sources: [{ label: b('النشرة الرسمية لوزارة التعليم الفرنسية، 4 أيلول 2025 (بالفرنسية)', 'Official bulletin of the French Ministry of Education, 4 September 2025 (in French)'), url: 'https://www.education.gouv.fr/bo/2025/Hebdo33/MENE2517055C' }],
    sounds: [
      b('حرف r في الفرنسية، كما في rue، قريب من الغين. قل له: أنت تعرف صوت غيمة وغزال من قبل.', 'The French r, as in “rue”, is close to غ. Tell your child: you already know the sound in غيمة (cloud) and غزال (gazelle).'),
      b('حرف h لا يُلفظ في الفرنسية، لذلك تضيع الهاء والحاء من كلامه. العبا بالنَّفَس: هواء على الكف مع هـ، وصوت من الحلق مع ح.', 'The letter h is silent in French, so ه and ح tend to disappear. Play with breath: warm air on the palm for ه, a sound from the throat for ح.'),
      b('يعرف أن é وè وe ثلاثة أصوات لحرف واحد. الفتحة والضمة والكسرة تفعل الشيء نفسه بالحرف العربي.', 'Your child knows that é, è and e are three sounds of one letter. Arabic short vowel marks do the same to an Arabic letter.'),
    ],
    faq: [
      [b('طفلي مسجل في EILE، ماذا نضيف؟', 'My child is already in EILE. What can we add?'), b('ساعة ونصف في الأسبوع بداية جيدة، لكنها تحتاج إلى تكرار. خمس دقائق قراءة كل يوم في البيت تفيد أكثر من درس طويل ثانٍ. وإن أردت متابعة مع معلم، فاكتب في الطلب ما يدرسه في المدرسة حتى لا نكرره.', 'An hour and a half a week is a good start, but it needs repetition. Five minutes of reading a day at home help more than a second long lesson. If you would like a teacher to follow up, tell us what school covers so we do not repeat it.')],
      [b('نتكلم لهجة مغاربية في البيت، هل يفهم المعلم طفلي؟', 'We speak a North African dialect at home. Will the teacher understand my child?'), b('القراءة والكتابة عندنا بالفصحى المبسطة، وهي مشتركة بين كل اللهجات. اذكر لهجتكم في الطلب، لتعرف الإدارة قبل الحصة التجريبية.', 'We read and write in simple standard Arabic, which all dialects share. Mention your dialect in the request, so the team knows before the trial lesson.')],
    ],
  },
  {
    slug: 'united-kingdom', tz: 'Europe/London', name: b('بريطانيا', 'the United Kingdom'),
    title: b('تعليم العربية للأطفال في بريطانيا أونلاين | منصة حرف', 'Online Arabic lessons for children in the UK | HARF'),
    description: b('حصص عربية مباشرة للأطفال العرب في بريطانيا من 4 إلى 12 سنة، بتوقيت لندن، وأين تقع العربية في المدرسة الابتدائية الإنجليزية ثم في GCSE.', 'Live Arabic lessons for children aged 4 to 12 in the UK, in London time, and where Arabic fits in English primary schools and later at GCSE.'),
    h1: b('تعليم اللغة العربية لأطفالنا في بريطانيا', 'Arabic for our children in the UK'),
    intro: b('الإنجليزية في كل مكان حول الطفل، فتصير لغة لعبه أيضاً. العربية تحتاج إلى سبب يومي: قصة قبل النوم، ومكالمة مع الجدة، وحصة ثابتة.', 'English is everywhere around your child, and soon it is the language of play too. Arabic needs a daily reason: a bedtime story, a call with grandma and a regular lesson.'),
    school: [
      b('في إنجلترا يتعلم التلاميذ لغة أجنبية في المرحلة الثانية من الابتدائية (Key Stage 2). المنهج الوطني يسمح بأي لغة حديثة أو قديمة ولا يسمّي لغة بعينها، فالاختيار للمدرسة.', 'In England pupils learn a foreign language in Key Stage 2. The national curriculum allows any modern or ancient language and names none, so the school chooses.'),
      b('اسأل إدارة المدرسة أي لغة اختارت. إن لم تكن العربية، فتعلّمها يقع على البيت أو مدرسة نهاية الأسبوع أو الحصص المباشرة.', 'Ask the school which language it chose. If it is not Arabic, learning it is up to home, a weekend school or live lessons.'),
      b('لاحقاً في المرحلة الثانوية توجد شهادة GCSE بالعربية، والمدرسة هي التي تسجل الطالب في الامتحان. القراءة التي يبنيها طفلك الآن تسهّل عليه هذا الطريق إن اختاره.', 'Later, in secondary school, there is a GCSE in Arabic, and it is the school that enters the pupil for the exam. The reading your child builds now makes that path easier if they choose it.'),
    ],
    sources: [
      { label: b('المنهج الوطني للغات في إنجلترا، GOV.UK (بالإنجليزية)', 'National curriculum for languages in England, GOV.UK'), url: 'https://www.gov.uk/government/publications/national-curriculum-in-england-languages-progammes-of-study/national-curriculum-in-england-languages-progammes-of-study' },
      { label: b('مجلس مقاطعة ديفون عن GCSE بلغة البيت (بالإنجليزية)', 'Devon County Council on home language GCSEs'), url: 'https://www.devon.gov.uk/support-schools-settings/inclusion/ethnically-diverse-education-achievement-service/supporting-multilingual-children/home-language-gcses' },
    ],
    sounds: [
      b('صوتا th موجودان في العربية: الثاء كما في three، والذال كما في this. ابدأ بهما، فهما صعبان على غيره وسهلان عليه.', 'Both th sounds exist in Arabic: ث as in “three” and ذ as in “this”. Start with them: many learners find them hard, and your child already has them.'),
      b('في الإنجليزية يُلفظ الحرف الواحد بطرق كثيرة. العربية المشكولة أبسط: ما تراه تقرؤه. أخبره بذلك، فهو خبر يشجعه.', 'One English letter can be read in many ways. Vowelled Arabic is simpler: you read what you see. Tell your child, it is encouraging news.'),
      b('لا يوجد في العربية حرف كبير وحرف صغير، بل يتغير شكل الحرف بحسب مكانه في الكلمة. اجعلها لعبة: أين لبس الحرف ثوباً آخر؟', 'Arabic has no capital letters. Instead a letter changes shape with its place in the word. Make it a game: where did the letter change its clothes?'),
    ],
    faq: [
      [b('هل تحضّرون الطفل لامتحان GCSE بالعربية؟', 'Do you prepare children for the Arabic GCSE?'), b('لا. حصصنا للأطفال من 4 إلى 12 سنة، وهدفها القراءة والكتابة والمحادثة. الامتحان يأتي بعد ذلك بسنوات وعن طريق المدرسة.', 'No. Our lessons are for children aged 4 to 12 and aim at reading, writing and conversation. The exam comes years later, through the school.')],
      [b('طفلي يجيبني بالإنجليزية دائماً، ماذا أفعل؟', 'My child always answers me in English. What can I do?'), b('ابقَ على العربية أنت، واقبل جوابه كما هو، ثم أعد جملته بالعربية. واختر وقتاً واحداً في اليوم يكون كله بالعربية، مثل الطريق إلى المدرسة.', 'Keep speaking Arabic yourself, accept the answer as it comes, then say the same sentence in Arabic. Choose one moment of the day that is all in Arabic, such as the walk to school.')],
    ],
  },
  {
    slug: 'norway', tz: 'Europe/Oslo', name: b('النرويج', 'Norway'),
    title: b('تعليم العربية للأطفال في النرويج أونلاين | منصة حرف', 'Online Arabic lessons for children in Norway | HARF'),
    description: b('حصص عربية مباشرة للأطفال العرب في النرويج من 4 إلى 12 سنة، بتوقيت أوسلو، ومتى يعطي القانون النرويجي دروساً باللغة الأم في المدرسة.', 'Live Arabic lessons for children aged 4 to 12 in Norway, in Oslo time, and when Norwegian law provides mother-tongue teaching at school.'),
    h1: b('تعليم اللغة العربية لأطفالنا في النرويج', 'Arabic for our children in Norway'),
    intro: b('في النرويج ترتبط دروس اللغة الأم في المدرسة بتعلم النرويجية. فإذا أتقنها الطفل انتهى هذا الحق غالباً، وهنا يبدأ دور البيت.', 'In Norway mother-tongue teaching at school is tied to learning Norwegian. Once a child manages Norwegian that right usually ends, and this is where home comes in.'),
    school: [
      b('يعطي قانون التعليم النرويجي (المادة 3-6) التلميذ الذي لغته الأم غير النرويجية والسامية حقاً في تعليم لغوي خاص، إلى أن يعرف النرويجية بما يكفي ليتابع الدروس العادية.', 'Norway’s Education Act (section 3-6) gives pupils whose mother tongue is neither Norwegian nor Sami a right to special language teaching, until they know enough Norwegian to follow ordinary lessons.'),
      b('التعليم باللغة الأم جزء من ذلك عند الحاجة فقط، وقد تنظمه البلدية في مدرسة أخرى.', 'Teaching in the mother tongue is part of this only when needed, and the municipality may arrange it at another school.'),
      b('إن كان طفلك جديداً في البلد فاسأل المدرسة عن morsmålsopplæring. وإن كان قد ولد هناك ويتكلم النرويجية جيداً، فلا تعتمد على المدرسة وحدها في العربية.', 'If your child is new to the country, ask the school about morsmålsopplæring. If they were born there and speak Norwegian well, do not rely on school alone for Arabic.'),
    ],
    sources: [{ label: b('قانون التعليم النرويجي، المادة 3-6، موقع Lovdata (بالنرويجية)', 'Norwegian Education Act, section 3-6, Lovdata (in Norwegian)'), url: 'https://lovdata.no/dokument/NL/lov/2023-06-09-30' }],
    sounds: [
      b('في بيرغن وستافانغر يُلفظ حرف r من الحلق، وهو قريب من الغين. وفي أوسلو يلفظه كثيرون باللسان مثل الراء. استعمل ما يسمعه طفلك حوله.', 'In Bergen and Stavanger the r comes from the throat and is close to غ. In Oslo many people roll it like ر. Use what your child hears around them.'),
      b('يعرف أن tak (سقف) غير takk (شكراً). الشدة والمد في العربية يغيّران المعنى بالطريقة نفسها.', 'Your child knows that “tak” (roof) is not “takk” (thanks). Doubled letters and long vowels change the meaning in Arabic in the same way.'),
      b('مساء الشتاء طويل. اجعل له ركناً ثابتاً وكتاباً عربياً واحداً يعيدانه معك، فالكتاب المعاد يثبّت الكلمات.', 'Winter evenings are long. Keep one cosy corner and one Arabic book that you read again and again: a repeated book makes words stay.'),
    ],
    faq: [
      [b('طفلي في الروضة barnehage، هل الوقت مبكر؟', 'My child is still in barnehage. Is it too early?'), b('لا. نستقبل الأطفال من عمر 4 سنوات، وتكون البداية بالأصوات والكلام والتلوين قبل الكتابة. المهم أن تكون الحصة قصيرة وممتعة له.', 'No. We accept children from age 4, and begin with sounds, talking and colouring before writing. What matters is that the lesson is short and enjoyable.')],
      [b('نسكن في بلدة صغيرة لا عرب فيها، هل تكفي الحصة؟', 'We live in a small town with no other Arabic speakers. Is a lesson enough?'), b('الحصة تعطيه معلماً ووقتاً ثابتاً، ويبقى الكلام اليومي معك هو الأساس. رتّب له أيضاً مكالمة أسبوعية مع قريب من عمره يتكلم العربية.', 'The lesson gives a teacher and a fixed time, while daily talk with you remains the foundation. Arrange a weekly call with a relative of the same age who speaks Arabic too.')],
    ],
  },
];
/** موعد الشعبة محفوظ بتوقيت دمشق. يُعرض هنا بتوقيت البلد في الشتاء والصيف */
export function localTimes(hhmm: string, tz: string, year = new Date().getFullYear()) {
  const [h, m] = hhmm.split(':').map(Number), at = (month: number) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(Date.UTC(year, month, 15, h - 3, m)));
  return { winter: at(0), summer: at(6) };
}
