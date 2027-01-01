import type { LanguageRulesDoc } from './types';

export const esRules: LanguageRulesDoc = {
  code: 'es',
  title: 'Spanish rules',
  subtitle:
    'A quick cheat sheet for the alphabet, stress marks, gender, ser/estar/hay, present-tense verbs and the past tenses.',
  nativeTagline: 'Reglas del español — en breve',
  quickFacts: [
    { label: 'Alphabet', value: '27 letters' },
    { label: 'Stress', value: 'Written accents' },
    { label: 'Genders', value: '2 genders' },
    { label: 'Verbs', value: '3 conjugations' },
    { label: 'Levels', value: 'CEFR A1–C2' },
  ],
  sections: [
    {
      id: 'alphabet',
      title: 'Alphabet, letters & sounds',
      shortTitle: 'Alphabet',
      icon: 'hero-language',
      summary: 'The 27 letters, plus the Spanish letter names and sounds English speakers get wrong.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Spanish uses the **27-letter Latin alphabet**: the 26 English letters plus **ñ** (eñe). There are five vowels — **a, e, i, o, u** — and they are always pronounced short and clean: a = “ah”, e = “eh”, i = “ee”, o = “oh”, u = “oo”. Unlike English, vowel sounds do not slide.',
        },
        {
          kind: 'table',
          columns: ['Letter', 'Name', 'Sound', 'Example'],
          rows: [
            ['a, e, i, o, u', 'a, e, i, o, u', 'ah, eh, ee, oh, oo', 'casa · mesa · sí · no · tú'],
            ['ñ', 'eñe', '“ny” as in canyon', 'niño · mañana · año'],
            ['ll', 'elle', '“y” (most regions)', 'llave · calle · ella'],
            ['rr / r-', 'erre', 'rolled trill', 'perro · rojo · río'],
            ['h', 'hache', 'always silent', 'hola · hotel · ahora'],
            ['b / v', 'be / uve', 'the same sound (soft b)', 'vino · beso · vivir'],
            ['c / z', 'ce / zeta', '“th” in Spain, “s” in Latin America', 'cena · zapato · corazón'],
            ['g / j', 'ge / jota', 'harsh “h” before e, i', 'gente · jefe · jamón'],
            ['qu / gu', 'cu / ge-u', 'k sound; u is silent', 'que · quiero · guitarra'],
            ['ch', 'che', '“ch” as in church', 'mucho · noche · leche'],
          ],
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'El niño lee un libro.',
              reading: 'El níño lée un líbro.',
              meaning: 'The boy reads a book.',
            },
            {
              native: 'La llave está en la calle.',
              reading: 'La lláve está en la cálle.',
              meaning: 'The key is in the street.',
            },
            {
              native: 'Vivo en España.',
              reading: 'Vívo en Espáña.',
              meaning: 'I live in Spain.',
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'h is silent, b and v sound alike',
          text: '**h** never has a sound: hola (“oh-lah”), ahora (“ah-OH-rah”), hotel (“oh-TEL”). **b** and **v** are pronounced the same — a soft b — so **vino** (wine) and **beso** (kiss) differ only in the letters, never in sound. Spelling must be learned word by word.',
        },
      ],
    },
    {
      id: 'pronunciation',
      title: 'Pronunciation, stress & accent marks',
      shortTitle: 'Stress & accents',
      icon: 'hero-speaker-wave',
      summary: 'Where the stress falls, when to write an accent mark, and the pairs where an accent changes the meaning.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Spanish stress is predictable from the spelling. Words ending in a **vowel, -n or -s** are stressed on the second-to-last syllable: **casa** (CA-sa), **hablan** (HA-blan), **joven** (JO-ven). Words ending in **any other consonant** are stressed on the last syllable: **hablar** (ha-BLAR), **ciudad** (ciu-DAD). Words stressed on the third-to-last syllable (esdrújulas) always carry an accent mark: **música** (MÚ-si-ca), **jóvenes** (JO-ve-nes). When a word breaks the llana or aguda rules — or you want to distinguish one word from another — write an **accent mark (tilde)**: á, é, í, ó, ú.',
        },
        {
          kind: 'list',
          items: [
            '**Vowel, -n or -s ending → second-to-last:** casa, libro, hablan, martes. No accent mark.',
            '**Other consonant ending → last syllable:** hablar, profesor, ciudad, papel. No accent mark.',
            '**Exception → write the accent:** árbol (ár-bol), lápiz (lá-piz), café (ca-FÉ), corazón (co-ra-ZÓN), música (MÚ-si-ca).',
            '**Two vowels that form a diphthong (ai, ei, oi, au, eu, ou, ia, ie, io, ua, ue, uo):** the stress falls on the strong vowel: **cambio** (CAM-bio), **ciudad** (ciu-DAD).',
            '**A vowel pair split into two syllables (hiatus)** — a stressed closed vowel (í, ú) next to an open vowel (a, e, o) — needs an accent mark: **día** (DÍ-a), **país** (pa-ÍS), **baúl** (ba-ÚL), **tenía** (te-NÍ-a).',
            '**ñ** and **ü** (u with diaeresis): the u in **güe / güi** is pronounced: pingüino, vergüenza. There is no ü in ordinary **que / qui**.',
            '**Accent marks also distinguish meaning:** él (he) vs el (the), sí (yes) vs si (if), tú (you) vs tu (your), más (more) vs mas (but), qué (what?) vs que (that).',
          ],
        },
        {
          kind: 'table',
          columns: ['Without accent', 'Meaning', 'With accent', 'Meaning'],
          rows: [
            ['el', 'the (m.)', 'él', 'he / him'],
            ['si', 'if', 'sí', 'yes'],
            ['tu', 'your', 'tú', 'you'],
            ['mi', 'my', 'mí', 'me (after a preposition)'],
            ['mas', 'but (literary)', 'más', 'more'],
            ['que', 'that / which', 'qué', 'what'],
            ['como', 'like / as', 'cómo', 'how'],
            ['se', 'himself / herself', 'sé', 'I know'],
            ['este', 'this', 'éste', 'this one (old rule; modern style drops it)'],
            ['solo', 'only (modern style)', 'sólo', 'only (old rule)'],
          ],
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'Él habla con su padre.',
              reading: 'El hábla con su pádre.',
              meaning: 'He talks with his father.',
            },
            {
              native: '¿Cómo estás? — Estoy bien, gracias.',
              reading: '¿Cómo estás? — Estóy bien, grácias.',
              meaning: 'How are you? — I am fine, thanks.',
            },
            {
              native: 'El café de la ciudad está muy bueno.',
              reading: 'El café de la ciudád está muy buéno.',
              meaning: 'The coffee in the city is very good.',
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'warn',
          title: 'Accents are not optional in spelling',
          text: 'Spanish speakers expect the accent mark: **como** (“like”) and **cómo** (“how”) are different words, and **hablo** (“I speak”) and **habló** (“he spoke”) are different tenses. The app can show stress marks (accented readings) while you read, but in your own writing try to keep the real accents.',
        },
      ],
    },
    {
      id: 'gender-articles',
      title: 'Gender, articles & plurals',
      shortTitle: 'Gender',
      icon: 'hero-squares-2x2',
      summary: 'Every noun is masculine or feminine — how to tell, which article to use, and how to make plurals.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'All Spanish nouns have a **gender**: masculine or feminine. The article and adjectives must agree with the noun. “The” is **el** (masculine singular), **la** (feminine singular), **los** (masculine plural), **las** (feminine plural). “A / an” is **un / una**, and “some” is **unos / unas**.',
        },
        {
          kind: 'table',
          columns: ['Gender', 'Common endings', 'Articles', 'Examples'],
          rows: [
            ['Masculine', '-o, consonant, -ma (many), -pa', 'el / un / los / unos', 'el libro · un café · el problema · el mapa · los libros'],
            ['Feminine', '-a, -ción, -sión, -dad, -tad, -tud, -umbre', 'la / una / las / unas', 'la casa · una canción · la ciudad · la libertad · la costumbre'],
            ['Mixed or irregular', 'anything', 'check the dictionary', 'el día (m.) · la mano (f.) · el agua (f., but el agua / las aguas) · la foto (f.)'],
          ],
        },
        {
          kind: 'callout',
          tone: 'note',
          title: 'Endings that reliably give the gender',
          text: '**-o** is usually masculine (libro, niño, vino) and **-a** usually feminine (casa, mesa, niña). But **-ma**, **-pa**, **-ta** of Greek origin are masculine: **el problema, el tema, el sistema, el mapa, el planeta**. Words ending in **-ción, -sión, -dad, -tad, -tud, -umbre** are always feminine: la canción, la nación, la verdad, la ciudad, la virtud, la costumbre.',
        },
        {
          kind: 'table',
          columns: ['Noun ending', 'Plural rule', 'Examples'],
          rows: [
            ['Vowel (a, e, i, o, u)', 'add -s', 'casa → casas · libro → libros · mesa → mesas'],
            ['Consonant', 'add -es', 'ciudad → ciudades · profesor → profesores · mes → meses'],
            ['-z', 'change z → c, add -es', 'luz → luces · pez → peces · vez → veces'],
            ['-y after a vowel', 'add -es (y → is in some words)', 'ley → leyes · rey → reyes'],
            ['-s after an unstressed vowel', 'unchanged; use the plural article', 'el lunes → los lunes · la crisis → las crisis'],
            ['-n after a stressed vowel', 'add -es (drop the accent)', 'canción → canciones · corazón → corazones · francés → franceses'],
          ],
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'El niño tiene una manzana.',
              reading: 'El níño tiéne úna manzána.',
              meaning: 'The boy has an apple.',
            },
            {
              native: 'Las ciudades son grandes y bonitas.',
              reading: 'Las ciudádes son grándes y bonítas.',
              meaning: 'The cities are big and pretty.',
              note: 'Adjectives agree: grande → grandes, bonito → bonitas.',
            },
            {
              native: 'Un problema difícil, una solución fácil.',
              reading: 'Un probléma difícil, úna solución fácil.',
              meaning: 'A difficult problem, an easy solution.',
              note: 'problema is masculine despite ending in -a; solución is feminine.',
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'Adjective agreement',
          text: 'Adjectives come **after** the noun and match its gender and number: **el libro pequeño** / **los libros pequeños**; **la casa pequeña** / **las casas pequeñas**. Adjectives ending in **-e** or a consonant have the same masculine and feminine singular form: **un coche grande**, **una casa grande**.',
        },
      ],
    },
    {
      id: 'ser-estar-hay',
      title: 'ser, estar & hay',
      shortTitle: 'ser / estar / hay',
      icon: 'hero-arrows-right-left',
      summary: 'Three ways to say “to be” or “there is” — identity vs state vs existence.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Spanish has two verbs for “to be”: **ser** (identity, origin, profession, permanent traits) and **estar** (location, temporary state, feelings). **hay** means “there is / there are” — it never changes form.',
        },
        {
          kind: 'table',
          columns: ['Verb', 'Use', 'Examples'],
          rows: [
            ['ser', 'Identity, origin, nationality, profession, relationships, time, inherent traits', 'Soy María. · Soy de México. · Es profesora. · Son las tres. · El cielo es azul.'],
            ['estar', 'Location, temporary state, feelings, ongoing actions (with -ando/-iendo)', 'Estoy en casa. · Está cansado. · Estamos felices. · Estoy leyendo.'],
            ['hay', 'Existence: “there is / there are” — always hay', 'Hay un libro en la mesa. · ¿Hay un banco cerca? · No hay tiempo.'],
          ],
        },
        {
          kind: 'table',
          columns: ['Pronoun', 'ser', 'estar', 'tener', 'ir', 'hacer'],
          rows: [
            ['yo', 'soy', 'estoy', 'tengo', 'voy', 'hago'],
            ['tú', 'eres', 'estás', 'tienes', 'vas', 'haces'],
            ['él / ella / usted', 'es', 'está', 'tiene', 'va', 'hace'],
            ['nosotros / nosotras', 'somos', 'estamos', 'tenemos', 'vamos', 'hacemos'],
            ['vosotros / vosotras', 'sois', 'estáis', 'tenéis', 'vais', 'hacéis'],
            ['ellos / ellas / ustedes', 'son', 'están', 'tienen', 'van', 'hacen'],
          ],
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'Mi hermano es ingeniero.',
              reading: 'Mi hermáno es ingeniéro.',
              meaning: 'My brother is an engineer.',
              note: 'Profession with ser — no article.',
            },
            {
              native: 'Mi hermano está en la oficina.',
              reading: 'Mi hermáno está en la oficína.',
              meaning: 'My brother is in the office.',
              note: 'Location with estar.',
            },
            {
              native: 'En la mesa hay dos libros.',
              reading: 'En la mésa hay dos líbros.',
              meaning: 'There are two books on the table.',
              note: 'hay works for both singular and plural.',
            },
            {
              native: 'Estoy muy cansada hoy.',
              reading: 'Estóy muy cansáda hoy.',
              meaning: 'I am very tired today.',
              note: 'Temporary state with estar; cansada agrees with the speaker.',
            },
          ],
        },
        {
          kind: 'callout',
          tone: 'warn',
          title: 'Same adjective, different meaning',
          text: '**ser** + adjective describes the essence (usually lasting), **estar** + adjective describes a state: **Es tranquilo** (he is a calm person) / **Está tranquilo** (he is calm right now). **Es aburrido** (he is boring) / **Está aburrido** (he is bored). **Es listo** (he is clever) / **Está listo** (he is ready).',
        },
      ],
    },
    {
      id: 'present-tense',
      title: 'Present tense & reflexives',
      shortTitle: 'Present tense',
      icon: 'hero-bolt',
      summary: 'Regular -ar, -er, -ir endings, the key irregulars, and everyday reflexive verbs.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Spanish verbs fall into three groups by their infinitive ending: **-ar** (hablar), **-er** (comer), **-ir** (vivir). Drop the ending and add the person endings below. Because the endings carry the person, subject pronouns are often dropped: **hablo** = “I speak”.',
        },
        {
          kind: 'table',
          columns: ['Pronoun', 'hablar (-ar)', 'comer (-er)', 'vivir (-ir)'],
          rows: [
            ['yo', 'hablo', 'como', 'vivo'],
            ['tú', 'hablas', 'comes', 'vives'],
            ['él / ella / usted', 'habla', 'come', 'vive'],
            ['nosotros / nosotras', 'hablamos', 'comemos', 'vivimos'],
            ['vosotros / vosotras', 'habláis', 'coméis', 'vivís'],
            ['ellos / ellas / ustedes', 'hablan', 'comen', 'viven'],
          ],
        },
        {
          kind: 'table',
          columns: ['Verb', 'Pattern', 'Example'],
          rows: [
            ['tener (to have)', 'tengo, tienes, tiene, tenemos, tenéis, tienen', 'Tengo dos hermanos. · ¿Tienes tiempo?'],
            ['ir (to go)', 'voy, vas, va, vamos, vais, van', 'Voy al mercado. · ¿Vamos al parque?'],
            ['hacer (to do / make)', 'hago, haces, hace, hacemos, hacéis, hacen', '¿Qué haces hoy? · Hago la comida.'],
            ['venir (to come)', 'vengo, vienes, viene, venimos, venís, vienen', 'Mi amiga viene mañana.'],
            ['poder (can / to be able)', 'puedo, puedes, puede, podemos, podéis, pueden', 'No puedo ir. · ¿Puedes ayudarme?'],
            ['querer (to want / love)', 'quiero, quieres, quiere, queremos, queréis, quieren', 'Quiero un café. · ¿Quieres bailar?'],
            ['decir (to say)', 'digo, dices, dice, decimos, decís, dicen', 'Siempre dice la verdad.'],
            ['saber (to know)', 'sé, sabes, sabe, sabemos, sabéis, saben', 'No sé dónde está.'],
            ['dormir (to sleep)', 'duermo, duermes, duerme, dormimos, dormís, duermen', 'Duermo ocho horas.'],
          ],
        },
        {
          kind: 'paragraph',
          text: '**Stem-changing verbs** (e → ie, o → ue, e → i) change the stem in every form except nosotros/vosotros: **querer → quiero, quieres, quiere, queremos, queréis, quieren**; **poder → puedo, puedes, puede, podemos, podéis, pueden**; **pedir → pido, pides, pide, pedimos, pedís, piden**. **Gustar** works backwards: the thing liked is the subject — **Me gusta el café** (“I like coffee”), **Me gustan los libros** (“I like books”).',
        },
        {
          kind: 'table',
          columns: ['Reflexive verb', 'Meaning', 'Example'],
          rows: [
            ['llamarse', 'to be called', 'Me llamo Ana. · ¿Cómo te llamas?'],
            ['levantarse', 'to get up', 'Me levanto a las siete.'],
            ['ducharse', 'to shower', 'Se ducha por la mañana.'],
            ['acostarse', 'to go to bed', 'Nos acostamos tarde.'],
            ['sentirse', 'to feel', '¿Cómo te sientes? — Me siento bien.'],
          ],
          note: 'Reflexive pronouns go before the conjugated verb (me, te, se, nos, os, se): me lavo, te lavas, se lava. With an infinitive or gerund they attach to the end: voy a levantarme, estoy levantándome.',
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'Questions use the same words — just intonation',
          text: 'A statement becomes a yes/no question by raising the voice and adding **¿ ?**: **Hablas español.** → **¿Hablas español?** There is no “do/does” helper: **¿Trabajas aquí?** = “Do you work here?” Word order often puts the subject after the verb: **¿Dónde vive tu familia?**',
        },
      ],
    },
    {
      id: 'questions',
      title: 'Questions, exclamations & accent marks',
      shortTitle: 'Questions',
      icon: 'hero-question-mark-circle',
      summary: 'The upside-down marks ¿ ¡, the accented question words, and the common prepositions you will need.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Spanish questions open with an upside-down question mark **¿** and close with the normal one: **¿Cómo estás?** Exclamations use **¡ … !**: **¡Qué bien!** The opening marks are required — without them a question can be misread while reading aloud.',
        },
        {
          kind: 'table',
          columns: ['Word', 'Meaning', 'Example'],
          rows: [
            ['qué', 'what', '¿Qué es esto?'],
            ['quién / quiénes', 'who', '¿Quién es tu profesor?'],
            ['dónde', 'where', '¿Dónde está el baño?'],
            ['cuándo', 'when', '¿Cuándo llega el tren?'],
            ['cómo', 'how', '¿Cómo se dice “book” en español?'],
            ['cuánto / cuánta / cuántos / cuántas', 'how much / how many', '¿Cuántos años tienes?'],
            ['cuál', 'which / what', '¿Cuál prefieres?'],
            ['por qué', 'why (two words)', '¿Por qué estudias español?'],
            ['porque', 'because (one word, no accent)', 'Estudio porque me gusta.'],
          ],
          note: 'Every question word carries a written accent mark: qué, quién, dónde, cuándo, cómo, cuánto, cuál. Without the accent they become relative words or other senses: que (that), como (like), donde (where, relative).',
        },
        {
          kind: 'examples',
          items: [
            {
              native: '¿Dónde vives? — Vivo en Madrid.',
              reading: '¿Dónde víves? — Vívo en Madríd.',
              meaning: 'Where do you live? — I live in Madrid.',
            },
            {
              native: '¡Qué día tan bonito!',
              reading: '¡Qué día tan boníto!',
              meaning: 'What a lovely day!',
            },
            {
              native: 'Me gusta mucho la música española.',
              reading: 'Me gústa múcho la música españóla.',
              meaning: 'I like Spanish music a lot.',
            },
          ],
        },
        {
          kind: 'table',
          columns: ['Preposition', 'Use', 'Examples'],
          rows: [
            ['a', 'to, at (direction, time, person)', 'Voy a la escuela. · a las ocho · a Juan le gusta'],
            ['de', 'of, from, about', 'el libro de Ana · Soy de Perú. · Hablamos de trabajo.'],
            ['en', 'in, on, at (location; transport)', 'en casa · en el autobús · en enero'],
            ['con', 'with', 'con mi familia · café con leche'],
            ['para', 'for, in order to, destination', 'para ti · para aprender · el tren para Sevilla'],
            ['por', 'for, through, by, because of, in exchange for', 'Gracias por todo. · por la mañana · 10 euros por hora'],
            ['sin', 'without', 'sin azúcar · sin dinero'],
            ['hacia', 'towards', 'Camino hacia el centro.'],
          ],
        },
        {
          kind: 'callout',
          tone: 'note',
          title: 'para vs por',
          text: 'Both mean “for”. **Para** points to a purpose, destination, recipient or deadline: **Es para ti** (it is for you), **para el lunes** (by Monday), **para viajar** (in order to travel). **Por** points to a cause, route, exchange or duration: **por la lluvia** (because of the rain), **por la calle** (through the street), **tres euros por el café** (three euros for the coffee), **por dos años** (for two years).',
        },
      ],
    },
    {
      id: 'past-tenses',
      title: 'Preterite vs imperfect',
      shortTitle: 'Past tenses',
      icon: 'hero-clock',
      summary: 'Finished events vs background descriptions — the two main Spanish past tenses at a glance.',
      blocks: [
        {
          kind: 'paragraph',
          text: 'Spanish has two simple past tenses. The **preterite** (pretérito indefinido) tells what happened — completed actions in a sequence. The **imperfect** (pretérito imperfecto) describes how things were — habits, background, ongoing situations, age, weather and time.',
        },
        {
          kind: 'table',
          columns: ['Pronoun', 'hablar (preterite)', 'comer (preterite)', 'vivir (preterite)', 'hablar (imperfect)', 'comer (imperfect)', 'vivir (imperfect)'],
          rows: [
            ['yo', 'hablé', 'comí', 'viví', 'hablaba', 'comía', 'vivía'],
            ['tú', 'hablaste', 'comiste', 'viviste', 'hablabas', 'comías', 'vivías'],
            ['él / ella / usted', 'habló', 'comió', 'vivió', 'hablaba', 'comía', 'vivía'],
            ['nosotros / nosotras', 'hablamos', 'comimos', 'vivimos', 'hablábamos', 'comíamos', 'vivíamos'],
            ['vosotros / vosotras', 'hablasteis', 'comisteis', 'vivisteis', 'hablabais', 'comíais', 'vivíais'],
            ['ellos / ellas / ustedes', 'hablaron', 'comieron', 'vivieron', 'hablaban', 'comían', 'vivían'],
          ],
        },
        {
          kind: 'table',
          columns: ['Verb', 'ser', 'estar', 'ir', 'tener', 'hacer'],
          rows: [
            ['Preterite (yo)', 'fui', 'estuve', 'fui', 'tuve', 'hice'],
            ['Preterite (él)', 'fue', 'estuvo', 'fue', 'tuvo', 'hizo'],
            ['Imperfect (yo)', 'era', 'estaba', 'iba', 'tenía', 'hacía'],
            ['Imperfect (él)', 'era', 'estaba', 'iba', 'tenía', 'hacía'],
          ],
          note: 'In the preterite, ser and ir have the same forms (fui, fuiste, fue…) — context tells them apart.',
        },
        {
          kind: 'examples',
          items: [
            {
              native: 'Ayer fui al mercado y compré pan.',
              reading: 'Ayér fui al mercádo y compré pan.',
              meaning: 'Yesterday I went to the market and bought bread.',
              note: 'Completed sequence → preterite.',
            },
            {
              native: 'Cuando era niño, vivía en un pueblo pequeño.',
              reading: 'Cuándo éra níño, vivía en un puéblo pequéño.',
              meaning: 'When I was a child, I lived in a small village.',
              note: 'Childhood background → imperfect.',
            },
            {
              native: 'Estaba lloviendo cuando salí de casa.',
              reading: 'Estába lloviéndo cuándo salí de cása.',
              meaning: 'It was raining when I left home.',
              note: 'Background (imperfect) interrupted by an event (preterite).',
            },
          ],
        },
        {
          kind: 'list',
          items: [
            '**Preterite signal words:** ayer, anteayer, anoche, la semana pasada, el año pasado, hace dos días, el lunes, de repente, entonces.',
            '**Imperfect signal words:** antes, siempre, todos los días, cada semana, de niño, cuando era joven, mientras, normalmente, muchas veces.',
            '**Habit in the past vs single event:** **De niño, jugaba al fútbol** (I used to play football) vs **Ayer jugué al fútbol** (I played football yesterday).',
          ],
        },
        {
          kind: 'callout',
          tone: 'tip',
          title: 'The classic pair: ser / estar in the past',
          text: '**Fue** (ser, preterite) presents an event or a fact: **La fiesta fue bonita** (the party was nice). **Era** (ser, imperfect) describes a trait: **Mi abuelo era muy alto** (my grandfather was very tall). **Estuvo** (estar, preterite) is a state with an end: **Estuve enfermo dos días** (I was ill for two days). **Estaba** (estar, imperfect) is a state in progress: **Estaba cansado, por eso me fui** (I was tired, so I left).',
        },
      ],
    },
  ],
};
