// ============================================================================
// CRISTAL TV ACOUSTIC HARMONIC PULSE SYNTHESIZER
// Generates crystalline harmonic chimes, pirouette swirls, wink pings,
// and broadcast opening chords using Web Audio API (zero external assets).
// ============================================================================

let audioCtx: AudioContext | null = null;
let isAudioEnabled: boolean = (() => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('cristal_tv_acoustic_enabled');
    return saved !== null ? saved === 'true' : true;
  }
  return true;
})();

const listeners = new Set<(enabled: boolean) => void>();

const getAudioContext = (): AudioContext | null => {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
};

export const setAcousticAudioEnabled = (enabled: boolean) => {
  isAudioEnabled = enabled;
  if (typeof window !== 'undefined') {
    localStorage.setItem('cristal_tv_acoustic_enabled', String(enabled));
  }
  listeners.forEach((fn) => fn(isAudioEnabled));
};

export const toggleAcousticAudio = (): boolean => {
  const newState = !isAudioEnabled;
  setAcousticAudioEnabled(newState);
  return newState;
};

export const getAcousticAudioEnabled = (): boolean => isAudioEnabled;

export const subscribeAcousticAudioState = (cb: (enabled: boolean) => void): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

// 1. Playful Wink Acoustic Twinkle
export const playAcousticWinkTwinkle = () => {
  if (!isAudioEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [1318.51, 1567.98, 2093.0]; // E6, G6, C7

  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.06);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(8.0, now);

    gain.gain.setValueAtTime(0.0001, now + i * 0.06);
    gain.gain.exponentialRampToValueAtTime(0.05, now + i * 0.06 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.06 + 0.35);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + i * 0.06);
    osc.stop(now + i * 0.06 + 0.4);
  });
};

// 2. Pirouette Dance Swirl & Glissando
export const playAcousticDanceSwirl = () => {
  if (!isAudioEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(523.25, now); // C5
  osc.frequency.exponentialRampToValueAtTime(1567.98, now + 0.8); // G6
  osc.frequency.exponentialRampToValueAtTime(2093.0, now + 1.4); // C7

  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1200, now);
  filter.frequency.exponentialRampToValueAtTime(4500, now + 1.0);
  filter.Q.setValueAtTime(4.0, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.04, now + 0.4);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.8);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 1.9);
};

// 3. Supernova Dissolve Sparkle Burst
export const playAcousticDissolveBurst = () => {
  if (!isAudioEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const freqs = [1760.0, 2637.02, 3520.0]; // A6, E7, A7

  freqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.04);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + idx * 0.04 + 0.2);

    gain.gain.setValueAtTime(0.0001, now + idx * 0.04);
    gain.gain.linearRampToValueAtTime(0.035, now + idx * 0.04 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.04 + 0.4);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + idx * 0.04);
    osc.stop(now + idx * 0.04 + 0.45);
  });
};

// 4. TV Professional Opening Chime: CRISTAL TV Broadcast Chime
export const playAcousticBroadcastChime = () => {
  if (!isAudioEnabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const chordFreqs = [523.25, 783.99, 1318.51, 1975.53, 2349.32];

  chordFreqs.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.05);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(10.0, now);

    gain.gain.setValueAtTime(0.0001, now + idx * 0.05);
    gain.gain.linearRampToValueAtTime(0.05, now + idx * 0.05 + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.05 + 1.8);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now + idx * 0.05);
    osc.stop(now + idx * 0.05 + 1.9);
  });
};
