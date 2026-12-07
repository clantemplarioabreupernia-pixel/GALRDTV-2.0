import { F0_BASE_HZ, RUNAS_33, buscarRunaPorGlifo, calcularFirmaGodel } from '../data/runas33';
import { PRESETS_INSTRUMENTOS } from '../utils/galdrAudio';
import { buildHelixScriptForScene } from './qOmegaCore';
import {
  GaldrBiopixelParams,
  GaldrEscaletaItem,
  GaldrInstrumentName,
  GaldrProductionPackage,
  GaldrScene,
  ProductionFormat,
} from '../types/galdrProduction';
import { CameraPresetMode } from '../engine/EstudioCinematograficoEngine';
import { BiopixelSdfShape } from '../engine/MorphogenesisTransition';

export const GALDR_TV_DIRECTOR_SYSTEM_PROMPT =
  'GALDR TV Director: Orquestador cinematográfico procedural 10D que compila escaleta de emisión, guion trilingüe (Ænglisc/EN/ES), prompts de imagen fotorrealistas y parámetros físicos de 18,000 biopíxeles en sintonía P₃₃ (261.6256 Hz).';

export interface GaldrAgentRequestOptions {
  format?: ProductionFormat;
  titleHint?: string;
  systemRole?: string;
  signal?: AbortSignal;
}

export interface GaldrJsonDocument extends GaldrProductionPackage {
  schemaVersion: 'galdr.v1';
  modelUsed: string;
  baseHz: number;
  godelSignature: string;
  generatedAt: string;
  escaleta: GaldrEscaletaItem[];
  scriptSummary: string;
}

const VALID_CAMERAS: readonly CameraPresetMode[] = [
  'primer_plano',
  'plano_medio',
  'panoramica_runica',
  'CLOSEUP',
  'MEDIUM',
  'WIDE',
  'ORBIT_10D',
  'LOW_ANGLE',
];

const VALID_SDF_SHAPES: readonly BiopixelSdfShape[] = [
  'runa_gar',
  'runa_os',
  'drakkar',
  'yggdrasil',
  'torus_p33',
];

const VALID_SEGMENT_TYPES: readonly GaldrEscaletaItem['segmentType'][] = [
  'APERTURA',
  'BLOQUE_IA',
  'NARRACION_10D',
  'MUSICAL_P33',
  'CIERRE',
];

function formatTimecode(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function sanitizeScene(raw: Partial<GaldrScene>, index: number): GaldrScene {
  const fallbackRuna = RUNAS_33[index % RUNAS_33.length];
  const resolvedRuna =
    (typeof raw.runeGlyph === 'string' && buscarRunaPorGlifo(raw.runeGlyph.trim())) || fallbackRuna;

  const rawSeq = Array.isArray(raw.runeSequence) ? raw.runeSequence : [];
  const normalizedSeq = rawSeq
    .map((g) => (typeof g === 'string' ? buscarRunaPorGlifo(g.trim())?.glyph : undefined))
    .filter((g): g is string => Boolean(g));

  const runeSequence = normalizedSeq.length > 0 ? normalizedSeq.slice(0, 6) : [resolvedRuna.glyph];

  const instrument: GaldrInstrumentName =
    typeof raw.instrument === 'string' && raw.instrument in PRESETS_INSTRUMENTOS
      ? (raw.instrument as GaldrInstrumentName)
      : 'RockTagelharpa';

  const camera: CameraPresetMode =
    typeof raw.camera === 'string' && VALID_CAMERAS.includes(raw.camera as CameraPresetMode)
      ? (raw.camera as CameraPresetMode)
      : 'plano_medio';

  const rawBio = (raw.biopixelParams || {}) as Partial<GaldrBiopixelParams>;

  const sdfShape: BiopixelSdfShape =
    typeof raw.sdfShape === 'string' && VALID_SDF_SHAPES.includes(raw.sdfShape as BiopixelSdfShape)
      ? (raw.sdfShape as BiopixelSdfShape)
      : typeof rawBio.sdfShape === 'string' && VALID_SDF_SHAPES.includes(rawBio.sdfShape)
        ? rawBio.sdfShape
        : resolvedRuna.sdfShape;

  const rawPitch = Number(raw.voicePitchHz);
  const voicePitchHz = Number.isFinite(rawPitch) ? Math.min(260, Math.max(85, rawPitch)) : 162;

  const rawVisc = Number(raw.viscosity ?? rawBio.viscosity);
  const viscosity = Number.isFinite(rawVisc)
    ? Math.min(2.5, Math.max(0.2, rawVisc))
    : resolvedRuna.viscosity;

  const rawMorph = Number(raw.morphTarget ?? rawBio.morphTarget);
  const morphTarget = Number.isFinite(rawMorph) ? Math.min(1, Math.max(0, rawMorph)) : 0.45;

  const rawTurb = Number(raw.turbulence ?? rawBio.turbulence);
  const turbulence = Number.isFinite(rawTurb)
    ? Math.min(2.6, Math.max(0.3, rawTurb))
    : Number(Math.min(2.4, Math.max(0.45, viscosity * 0.95)).toFixed(2));

  const dissolveHex =
    typeof raw.dissolveHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.dissolveHex)
      ? raw.dissolveHex
      : typeof rawBio.dissolveHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawBio.dissolveHex)
        ? rawBio.dissolveHex
        : resolvedRuna.dissolveHex;

  const coreHex =
    typeof raw.coreHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.coreHex)
      ? raw.coreHex
      : typeof rawBio.coreHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawBio.coreHex)
        ? rawBio.coreHex
        : resolvedRuna.coreHex;

  const rawDuration = Number(raw.durationSec);
  const durationSec = Number.isFinite(rawDuration) ? Math.min(180, Math.max(5, Math.round(rawDuration))) : 12;

  const rawParticleCount = Number(rawBio.particleCount);
  const particleCount = Number.isFinite(rawParticleCount)
    ? Math.min(24000, Math.max(4500, Math.round(rawParticleCount)))
    : 18000;

  const rawCauchy = Number(rawBio.cauchyTension);
  const cauchyTension = Number.isFinite(rawCauchy)
    ? Math.min(1, Math.max(0.1, rawCauchy))
    : Number(Math.min(1, 0.25 + morphTarget * 0.6).toFixed(2));

  const title = (raw.title || `Escena ${index + 1}`).trim();
  const speaker = (raw.speaker || 'Skald Narrator').trim();
  const englishLine = (raw.englishLine || raw.spanishLine || 'Northern lights awake upon the liquid screen.').trim();
  const spanishLine = (raw.spanishLine || raw.englishLine || 'Las luces del norte despiertan en la pantalla líquida.').trim();
  const oldEnglishLine = (raw.oldEnglishLine || 'Hwæt! Þreo ond þritig stafas singað.').trim();

  const imagePrompt =
    typeof raw.imagePrompt === 'string' && raw.imagePrompt.trim()
      ? raw.imagePrompt.trim()
      : `Hyperrealistic 10D volumetric broadcast stage, ${camera.replace('_', ' ')} framing of Nordic cyber-skald ${speaker}, iridescent SSS dermal lighting with Cauchy rim ${dissolveHex}, 18000 suspended cyan-gold biopixels forming ${sdfShape} geometry, dark obsidian studio floor, anamorphic 8K cinema frame.`;

  const biopixelParams: GaldrBiopixelParams = {
    sdfShape,
    particleCount,
    viscosity,
    morphTarget,
    turbulence,
    dissolveHex,
    coreHex,
    cauchyTension,
  };

  return {
    sceneNumber: Number.isInteger(raw.sceneNumber) ? Number(raw.sceneNumber) : index + 1,
    title,
    durationSec,
    speaker,
    voicePitchHz,
    camera,
    runeGlyph: resolvedRuna.glyph,
    runeSequence,
    instrument,
    sdfShape,
    viscosity,
    morphTarget,
    turbulence,
    dissolveHex,
    coreHex,
    imagePrompt,
    biopixelParams,
    lawApplied: (raw.lawApplied || 'Ley 1: Dispersión de Cauchy n(λ)').trim(),
    oldEnglishLine,
    englishLine,
    spanishLine,
  };
}

function buildEscaleta(rawEscaleta: unknown, scenes: GaldrScene[]): GaldrEscaletaItem[] {
  const provided = Array.isArray(rawEscaleta) ? rawEscaleta : [];
  let cursorSec = 0;

  return scenes.map((scene, idx) => {
    const rawItem = (provided[idx] || {}) as Partial<GaldrEscaletaItem>;
    const dur = Number.isFinite(Number(rawItem.durationSec))
      ? Math.max(5, Math.round(Number(rawItem.durationSec)))
      : scene.durationSec ?? 12;

    const timecode =
      typeof rawItem.timecode === 'string' && /^\d{2}:\d{2}:\d{2}$/.test(rawItem.timecode.trim())
        ? rawItem.timecode.trim()
        : formatTimecode(cursorSec);
    cursorSec += dur;

    const segmentType: GaldrEscaletaItem['segmentType'] =
      typeof rawItem.segmentType === 'string' &&
      VALID_SEGMENT_TYPES.includes(rawItem.segmentType as GaldrEscaletaItem['segmentType'])
        ? (rawItem.segmentType as GaldrEscaletaItem['segmentType'])
        : idx === 0
          ? 'APERTURA'
          : idx === scenes.length - 1
            ? 'CIERRE'
            : 'NARRACION_10D';

    const cameraCue: CameraPresetMode =
      typeof rawItem.cameraCue === 'string' && VALID_CAMERAS.includes(rawItem.cameraCue as CameraPresetMode)
        ? (rawItem.cameraCue as CameraPresetMode)
        : scene.camera;

    return {
      cueCode:
        typeof rawItem.cueCode === 'string' && rawItem.cueCode.trim()
          ? rawItem.cueCode.trim()
          : `CUE-${String(idx + 1).padStart(2, '0')}`,
      timecode,
      durationSec: dur,
      segmentType,
      cameraCue,
      audioCue:
        typeof rawItem.audioCue === 'string' && rawItem.audioCue.trim()
          ? rawItem.audioCue.trim()
          : `${scene.instrument} (${scene.runeGlyph}) + Voz ${scene.speaker} · Auto-Ducking 45%`,
      lowerThirdHeadline:
        typeof rawItem.lowerThirdHeadline === 'string' && rawItem.lowerThirdHeadline.trim()
          ? rawItem.lowerThirdHeadline.trim()
          : `${scene.title} · ${scene.runeGlyph}`,
    };
  });
}

export function normalizeGaldrJsonDocument(
  raw: Record<string, unknown>,
  defaultFormat: ProductionFormat = 'cuento',
): GaldrJsonDocument {
  const rawScenes = Array.isArray(raw?.scenes) ? (raw.scenes as Array<Partial<GaldrScene>>) : [];
  if (rawScenes.length === 0) {
    throw new Error('El documento .galdr.json no contiene escenas válidas.');
  }

  const scenes: GaldrScene[] = rawScenes.map((s, idx) => sanitizeScene(s || {}, idx));
  const escaleta = buildEscaleta(raw.escaleta, scenes);
  const allGlyphs = scenes.flatMap((s) => (s.runeSequence.length > 0 ? s.runeSequence : [s.runeGlyph]));
  const firstScene = scenes[0];
  const docTitle =
    typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Obra GALDR P₃₃';

  const helixInfo = buildHelixScriptForScene({
    sceneTitle: docTitle,
    runeGlyphs: allGlyphs,
    viscosity: firstScene?.viscosity ?? 0.4,
    cauchyTension: firstScene?.biopixelParams?.cauchyTension ?? 0.45,
  });

  return {
    schemaVersion: 'galdr.v1',
    id: typeof raw.id === 'string' && raw.id ? raw.id : `galdr-${Date.now()}`,
    title: docTitle,
    format: (raw.format as ProductionFormat) || defaultFormat,
    physicsSummary:
      typeof raw.physicsSummary === 'string' && raw.physicsSummary.trim()
        ? raw.physicsSummary.trim()
        : 'Dispersión de Cauchy + Reología Kelvin-Voigt + Subanillo P₃₃',
    scriptSummary:
      typeof raw.scriptSummary === 'string' && raw.scriptSummary.trim()
        ? raw.scriptSummary.trim()
        : scenes.map((s) => `${s.speaker}: ${s.spanishLine}`).join(' '),
    source: raw.source === 'LOCAL_PRESET' ? 'LOCAL_PRESET' : 'AI_GEMINI',
    modelUsed: typeof raw.modelUsed === 'string' ? raw.modelUsed : 'gemini-4-hydrogen',
    baseHz: F0_BASE_HZ,
    godelSignature: calcularFirmaGodel(allGlyphs).toString(),
    generatedAt: typeof raw.generatedAt === 'string' ? raw.generatedAt : new Date().toISOString(),
    helixScript: typeof raw.helixScript === 'string' ? raw.helixScript : helixInfo.script,
    godelProduct: typeof raw.godelProduct === 'string' ? raw.godelProduct : helixInfo.godelProduct,
    escaleta,
    scenes,
  };
}

export class GaldrAgentConnector {
  private readonly endpoint: string;

  constructor(endpoint = '/api/studio/generate-production') {
    this.endpoint = endpoint;
  }

  public async generateProceduralProduction(
    descriptivePrompt: string,
    options: GaldrAgentRequestOptions = {},
  ): Promise<GaldrJsonDocument> {
    const cleanPrompt = descriptivePrompt.trim();
    if (!cleanPrompt) {
      throw new Error('Ingresa un prompt descriptivo o guion antes de enviarlo al Director IA.');
    }

    const format = options.format ?? 'cuento';

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: options.signal,
      body: JSON.stringify({
        prompt: cleanPrompt,
        script: cleanPrompt,
        format,
        titleHint: options.titleHint,
        systemRole: options.systemRole || GALDR_TV_DIRECTOR_SYSTEM_PROMPT,
      }),
    });

    const rawText = await response.text();
    let payload: Record<string, unknown> = {};

    try {
      const cleaned = rawText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      payload = JSON.parse(cleaned) as Record<string, unknown>;
    } catch {
      const looksLikeHtml = /<!doctype|<html/i.test(rawText);
      if (looksLikeHtml) {
        throw new Error(
          `El servidor devolvió HTML en lugar de JSON (HTTP ${response.status}). Verifica que el backend Express esté actualizado.`,
        );
      }
      throw new Error(`Respuesta no JSON del servidor (HTTP ${response.status}): ${rawText.slice(0, 140)}`);
    }

    if (!response.ok) {
      throw new Error(
        typeof payload.error === 'string' && payload.error
          ? payload.error
          : `Error HTTP ${response.status} al compilar .galdr.json con Gemini.`,
      );
    }

    return normalizeGaldrJsonDocument(payload, format);
  }

  public async generateGaldrPackage(
    scriptOrStory: string,
    options: GaldrAgentRequestOptions = {},
  ): Promise<GaldrJsonDocument> {
    return this.generateProceduralProduction(scriptOrStory, options);
  }

  public serialize(pkg: GaldrProductionPackage): string {
    const normalized = normalizeGaldrJsonDocument(pkg as unknown as Record<string, unknown>, pkg.format);
    return JSON.stringify(normalized, null, 2);
  }

  public parse(rawJson: string): GaldrJsonDocument {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    return normalizeGaldrJsonDocument(parsed);
  }
}

export const galdrAgentConnector = new GaldrAgentConnector();

export async function generateProceduralProduction(
  descriptivePrompt: string,
  options: GaldrAgentRequestOptions = {},
): Promise<GaldrJsonDocument> {
  return galdrAgentConnector.generateProceduralProduction(descriptivePrompt, options);
}

export const LOCAL_GALDR_PRESETS: Record<ProductionFormat, GaldrProductionPackage> = {
  cuento: {
    id: 'preset-voluspa-cuento',
    title: 'Völuspá · El Despertar de Yggdrasil',
    format: 'cuento',
    physicsSummary: 'Curl Noise incompresible + Kelvin-Voigt + Dispersión Óptica de Cauchy P₃₃',
    scriptSummary: 'Relato procedural en 3 actos sobre el origen cósmico del fresno Yggdrasil y las 33 runas.',
    source: 'LOCAL_PRESET',
    scenes: [
      {
        sceneNumber: 1,
        title: 'El Vacío Ginnungagap',
        durationSec: 12,
        speaker: 'Völva',
        voicePitchHz: 176,
        camera: 'panoramica_runica',
        runeGlyph: 'ᚢ',
        runeSequence: ['ᚢ', 'ᚠ', 'ᚦ', 'ᚩ'],
        instrument: 'Lur',
        sdfShape: 'runa_os',
        viscosity: 0.35,
        morphTarget: 0.72,
        turbulence: 0.55,
        dissolveHex: '#38bdf8',
        coreHex: '#f59e0b',
        lawApplied: 'Navier-Stokes Curl Noise (∇·v = 0)',
        oldEnglishLine: 'Ær wæs þæt ginne ginnungagap, ne wæs sand ne sæ.',
        englishLine: 'In the dawn of time there was only the yawning void, neither sand nor sea.',
        spanishLine: 'En el alba del tiempo solo existía el abismo Ginnungagap, sin arena ni mar.',
      },
      {
        sceneNumber: 2,
        title: 'Raíces de Yggdrasil',
        durationSec: 16,
        speaker: 'Skald Narrator',
        voicePitchHz: 148,
        camera: 'primer_plano',
        runeGlyph: 'ᛇ',
        runeSequence: ['ᛇ', 'ᚱ', 'ᚷ', 'ᛟ'],
        instrument: 'Tagelharpa',
        sdfShape: 'yggdrasil',
        viscosity: 0.48,
        morphTarget: 0.92,
        turbulence: 0.32,
        dissolveHex: '#10b981',
        coreHex: '#fbbf24',
        lawApplied: 'Viscoelasticidad Kelvin-Voigt + Subring P₃₃',
        oldEnglishLine: 'Ic wat an æsc standan, Yggdrasil gehaten, haran mid hwitum auri.',
        englishLine: 'I know an ash tree standing, named Yggdrasil, watered with white mist.',
        spanishLine: 'Conozco un fresno erguido llamado Yggdrasil, bañado por bruma blanca y eterna.',
      },
      {
        sceneNumber: 3,
        title: 'La Lanza Gar y el Retorno',
        durationSec: 14,
        speaker: 'Ænglisc Bard',
        voicePitchHz: 158,
        camera: 'ORBIT_10D',
        runeGlyph: 'ᛥ',
        runeSequence: ['ᛢ', 'ᛣ', 'ᛤ', 'ᛥ'],
        instrument: 'Kulning',
        sdfShape: 'runa_gar',
        viscosity: 0.28,
        morphTarget: 0.96,
        turbulence: 0.45,
        dissolveHex: '#f59e0b',
        coreHex: '#38bdf8',
        lawApplied: 'Dispersión Óptica de Cauchy + Sello Merkle',
        oldEnglishLine: 'Preo and þritig runstafas beraþ þæt ece leoht.',
        englishLine: 'Thirty-three rune staves carry the unbroken light across every age.',
        spanishLine: 'Treinta y tres runas portan la luz intacta a través de cada era.',
      },
    ],
  },
  documental: {
    id: 'preset-cauchy-documental',
    title: 'Documental · Física Óptica de Cauchy y Sustrato P₃₃',
    format: 'documental',
    physicsSummary: 'Líneas Fraunhofer C/e/g (700/546.1/435.8 nm) + Tensor Mat3 SMT',
    source: 'LOCAL_PRESET',
    scenes: [
      {
        sceneNumber: 1,
        title: 'Refracción Espectral en Biopíxeles',
        durationSec: 14,
        speaker: 'Julian (UK)',
        voicePitchHz: 132,
        camera: 'plano_medio',
        runeGlyph: 'ᚩ',
        runeSequence: ['ᚩ', 'ᛋ', 'ᛞ', 'ᛟ'],
        instrument: 'Fidla',
        sdfShape: 'torus_p33',
        viscosity: 0.42,
        morphTarget: 0.88,
        turbulence: 0.25,
        dissolveHex: '#00f0ff',
        coreHex: '#38bdf8',
        lawApplied: 'Dispersión de Cauchy n(λ) = A + B/λ² + C/λ⁴',
        oldEnglishLine: 'Leoht bricþ in þrim hiewum þurh clæne glas.',
        englishLine: 'Light splits into three pure wavelengths through crystalline skin.',
        spanishLine: 'La luz se divide en tres longitudes puras al atravesar la piel cristalina.',
      },
      {
        sceneNumber: 2,
        title: 'Conservación Jacobiana det(F) > 0.05',
        durationSec: 15,
        speaker: 'Maya (US)',
        voicePitchHz: 204,
        camera: 'LOW_ANGLE',
        runeGlyph: 'ᛏ',
        runeSequence: ['ᛏ', 'ᛒ', 'ᛖ', 'ᛗ'],
        instrument: 'Tambor',
        sdfShape: 'drakkar',
        viscosity: 0.52,
        morphTarget: 0.9,
        turbulence: 0.36,
        dissolveHex: '#f59e0b',
        coreHex: '#0ea5e9',
        lawApplied: 'Guarda SMT Cauchy Mat3 + Lagrangiano L = T - V',
        oldEnglishLine: 'Ne mæg seo gesceaft tobrecan þonne þæt gemet is fæst.',
        englishLine: 'Geometry cannot invert or tear while the Jacobian invariant holds.',
        spanishLine: 'La geometría jamás puede invertirse mientras el invariante jacobiano se mantenga.',
      },
    ],
  },
  video_musical: {
    id: 'preset-rock-tagelharpa',
    title: 'Concierto Procedural · Rock Tagelharpa en 33 Primos',
    format: 'video_musical',
    physicsSummary: 'Síntesis FFT en tiempo real + Auto-Ducking 45% + Morfogénesis 18k',
    source: 'LOCAL_PRESET',
    scenes: [
      {
        sceneNumber: 1,
        title: 'Obertura de Hierro y Bronce',
        durationSec: 16,
        speaker: 'Maya (US)',
        voicePitchHz: 208,
        camera: 'ORBIT_10D',
        runeGlyph: 'ᚹ',
        runeSequence: ['ᚠ', 'ᚹ', 'ᚱ', 'ᛋ', 'ᛏ'],
        instrument: 'RockTagelharpa',
        sdfShape: 'drakkar',
        viscosity: 0.24,
        morphTarget: 0.85,
        turbulence: 0.72,
        dissolveHex: '#ff3b5c',
        coreHex: '#f59e0b',
        lawApplied: 'Armónicos Racionales P₃₃ + Vortices Curl',
        oldEnglishLine: 'Singaþ þa strengas mid þrumende slege!',
        englishLine: 'Let the bowed strings roar with thunderous harmonic precision!',
        spanishLine: 'Que rujan las cuerdas de arco con precisión armónica atronadora.',
      },
    ],
  },
  duelo_us_uk: {
    id: 'preset-duelo-atlantico',
    title: 'Duelo Transatlántico · Maya (US) vs Julian (UK)',
    format: 'duelo_us_uk',
    physicsSummary: 'Retículo Birkhoff-von Neumann + Módem Acústico FSK',
    source: 'LOCAL_PRESET',
    scenes: [
      {
        sceneNumber: 1,
        title: 'Crónica de Dos Orillas',
        durationSec: 14,
        speaker: 'Julian (UK)',
        voicePitchHz: 134,
        camera: 'plano_medio',
        runeGlyph: 'ᛉ',
        runeSequence: ['ᛉ', 'ᚻ', 'ᚾ', 'ᛁ'],
        instrument: 'Fidla',
        sdfShape: 'runa_os',
        viscosity: 0.36,
        morphTarget: 0.84,
        turbulence: 0.48,
        dissolveHex: '#38bdf8',
        coreHex: '#ef4444',
        lawApplied: 'Retículo Cuántico Birkhoff-von Neumann',
        oldEnglishLine: 'Twa stefna sprecaþ ofer þone bradan garsecg.',
        englishLine: 'Two voices debate across the wide Atlantic sea.',
        spanishLine: 'Dos voces debaten de orilla a orilla sobre el ancho océano.',
      },
    ],
  },
  old_english: {
    id: 'preset-aenglisc-edda',
    title: 'Cátedra Ænglisc · Futhorc Northumbrio',
    format: 'old_english',
    physicsSummary: 'Factorización Gödel BigInt + 4 Runas Northumbrias (113, 127, 131, 137)',
    source: 'LOCAL_PRESET',
    scenes: [
      {
        sceneNumber: 1,
        title: 'Las Cuatro Runas Tardías',
        durationSec: 15,
        speaker: 'Ænglisc Bard',
        voicePitchHz: 162,
        camera: 'primer_plano',
        runeGlyph: 'ᛢ',
        runeSequence: ['ᛢ', 'ᛣ', 'ᛤ', 'ᛥ'],
        instrument: 'Kulning',
        sdfShape: 'runa_gar',
        viscosity: 0.44,
        morphTarget: 0.94,
        turbulence: 0.28,
        dissolveHex: '#f59e0b',
        coreHex: '#a855f7',
        lawApplied: 'Aritmética Racional Subanillo Z[1/P₃₃]',
        oldEnglishLine: 'Cweorþ, Calc, Cealc, and Gar sindon þa feower norþan runa.',
        englishLine: 'Cweorth, Calc, Cealc, and Gar are the four Northumbrian runes.',
        spanishLine: 'Cweorth, Calc, Cealc y Gar completan las cuatro runas northumbrias.',
      },
    ],
  },
};

export async function generateGaldrProduction(
  prompt: string,
  format: ProductionFormat,
): Promise<GaldrJsonDocument> {
  return galdrAgentConnector.generateProceduralProduction(prompt, { format });
}

export function getLocalPresetPackage(format: ProductionFormat): GaldrJsonDocument {
  const preset = LOCAL_GALDR_PRESETS[format];
  return normalizeGaldrJsonDocument(preset as unknown as Record<string, unknown>, format);
}
