/**
 * AcousticCodeModem.ts
 * Esteganografía Acústica por Modulación de Frecuencia (FSK) de 4 bits en Tiempo Real
 * para sincronización autosuficiente entre la síntesis sonora de GALDR TV y la pantalla líquida de biopíxeles.
 */

export enum BiopixelCommand {
  IDLE_LIQUID = 0x00,       // Pantalla líquida en reposo (Curl Noise suave)
  FORM_RUNE_GAR = 0x01,     // Condensar biopíxeles en la runa Gar (ᚸ)
  FORM_AVATAR = 0x02,       // Esculpir rostro del narrador (Morfogénesis 0.0)
  ACTION_WALK = 0x03,       // Onda de desplazamiento / caminar
  ACTION_SPEAK_GLOW = 0x04, // Pulso Fresnel intenso al hablar
  DISSOLVE_STORM = 0x05,    // Explosión de partículas al ritmo del tambor
}

export type AcousticControlCommand =
  | { code: number; type: 'CAM_PRESET'; value: 'CLOSEUP' | 'MEDIUM' | 'WIDE' | 'ORBIT_10D' }
  | { code: number; type: 'MORPH_SHAPE'; value: 'runa_gar' | 'runa_os' | 'drakkar' | 'yggdrasil' }
  | { code: number; type: 'LOWER_THIRD_TOGGLE'; value: boolean }
  | { code: number; type: 'GUARD_SYNC'; value: string };

export const ACOUSTIC_COMMAND_TABLE: Record<number, AcousticControlCommand> = {
  0b0000: { code: 0, type: 'MORPH_SHAPE', value: 'runa_os' },
  0b0001: { code: 1, type: 'CAM_PRESET', value: 'CLOSEUP' },
  0b0010: { code: 2, type: 'CAM_PRESET', value: 'MEDIUM' },
  0b0011: { code: 3, type: 'CAM_PRESET', value: 'WIDE' },
  0b0100: { code: 4, type: 'CAM_PRESET', value: 'ORBIT_10D' },
  0b0101: { code: 5, type: 'MORPH_SHAPE', value: 'runa_gar' },
  0b0110: { code: 6, type: 'MORPH_SHAPE', value: 'runa_os' },
  0b0111: { code: 7, type: 'MORPH_SHAPE', value: 'drakkar' },
  0b1000: { code: 8, type: 'MORPH_SHAPE', value: 'yggdrasil' },
  0b1001: { code: 9, type: 'LOWER_THIRD_TOGGLE', value: true },
  0b1010: { code: 10, type: 'GUARD_SYNC', value: 'SMT_GUARD_OK' },
};

export interface AcousticModemOptions {
  freqSync?: number;
  freqZero?: number;
  freqOne?: number;
  bitDurationSec?: number;
  threshold?: number;
  carrierGain?: number;
}

export interface AcousticModemTelemetry {
  syncEnergy: number;
  zeroEnergy: number;
  oneEnergy: number;
  isReceiving: boolean;
  lastDecodedCommand: BiopixelCommand | null;
  packetCount: number;
  fskHz: number;
}

export class AcousticCodeModem {
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(512));

  private readonly requestedSync: number;
  private readonly requestedZero: number;
  private readonly requestedOne: number;
  private freqSync: number;
  private freqZero: number;
  private freqOne: number;
  private readonly bitDuration: number;
  private readonly threshold: number;
  private readonly carrierGain: number;

  private binSync = 0;
  private binZero = 0;
  private binOne = 0;

  // Buffer de recepción en tiempo real (cero asignaciones dinámicas en bucle)
  private isReceiving = false;
  private bitBuffer: number[] = [];
  private nextSampleTime = 0;
  private cooldownUntil = 0;
  private lastDecodedCommand: BiopixelCommand | null = null;
  private lastTxCode = 0;
  private lastTxTimestamp = 0;
  private lastFskHz = 18000;
  private packetCount = 0;
  private connectedSources = new Set<AudioNode>();

  constructor(audioCtx?: AudioContext, options: AcousticModemOptions = {}) {
    this.requestedSync = options.freqSync ?? 18000;
    this.requestedZero = options.freqZero ?? 18600;
    this.requestedOne = options.freqOne ?? 19200;
    this.freqSync = this.requestedSync;
    this.freqZero = this.requestedZero;
    this.freqOne = this.requestedOne;
    this.bitDuration = options.bitDurationSec ?? 0.032; // 32 ms por bit (~2 fotogramas a 60 FPS)
    this.threshold = options.threshold ?? 45;
    this.carrierGain = options.carrierGain ?? 0.04;

    if (audioCtx) {
      this.initWithContext(audioCtx);
    }
  }

  private initWithContext(ctx: AudioContext): AnalyserNode {
    if (this.audioCtx === ctx && this.analyser) {
      return this.analyser;
    }
    this.audioCtx = ctx;

    // Garantizar que las portadoras estén dentro del límite Nyquist del AudioContext
    const nyquist = ctx.sampleRate * 0.5;
    const scaleIfLowSampleRate = nyquist < 20000 ? (nyquist * 0.9) / 19200 : 1;

    this.freqSync = Math.round(this.requestedSync * scaleIfLowSampleRate);
    this.freqZero = Math.round(this.requestedZero * scaleIfLowSampleRate);
    this.freqOne = Math.round(this.requestedOne * scaleIfLowSampleRate);
    this.lastFskHz = this.freqSync;

    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.0; // Sin inercia para lectura digital precisa

    this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    const step = ctx.sampleRate / this.analyser.fftSize;

    this.binSync = Math.min(this.analyser.frequencyBinCount - 1, Math.round(this.freqSync / step));
    this.binZero = Math.min(this.analyser.frequencyBinCount - 1, Math.round(this.freqZero / step));
    this.binOne = Math.min(this.analyser.frequencyBinCount - 1, Math.round(this.freqOne / step));

    return this.analyser;
  }

  /**
   * Conecta la salida maestra de la música al módem receptor de la pantalla
   */
  public attachToMusicBus(musicOutputNode: AudioNode): void {
    const ctx = this.audioCtx ?? (musicOutputNode.context as AudioContext);
    const analyser = this.initWithContext(ctx);
    if (this.connectedSources.has(musicOutputNode)) return;
    try {
      musicOutputNode.connect(analyser);
      this.connectedSources.add(musicOutputNode);
    } catch {
      // Ignore if context differs or already connected
    }
  }

  /**
   * Desconecta una o todas las fuentes del analizador FSK
   */
  public detachFromMusicBus(musicOutputNode?: AudioNode): void {
    const analyser = this.analyser;
    if (!analyser) {
      this.connectedSources.clear();
      return;
    }
    if (musicOutputNode) {
      try {
        musicOutputNode.disconnect(analyser);
      } catch {
        // Ignore
      }
      this.connectedSources.delete(musicOutputNode);
      return;
    }

    this.connectedSources.forEach((node) => {
      try {
        node.disconnect(analyser);
      } catch {
        // Ignore
      }
    });
    this.connectedSources.clear();
  }

  /**
   * EMISOR: Inyecta un comando de 4 bits (0x00 - 0x0F) dentro de la pista musical en un instante dado
   */
  public injectCommandIntoMusic(
    destinationBus: AudioNode,
    command: BiopixelCommand | number,
    startTime?: number,
  ): void {
    const ctx = this.audioCtx ?? (destinationBus.context as AudioContext);
    if (!ctx) return;
    this.initWithContext(ctx);

    const safeStart = Math.max(startTime ?? ctx.currentTime, ctx.currentTime);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    gain.gain.setValueAtTime(0.0, safeStart);
    gain.gain.linearRampToValueAtTime(this.carrierGain, safeStart + 0.004);

    let cursor = safeStart;

    // 1. Pulso de sincronización (Start)
    osc.frequency.setValueAtTime(this.freqSync, cursor);
    cursor += this.bitDuration;

    // 2. Codificar los 4 bits del comando (MSB a LSB)
    const nibble = Number(command) & 0x0f;
    this.lastTxCode = nibble;
    this.lastTxTimestamp = Date.now();
    this.lastFskHz = nibble & 1 ? this.freqOne : this.freqZero;

    for (let bitIdx = 3; bitIdx >= 0; bitIdx--) {
      const bit = (nibble >> bitIdx) & 1;
      const freq = bit === 1 ? this.freqOne : this.freqZero;
      osc.frequency.setValueAtTime(freq, cursor);
      cursor += this.bitDuration;
    }

    // 3. Apagar portadora limpiamente sin clics
    gain.gain.setValueAtTime(this.carrierGain, cursor);
    gain.gain.linearRampToValueAtTime(0.0, cursor + 0.005);

    osc.connect(gain);
    gain.connect(destinationBus);

    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore
      }
    };

    osc.start(safeStart);
    osc.stop(cursor + 0.01);
  }

  /**
   * Compatibilidad directa con consola MCR para emitir un nibble FSK de 4 bits
   */
  public transmitControlNibble(
    ctx: AudioContext | null,
    destNode: AudioNode | null,
    nibble4Bit: number,
  ): { frequencyHz: number; nibbleBinary: string; command: AcousticControlCommand | null } {
    const safe = Math.max(0, Math.min(15, Math.floor(nibble4Bit)));
    this.lastTxCode = safe;
    this.lastTxTimestamp = Date.now();
    if (ctx && destNode) {
      this.initWithContext(ctx);
      this.injectCommandIntoMusic(destNode, safe, ctx.currentTime);
    }
    this.packetCount += 1;
    const freqHz = safe % 2 === 1 ? this.freqOne : this.freqZero;
    this.lastFskHz = freqHz;
    return {
      frequencyHz: freqHz,
      nibbleBinary: safe.toString(2).padStart(4, '0'),
      command: ACOUSTIC_COMMAND_TABLE[safe] ?? null,
    };
  }

  /**
   * RECEPTOR: Ejecutar a 60 FPS dentro del bucle de la pantalla líquida de biopíxeles.
   * Devuelve un BiopixelCommand cuando decodifica una instrucción oculta en la música.
   */
  public listenFrame(currentTimeSec?: number): BiopixelCommand | null {
    if (!this.analyser || !this.audioCtx) return null;
    const nowSec = currentTimeSec ?? this.audioCtx.currentTime;
    this.analyser.getByteFrequencyData(this.freqData);

    const energySync = this.freqData[this.binSync];
    const energyZero = this.freqData[this.binZero];
    const energyOne = this.freqData[this.binOne];
    const margin = 12;

    if (nowSec + this.bitDuration < this.nextSampleTime - this.bitDuration * 6) {
      this.reset();
    }

    if (
      !this.isReceiving &&
      nowSec >= this.cooldownUntil &&
      energySync > this.threshold &&
      energySync > energyZero + margin &&
      energySync > energyOne + margin
    ) {
      this.isReceiving = true;
      this.bitBuffer.length = 0;
      this.nextSampleTime = nowSec + this.bitDuration;
      return null;
    }

    if (this.isReceiving && nowSec >= this.nextSampleTime) {
      if (nowSec - this.nextSampleTime > this.bitDuration * 1.2) {
        this.isReceiving = false;
        this.bitBuffer.length = 0;
        return null;
      }

      this.nextSampleTime += this.bitDuration;

      if (energyOne > this.threshold && energyOne > energyZero) {
        this.bitBuffer.push(1);
      } else if (energyZero > this.threshold && energyZero >= energyOne) {
        this.bitBuffer.push(0);
      } else {
        this.isReceiving = false;
        this.bitBuffer.length = 0;
        return null;
      }

      if (this.bitBuffer.length === 4) {
        this.isReceiving = false;
        const decodedValue =
          ((this.bitBuffer[0] & 1) << 3) |
          ((this.bitBuffer[1] & 1) << 2) |
          ((this.bitBuffer[2] & 1) << 1) |
          (this.bitBuffer[3] & 1);

        this.bitBuffer.length = 0;
        this.cooldownUntil = nowSec + this.bitDuration * 0.75;
        this.lastDecodedCommand = decodedValue as BiopixelCommand;
        this.packetCount += 1;
        return this.lastDecodedCommand;
      }
    }

    return null;
  }

  public getSpectrumTelemetry(): AcousticModemTelemetry {
    if (this.analyser) {
      this.analyser.getByteFrequencyData(this.freqData);
    }
    return {
      syncEnergy: this.freqData[this.binSync] ?? 0,
      zeroEnergy: this.freqData[this.binZero] ?? 0,
      oneEnergy: this.freqData[this.binOne] ?? 0,
      isReceiving: this.isReceiving,
      lastDecodedCommand: this.lastDecodedCommand,
      packetCount: this.packetCount,
      fskHz: this.lastFskHz,
    };
  }

  public getAnalyserNode(): AnalyserNode | null {
    return this.analyser;
  }

  public getLastTransmission(): { code: number; timestamp: number; binary: string } {
    return {
      code: this.lastTxCode,
      timestamp: this.lastTxTimestamp,
      binary: this.lastTxCode.toString(2).padStart(4, '0'),
    };
  }

  public reset(): void {
    this.isReceiving = false;
    this.bitBuffer.length = 0;
    this.nextSampleTime = 0;
    this.cooldownUntil = 0;
  }
}

export const acousticModem = new AcousticCodeModem();
