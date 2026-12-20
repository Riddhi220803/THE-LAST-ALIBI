export type VfxEventType =
  | 'CLUE_DISCOVERED'
  | 'CLUE_VERIFIED_GENUINE'
  | 'CLUE_VERIFIED_FORGED'
  | 'FORGERY_APPLIED'
  | 'ALIBI_SHATTERED'
  | 'ALIBI_WRONG'
  | 'ABILITY_ACTIVATED'
  | 'ACCUSATION_FILED'
  | 'BALLOT_LOCKED'
  | 'VERDICT_REVEALED';

export interface VfxPayload {
  type: VfxEventType;
  title: string;
  subtitle?: string;
  x?: number;
  y?: number;
}

type Listener = (event: VfxPayload) => void;

const listeners = new Set<Listener>();
let soundEnabled = true;
let audioCtx: AudioContext | null = null;

export function isSoundEnabled(): boolean {
  return soundEnabled;
}

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

export function subscribeVfx(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function getAudioContext(): AudioContext | null {
  if (!soundEnabled || typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08,
  delaySec = 0
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const start = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(start + durationSec + 0.03);
}

export function playSfxForEvent(type: VfxEventType): void {
  if (!soundEnabled) return;
  try {
    switch (type) {
      case 'CLUE_DISCOVERED':
        playTone(523.25, 0.18, 'triangle', 0.09, 0);
        playTone(659.25, 0.22, 'triangle', 0.09, 0.08);
        playTone(783.99, 0.34, 'sine', 0.1, 0.16);
        break;
      case 'CLUE_VERIFIED_GENUINE':
        playTone(440, 0.15, 'sine', 0.08, 0);
        playTone(659.25, 0.3, 'sine', 0.09, 0.1);
        break;
      case 'CLUE_VERIFIED_FORGED':
      case 'ALIBI_SHATTERED':
      case 'ACCUSATION_FILED':
        playTone(130.81, 0.28, 'sawtooth', 0.08, 0);
        playTone(98.0, 0.36, 'triangle', 0.11, 0.07);
        break;
      case 'FORGERY_APPLIED':
        playTone(220, 0.16, 'sawtooth', 0.06, 0);
        playTone(196, 0.24, 'triangle', 0.07, 0.09);
        break;
      case 'ALIBI_WRONG':
        playTone(185, 0.22, 'square', 0.05, 0);
        playTone(146.8, 0.28, 'square', 0.05, 0.12);
        break;
      case 'ABILITY_ACTIVATED':
        playTone(392, 0.16, 'sine', 0.08, 0);
        playTone(587.33, 0.28, 'triangle', 0.09, 0.08);
        break;
      case 'BALLOT_LOCKED':
        playTone(164.81, 0.18, 'triangle', 0.09, 0);
        playTone(329.63, 0.26, 'sine', 0.08, 0.08);
        break;
      case 'VERDICT_REVEALED':
        playTone(220, 0.45, 'triangle', 0.1, 0);
        playTone(261.63, 0.45, 'triangle', 0.08, 0.12);
        playTone(329.63, 0.55, 'sine', 0.09, 0.24);
        playTone(440, 0.75, 'sine', 0.1, 0.38);
        break;
    }
  } catch {
    // Ignore audio context restriction errors
  }
}

export function playClickSfx(): void {
  try {
    playTone(420, 0.06, 'triangle', 0.035, 0);
  } catch {
    // ignore
  }
}

export function triggerVfx(payload: VfxPayload): void {
  playSfxForEvent(payload.type);
  for (const listener of listeners) {
    listener(payload);
  }
}
