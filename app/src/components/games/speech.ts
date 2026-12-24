/**
 * Browser speech-synthesis fallback used by the listening/tone game hooks when
 * a dictionary word or sentence has no stored audio clip.
 */
export function speakZh(text: string, rate = 0.9): void {
  if (!text || typeof window === 'undefined') return;
  const synth = window.speechSynthesis;
  const Utterance =
    (window as any).SpeechSynthesisUtterance ??
    (globalThis as any).SpeechSynthesisUtterance;
  if (!synth || typeof synth.speak !== 'function' || !Utterance) return;
  try {
    synth.cancel();
    const utterance = new Utterance(text);
    utterance.lang = 'zh-CN';
    utterance.rate = rate;
    const voices = typeof synth.getVoices === 'function' ? synth.getVoices() : [];
    const zhVoice = voices.find((voice: any) =>
      String(voice?.lang || '').toLowerCase().startsWith('zh'),
    );
    if (zhVoice) utterance.voice = zhVoice;
    synth.speak(utterance);
  } catch {
    /* speech synthesis is best-effort */
  }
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
