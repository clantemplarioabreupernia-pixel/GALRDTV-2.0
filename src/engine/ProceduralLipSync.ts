/**
 * ProceduralLipSync.ts
 * Análisis espectral FFT Zero-GC en 3 bandas anatómicas para articulación vocal 3D
 * y detección de voz para Auto-Ducking automático del 45% en el Master Control Room (MCR).
 */

export interface LipSyncConfig {
  fftSize?: number;        // Tamaño FFT (ej. 512 o 1024)
  attackSpeed?: number;    // Velocidad de apertura (0.0 - 1.0)
  releaseSpeed?: number;   // Velocidad de cierre (0.0 - 1.0)
  noiseGate?: number;      // Umbral mínimo de energía (ej. 0.06)
  gainMultiplier?: number; // Sensibilidad de la voz
  onDuckingChange?: (active: boolean) => void;
}

export interface VisemeState {
  jawOpen: number;         // Graves (100 - 400 Hz)
  mouthFunnel: number;     // Medios (400 - 2000 Hz)
  mouthStretch: number;    // Sibilantes / Agudos (4000 - 8000 Hz)
  isSpeaking: boolean;     // Bandera para Auto-Ducking de MCR
  totalEnergy: number;     // Energía global para Biopíxeles y Fresnel
}

export type LipSyncWeights = VisemeState & {
  rmsLevel: number;
  duckingActive: boolean;
};

export class ProceduralLipSync {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private frequencyData: Uint8Array<ArrayBuffer>;
  private binFrequencyStep = 48000 / 512;

  private lowBins: [number, number] = [1, 4];
  private midBins: [number, number] = [4, 21];
  private highBins: [number, number] = [43, 85];

  private attack: number;
  private release: number;
  private gate: number;
  private gainMult: number;
  private syntheticEnergy = 0;
  private syntheticFormant = 0.5;
  private lastDucking = false;
  private onDuckingChange?: (active: boolean) => void;

  private state: LipSyncWeights = {
    jawOpen: 0,
    mouthFunnel: 0,
    mouthStretch: 0,
    isSpeaking: false,
    totalEnergy: 0,
    rmsLevel: 0,
    duckingActive: false,
  };

  constructor(audioCtx?: AudioContext | null, config: LipSyncConfig = {}) {
    const fftSize = config.fftSize ?? 512;
    this.attack = config.attackSpeed ?? 0.45;
    this.release = config.releaseSpeed ?? 0.22;
    this.gate = config.noiseGate ?? 0.06;
    this.gainMult = config.gainMultiplier ?? 1.65;
    this.onDuckingChange = config.onDuckingChange;

    if (audioCtx) {
      this.audioCtx = audioCtx;
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = fftSize;
      this.analyser.smoothingTimeConstant = 0.55;
      this.frequencyData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.recalibrateBins(this.audioCtx.sampleRate, fftSize, this.analyser.frequencyBinCount);
    } else {
      this.frequencyData = new Uint8Array(new ArrayBuffer(fftSize / 2));
    }
  }

  private recalibrateBins(sampleRate: number, fftSize: number, binCount: number): void {
    this.binFrequencyStep = sampleRate / fftSize;
    const freqToBin = (freqHz: number) =>
      Math.max(0, Math.min(binCount - 1, Math.round(freqHz / this.binFrequencyStep)));
    // Bandas anatómicas calibradas para español e inglés antiguo
    this.lowBins = [freqToBin(100), freqToBin(400)];
    this.midBins = [freqToBin(400), freqToBin(2000)];
    this.highBins = [freqToBin(4000), freqToBin(8000)];
  }

  public attachAnalyser(analyser: AnalyserNode | null): void {
    this.analyser = analyser;
    if (analyser) {
      this.audioCtx = analyser.context as AudioContext;
      if (this.frequencyData.length !== analyser.frequencyBinCount) {
        this.frequencyData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      }
      this.recalibrateBins(this.audioCtx.sampleRate, analyser.fftSize, analyser.frequencyBinCount);
    }
  }

  public setSyntheticSpeechEnvelope(energy: number, formant = 0.5): void {
    this.syntheticEnergy = Math.max(0, Math.min(1, energy));
    this.syntheticFormant = Math.max(0, Math.min(1, formant));
  }

  private getBandEnergy(startBin: number, endBin: number): number {
    if (endBin < startBin) return 0;
    let sum = 0;
    let count = 0;
    for (let i = startBin; i <= endBin; i++) {
      sum += this.frequencyData[i];
      count++;
    }
    return count > 0 ? sum / (count * 255) : 0;
  }

  public getInputNode(): AnalyserNode | null {
    return this.analyser;
  }

  public connectSource(source: AudioNode): void {
    if (this.analyser) {
      source.connect(this.analyser);
    }
  }

  /**
   * Actualiza los visemas sin asignaciones dinámicas de memoria (Zero-GC a 60 FPS).
   */
  public update(elapsedSec = performance.now() * 0.001): LipSyncWeights {
    let rawLow = 0;
    let rawMid = 0;
    let rawHigh = 0;

    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.frequencyData);
      rawLow = this.getBandEnergy(this.lowBins[0], this.lowBins[1]);
      rawMid = this.getBandEnergy(this.midBins[0], this.midBins[1]);
      rawHigh = this.getBandEnergy(this.highBins[0], this.highBins[1]);
    }

    if (this.syntheticEnergy > 0.02) {
      const syl = 0.65 + 0.35 * Math.sin(elapsedSec * 14.0);
      rawLow = Math.max(rawLow, this.syntheticEnergy * 0.52 * syl);
      rawMid = Math.max(rawMid, this.syntheticEnergy * (0.28 + 0.42 * this.syntheticFormant));
      rawHigh = Math.max(rawHigh, this.syntheticEnergy * (0.62 - this.syntheticFormant * 0.3));
    }

    const targetJaw = rawLow > this.gate ? Math.min(1, rawLow * this.gainMult) : 0;
    const targetFunnel = rawMid > this.gate * 0.85 ? Math.min(1, rawMid * (this.gainMult * 0.95)) : 0;
    const targetStretch = rawHigh > this.gate * 0.65 ? Math.min(1, rawHigh * (this.gainMult * 1.15)) : 0;

    this.state.jawOpen += (targetJaw - this.state.jawOpen) * (targetJaw > this.state.jawOpen ? this.attack : this.release);
    this.state.mouthFunnel += (targetFunnel - this.state.mouthFunnel) * (targetFunnel > this.state.mouthFunnel ? this.attack : this.release);
    this.state.mouthStretch += (targetStretch - this.state.mouthStretch) * (targetStretch > this.state.mouthStretch ? this.attack : this.release);

    const energy = Math.min(
      1,
      this.state.jawOpen * 0.5 + this.state.mouthFunnel * 0.35 + this.state.mouthStretch * 0.25,
    );
    this.state.totalEnergy = energy;
    this.state.rmsLevel = energy;
    this.state.isSpeaking = energy > 0.085;
    this.state.duckingActive = this.state.isSpeaking;

    if (this.state.isSpeaking !== this.lastDucking) {
      this.lastDucking = this.state.isSpeaking;
      this.onDuckingChange?.(this.state.isSpeaking);
    }

    return this.state;
  }

  public getState(): LipSyncWeights {
    return this.state;
  }

  public reset(): void {
    this.state.jawOpen = 0;
    this.state.mouthFunnel = 0;
    this.state.mouthStretch = 0;
    this.state.isSpeaking = false;
    this.state.totalEnergy = 0;
    this.state.rmsLevel = 0;
    this.state.duckingActive = false;
    this.syntheticEnergy = 0;
  }
}
