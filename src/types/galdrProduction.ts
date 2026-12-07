import { CameraPresetMode } from '../engine/EstudioCinematograficoEngine';
import { BiopixelSdfShape } from '../engine/MorphogenesisTransition';
import { PRESETS_INSTRUMENTOS } from '../utils/galdrAudio';

export type ProductionFormat =
  | 'cuento'
  | 'documental'
  | 'video_musical'
  | 'duelo_us_uk'
  | 'old_english';

export type GaldrInstrumentName = keyof typeof PRESETS_INSTRUMENTOS;

export interface GaldrEscaletaItem {
  cueCode: string;
  timecode: string;
  durationSec: number;
  segmentType: 'APERTURA' | 'BLOQUE_IA' | 'NARRACION_10D' | 'MUSICAL_P33' | 'CIERRE';
  cameraCue: CameraPresetMode;
  audioCue: string;
  lowerThirdHeadline: string;
}

export interface GaldrBiopixelParams {
  sdfShape: BiopixelSdfShape;
  particleCount: number;
  viscosity: number;
  morphTarget: number;
  turbulence: number;
  dissolveHex: string;
  coreHex: string;
  cauchyTension: number;
}

export interface GaldrScene {
  sceneNumber: number;
  title: string;
  durationSec?: number;
  speaker: string;
  voicePitchHz: number;
  camera: CameraPresetMode;
  runeGlyph: string;
  runeSequence: string[];
  instrument: GaldrInstrumentName;
  sdfShape: BiopixelSdfShape;
  viscosity: number;
  morphTarget: number;
  turbulence?: number;
  dissolveHex: string;
  coreHex?: string;
  imagePrompt?: string;
  biopixelParams?: GaldrBiopixelParams;
  lawApplied: string;
  oldEnglishLine: string;
  englishLine: string;
  spanishLine: string;
}

export interface GaldrProductionPackage {
  id: string;
  title: string;
  format: ProductionFormat;
  physicsSummary: string;
  scriptSummary?: string;
  source: 'AI_GEMINI' | 'LOCAL_PRESET';
  helixScript?: string;
  godelProduct?: string;
  escaleta?: GaldrEscaletaItem[];
  scenes: GaldrScene[];
}
