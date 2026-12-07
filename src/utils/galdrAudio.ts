import { RUNAS_33 } from '../data/runas33';

/**
 * galdrAudio.ts
 * Motor sonoro procedural P₃₃ en Web Audio API para el Estudio GALDR Records & TV:
 * - Síntesis física de instrumentos históricos nórdicos + Rock Industrial (Kulning, Fidla, Tagelharpa, Lur, Tambor, RockTagelharpa)
 * - Modulación de fase Z4 y saturación tanh(drive)
 * - Ecualizador Maestro de 4 bandas sintonizado en frecuencias P₃₃ (261, 327, 392, 519 Hz)
 */

export interface PresetInstrumento {
  id: string;
  nombre: string;
  label: string;
  tipoOnda: OscillatorType;
  waveform: OscillatorType;
  armonicos: number[];
  ataque: number;
  decaimiento: number;
  filtroHz: number;
  ruidoPercusion?: number;
}

export const PRESETS_INSTRUMENTOS: Record<
  'Kulning' | 'Fidla' | 'Tagelharpa' | 'Lur' | 'Tambor' | 'RockTagelharpa',
  PresetInstrumento
> = {
  Kulning: {
    id: 'Kulning',
    nombre: 'Kulning (Voz Nórdica)',
    label: 'Kulning (Voz Nórdica)',
    tipoOnda: 'sine',
    waveform: 'sine',
    armonicos: [1, 0.35, 0.14],
    ataque: 0.04,
    decaimiento: 0.32,
    filtroHz: 3400,
  },
  Fidla: {
    id: 'Fidla',
    nombre: 'Fidla (Violín de Arco)',
    label: 'Fidla (Violín de Arco)',
    tipoOnda: 'sawtooth',
    waveform: 'sawtooth',
    armonicos: [1, 0.65, 0.38, 0.22],
    ataque: 0.055,
    decaimiento: 0.24,
    filtroHz: 2600,
  },
  Tagelharpa: {
    id: 'Tagelharpa',
    nombre: 'Tagelharpa (Lira de Crin)',
    label: 'Tagelharpa (Lira de Crin)',
    tipoOnda: 'sawtooth',
    waveform: 'sawtooth',
    armonicos: [1, 0.85, 0.55, 0.3],
    ataque: 0.035,
    decaimiento: 0.42,
    filtroHz: 1900,
  },
  Lur: {
    id: 'Lur',
    nombre: 'Lur (Trompa Grave P₃₃)',
    label: 'Lur (Trompa Grave P₃₃)',
    tipoOnda: 'triangle',
    waveform: 'triangle',
    armonicos: [1, 0.9, 0.45],
    ataque: 0.06,
    decaimiento: 0.48,
    filtroHz: 950,
  },
  Tambor: {
    id: 'Tambor',
    nombre: 'Tambor de Marco Ritual',
    label: 'Tambor de Marco Ritual',
    tipoOnda: 'sine',
    waveform: 'sine',
    armonicos: [1, 0.4],
    ataque: 0.006,
    decaimiento: 0.22,
    filtroHz: 420,
    ruidoPercusion: 0.45,
  },
  RockTagelharpa: {
    id: 'RockTagelharpa',
    nombre: 'Rock Nórdico (Cuerdas + Overdrive)',
    label: 'Rock Nórdico (Cuerdas + Overdrive)',
    tipoOnda: 'sawtooth',
    waveform: 'sawtooth',
    armonicos: [1, 0.92, 0.7, 0.48],
    ataque: 0.02,
    decaimiento: 0.38,
    filtroHz: 2800,
  },
};

export type InstrumentName = keyof typeof PRESETS_INSTRUMENTOS;

export interface BandaEQ {
  grave261: number;
  medio327: number;
  agudo392: number;
  muyAgudo519: number;
}

export interface OpcionesTocar {
  faseZ4?: 0 | 1 | 2 | 3;
  driveTanh?: number;
  volumen?: number;
  audioCtx?: AudioContext;
  destinationBus?: AudioNode;
}

export type TocarInstrumentoOptions = OpcionesTocar;

const driveCurveCache: Record<number, Float32Array<ArrayBuffer>> = {};

function getTanhCurve(drive: number): Float32Array<ArrayBuffer> {
  const key = Math.round(drive * 10);
  if (!driveCurveCache[key]) {
    const len = 256;
    const arr = new Float32Array(new ArrayBuffer(len * 4));
    const safeDrive = Math.max(1, Math.min(6, drive));
    for (let i = 0; i < len; i++) {
      const x = (i * 2) / len - 1;
      arr[i] = Math.tanh(x * safeDrive);
    }
    driveCurveCache[key] = arr;
  }
  return driveCurveCache[key];
}

class GaldrAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBusGain: GainNode | null = null;
  private voiceBusGain: GainNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private eqValues: BandaEQ = {
    grave261: 50,
    medio327: 50,
    agudo392: 50,
    muyAgudo519: 50,
  };
  private analyser: AnalyserNode | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private loopTimer: number | null = null;
  private currentInstrument: InstrumentName = 'Tagelharpa';
  private baseMusicVolume = 0.78;
  private ducked = false;
  private muted = false;

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;

      this.musicBusGain = this.ctx.createGain();
      this.musicBusGain.gain.value = this.baseMusicVolume;

      this.voiceBusGain = this.ctx.createGain();
      this.voiceBusGain.gain.value = 0.95;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.75;

      const freqs = [261.6256, 327.032, 392.4384, 519.25];
      this.eqFilters = freqs.map((f, idx) => {
        const filt = this.ctx!.createBiquadFilter();
        filt.type = idx === 0 ? 'lowshelf' : idx === 3 ? 'highshelf' : 'peaking';
        filt.frequency.value = f;
        filt.Q.value = 1.4;
        filt.gain.value = 0;
        return filt;
      });

      this.mediaDest = this.ctx.createMediaStreamDestination();

      this.musicBusGain.connect(this.masterGain);
      this.voiceBusGain.connect(this.analyser);
      this.analyser.connect(this.masterGain);

      this.masterGain.connect(this.eqFilters[0]);
      this.eqFilters[0].connect(this.eqFilters[1]);
      this.eqFilters[1].connect(this.eqFilters[2]);
      this.eqFilters[2].connect(this.eqFilters[3]);
      this.eqFilters[3].connect(this.ctx.destination);
      this.eqFilters[3].connect(this.mediaDest);

      this.setMasterEQ(this.eqValues);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMasterEQ(eq: BandaEQ): void {
    this.eqValues = { ...eq };
    if (this.eqFilters.length !== 4) return;
    const values = [eq.grave261, eq.medio327, eq.agudo392, eq.muyAgudo519];
    values.forEach((v, idx) => {
      const db = ((v - 50) / 50) * 12;
      this.eqFilters[idx].gain.value = db;
    });
  }

  public getMasterEQ(): BandaEQ {
    return { ...this.eqValues };
  }

  public getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  public getMusicBusNode(): GainNode | null {
    return this.musicBusGain;
  }

  public getMasterDestinationStream(): MediaStream | null {
    return this.mediaDest?.stream ?? null;
  }

  public getMasterGainNode(): GainNode | null {
    return this.masterGain;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.85, ctx.currentTime, 0.04);
  }

  public setMusicVolume(vol: number): void {
    this.baseMusicVolume = Math.max(0, Math.min(1, vol));
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBusGain) return;
    const effective = this.ducked ? this.baseMusicVolume * 0.55 : this.baseMusicVolume;
    this.musicBusGain.gain.setTargetAtTime(effective, ctx.currentTime, 0.08);
  }

  public setDuckingActive(active: boolean): void {
    if (this.ducked === active) return;
    this.ducked = active;
    if (!this.ctx || !this.musicBusGain) return;
    const target = active ? this.baseMusicVolume * 0.55 : this.baseMusicVolume;
    this.musicBusGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.09);
  }

  public playFrequency(
    frecuenciaHz: number,
    instrumento: InstrumentName = this.currentInstrument,
    duracionSec = 0.4,
    opciones: OpcionesTocar = {},
  ): void {
    const ctx = opciones.audioCtx ?? this.ensureContext();
    if (!ctx || (this.muted && !opciones.audioCtx)) return;
    const destination = opciones.destinationBus ?? this.musicBusGain;
    if (!destination) return;

    const preset = PRESETS_INSTRUMENTOS[instrumento] ?? PRESETS_INSTRUMENTOS.Tagelharpa;
    const now = ctx.currentTime;
    const vol = Math.max(0.01, Math.min(1.4, opciones.volumen ?? 0.9)) * 0.24;
    const faseOffset = (opciones.faseZ4 ?? 0) * 0.0025;

    const shaper = ctx.createWaveShaper();
    shaper.curve = getTanhCurve(opciones.driveTanh ?? 2.2);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(preset.filtroHz, now);
    filter.Q.value = instrumento === 'Tambor' ? 3.5 : 1.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(vol, now + preset.ataque);
    env.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.12, duracionSec));

    shaper.connect(filter);
    filter.connect(env);
    env.connect(destination);

    if (instrumento === 'Tambor') {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const baseDrum = Math.max(55, Math.min(140, frecuenciaHz * 0.28));
      osc.frequency.setValueAtTime(baseDrum * 1.9, now);
      osc.frequency.exponentialRampToValueAtTime(baseDrum, now + 0.09);
      osc.connect(shaper);
      osc.start(now + faseOffset);
      osc.stop(now + Math.max(0.18, duracionSec) + 0.04);
      return;
    }

    const baseFreq = instrumento === 'Lur' ? frecuenciaHz * 0.5 : frecuenciaHz;

    preset.armonicos.forEach((amp, i) => {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? preset.tipoOnda : 'triangle';
      osc.frequency.setValueAtTime(baseFreq * (i + 1), now + faseOffset);
      osc.detune.setValueAtTime(((opciones.faseZ4 ?? 0) - 1.5) * 3.5, now);

      const g = ctx.createGain();
      g.gain.value = amp * 0.45;
      osc.connect(g);
      g.connect(shaper);

      osc.start(now + faseOffset);
      osc.stop(now + Math.max(0.15, duracionSec) + 0.05);
    });
  }

  public playRuneInstrument(
    runeGlyphOrPrime: string | number,
    instrument: InstrumentName = this.currentInstrument,
    durationSec = 0.55,
    onVoiceBus = false,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicBusGain || !this.voiceBusGain || this.muted) return;

    const rune =
      typeof runeGlyphOrPrime === 'number'
        ? RUNAS_33.find((r) => r.primo === runeGlyphOrPrime) ?? RUNAS_33[0]
        : RUNAS_33.find((r) => r.glyph === runeGlyphOrPrime) ?? RUNAS_33[0];

    this.playFrequency(rune.frecuenciaHz, instrument, durationSec, {
      audioCtx: ctx,
      destinationBus: onVoiceBus ? this.voiceBusGain : this.musicBusGain,
      faseZ4: ((rune.index % 4) as 0 | 1 | 2 | 3),
      driveTanh: instrument === 'RockTagelharpa' ? 3.1 : 1.6,
      volumen: 0.72,
    });
  }

  public startProceduralSequence(
    runeGlyphs: string[],
    instrument: InstrumentName,
    tempoBpm = 96,
  ): void {
    this.stopProceduralSequence();
    this.currentInstrument = instrument;
    const glyphs = runeGlyphs.length > 0 ? runeGlyphs : ['ᚠ', 'ᚢ', 'ᚦ', 'ᚩ', 'ᚱ'];
    let step = 0;
    const stepMs = Math.max(180, Math.round((60 / Math.max(40, tempoBpm)) * 1000));

    this.playRuneInstrument(glyphs[0], instrument, (stepMs / 1000) * 1.15);
    this.loopTimer = window.setInterval(() => {
      step = (step + 1) % glyphs.length;
      this.playRuneInstrument(glyphs[step], instrument, (stepMs / 1000) * 1.2);
      if (step % 4 === 0) {
        this.playRuneInstrument(glyphs[0], 'Tambor', 0.35);
      }
    }, stepMs);
  }

  public stopProceduralSequence(): void {
    if (this.loopTimer !== null) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }

  public speakLineWithSynth(
    text: string,
    pitchHz = 140,
    onProgress?: (energy: number, formant: number) => void,
  ): () => void {
    const ctx = this.ensureContext();
    let cancelled = false;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.rate = 0.96;
        utter.pitch = Math.max(0.6, Math.min(1.6, pitchHz / 150));
        window.speechSynthesis.speak(utter);
      } catch {
        // Fallback to formant pulse below
      }
    }

    const words = text.trim().split(/\s+/).filter(Boolean);
    const totalMs = Math.max(1600, words.length * 360);
    const startedAt = performance.now();

    const interval = window.setInterval(() => {
      if (cancelled) return;
      const elapsed = performance.now() - startedAt;
      if (elapsed >= totalMs) {
        onProgress?.(0, 0.5);
        this.setDuckingActive(false);
        clearInterval(interval);
        return;
      }
      const norm = elapsed / totalMs;
      const energy = 0.35 + 0.6 * Math.abs(Math.sin(norm * Math.max(4, words.length) * Math.PI));
      const formant = 0.25 + 0.7 * (0.5 + 0.5 * Math.cos(norm * 19.0));
      onProgress?.(energy, formant);
      this.setDuckingActive(true);

      if (
        ctx &&
        this.voiceBusGain &&
        !this.muted &&
        Math.floor(elapsed / 180) !== Math.floor((elapsed - 60) / 180)
      ) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = pitchHz * (0.92 + formant * 0.24);
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.linearRampToValueAtTime(0.035, ctx.currentTime + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.16);
        osc.connect(g);
        g.connect(this.voiceBusGain);
        osc.start();
        osc.stop(ctx.currentTime + 0.18);
      }
    }, 60);

    return () => {
      cancelled = true;
      clearInterval(interval);
      onProgress?.(0, 0.5);
      this.setDuckingActive(false);
    };
  }
}

export const galdrAudio = new GaldrAudioEngine();

export function setMasterEQ(eq: BandaEQ): void {
  galdrAudio.ensureContext();
  galdrAudio.setMasterEQ(eq);
}

export function tocarInstrumento(
  frecuenciaHz: number,
  instrumento: InstrumentName = 'Tagelharpa',
  duracionSec = 0.4,
  opciones: OpcionesTocar = {},
): void {
  galdrAudio.playFrequency(frecuenciaHz, instrumento, duracionSec, opciones);
}
