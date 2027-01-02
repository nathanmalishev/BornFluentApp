import type { LanguageRulesDoc } from './types';

export const frRules: LanguageRulesDoc = {
  code: 'fr',
  title: 'French rules',
  subtitle:
    'A quick cheat sheet for the alphabet, accents, gender, articles, present-tense verbs, pronouns and the past tenses.',
  nativeTagline: 'Règles du français — en bref',
  quickFacts: [
    { label: 'Alphabet', value: '26 letters' },
    { label: 'Genders', value: '2 genders' },
    { label: 'Verbs', value: '3 groups' },
    { label: 'Accents', value: '5 diacritics' },
    { label: 'Levels', value: 'CEFR A1–C2' },
  ],
  sections: [
    {
      id: 'alphabet',
      title: 'Alphabet, letters & sounds',
      shortTitle: 'Alphabet',
      icon: 'hero-language',
      summary: 'The 26 letters, the French sounds English speakers miss, and silent final letters.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'French uses the **26-letter Latin alphabet**. Several letters sound very different from English: **j** = “zh” (je, jour), **g** before e/i = “zh” (gente, gîte), **ch** = “sh” (chat, chercher), **qu** = “k” (qui, quatre), and **h** is always silent (heure, hôtel).',
        },
        {
          kind: 'table',
          columns: ['Spelling', 'Sound', 'Examples', 'Note'],
          rows: [
            ['é, er, ez', 'ay', 'été · parler · vous parlez', 'Closed e; lips are tight and spread.'],
            ['è, ê, ai, ei', 'eh', 'père · tête · maison · neige', 'Open e; mouth is more relaxed.'],
            ['ou / u', 'oo / ü', 'vous · jour / tu · lune', 'u is rounded like “ü” with pursed lips.'],
            ['oi', 'wah', 'moi · voiture · bonsoir', 'Two sounds blended into one syllable.'],
            ['au / eau / ô', 'oh', 'eau · château · hôtel', 'Same vowel; spelling depends on the word.'],
            ['ch', 'sh', 'chat · chercher · poche', 'Never “ch” as in church.'],
            ['j / ge / gi', 'zh', 'je · rouge · girafe', 'Like the s in measure.'],
            ['gn', 'ny', 'agneau · montagne · gagner', 'Like the ñ in Spanish niño.'],
            ['qu / c (a, o, u)', 'k', 'qui · quatre · café · école', 'c before e/i is soft “s”: merci, cinéma.'],
            ['ç', 's', 'garçon · leçon · français', 'Keeps the soft “s” before a, o, u.'],
            ['h', 'silent', 'heure · hôtel · habiter', 'Never pronounced, but blocks elision: le héros.'],
            ['Final consonants', 'usually silent', 'petit · grand · vous · trois', 'Linked before a vowel: les amis, un petit ami.'],
          ],
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'Bonjour, je m’appelle Marie.',
              meaning: 'Hello, my name is Marie.',
            },
            {
              native: 'Les enfants jouent dans le jardin.',
              meaning: 'The children are playing in the garden.',
              note: 'Les enfants links the s to the vowel: “lay-zan-fan”.',
            },
            {
              native: 'Nous allons au marché aujourd’hui.',
              meaning: 'We are going to the market today.',
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'Silent endings, spoken liaison',
          text: 'Most final consonants (s, t, d, x, p, z) are silent: **petit** (“puh-tee”), **vous** (“voo”), **chaud** (“sho”). Before a vowel, a normally silent consonant can link: **vous avez** (“voo-zah-vay”), **les amis** (“lay-zah-mee”), **un petit ami** (“uhn puh-tee-tah-mee”).',
        },
      ],
    },
    {
      id: 'accents',
      title: 'Accents & spelling',
      shortTitle: 'Accents',
      icon: 'hero-pencil-square',
      summary: 'What each accent mark does and the common spelling pairs worth memorising.',
      blocks: [
        {
          kind: 'table',
          columns: ['Accent', 'Effect', 'Examples', 'Tip'],
          rows: [
            ['é (aigu)', 'Closed “ay” sound', 'été · café · école', 'Only appears on e; changes both sound and spelling.'],
            ['è (grave)', 'Open “eh” sound', 'père · mère · très · problème', 'Also distinguishes homophones: ou vs où, a vs à.'],
            ['ê (circonflexe)', 'Open “eh”, often marks a lost letter', 'être · tête · forêt', 'Souvent historically an s: hospital → hôpital (which keeps ô).'],
            ['ë, ï, ü, ÿ (tréma)', 'Separate the vowel sound', 'Noël · naïve · maïs · aiguë', 'The diaeresis says pronounce both vowels: no-èl, na-iv, ma-iss.'],
            ['ç (cédille)', 'Soft “s” before a, o, u', 'garçon · leçon · français', 'Never before e or i (those are already soft).'],
          ],
        },
        {
          kind: 'list',
          items: [
            '**Accents change meaning:** **a** (has) vs **à** (to/at), **ou** (or) vs **où** (where), **la** (the/it) vs **là** (there), **sur** (on) vs **sûr** (sure), **du** (of the) vs **dû** (had to).',
            '**Cedilla keeps c soft:** without it, c before a/o/u is hard “k”; **garçon** = gar-son, **leçon** = luh-son.',
            '**Diaeresis splits vowels:** **Noël** = no-èl (not “nel”); **naïve** = na-iv; **maïs** = ma-iss.',
            '**Spelling pairs to learn:** -er infinitives often end like é (“parler” = par-lay), but -ez also sounds “ay”; **-tion** = “syoh(n)”, **-sion** = “zyoh(n)” / “syoh(n)”.',
            '**French punctuation:** a space comes before **? ! : ;** and inside guillemets « … », though the width of that space is often narrow.',
          ],
        },
        {
          kind: 'callout',
          tone: 'note',
          title: 'Hyphens in compound numbers',
          text: 'Modern French uses hyphens throughout compound numbers below 100: **vingt-et-un**, **quatre-vingt-dix-neuf**. Traditional orthography writes **vingt et un** for 21, 31, 41, etc.; the app accepts both spaced and hyphenated forms in number games.',
        },
      ],
    },
    {
      id: 'gender-articles',
      title: 'Gender, articles & plurals',
      shortTitle: 'Gender & articles',
      icon: 'hero-squares-2x2',
      summary: 'Every noun has a gender, and the article changes with it. Learn the article with the noun.',
      blocks: [
        {
          kind: 'table',
          columns: ['Article', 'Singular', 'Plural', 'Examples'],
          rows: [
            ['Definite', 'le (m) · la (f) · l’ (vowel/h)', 'les', 'le livre · la table · l’école · les enfants'],
            ['Indefinite', 'un (m) · une (f)', 'des', 'un chat · une maison · des amis'],
            ['Partitive', 'du (m) · de la (f) · de l’', 'des', 'du pain · de la soupe · de l’eau · des légumes'],
            ['Negative', 'pas de / pas d’', 'pas de / pas d’', 'Je n’ai pas de pain. · Il n’y a pas d’eau.'],
          ],
        },
        {
          kind: 'list',
          items: [
            '**Elision:** le/la + vowel or silent h → **l’**: l’ami, l’école, l’homme, l’heure. Don’t say “le école”.',
            '**Most nouns ending in -e are feminine** (la table, la porte), but not all (le livre, le père, le musée).',
            '**Likely masculine endings:** -age, -eau, -isme, -ment, -oir, -sme (le village, le chapeau, le tourisme, le bâtiment, le miroir).',
            '**Likely feminine endings:** -ée, -ette, -ique, -tion, -sion, -té, -ance, -ence, -ure, -esse.',
            '**Adjectives agree:** un petit livre, une petite maison, de petits livres, de petites maisons. Many add -e and -s; adjectives ending in -e don’t add another e in the feminine.',
            '**Plural nouns usually add -s** (les livres, les maisons); nouns ending -s/-x/-z don’t change in writing. Most adjectives follow the same pattern.',
          ],
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'La petite fille mange une pomme.',
              meaning: 'The little girl eats an apple.',
            },
            {
              native: 'Le grand garçon lit un livre.',
              meaning: 'The tall boy reads a book.',
            },
            {
              native: 'Les amies sont gentilles.',
              meaning: 'The (female) friends are kind.',
              note: 'Agreement: amies and gentilles are feminine plural.',
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'warn',
          title: 'Don’t guess gender from English',
          text: 'French gender is grammatical, not natural: **la maison** (house), **le soleil** (sun), **la lune** (moon), **le métier** (job). Store the article with every new noun and check the dictionary entry when you are unsure.',
        },
      ],
    },
    {
      id: 'pronouns',
      title: 'Subject & object pronouns',
      shortTitle: 'Pronouns',
      icon: 'hero-users',
      summary: 'Who is doing what: subject pronouns, stressed pronouns, direct/indirect objects and y/en.',
      blocks: [
        {
          kind: 'table',
          columns: ['Person', 'Subject', 'Stressed', 'Direct object', 'Indirect object'],
          rows: [
            ['1 sg', 'je / j’', 'moi', 'me / m’', 'me / m’'],
            ['2 sg', 'tu', 'toi', 'te / t’', 'te / t’'],
            ['3 sg', 'il / elle / on', 'lui / elle / soi', 'le / la / l’', 'lui'],
            ['1 pl', 'nous', 'nous', 'nous', 'nous'],
            ['2 pl', 'vous', 'vous', 'vous', 'vous'],
            ['3 pl', 'ils / elles', 'eux / elles', 'les', 'leur'],
          ],
        },
        {
          kind: 'list',
          items: [
            '**Subject pronouns are required:** French says **Je parle** where English can drop the subject. **On** often means “we” or “one/people”: **On va au cinéma** = we’re going to the cinema.',
            '**Stressed pronouns** follow prepositions and in emphasis: avec moi, chez toi, pour lui, c’est elle, moi aussi.',
            '**Direct objects (le/la/les)** replace a person or thing without **à**: Je vois Marie → **Je la vois**. J’aime les livres → **Je les aime**.',
            '**Indirect objects (lui/leur)** replace **à + person**: Je parle à Marie → **Je lui parle**. Je téléphone à mes parents → **Je leur téléphone**.',
            '**Word order:** object pronouns go **before** the verb in the present, and before the infinitive: **Je veux le faire**. In the passé composé they go before the auxiliary: **Je l’ai fait**.',
            '**y** replaces a place or **à + thing**: Je vais à Paris → **J’y vais**. **en** replaces **de + noun** or a quantity: Je bois du café → **J’en bois**; J’ai deux sœurs → **J’en ai deux**.',
          ],
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'Je donne le livre à Marie.',
              meaning: 'I give the book to Marie.',
              note: 'Le livre = le (direct); à Marie = lui (indirect).',
            },
            {
              native: 'Je le lui donne.',
              meaning: 'I give it to her.',
              note: 'Order: me/te/se/nous/vous → le/la/les → lui/leur → y → en.',
            },
            {
              native: 'Il y en a encore.',
              meaning: 'There are still some.',
              note: 'y + en together is common; order is y before en.',
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'Tu vs vous',
          text: '**Tu** is for one friend, family member, child or peer; **vous** is for a group, a stranger, an older person or a formal relationship. When in doubt in a new situation, use **vous** until the other person suggests **tu**.',
        },
      ],
    },
    {
      id: 'present',
      title: 'Present tense: -er, -ir, -re verbs',
      shortTitle: 'Present tense',
      icon: 'hero-clock',
      summary: 'Regular endings for the three verb groups plus the most useful irregular verbs.',
      blocks: [
        {
          kind: 'table',
          columns: ['Pronoun', 'parler (to speak)', 'finir (to finish)', 'vendre (to sell)'],
          rows: [
            ['je / j’', 'parle', 'finis', 'vends'],
            ['tu', 'parles', 'finis', 'vends'],
            ['il / elle / on', 'parle', 'finit', 'vend'],
            ['nous', 'parlons', 'finissons', 'vendons'],
            ['vous', 'parlez', 'finissez', 'vendez'],
            ['ils / elles', 'parlent', 'finissent', 'vendent'],
          ],
          note: 'The -er, -ir and -re endings look different, but -er and -re verbs sound almost identical in the singular because final consonants are silent (parle/parles/parlent all sound “parl”).',
        },
        {
          kind: 'table',
          columns: ['Verb', 'je', 'tu', 'il/elle', 'nous', 'vous', 'ils/elles'],
          rows: [
            ['être (to be)', 'suis', 'es', 'est', 'sommes', 'êtes', 'sont'],
            ['avoir (to have)', 'ai', 'as', 'a', 'avons', 'avez', 'ont'],
            ['aller (to go)', 'vais', 'vas', 'va', 'allons', 'allez', 'vont'],
            ['faire (to do/make)', 'fais', 'fais', 'fait', 'faisons', 'faites', 'font'],
            ['venir (to come)', 'viens', 'viens', 'vient', 'venons', 'venez', 'viennent'],
            ['prendre (to take)', 'prends', 'prends', 'prend', 'prenons', 'prenez', 'prennent'],
            ['pouvoir (can)', 'peux', 'peux', 'peut', 'pouvons', 'pouvez', 'peuvent'],
            ['vouloir (to want)', 'veux', 'veux', 'veut', 'voulons', 'voulez', 'veulent'],
          ],
        },
        {
          kind: 'list',
          items: [
            '**-er verbs** are the largest and most regular group: drop -er and add -e, -es, -e, -ons, -ez, -ent. Watch spelling changes: **manger** → nous mangeons; **commencer** → nous commençons; **acheter** → j’achète; **préférer** → je préfère.',
            '**-ir verbs** like finir add -is, -is, -it, -issons, -issez, -issent. Many common -ir verbs are irregular (venir, partir, sortir, dormir, ouvrir).',
            '**-re verbs** drop -re and add -s, -s, (nothing), -ons, -ez, -ent: vendre → je vends, il vend, nous vendons.',
            '**Reflexive verbs** need a reflexive pronoun: **se lever** → je me lève, tu te lèves, il se lève, nous nous levons, vous vous levez, ils se lèvent. In the negative: je ne me lève pas.',
            '**Depuis / il y a** with the present: **J’habite ici depuis trois ans** = I have lived here for three years; **Il travaille ici depuis 2020**.',
          ],
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'Je parle français et j’apprends l’espagnol.',
              meaning: 'I speak French and I am learning Spanish.',
            },
            {
              native: 'Nous finissons le travail avant midi.',
              meaning: 'We finish the work before noon.',
            },
            {
              native: 'Elle ne vient pas aujourd’hui.',
              meaning: 'She is not coming today.',
            },
          ],
        },
      ],
    },
    {
      id: 'negation-questions',
      title: 'Negation, questions & everyday structures',
      shortTitle: 'Negation & questions',
      icon: 'hero-question-mark-circle',
      summary: 'Ne … pas around the verb, asking questions in three registers, and common fixed patterns.',
      blocks: [
        {
          kind: 'list',
          items: [
            '**Basic negation:** **ne** + verb + **pas**: Je ne parle pas. Before a vowel, ne → n’: Il n’aime pas le café.',
            '**Other negative words replace pas:** ne … **jamais** (never), ne … **rien** (nothing), ne … **personne** (nobody), ne … **plus** (no longer), ne … **que** (only), ne … **ni … ni** (neither … nor).',
            '**Infinitive negation:** put ne … pas together before the infinitive: **Ne pas fumer** · Je préfère **ne pas sortir**.',
            '**Yes/no questions:** (1) rising intonation: **Tu viens ?** (2) **Est-ce que** + statement: **Est-ce que tu viens ?** (3) inversion: **Viens-tu ?** (formal; a hyphen is required).',
            '**Question words:** **qui** (who), **que/qu’est-ce que** (what), **où** (where), **quand** (when), **comment** (how), **pourquoi** (why), **combien** (how much/many), **quel/quelle** (which). With inversion: **Où vas-tu ?** · **Pourquoi est-ce qu’il part ?**',
          ],
        },
        {
          kind: 'table',
          columns: ['Pattern', 'Meaning', 'Example', 'Notes'],
          rows: [
            ['il y a', 'there is / there are', 'Il y a un parc près d’ici.', 'Never changes for plural; negative: il n’y a pas.'],
            ['avoir besoin de', 'to need', 'J’ai besoin d’aide.', 'de becomes d’ before a vowel.'],
            ['avoir envie de', 'to feel like', 'Tu as envie de sortir ?', 'Followed by noun or infinitive.'],
            ['il faut + infinitive', 'one must / it is necessary', 'Il faut arriver tôt.', 'Only the il form is used.'],
            ['pouvoir / vouloir / devoir', 'can / want / must', 'Je dois partir. · Tu peux aider ?', 'Very common modals; devoir has an irregular present.'],
            ['aimer / adorer / détester + noun or infinitive', 'to like / love / hate', 'J’aime lire. · Je déteste le bruit.', 'No -ing form in French: use the infinitive.'],
            ['depuis', 'for / since (still true)', 'J’habite ici depuis 2020.', 'Use the present, not “j’ai habité”.'],
            ['venir de + infinitive', 'to have just done', 'Je viens d’arriver.', 'de → d’ before a vowel.'],
          ],
        },
        {
          kind: 'callout',
          tone: 'warn',
          title: 'Don’t translate English do/does',
          text: 'Questions and negatives do not use an auxiliary “do”. **Tu aimes le café ?** (not “do you like”), **Je n’aime pas** (not “I don’t like”). In the passé composé, **avoir/être** is the auxiliary, and negative words wrap around the auxiliary: **Je n’ai pas mangé**.',
        },
      ],
    },
    {
      id: 'past',
      title: 'Past tenses: passé composé vs imparfait',
      shortTitle: 'Past tenses',
      icon: 'hero-arrow-path',
      summary: 'How to form the passé composé, when to use être as auxiliary, and when the imparfait describes background.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'The **passé composé** is a completed event: “I ate”, “she arrived”. The **imparfait** describes background, habits and ongoing states in the past: “I used to eat”, “it was raining”. Choose based on what the sentence is doing, not only on time words.',
        },
        {
          kind: 'table',
          columns: ['Person', 'avoir (j’ai)', 'être (je suis)', 'aller (je suis allé)', 'faire (j’ai fait)', 'parler (j’ai parlé)'],
          rows: [
            ['je', 'ai', 'suis', 'suis allé(e)', 'ai fait', 'ai parlé'],
            ['tu', 'as', 'es', 'es allé(e)', 'as fait', 'as parlé'],
            ['il / elle / on', 'a', 'est', 'est allé(e)', 'a fait', 'a parlé'],
            ['nous', 'avons', 'sommes', 'sommes allé(e)s', 'avons fait', 'avons parlé'],
            ['vous', 'avez', 'êtes', 'êtes allé(e)(s)', 'avez fait', 'avez parlé'],
            ['ils / elles', 'ont', 'sont', 'sont allé(e)s', 'ont fait', 'ont parlé'],
          ],
          note: 'Most verbs take avoir. Movement and state-change verbs (and all reflexive verbs) take être, and the past participle agrees with the subject: elles sont parties.',
        },
        {
          kind: 'table',
          columns: ['Pronoun', 'parler (imparfait)', 'finir (imparfait)', 'être (imparfait)', 'avoir (imparfait)'],
          rows: [
            ['je', 'parlais', 'finissais', 'étais', 'avais'],
            ['tu', 'parlais', 'finissais', 'étais', 'avais'],
            ['il / elle / on', 'parlait', 'finissait', 'était', 'avait'],
            ['nous', 'parlions', 'finissions', 'étions', 'avions'],
            ['vous', 'parliez', 'finissiez', 'étiez', 'aviez'],
            ['ils / elles', 'parlaient', 'finissaient', 'étaient', 'avaient'],
          ],
          note: 'Imparfait endings: -ais, -ais, -ait, -ions, -iez, -aient. For -er verbs, take the nous present stem (parl- from parlons); for -ir/-re verbs, use the same stem as the nous present (finiss-, vend-).',
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'Hier, j’ai mangé au restaurant avec mes amis.',
              meaning: 'Yesterday I ate at a restaurant with my friends.',
              note: 'One completed event → passé composé.',
            },
            {
              native: 'Quand j’étais petit, je jouais au football tous les jours.',
              meaning: 'When I was little, I used to play football every day.',
              note: 'Background + habit → imparfait.',
            },
            {
              native: 'Il pleuvait quand je suis sorti de la maison.',
              meaning: 'It was raining when I left the house.',
              note: 'Ongoing background (imparfait) interrupted by an event (passé composé).',
            },
          ],
        },
        {
          kind: 'list',
          items: [
            '**Passé composé signal words:** hier, avant-hier, la semaine dernière, l’année dernière, il y a deux jours, soudain, tout à coup, ce matin, une fois.',
            '**Imparfait signal words:** souvent, toujours, tous les jours, chaque semaine, quand j’étais…, à l’époque, en général, pendant que, autrefois.',
            '**Irregular passé composé participles to memorise:** être → été; avoir → eu; faire → fait; prendre → pris; mettre → mis; voir → vu; boire → bu; écrire → écrit; lire → lu; ouvrir → ouvert; dire → dit; venir → venu; partir → parti; sortir → sorti; naître → né; mourir → mort.',
            '**Plus-que-parfait** (had done) is formed from imparfait avoir/être + past participle: **j’avais mangé**, **elle était partie**.',
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'The core contrast',
          text: 'Ask: **“What happened?” → passé composé**; **“What was going on / what was it like?” → imparfait**. **Elle est arrivée** (she arrived, event) vs **Elle arrivait toujours en retard** (she always arrived late, habit). Many stories combine both: background in the imparfait, events in the passé composé.',
        },
      ],
    },
  ],
};
