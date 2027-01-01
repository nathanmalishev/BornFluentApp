const PASSING_SCORE = 80;
const MAX_SCORE_WITHOUT_EXACT = 79;

const ENGLISH_STOPWORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'am', 'was', 'were', 'be', 'been', 'being',
  'to', 'of', 'in', 'on', 'at', 'for', 'with', 'and', 'or', 'but', 'i',
  'you', 'he', 'she', 'it', 'we', 'they', 'my', 'your', 'his', 'her', 'its',
  'our', 'their', 'this', 'that', 'these', 'those', 'do', 'does', 'did',
  'have', 'has', 'had', 'will', 'would', 'can', 'could', 'should', 'may',
  'might', 'not', 'no', 'yes', 'me', 'him', 'them', 'us', 'as', 'by', 'from',
  'there', 'here', 'so', 'if', 'then', 'than', 'too', 'very',
]);

function stripChinesePunctuation(value) {
  return value.replace(/[\p{P}\p{S}\s]/gu, '');
}

function normalizePinyin(value) {
  return value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[0-9]/g, '')
    .replace(/[^a-z]/g, '');
}

function normalizeEnglishText(value) {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function englishWords(value) {
  return value.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || [];
}

function hanCharacters(value) {
  return value.match(/\p{Script=Han}/gu) || [];
}

function tokenMultiset(tokens) {
  const map = new Map();
  for (const token of tokens) {
    map.set(token, (map.get(token) || 0) + 1);
  }
  return map;
}

function similarityScore(referenceTokens, answerTokens) {
  if (referenceTokens.length === 0 || answerTokens.length === 0) return 0;
  const reference = tokenMultiset(referenceTokens);
  const answer = tokenMultiset(answerTokens);
  let overlap = 0;
  for (const [token, count] of answer) {
    const referenceCount = reference.get(token) || 0;
    if (referenceCount > 0) overlap += Math.min(count, referenceCount);
  }
  if (overlap === 0) return 0;
  const denominator = Math.max(referenceTokens.length, answerTokens.length);
  const similarity = overlap / denominator;
  return Math.max(0, Math.min(MAX_SCORE_WITHOUT_EXACT, Math.round(MAX_SCORE_WITHOUT_EXACT * similarity)));
}

function normalizeSpanishForCompare(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ');
}

function spanishTokens(value) {
  const normalized = normalizeSpanishForCompare(value);
  return normalized ? normalized.split(' ') : [];
}

function gradeSpanishListening(sentence, answer) {
  const spanishText = typeof sentence.zhText === 'string' ? sentence.zhText : '';
  const englishText = typeof sentence.enText === 'string' ? sentence.enText : '';

  const normalizedAnswer = normalizeSpanishForCompare(answer);
  if (!normalizedAnswer) return { score: 0, passed: false };

  const normalizedTarget = normalizeSpanishForCompare(spanishText);
  if (normalizedTarget && normalizedAnswer === normalizedTarget) {
    return { score: 100, passed: true };
  }

  const normalizedEnglish = normalizeSpanishForCompare(englishText);
  if (normalizedEnglish && normalizedEnglish !== normalizedTarget && normalizedAnswer === normalizedEnglish) {
    return { score: 90, passed: true };
  }

  const significantEnglishWords = [
    ...new Set(englishWords(englishText).filter((word) => !ENGLISH_STOPWORDS.has(word))),
  ];
  const answerEnglishWords = new Set(englishWords(answer));
  if (
    significantEnglishWords.length > 0 &&
    significantEnglishWords.every((word) => answerEnglishWords.has(word))
  ) {
    return { score: 90, passed: true };
  }

  const referenceTokens = spanishTokens(spanishText);
  const answerTokens = spanishTokens(answer);
  if (referenceTokens.length === 0 || answerTokens.length === 0) {
    return { score: 0, passed: false };
  }

  const reference = tokenMultiset(referenceTokens);
  const answerCounts = tokenMultiset(answerTokens);
  let overlap = 0;
  for (const [token, count] of answerCounts) {
    const referenceCount = reference.get(token) || 0;
    if (referenceCount > 0) overlap += Math.min(count, referenceCount);
  }
  const similarity = overlap / Math.max(referenceTokens.length, answerTokens.length);
  const score = Math.max(0, Math.min(90, Math.round(90 * similarity)));
  return { score, passed: score >= PASSING_SCORE };
}

export function gradeListening(sentence, rawAnswer, language = 'zh') {
  const answer = rawAnswer
    .replace(/[\p{Cc}]+/gu, ' ')
    .trim();

  if (language === 'es') {
    return gradeSpanishListening(sentence, answer);
  }

  const zhText = typeof sentence.zhText === 'string' ? sentence.zhText : '';
  const pinyinText = typeof sentence.pinyin === 'string' ? sentence.pinyin : '';
  const enText = typeof sentence.enText === 'string' ? sentence.enText : '';

  const normalizedChineseAnswer = stripChinesePunctuation(answer);
  const normalizedChineseReference = stripChinesePunctuation(zhText);
  if (
    normalizedChineseAnswer.length > 0 &&
    normalizedChineseReference.length > 0 &&
    normalizedChineseAnswer === normalizedChineseReference
  ) {
    return { score: 100, passed: true };
  }

  const normalizedPinyinAnswer = normalizePinyin(answer);
  const normalizedPinyinReference = normalizePinyin(pinyinText);
  if (
    normalizedPinyinAnswer.length > 0 &&
    normalizedPinyinReference.length > 0 &&
    normalizedPinyinAnswer === normalizedPinyinReference
  ) {
    return { score: 85, passed: true };
  }

  const normalizedEnglishAnswer = normalizeEnglishText(answer);
  const normalizedEnglishReference = normalizeEnglishText(enText);
  if (
    normalizedEnglishAnswer.length > 0 &&
    normalizedEnglishReference.length > 0 &&
    normalizedEnglishAnswer === normalizedEnglishReference
  ) {
    return { score: 82, passed: true };
  }

  const referenceEnglishWords = englishWords(enText);
  const significantReferenceWords = [...new Set(referenceEnglishWords.filter((word) => !ENGLISH_STOPWORDS.has(word)))];
  const answerEnglishWords = new Set(englishWords(answer));
  if (
    significantReferenceWords.length > 0 &&
    significantReferenceWords.every((word) => answerEnglishWords.has(word))
  ) {
    return { score: 82, passed: true };
  }

  const referenceTokens = [
    ...hanCharacters(zhText),
    ...pinyinText
      .split(/[\s\p{P}\p{S}]+/u)
      .map((part) => normalizePinyin(part))
      .filter(Boolean),
    ...referenceEnglishWords,
  ];
  const answerTokens = [
    ...hanCharacters(answer),
    ...englishWords(answer),
    ...(normalizePinyin(answer) && hanCharacters(answer).length === 0 && englishWords(answer).length === 0
      ? [normalizePinyin(answer)]
      : []),
  ];

  const score = similarityScore(referenceTokens, answerTokens);
  return { score, passed: score >= PASSING_SCORE };
}

export { PASSING_SCORE };
