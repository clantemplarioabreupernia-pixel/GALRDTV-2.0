import type { BiopixelSdfShape } from '../engine/MorphogenesisTransition';
import { BiopixelCommand } from '../utils/AcousticCodeModem';
import { formatRationalP33, makeRationalP33 } from '../utils/rationalP33';
import { computePrimeProductForTokens } from '../utils/godel';

/**
 * runas33.ts
 * Léxico completo de 33 Runas Futhorc para GALDR TV + Sustrato HELIX:
 * - 29 Runas de Cicada 3301 (Gematria Primus, primos p = 2..109)
 * - 4 Runas Northumbrias adicionales (ᛢ Cweorth p=113, ᛣ Calc p=127, ᛤ Cealc p=131, ᚸ Gar p=137)
 * Afinación base determinista: f₀ = 163516 / 625 Hz = 261.6256 Hz (P₃₃)
 */

export const F0_BASE_HZ = 163516 / 625; // 261.6256 Hz

export interface Runa {
  index: number;
  glyph: string;
  nombre: string;
  significado: string;
  frecuenciaHz: number;
  nota: string;
  escala: string[];
  fonema: string;
  primo: number;
  cicada29: boolean;
  grupo: 'Cicada 29' | 'Futhorc +4';
  dissolveHex: string;
  coreHex: string;
  sdfShape: BiopixelSdfShape;
  viscosity: number;
  fskCommand: BiopixelCommand;
  f1: number;
  f2: number;
  f3: number;
  // HELIX formal verification & compatibility aliases
  id: string;
  name: string;
  meaning: string;
  futhorcName: string;
  prime: number;
  frequencyHz: number;
  northumbrian: boolean;
  rationalRatio: string;
  nordicLore: string;
  colorHex: string;
}

export type Runa33Spec = Runa;

const RATIO_BY_STEP: ReadonlyArray<{
  ratio: number;
  num: bigint;
  den: bigint;
  nota: string;
  escala: string[];
}> = [
  { ratio: 1.0, num: 1n, den: 1n, nota: 'C4', escala: ['Do mayor', 'La menor'] },
  { ratio: 16 / 15, num: 16n, den: 15n, nota: 'C#4', escala: ['Re menor', 'Mi menor'] },
  { ratio: 9 / 8, num: 9n, den: 8n, nota: 'D4', escala: ['Re menor', 'Re mayor', 'Do mayor'] },
  { ratio: 6 / 5, num: 6n, den: 5n, nota: 'D#4', escala: ['Do mayor', 'La menor'] },
  { ratio: 5 / 4, num: 5n, den: 4n, nota: 'E4', escala: ['Do mayor', 'Mi menor', 'La menor'] },
  { ratio: 4 / 3, num: 4n, den: 3n, nota: 'F4', escala: ['Re menor', 'Do mayor'] },
  { ratio: 45 / 32, num: 45n, den: 32n, nota: 'F#4', escala: ['Re mayor', 'Mi menor'] },
  { ratio: 3 / 2, num: 3n, den: 2n, nota: 'G4', escala: ['Do mayor', 'Mi menor', 'La menor'] },
  { ratio: 8 / 5, num: 8n, den: 5n, nota: 'G#4', escala: ['La menor', 'Mi menor'] },
  { ratio: 5 / 3, num: 5n, den: 3n, nota: 'A4', escala: ['La menor', 'Re menor', 'La mayor', 'Do mayor'] },
  { ratio: 9 / 5, num: 9n, den: 5n, nota: 'A#4', escala: ['Re menor', 'Do mayor'] },
  { ratio: 15 / 8, num: 15n, den: 8n, nota: 'B4', escala: ['Mi menor', 'La mayor', 'Do mayor'] },
  { ratio: 2.0, num: 2n, den: 1n, nota: 'C5', escala: ['Do mayor', 'La menor'] },
  { ratio: 9 / 4, num: 9n, den: 4n, nota: 'D5', escala: ['Re menor', 'Re mayor'] },
  { ratio: 5 / 2, num: 5n, den: 2n, nota: 'E5', escala: ['La menor', 'Mi menor'] },
  { ratio: 8 / 3, num: 8n, den: 3n, nota: 'F5', escala: ['Re menor', 'Do mayor'] },
  { ratio: 3.0, num: 3n, den: 1n, nota: 'G5', escala: ['Do mayor', 'Mi menor'] },
  { ratio: 10 / 3, num: 10n, den: 3n, nota: 'A5', escala: ['La menor', 'La mayor'] },
];

interface RunaSeed {
  glyph: string;
  nombre: string;
  significado: string;
  fonema: string;
  primo: number;
  cicada29: boolean;
  stepIdx: number;
  dissolveHex: string;
  coreHex: string;
  sdfShape: BiopixelSdfShape;
  viscosity: number;
  fskCommand: BiopixelCommand;
  f1: number;
  f2: number;
  f3: number;
}

const SEEDS_33: ReadonlyArray<RunaSeed> = [
  // === 29 RUNAS DE CICADA 3301 (GEMATRIA PRIMUS: p = 2 .. 109) ===
  { glyph: 'ᚠ', nombre: 'Fehu', significado: 'Riqueza / Fuego vital', fonema: '/f/', primo: 2, cicada29: true, stepIdx: 0, dissolveHex: '#00f0ff', coreHex: '#38bdf8', sdfShape: 'runa_gar', viscosity: 0.95, fskCommand: BiopixelCommand.FORM_AVATAR, f1: 320, f2: 1200, f3: 2400 },
  { glyph: 'ᚢ', nombre: 'Uruz', significado: 'Fuerza primordial / Uro', fonema: '/u/', primo: 3, cicada29: true, stepIdx: 2, dissolveHex: '#f59e0b', coreHex: '#fbbf24', sdfShape: 'drakkar', viscosity: 1.45, fskCommand: BiopixelCommand.ACTION_WALK, f1: 300, f2: 870, f3: 2240 },
  { glyph: 'ᚦ', nombre: 'Thorn', significado: 'Espina / Defensa del trueno', fonema: '/θ/', primo: 5, cicada29: true, stepIdx: 3, dissolveHex: '#ff3b5c', coreHex: '#fb7185', sdfShape: 'runa_gar', viscosity: 2.05, fskCommand: BiopixelCommand.DISSOLVE_STORM, f1: 350, f2: 1400, f3: 2500 },
  { glyph: 'ᚩ', nombre: 'Os', significado: 'Palabra / Canto del aliento', fonema: '/o/', primo: 7, cicada29: true, stepIdx: 4, dissolveHex: '#00f0ff', coreHex: '#63c7d6', sdfShape: 'runa_os', viscosity: 1.10, fskCommand: BiopixelCommand.ACTION_SPEAK_GLOW, f1: 500, f2: 700, f3: 2400 },
  { glyph: 'ᚱ', nombre: 'Rad', significado: 'Viaje / Rueda del ritmo', fonema: '/r/', primo: 11, cicada29: true, stepIdx: 5, dissolveHex: '#ffd166', coreHex: '#f59e0b', sdfShape: 'drakkar', viscosity: 1.55, fskCommand: BiopixelCommand.ACTION_WALK, f1: 420, f2: 1300, f3: 1650 },
  { glyph: 'ᚳ', nombre: 'Cen', significado: 'Antorcha / Llama creadora', fonema: '/k/', primo: 13, cicada29: true, stepIdx: 7, dissolveHex: '#f97316', coreHex: '#fbbf24', sdfShape: 'runa_gar', viscosity: 1.70, fskCommand: BiopixelCommand.FORM_RUNE_GAR, f1: 320, f2: 1500, f3: 2400 },
  { glyph: 'ᚷ', nombre: 'Gyfu', significado: 'Don / Alianza armónica', fonema: '/g/', primo: 17, cicada29: true, stepIdx: 8, dissolveHex: '#10b981', coreHex: '#34d399', sdfShape: 'runa_os', viscosity: 1.05, fskCommand: BiopixelCommand.IDLE_LIQUID, f1: 300, f2: 1600, f3: 2300 },
  { glyph: 'ᚹ', nombre: 'Wynn', significado: 'Alegría / Gloria solar', fonema: '/w/', primo: 19, cicada29: true, stepIdx: 9, dissolveHex: '#eab308', coreHex: '#fde047', sdfShape: 'runa_os', viscosity: 1.25, fskCommand: BiopixelCommand.ACTION_SPEAK_GLOW, f1: 310, f2: 750, f3: 2200 },
  { glyph: 'ᚻ', nombre: 'Haegl', significado: 'Granizo / Pulso de cristal', fonema: '/h/', primo: 23, cicada29: true, stepIdx: 10, dissolveHex: '#38bdf8', coreHex: '#00f0ff', sdfShape: 'drakkar', viscosity: 1.95, fskCommand: BiopixelCommand.DISSOLVE_STORM, f1: 500, f2: 1500, f3: 2500 },
  { glyph: 'ᚾ', nombre: 'Nyd', significado: 'Fricción / Fuego necesario', fonema: '/n/', primo: 29, cicada29: true, stepIdx: 11, dissolveHex: '#f43f5e', coreHex: '#fb923c', sdfShape: 'yggdrasil', viscosity: 1.80, fskCommand: BiopixelCommand.DISSOLVE_STORM, f1: 290, f2: 1350, f3: 2450 },
  { glyph: 'ᛁ', nombre: 'Is', significado: 'Hielo / Quietud de espejo', fonema: '/i/', primo: 31, cicada29: true, stepIdx: 12, dissolveHex: '#00f0ff', coreHex: '#bae6fd', sdfShape: 'runa_os', viscosity: 0.45, fskCommand: BiopixelCommand.FORM_AVATAR, f1: 280, f2: 2250, f3: 2900 },
  { glyph: 'ᛄ', nombre: 'Ger', significado: 'Cosecha / Ciclo anual', fonema: '/j/', primo: 37, cicada29: true, stepIdx: 4, dissolveHex: '#10b981', coreHex: '#86efac', sdfShape: 'yggdrasil', viscosity: 1.15, fskCommand: BiopixelCommand.IDLE_LIQUID, f1: 310, f2: 2100, f3: 2700 },
  { glyph: 'ᛇ', nombre: 'Eoh', significado: 'Tejo / Eje del mundo', fonema: '/ç/', primo: 41, cicada29: true, stepIdx: 6, dissolveHex: '#22c55e', coreHex: '#4ade80', sdfShape: 'yggdrasil', viscosity: 1.35, fskCommand: BiopixelCommand.ACTION_WALK, f1: 420, f2: 1850, f3: 2550 },
  { glyph: 'ᛈ', nombre: 'Peord', significado: 'Destino / Dado oculto', fonema: '/p/', primo: 43, cicada29: true, stepIdx: 7, dissolveHex: '#a855f7', coreHex: '#c084fc', sdfShape: 'runa_os', viscosity: 1.60, fskCommand: BiopixelCommand.ACTION_SPEAK_GLOW, f1: 300, f2: 1150, f3: 2300 },
  { glyph: 'ᛉ', nombre: 'Eolhx', significado: 'Escudo / Protección boreal', fonema: '/ks/', primo: 47, cicada29: true, stepIdx: 9, dissolveHex: '#14b8a6', coreHex: '#5eead4', sdfShape: 'yggdrasil', viscosity: 1.10, fskCommand: BiopixelCommand.FORM_AVATAR, f1: 340, f2: 1600, f3: 2600 },
  { glyph: 'ᛋ', nombre: 'Sigel', significado: 'Sol / Brillo de victoria', fonema: '/s/', primo: 53, cicada29: true, stepIdx: 12, dissolveHex: '#facc15', coreHex: '#fef08a', sdfShape: 'runa_os', viscosity: 1.40, fskCommand: BiopixelCommand.ACTION_SPEAK_GLOW, f1: 300, f2: 1600, f3: 2600 },
  { glyph: 'ᛏ', nombre: 'Tir', significado: 'Honor / Lanza de justicia', fonema: '/t/', primo: 59, cicada29: true, stepIdx: 2, dissolveHex: '#ef4444', coreHex: '#fca5a5', sdfShape: 'runa_gar', viscosity: 1.90, fskCommand: BiopixelCommand.FORM_RUNE_GAR, f1: 310, f2: 1550, f3: 2500 },
  { glyph: 'ᛒ', nombre: 'Beorc', significado: 'Abedul / Renacimiento', fonema: '/b/', primo: 61, cicada29: true, stepIdx: 5, dissolveHex: '#34d399', coreHex: '#a7f3d0', sdfShape: 'yggdrasil', viscosity: 1.00, fskCommand: BiopixelCommand.IDLE_LIQUID, f1: 290, f2: 1100, f3: 2250 },
  { glyph: 'ᛖ', nombre: 'Eh', significado: 'Corcel / Impulso veloz', fonema: '/e/', primo: 67, cicada29: true, stepIdx: 13, dissolveHex: '#06b6d4', coreHex: '#67e8f9', sdfShape: 'drakkar', viscosity: 1.75, fskCommand: BiopixelCommand.ACTION_WALK, f1: 450, f2: 1900, f3: 2600 },
  { glyph: 'ᛗ', nombre: 'Man', significado: 'Humanidad / Comunidad', fonema: '/m/', primo: 71, cicada29: true, stepIdx: 9, dissolveHex: '#38bdf8', coreHex: '#7dd3fc', sdfShape: 'runa_os', viscosity: 0.85, fskCommand: BiopixelCommand.FORM_AVATAR, f1: 280, f2: 900, f3: 2200 },
  { glyph: 'ᛚ', nombre: 'Lagu', significado: 'Mar / Flujo líquido', fonema: '/l/', primo: 73, cicada29: true, stepIdx: 14, dissolveHex: '#00f0ff', coreHex: '#22d3ee', sdfShape: 'drakkar', viscosity: 2.20, fskCommand: BiopixelCommand.IDLE_LIQUID, f1: 380, f2: 1050, f3: 2650 },
  { glyph: 'ᛝ', nombre: 'Ing', significado: 'Semilla / Origen vivo', fonema: '/ŋ/', primo: 79, cicada29: true, stepIdx: 15, dissolveHex: '#22c55e', coreHex: '#86efac', sdfShape: 'yggdrasil', viscosity: 1.25, fskCommand: BiopixelCommand.ACTION_SPEAK_GLOW, f1: 320, f2: 1100, f3: 2200 },
  { glyph: 'ᛟ', nombre: 'Ethel', significado: 'Hogar / Herencia ancestral', fonema: '/ø/', primo: 83, cicada29: true, stepIdx: 0, dissolveHex: '#f59e0b', coreHex: '#fde68a', sdfShape: 'yggdrasil', viscosity: 0.90, fskCommand: BiopixelCommand.FORM_AVATAR, f1: 430, f2: 1550, f3: 2350 },
  { glyph: 'ᛞ', nombre: 'Daeg', significado: 'Día / Claridad del alba', fonema: '/d/', primo: 89, cicada29: true, stepIdx: 16, dissolveHex: '#fbbf24', coreHex: '#fef3c7', sdfShape: 'runa_os', viscosity: 1.15, fskCommand: BiopixelCommand.ACTION_SPEAK_GLOW, f1: 310, f2: 1500, f3: 2450 },
  { glyph: 'ᚪ', nombre: 'Ac', significado: 'Roble / Casco del drakkar', fonema: '/ɑ/', primo: 97, cicada29: true, stepIdx: 7, dissolveHex: '#84cc16', coreHex: '#bef264', sdfShape: 'yggdrasil', viscosity: 1.35, fskCommand: BiopixelCommand.ACTION_WALK, f1: 710, f2: 1100, f3: 2540 },
  { glyph: 'ᚫ', nombre: 'Aesc', significado: 'Fresno / Asta de lanza', fonema: '/æ/', primo: 101, cicada29: true, stepIdx: 4, dissolveHex: '#fb7185', coreHex: '#fda4af', sdfShape: 'runa_gar', viscosity: 1.60, fskCommand: BiopixelCommand.FORM_RUNE_GAR, f1: 660, f2: 1720, f3: 2410 },
  { glyph: 'ᚣ', nombre: 'Yr', significado: 'Arco / Tensión armónica', fonema: '/y/', primo: 103, cicada29: true, stepIdx: 17, dissolveHex: '#f43f5e', coreHex: '#00f0ff', sdfShape: 'runa_gar', viscosity: 1.85, fskCommand: BiopixelCommand.DISSOLVE_STORM, f1: 320, f2: 1650, f3: 2250 },
  { glyph: 'ᛡ', nombre: 'Ior', significado: 'Serpiente de fiordo / Corriente', fonema: '/io/', primo: 107, cicada29: true, stepIdx: 8, dissolveHex: '#06b6d4', coreHex: '#38bdf8', sdfShape: 'drakkar', viscosity: 2.10, fskCommand: BiopixelCommand.ACTION_WALK, f1: 350, f2: 1800, f3: 2500 },
  { glyph: 'ᛠ', nombre: 'Ear', significado: 'Tierra / Retorno al polvo', fonema: '/ea/', primo: 109, cicada29: true, stepIdx: 1, dissolveHex: '#f97316', coreHex: '#fdba74', sdfShape: 'yggdrasil', viscosity: 1.50, fskCommand: BiopixelCommand.DISSOLVE_STORM, f1: 540, f2: 1350, f3: 2400 },

  // === 4 RUNAS NORTHUMBRIAS ADICIONALES (COMPLETANDO EL LÉXICO P₃₃: p = 113 .. 137) ===
  { glyph: 'ᛢ', nombre: 'Cweorth', significado: 'Hoguera ritual / Transmutación', fonema: '/kw/', primo: 113, cicada29: false, stepIdx: 6, dissolveHex: '#ff5500', coreHex: '#ffd166', sdfShape: 'runa_gar', viscosity: 2.25, fskCommand: BiopixelCommand.DISSOLVE_STORM, f1: 340, f2: 920, f3: 2300 },
  { glyph: 'ᛣ', nombre: 'Calc', significado: 'Cáliz / Piedra sagrada', fonema: '/kʰ/', primo: 127, cicada29: false, stepIdx: 11, dissolveHex: '#00f0ff', coreHex: '#e0f2fe', sdfShape: 'runa_os', viscosity: 1.20, fskCommand: BiopixelCommand.FORM_AVATAR, f1: 320, f2: 1450, f3: 2450 },
  { glyph: 'ᛤ', nombre: 'Cealc', significado: 'Acantilado blanco / Luz polar', fonema: '/kj/', primo: 131, cicada29: false, stepIdx: 15, dissolveHex: '#e2e8f0', coreHex: '#00f0ff', sdfShape: 'runa_os', viscosity: 0.75, fskCommand: BiopixelCommand.ACTION_SPEAK_GLOW, f1: 310, f2: 1750, f3: 2550 },
  { glyph: 'ᚸ', nombre: 'Gar', significado: 'Lanza suprema / Eje 33° P₃₃', fonema: '/gˠ/', primo: 137, cicada29: false, stepIdx: 0, dissolveHex: '#00f0ff', coreHex: '#a855f7', sdfShape: 'runa_gar', viscosity: 1.95, fskCommand: BiopixelCommand.FORM_RUNE_GAR, f1: 330, f2: 1250, f3: 2300 },
];

export const RUNAS_33: Runa[] = SEEDS_33.map((seed, idx) => {
  const step = RATIO_BY_STEP[seed.stepIdx] ?? RATIO_BY_STEP[0];
  const freq = Number((F0_BASE_HZ * step.ratio).toFixed(4));
  const rat = makeRationalP33(step.num, step.den);
  return {
    index: idx + 1,
    glyph: seed.glyph,
    nombre: seed.nombre,
    significado: seed.significado,
    frecuenciaHz: freq,
    nota: step.nota,
    escala: step.escala,
    fonema: seed.fonema,
    primo: seed.primo,
    cicada29: seed.cicada29,
    grupo: seed.cicada29 ? 'Cicada 29' : 'Futhorc +4',
    dissolveHex: seed.dissolveHex,
    coreHex: seed.coreHex,
    sdfShape: seed.sdfShape,
    viscosity: seed.viscosity,
    fskCommand: seed.fskCommand,
    f1: seed.f1,
    f2: seed.f2,
    f3: seed.f3,
    // HELIX formal compatibility fields
    id: `rune_${seed.primo}`,
    name: seed.nombre,
    meaning: seed.significado,
    futhorcName: seed.nombre,
    prime: seed.primo,
    frequencyHz: freq,
    northumbrian: !seed.cicada29,
    rationalRatio: formatRationalP33(rat),
    nordicLore: seed.significado,
    colorHex: seed.coreHex,
  };
});

export const PRIMOS_33 = RUNAS_33.map((r) => r.primo);

const ALIAS_GLIFOS: Record<string, string> = {
  'ᛊ': 'ᛋ',
  'ᚲ': 'ᚳ',
  'ᚺ': 'ᚻ',
  'ᛃ': 'ᛄ',
  'ᛜ': 'ᛝ',
  'ᛥ': 'ᚸ',
};

export function buscarRunaPorGlifo(glyph: string): Runa | undefined {
  const clean = glyph.trim();
  const normalizado = ALIAS_GLIFOS[clean] ?? clean;
  return RUNAS_33.find((r) => r.glyph === normalizado || r.glyph === clean);
}

export function calcularFirmaGodel(glyphs: string[]): bigint {
  const validas = glyphs.map((g) => g.trim()).filter((g) => g && g !== '·');
  if (validas.length > 0) {
    let acc = 1n;
    for (const glifo of validas) {
      const r = buscarRunaPorGlifo(glifo);
      acc *= BigInt(r?.primo ?? 2);
    }
    if (acc > 1n) return acc;
  }
  const res = computePrimeProductForTokens(glyphs.join(' '));
  try {
    return BigInt(res.productString);
  } catch {
    return 1n;
  }
}

export function computeRuneSequenceGodel(glyphs: string[]): {
  product: string;
  signature: string;
  primes: number[];
  valid: boolean;
} {
  const resolved = glyphs
    .map((g) => buscarRunaPorGlifo(g))
    .filter((r): r is Runa => Boolean(r));
  if (resolved.length > 0) {
    let product = 1n;
    const primes: number[] = [];
    for (const r of resolved) {
      product *= BigInt(r.primo);
      primes.push(r.primo);
    }
    return {
      product: product.toString(),
      signature: `G33-${resolved.length}R-${product.toString(16).toUpperCase().slice(0, 14)}`,
      primes,
      valid: true,
    };
  }
  const res = computePrimeProductForTokens(glyphs.join(' '));
  return {
    product: res.productString,
    signature: res.positionalSignature,
    primes: res.primes,
    valid: res.valid,
  };
}
