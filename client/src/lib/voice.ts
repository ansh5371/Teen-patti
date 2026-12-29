import { useStore } from './store';

/**
 * The dealer's voice, spoken by the device itself. Every phone and browser ships
 * different voices, so we look for a male one, Indian English first, and lower the
 * pitch. Unknown voices are lowered further, since they may well be female.
 */
const synth: SpeechSynthesis | undefined = typeof window === 'undefined' ? undefined : window.speechSynthesis;
const MALE = [
  /rishi/i, /prabhat|ravi\b/i, /madhur|hemant/i, /google uk english male/i, /\bdaniel\b/i, /arthur|oliver/i,
  /ryan|george|thomas/i, /\b(guy|davis|david|mark|aaron|alex|tom|james|gordon|lee|reed|eddy|rocko|ralph)\b/i, /(^|[^e])male/i,
];

let chosen: { voice: SpeechSynthesisVoice | null; male: boolean } | null = null;
function choose(): { voice: SpeechSynthesisVoice | null; male: boolean } {
  const all = (synth?.getVoices() ?? []).filter((v) => /^en/i.test(v.lang));
  const indian = (v: SpeechSynthesisVoice) => /IN/i.test(v.lang.slice(3));
  for (const re of MALE) {
    const hits = all.filter((v) => re.test(v.name));
    const v = hits.find(indian) ?? hits[0];
    if (v) return { voice: v, male: true };
  }
  return { voice: all.find(indian) ?? all.find((v) => /GB/i.test(v.lang)) ?? all[0] ?? null, male: false };
}
synth?.addEventListener?.('voiceschanged', () => { chosen = null; });

/** iPhones only allow speech after it has been started once by a tap. */
let primed = false;
export function primeVoice(): void {
  if (primed || !synth || typeof SpeechSynthesisUtterance === 'undefined') return;
  primed = true;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
}

export const canSpeak = !!synth && typeof SpeechSynthesisUtterance !== 'undefined';

export function say(text: string): void {
  const { muted, dealerVoice, volume } = useStore.getState();
  if (!synth || !canSpeak || muted || !dealerVoice) return;
  if (synth.pending) synth.cancel(); // never fall a whole line behind the game
  chosen ??= choose();
  const u = new SpeechSynthesisUtterance(text);
  if (chosen.voice) u.voice = chosen.voice;
  u.lang = chosen.voice?.lang ?? 'en-IN';
  u.pitch = chosen.male ? 0.6 : 0.25;
  u.rate = 0.95;
  u.volume = Math.min(1, volume * 1.4);
  synth.speak(u);
}
export function hush(): void {
  synth?.cancel();
}
