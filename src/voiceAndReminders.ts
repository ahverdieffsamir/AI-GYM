export function speakRu(text: string, rate = 1.0, enabled = true): void {
  if (!enabled) return;
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ru-RU';
    utter.rate = Math.max(0.8, Math.min(1.4, rate));
    const voices = window.speechSynthesis.getVoices();
    const ruVoice = voices.find((v) =>
      v.lang.toLowerCase().startsWith('ru')
    );
    if (ruVoice) utter.voice = ruVoice;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors
  }
}

export function stopSpeaking(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}

export function playTone(freq = 528, durationSec = 0.45): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      ctx.currentTime + durationSec
    );
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec + 0.02);
    osc.onended = () => ctx.close().catch(() => undefined);
  } catch {
    // Ignore audio errors
  }
}

export function parseExerciseDurationSec(repsOrDuration: string): number | null {
  const lower = repsOrDuration.toLowerCase();
  const minMatch = lower.match(/(\d+)\s*мин/);
  if (minMatch) return Number(minMatch[1]) * 60;
  const secMatch = lower.match(/(\d+)\s*сек/);
  if (secMatch) return Number(secMatch[1]);
  return null;
}
