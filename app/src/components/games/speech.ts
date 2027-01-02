/**
 * Browser speech-synthesis fallback used by game hooks when a dictionary word
 * or sentence has no stored audio clip. Language-aware: each language uses its
 * configured locale voices (`zh-CN`, `ru-RU`, `es-ES`, `fr-FR`).
 */
import { languageConfig, type LanguageCode } from '../../lib/languages';

export function speakText(
  text: string,
  language: LanguageCode = 'zh',
  rate = 0.9,
): void {
  if (!text || typeof window === 'undefined') return;
  const synth = window.speechSynthesis;
  const Utterance =
    (window as any).SpeechSynthesisUtterance ??
    (globalThis as any).SpeechSynthesisUtterance;
  if (!synth || typeof synth.speak !== 'function' || !Utterance) return;
  const config = languageConfig(language);
  try {
    synth.cancel();
    const utterance = new Utterance(text);
    utterance.lang = config.speech.locale;
    utterance.rate = rate;
    const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
    // Match voices by the locale's language subtag (`es-ES` -> `es`,
    // `ru-RU` -> `ru`, `fr-FR` -> `fr`, `zh-CN` -> `zh`).
    const prefix = config.speech.locale.split('-')[0].toLowerCase();
    const preferredIds = new Set(config.speech.voices.map((voice) => voice.id));
    const match =
      voices.find((voice: any) => preferredIds.has(String(voice?.name || voice?.voiceURI || ''))) ??
      voices.find((voice: any) =>
        String(voice?.lang || '').toLowerCase().startsWith(prefix),
      );
    if (match) utterance.voice = match;
    synth.speak(utterance);
  } catch {
    /* speech synthesis is best-effort */
  }
}

/** Backward-compatible Chinese speech helper. */
export function speakZh(text: string, rate = 0.9): void {
  speakText(text, 'zh', rate);
}

export function stopSpeech(): void {
  if (typeof window === 'undefined') return;
  const synth = window.speechSynthesis;
  if (!synth || typeof synth.cancel !== 'function') return;
  try {
    synth.cancel();
  } catch {
    /* ignore */
  }
}
