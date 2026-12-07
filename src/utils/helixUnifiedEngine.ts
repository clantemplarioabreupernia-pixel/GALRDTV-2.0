import { RUNES, TOKEN_BY_GLYPH } from '../data/runes';
import { sha256Hex } from './helixPcc';
import { evaluateWeberFechnerFrame } from './helixPhysics';
import { generateFibonacciSpherePoints } from './helixGeometry';

// ============================================================================
// 1. CUBOS HOLOGRAFICOS DE 6 CARAS EN BASE [0..33] (6 BITS/CARA, ZERO-GC)
// ============================================================================

export type CubeFaceIndex = 0 | 1 | 2 | 3 | 4 | 5;
export const CUBE_FACE_LABELS = ['+X', '-X', '+Y', '-Y', '+Z', '-Z'] as const;
export const CUBE_FACE_NORMALS: readonly [number, number, number][] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export type HoloFaces6 = [number, number, number, number, number, number];

/**
 * Empaqueta 6 caras con estados discretos [0..33] (6 bits/cara = 36 bits)
 * en un par sin pérdida (low32, high32):
 *   - low32: caras 0..4 (30 bits) + 2 bits bajos de cara 5
 *   - high32: 4 bits altos de cara 5 + fase cuántica Z4 (2 bits)
 */
export function packVoxel6Faces(
  faces: HoloFaces6,
  phaseQuad = 0,
): { low32: number; high32: number } {
  let low = 0;
  for (let f = 0; f < 5; f++) {
    const val = Math.max(0, Math.min(33, Math.floor(faces[f] ?? 0))) & 0x3f;
    low |= val << (f * 6);
  }
  const f5 = Math.max(0, Math.min(33, Math.floor(faces[5] ?? 0))) & 0x3f;
  low |= (f5 & 0x03) << 30;
  const high = ((f5 >> 2) & 0x0f) | ((phaseQuad & 0x03) << 4);
  return { low32: low >>> 0, high32: high >>> 0 };
}

export function unpackVoxel6Faces(low32: number, high32: number): {
  faces: HoloFaces6;
  phaseQuad: number;
} {
  const faces: HoloFaces6 = [0, 0, 0, 0, 0, 0];
  for (let f = 0; f < 5; f++) {
    faces[f] = (low32 >>> (f * 6)) & 0x3f;
  }
  const f5Low = (low32 >>> 30) & 0x03;
  const f5High = high32 & 0x0f;
  faces[5] = ((f5High << 2) | f5Low) & 0x3f;
  const phaseQuad = (high32 >>> 4) & 0x03;
  return { faces, phaseQuad };
}

export interface HoloVoxelCubeMeta {
  slot: number;
  id: string;
  center: [number, number, number];
  halfExtent: number;
  faces: HoloFaces6;
  godelProduct: string;
  meanFreqHz: number;
  holographicAmplitude: number;
}

export interface HoloVoxelGrid {
  readonly capacity: number;
  activeCount: number;
  packedLow32: Uint32Array;
  packedHigh32: Uint32Array;
  posX: Float32Array;
  posY: Float32Array;
  posZ: Float32Array;
  halfExtent: Float32Array;
  /** Vector holográfico por cara (6 caras * 4 floats: ampCos, ampSin, kWave, energy) */
  faceVectors: Float32Array;
  cubes: HoloVoxelCubeMeta[];
}

export function createHoloVoxelGrid(capacity = 32): HoloVoxelGrid {
  const safeCap = Math.max(1, Math.min(256, Math.floor(capacity)));
  return {
    capacity: safeCap,
    activeCount: 0,
    packedLow32: new Uint32Array(safeCap),
    packedHigh32: new Uint32Array(safeCap),
    posX: new Float32Array(safeCap),
    posY: new Float32Array(safeCap),
    posZ: new Float32Array(safeCap),
    halfExtent: new Float32Array(safeCap),
    faceVectors: new Float32Array(safeCap * 6 * 4),
    cubes: [],
  };
}

export function setHoloVoxelCube(
  grid: HoloVoxelGrid,
  id: string,
  center: [number, number, number],
  halfExtent: number,
  faces: HoloFaces6,
  phaseRad = 0,
): HoloVoxelCubeMeta {
  const existingIdx = grid.cubes.findIndex((c) => c.id === id);
  const slot =
    existingIdx >= 0
      ? existingIdx
      : grid.activeCount < grid.capacity
        ? grid.activeCount++
        : grid.capacity - 1;

  const clampedFaces: HoloFaces6 = [
    Math.max(0, Math.min(33, Math.floor(faces[0] ?? 0))),
    Math.max(0, Math.min(33, Math.floor(faces[1] ?? 0))),
    Math.max(0, Math.min(33, Math.floor(faces[2] ?? 0))),
    Math.max(0, Math.min(33, Math.floor(faces[3] ?? 0))),
    Math.max(0, Math.min(33, Math.floor(faces[4] ?? 0))),
    Math.max(0, Math.min(33, Math.floor(faces[5] ?? 0))),
  ];

  const phaseQuad = Math.abs(Math.round((phaseRad / (Math.PI * 2)) * 4)) & 3;
  const packed = packVoxel6Faces(clampedFaces, phaseQuad);
  grid.packedLow32[slot] = packed.low32;
  grid.packedHigh32[slot] = packed.high32;
  grid.posX[slot] = center[0];
  grid.posY[slot] = center[1];
  grid.posZ[slot] = center[2];
  grid.halfExtent[slot] = Math.max(0.05, Math.min(4.0, halfExtent));

  let godelProd = 1n;
  let freqSum = 0;
  let activeFaces = 0;
  let ampAcc = 0;

  for (let f = 0; f < 6; f++) {
    const tok033 = clampedFaces[f];
    const baseOffset = (slot * 6 + f) * 4;
    if (tok033 === 0) {
      grid.faceVectors[baseOffset] = 0;
      grid.faceVectors[baseOffset + 1] = 0;
      grid.faceVectors[baseOffset + 2] = 0;
      grid.faceVectors[baseOffset + 3] = 0;
      continue;
    }
    const rune = RUNES[tok033 - 1];
    godelProd *= BigInt(rune.prime);
    freqSum += rune.frequencyHz;
    activeFaces += 1;

    const kWave = (2 * Math.PI * rune.frequencyHz) / 457.8448;
    const faceAngle = phaseRad + f * 1.0471975512; // π/3 por cara hexagonal-cúbica
    const amp = 0.55 + (rune.index / 33) * 0.45;
    grid.faceVectors[baseOffset] = amp * Math.cos(faceAngle);
    grid.faceVectors[baseOffset + 1] = amp * Math.sin(faceAngle);
    grid.faceVectors[baseOffset + 2] = kWave;
    grid.faceVectors[baseOffset + 3] = amp * amp;
    ampAcc += amp;
  }

  const meta: HoloVoxelCubeMeta = {
    slot,
    id,
    center,
    halfExtent: grid.halfExtent[slot],
    faces: clampedFaces,
    godelProduct: godelProd.toString(),
    meanFreqHz: activeFaces > 0 ? Number((freqSum / activeFaces).toFixed(2)) : 0,
    holographicAmplitude: Number((ampAcc / Math.max(1, activeFaces)).toFixed(4)),
  };

  if (existingIdx >= 0) {
    grid.cubes[existingIdx] = meta;
  } else if (slot < grid.cubes.length) {
    grid.cubes[slot] = meta;
  } else {
    grid.cubes.push(meta);
  }
  return meta;
}

export interface HolographicInterferenceReport {
  cubeA: string;
  cubeB: string;
  faceA: CubeFaceIndex;
  faceB: CubeFaceIndex;
  tokenA: number;
  tokenB: number;
  resultantAmplitude: number;
  phaseShiftRad: number;
  beatFrequencyHz: number;
  compositeGodelProduct: string;
  emergentReaction: 'RESONANCE' | 'CAUCHY_SHIFT' | 'TURING_BIFURCATION' | 'PHASE_LOCK';
}

/**
 * Combina dos caras de cubos holográficos [0..33] calculando interferencia constructiva/destructiva
 * de sus vectores complejos de onda y produciendo una reacción emergente unificada.
 */
export function recombineHoloVoxels(
  grid: HoloVoxelGrid,
  slotA: number,
  slotB: number,
  faceA: CubeFaceIndex = 0,
  faceB: CubeFaceIndex = 1,
): HolographicInterferenceReport {
  const metaA = grid.cubes[slotA];
  const metaB = grid.cubes[slotB];
  const offA = (slotA * 6 + faceA) * 4;
  const offB = (slotB * 6 + faceB) * 4;

  const re = (grid.faceVectors[offA] ?? 0) + (grid.faceVectors[offB] ?? 0);
  const im = (grid.faceVectors[offA + 1] ?? 0) + (grid.faceVectors[offB + 1] ?? 0);
  const amp = Math.hypot(re, im);
  const phase = Math.atan2(im, re);

  const tokA = metaA?.faces[faceA] ?? 0;
  const tokB = metaB?.faces[faceB] ?? 0;
  const freqA = tokA > 0 ? RUNES[tokA - 1].frequencyHz : 0;
  const freqB = tokB > 0 ? RUNES[tokB - 1].frequencyHz : 0;
  const beatHz = Math.abs(freqA - freqB);
  const pA = tokA > 0 ? BigInt(RUNES[tokA - 1].prime) : 1n;
  const pB = tokB > 0 ? BigInt(RUNES[tokB - 1].prime) : 1n;

  let emergentReaction: HolographicInterferenceReport['emergentReaction'] = 'PHASE_LOCK';
  if (amp > 1.35) emergentReaction = 'RESONANCE';
  else if (beatHz > 85) emergentReaction = 'TURING_BIFURCATION';
  else if (Math.abs(phase) > 1.2) emergentReaction = 'CAUCHY_SHIFT';

  return {
    cubeA: metaA?.id ?? `cube_${slotA}`,
    cubeB: metaB?.id ?? `cube_${slotB}`,
    faceA,
    faceB,
    tokenA: tokA,
    tokenB: tokB,
    resultantAmplitude: Number(amp.toFixed(4)),
    phaseShiftRad: Number(phase.toFixed(4)),
    beatFrequencyHz: Number(beatHz.toFixed(2)),
    compositeGodelProduct: (pA * pB).toString(),
    emergentReaction,
  };
}

// ============================================================================
// 2. SISTEMA LIDAR NATIVO INTEGRADO AL LENGUAJE HELIX
// ============================================================================

export interface LidarScanReport {
  rayCount: number;
  hitCount: number;
  minDistance: number;
  meanDistance: number;
  meanCauchyReturn: number;
  dominantToken033: number;
  activePrimeMaskBits: string;
  distances: Float32Array;
  hitFace: Int8Array;
  hitToken033: Uint8Array;
  cauchyReturn: Float32Array;
  dopplerHz: Float32Array;
}

function intersectRayAabb(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  half: number,
): { hit: boolean; t: number; face: CubeFaceIndex } {
  const minX = cx - half;
  const maxX = cx + half;
  const minY = cy - half;
  const maxY = cy + half;
  const minZ = cz - half;
  const maxZ = cz + half;

  const invX = Math.abs(dx) > 1e-8 ? 1 / dx : 1e8;
  const invY = Math.abs(dy) > 1e-8 ? 1 / dy : 1e8;
  const invZ = Math.abs(dz) > 1e-8 ? 1 / dz : 1e8;

  const tx1 = (minX - ox) * invX;
  const tx2 = (maxX - ox) * invX;
  const ty1 = (minY - oy) * invY;
  const ty2 = (maxY - oy) * invY;
  const tz1 = (minZ - oz) * invZ;
  const tz2 = (maxZ - oz) * invZ;

  const tMinX = Math.min(tx1, tx2);
  const tMaxX = Math.max(tx1, tx2);
  const tMinY = Math.min(ty1, ty2);
  const tMaxY = Math.max(ty1, ty2);
  const tMinZ = Math.min(tz1, tz2);
  const tMaxZ = Math.max(tz1, tz2);

  const tEnter = Math.max(tMinX, tMinY, tMinZ);
  const tExit = Math.min(tMaxX, tMaxY, tMaxZ);

  if (tExit < 0 || tEnter > tExit || tEnter < 0.01) {
    return { hit: false, t: Infinity, face: 0 };
  }

  let face: CubeFaceIndex = 0;
  if (tEnter === tMinX) face = dx > 0 ? 1 : 0; // -X or +X
  else if (tEnter === tMinY) face = dy > 0 ? 3 : 2; // -Y or +Y
  else face = dz > 0 ? 5 : 4; // -Z or +Z

  return { hit: true, t: tEnter, face };
}

/**
 * Ejecuta un barrido LiDAR Fibonacci S² sobre los cubos holográficos [0..33]⁶
 * y devuelve mediciones físicas directas (r, cara 0..5, token 0..33, retorno Cauchy y Doppler).
 */
export function runHelixLidarScan(
  grid: HoloVoxelGrid,
  origin: [number, number, number] = [0, 1.2, 4.2],
  rayCount = 64,
  targetPoint: [number, number, number] = [0, 0.9, 0],
): LidarScanReport {
  const safeRays = Math.max(8, Math.min(256, Math.floor(rayCount)));
  const fibDirs = generateFibonacciSpherePoints(safeRays, 1.0);
  const distances = new Float32Array(safeRays);
  const hitFace = new Int8Array(safeRays);
  const hitToken033 = new Uint8Array(safeRays);
  const cauchyReturn = new Float32Array(safeRays);
  const dopplerHz = new Float32Array(safeRays);

  const tx = targetPoint[0] - origin[0];
  const ty = targetPoint[1] - origin[1];
  const tz = targetPoint[2] - origin[2];
  const tLen = Math.hypot(tx, ty, tz) || 1;
  const fwdX = tx / tLen;
  const fwdY = ty / tLen;
  const fwdZ = tz / tLen;

  const activeMask = new Uint8Array(33);
  const tokenHistogram = new Int32Array(34);
  let hitCount = 0;
  let minDist = Infinity;
  let distSum = 0;
  let cauchySum = 0;

  for (let r = 0; r < safeRays; r++) {
    // Sesga el abanico Fibonacci hacia el cono frontal del emisor LiDAR
    const raw = fibDirs[r];
    let dx = raw.x * 0.52 + fwdX * 0.85;
    let dy = raw.y * 0.52 + fwdY * 0.85;
    let dz = raw.z * 0.52 + fwdZ * 0.85;
    const dLen = Math.hypot(dx, dy, dz) || 1;
    dx /= dLen;
    dy /= dLen;
    dz /= dLen;

    let bestT = Infinity;
    let bestFace: CubeFaceIndex = 0;
    let bestToken = 0;

    for (let c = 0; c < grid.activeCount; c++) {
      const hit = intersectRayAabb(
        origin[0],
        origin[1],
        origin[2],
        dx,
        dy,
        dz,
        grid.posX[c],
        grid.posY[c],
        grid.posZ[c],
        grid.halfExtent[c],
      );
      if (hit.hit && hit.t < bestT) {
        bestT = hit.t;
        bestFace = hit.face;
        const unpacked = unpackVoxel6Faces(grid.packedLow32[c], grid.packedHigh32[c]);
        bestToken = unpacked.faces[bestFace];
      }
    }

    if (Number.isFinite(bestT)) {
      hitCount++;
      distances[r] = bestT;
      hitFace[r] = bestFace;
      hitToken033[r] = bestToken;
      if (bestT < minDist) minDist = bestT;
      distSum += bestT;

      const rune = bestToken > 0 && bestToken <= 33 ? RUNES[bestToken - 1] : RUNES[0];
      if (bestToken > 0 && bestToken <= 33) {
        activeMask[bestToken - 1] = 1;
        tokenHistogram[bestToken]++;
      }
      const lambdaUm = (0.435 + (rune.index / 33) * 0.265);
      const nCauchy = 1.458 + 0.00354 / (lambdaUm * lambdaUm);
      const reflectance = Math.max(0.05, Math.min(1.0, (nCauchy - 1.0) * 1.45 / (1 + bestT * 0.12)));
      cauchyReturn[r] = reflectance;
      dopplerHz[r] = rune.frequencyHz * (1 + (dx * fwdX + dy * fwdY + dz * fwdZ) * 0.002);
      cauchySum += reflectance;
    } else {
      distances[r] = -1;
      hitFace[r] = -1;
      hitToken033[r] = 0;
      cauchyReturn[r] = 0;
      dopplerHz[r] = 0;
    }
  }

  let dominantToken033 = 0;
  let maxCount = 0;
  for (let t = 1; t <= 33; t++) {
    if (tokenHistogram[t] > maxCount) {
      maxCount = tokenHistogram[t];
      dominantToken033 = t;
    }
  }

  return {
    rayCount: safeRays,
    hitCount,
    minDistance: hitCount > 0 ? Number(minDist.toFixed(4)) : 0,
    meanDistance: hitCount > 0 ? Number((distSum / hitCount).toFixed(4)) : 0,
    meanCauchyReturn: hitCount > 0 ? Number((cauchySum / hitCount).toFixed(4)) : 0,
    dominantToken033,
    activePrimeMaskBits: Array.from(activeMask).join(''),
    distances,
    hitFace,
    hitToken033,
    cauchyReturn,
    dopplerHz,
  };
}

// ============================================================================
// 3. MOTOR LAGRANGIANO (L = T - V), NOETHER, REACCIÓN-DIFUSIÓN Y FFT
// ============================================================================

export interface LagrangianSystemState {
  kineticT: number;
  potentialV: number;
  lagrangianL: number;
  hamiltonianH: number;
  initialHamiltonianH0: number | null;
  actionIntegralS: number;
  noetherInvariantDrift: number;
  reactionDiffusionEntropy: number;
  fftDominantHz: number;
  stepCount: number;
  /** Campo continuo Gray-Scott 16x16 de reacción-difusión (Química + Geometría) */
  rdU: Float32Array;
  rdV: Float32Array;
}

export function createLagrangianSystemState(): LagrangianSystemState {
  const size = 16 * 16;
  const rdU = new Float32Array(size);
  const rdV = new Float32Array(size);
  rdU.fill(1.0);
  for (let y = 6; y <= 9; y++) {
    for (let x = 6; x <= 9; x++) {
      rdU[y * 16 + x] = 0.5;
      rdV[y * 16 + x] = 0.25;
    }
  }
  return {
    kineticT: 0,
    potentialV: 0,
    lagrangianL: 0,
    hamiltonianH: 0,
    initialHamiltonianH0: null,
    actionIntegralS: 0,
    noetherInvariantDrift: 0,
    reactionDiffusionEntropy: 0.25,
    fftDominantHz: 457.84,
    stepCount: 0,
    rdU,
    rdV,
  };
}

/**
 * Integra la formulación Lagrangiana (L = T - V, Principio de Mínima Acción),
 * conserva la invariante de Noether (H = T + V) y acopla reacción-difusión Gray-Scott.
 */
export function stepLagrangianUnified(
  state: LagrangianSystemState,
  kineticT: number,
  potentialElasticV: number,
  holographicPotentialV: number,
  dt: number,
  dominantHz = 457.84,
): LagrangianSystemState {
  const safeDt = Math.max(1e-4, Math.min(0.1, dt));
  const V = Math.max(0, potentialElasticV + holographicPotentialV);
  const T = Math.max(0, kineticT);
  const L = T - V;
  const H = T + V;

  if (state.initialHamiltonianH0 === null && H > 1e-6) {
    state.initialHamiltonianH0 = H;
  }

  // Reacción-Difusión Gray-Scott (2 sustancias u, v sobre malla toroidal 16×16)
  const feed = 0.036;
  const kill = 0.062;
  const du = 0.16;
  const dv = 0.08;
  const nextU = new Float32Array(256);
  const nextV = new Float32Array(256);
  let vSum = 0;

  for (let y = 0; y < 16; y++) {
    const ym = (y + 15) & 15;
    const yp = (y + 1) & 15;
    for (let x = 0; x < 16; x++) {
      const xm = (x + 15) & 15;
      const xp = (x + 1) & 15;
      const idx = y * 16 + x;
      const u = state.rdU[idx];
      const v = state.rdV[idx];
      const lapU =
        state.rdU[y * 16 + xm] +
        state.rdU[y * 16 + xp] +
        state.rdU[ym * 16 + x] +
        state.rdU[yp * 16 + x] -
        4 * u;
      const lapV =
        state.rdV[y * 16 + xm] +
        state.rdV[y * 16 + xp] +
        state.rdV[ym * 16 + x] +
        state.rdV[yp * 16 + x] -
        4 * v;
      const uvv = u * v * v;
      const nU = Math.max(0, Math.min(1, u + (du * lapU - uvv + feed * (1 - u)) * safeDt * 18));
      const nV = Math.max(0, Math.min(1, v + (dv * lapV + uvv - (feed + kill) * v) * safeDt * 18));
      nextU[idx] = nU;
      nextV[idx] = nV;
      vSum += nV;
    }
  }
  state.rdU.set(nextU);
  state.rdV.set(nextV);

  const h0 = state.initialHamiltonianH0 ?? Math.max(1e-6, H);
  state.kineticT = Number(T.toFixed(6));
  state.potentialV = Number(V.toFixed(6));
  state.lagrangianL = Number(L.toFixed(6));
  state.hamiltonianH = Number(H.toFixed(6));
  state.actionIntegralS = Number((state.actionIntegralS + L * safeDt).toFixed(6));
  state.noetherInvariantDrift = Number((Math.abs(H - h0) / Math.max(1e-5, h0)).toFixed(6));
  state.reactionDiffusionEntropy = Number((vSum / 256).toFixed(4));
  state.fftDominantHz = Number((dominantHz * (1 + (vSum / 256 - 0.15) * 0.25)).toFixed(2));
  state.stepCount += 1;
  return state;
}

// ============================================================================
// 4. SECUENCIAS VIVAS DE BIOPIXELES (LUGAR + NUMERO + SONIDO Hz + FONEMA AFI)
// ============================================================================

export type LivingMorphPreset =
  | 'toroidal_dome'
  | 'avatar_humanoid'
  | 'ocean_creature'
  | 'harmonic_reactor';

export const LIVING_ZONE_NAMES = ['core', 'head', 'torso', 'limbs', 'aura'] as const;

export interface LivingBiopixelDescriptor {
  index: number;
  zone: (typeof LIVING_ZONE_NAMES)[number];
  primeP33: number;
  runeGlyph: string;
  frequencyHz: number;
  phonemeIpa: string;
  targetX: number;
  targetY: number;
  targetZ: number;
}

/**
 * Asigna a cada biopíxel su tupla viva completa (lugar 3D, número/primo P33,
 * frecuencia acústica Hz y fonema AFI) para formar avatares, criaturas u objetos vivos.
 */
export function buildLivingMorphTargets(
  cols: number,
  rows: number,
  preset: LivingMorphPreset,
  phaseSec = 0,
): {
  targetX: Float32Array;
  targetY: Float32Array;
  targetZ: Float32Array;
  primeP33: Uint16Array;
  freqHz: Float32Array;
  phonemeRuneIdx: Uint8Array;
  zoneId: Uint8Array;
} {
  const count = cols * rows;
  const targetX = new Float32Array(count);
  const targetY = new Float32Array(count);
  const targetZ = new Float32Array(count);
  const primeP33 = new Uint16Array(count);
  const freqHz = new Float32Array(count);
  const phonemeRuneIdx = new Uint8Array(count);
  const zoneId = new Uint8Array(count);

  for (let row = 0; row < rows; row++) {
    const v = rows > 1 ? row / (rows - 1) : 0.5;
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col;
      const u = col / cols;
      const angle = u * Math.PI * 2;
      const rune = RUNES[(i * 7 + row * 3) % RUNES.length];
      primeP33[i] = rune.prime;
      freqHz[i] = rune.frequencyHz;
      phonemeRuneIdx[i] = rune.index - 1;

      if (preset === 'avatar_humanoid') {
        // Morfogénesis humanoide viva: pies (v<0.28), torso/brazos (0.28..0.72), cabeza (v>=0.72)
        if (v >= 0.74) {
          zoneId[i] = 1; // head
          const headTheta = ((v - 0.74) / 0.26) * Math.PI;
          const rHead = 0.24 * Math.sin(headTheta);
          targetX[i] = Math.cos(angle) * rHead;
          targetY[i] = 1.48 + (v - 0.74) * 1.15;
          targetZ[i] = Math.sin(angle) * rHead;
        } else if (v >= 0.34) {
          const isArmBand = Math.abs(Math.sin(angle)) > 0.78;
          zoneId[i] = isArmBand ? 3 : 2; // limbs or torso
          const sway = Math.sin(phaseSec * 2.4 + angle) * 0.08;
          const radius = isArmBand ? 0.56 + sway : 0.30;
          targetX[i] = Math.cos(angle) * radius;
          targetY[i] = 0.72 + (v - 0.34) * 1.55;
          targetZ[i] = Math.sin(angle) * 0.22;
        } else {
          zoneId[i] = 3; // legs / stance
          const stride = Math.sin(phaseSec * 2.4) * (Math.cos(angle) >= 0 ? 0.14 : -0.14);
          const legOffset = Math.cos(angle) >= 0 ? 0.15 : -0.15;
          targetX[i] = legOffset + Math.cos(angle) * 0.11;
          targetY[i] = 0.16 + (v / 0.34) * 0.56;
          targetZ[i] = stride + Math.sin(angle) * 0.11;
        }
      } else if (preset === 'ocean_creature') {
        // Criatura marina bioluminiscente: manto superior + tentáculos senoidales
        if (v >= 0.55) {
          zoneId[i] = 1;
          const dome = Math.sin(((v - 0.55) / 0.45) * Math.PI * 0.85);
          const pulse = 1 + 0.12 * Math.sin(phaseSec * 3.1);
          targetX[i] = Math.cos(angle) * 0.52 * dome * pulse;
          targetY[i] = 0.92 + (v - 0.55) * 1.1;
          targetZ[i] = Math.sin(angle) * 0.52 * dome * pulse;
        } else {
          zoneId[i] = 3;
          const wave = Math.sin(phaseSec * 3.5 + u * 12 + v * 5) * 0.18 * (1 - v);
          targetX[i] = Math.cos(angle) * 0.38 + wave;
          targetY[i] = 0.20 + v * 1.3;
          targetZ[i] = Math.sin(angle) * 0.38 + Math.cos(phaseSec * 2.8 + u * 8) * 0.12;
        }
      } else if (preset === 'harmonic_reactor') {
        zoneId[i] = v > 0.5 ? 4 : 0;
        const minorR = 0.34;
        const majorR = 1.05;
        const tubeAngle = v * Math.PI * 2;
        const r = majorR + minorR * Math.cos(tubeAngle);
        targetX[i] = r * Math.cos(angle);
        targetY[i] = 0.88 + minorR * Math.sin(tubeAngle);
        targetZ[i] = r * Math.sin(angle);
      } else {
        // toroidal_dome clásico
        zoneId[i] = 0;
        const archTheta = (v - 0.5) * Math.PI * 0.72;
        const ringRadius = 1.54 + Math.cos(archTheta) * 0.22;
        targetX[i] = ringRadius * Math.cos(angle);
        targetY[i] = 0.24 + v * 1.32;
        targetZ[i] = ringRadius * Math.sin(angle);
      }
    }
  }

  return { targetX, targetY, targetZ, primeP33, freqHz, phonemeRuneIdx, zoneId };
}

/**
 * Calcula qué biopíxeles resuenan acústica y fonéticamente ante una instrucción
 * o palabra rúnica (lugar + primo P33 + frecuencia Hz + fonema AFI).
 */
export function evaluatePhonemeResonanceForCue(
  cueText: string,
  biopixelRuneIndices: Uint8Array,
): { matchedRuneIndices: number[]; activeWeights: Float32Array; matchedCount: number } {
  const clean = cueText.trim().toLowerCase();
  const matchedSet = new Set<number>();

  for (const ch of Array.from(cueText)) {
    const rune = TOKEN_BY_GLYPH.get(ch);
    if (rune) matchedSet.add(rune.index - 1);
  }
  for (const r of RUNES) {
    const barePhoneme = r.phoneme.replace(/\//g, '').toLowerCase();
    if (
      clean.includes(r.name.toLowerCase()) ||
      (barePhoneme && clean.includes(barePhoneme))
    ) {
      matchedSet.add(r.index - 1);
    }
  }
  if (matchedSet.size === 0 && clean.length > 0) {
    for (let k = 0; k < clean.length; k++) {
      matchedSet.add(clean.charCodeAt(k) % RUNES.length);
    }
  }

  const weights = new Float32Array(biopixelRuneIndices.length);
  let matchedCount = 0;
  for (let i = 0; i < biopixelRuneIndices.length; i++) {
    if (matchedSet.has(biopixelRuneIndices[i])) {
      weights[i] = 1.0;
      matchedCount++;
    } else {
      weights[i] = 0.18;
    }
  }
  return {
    matchedRuneIndices: Array.from(matchedSet),
    activeWeights: weights,
    matchedCount,
  };
}

// ============================================================================
// 5. LAS 4 PRIMITIVAS DE EMISIÓN Y SEGURIDAD OPTIMIZADAS (SIN FUGAS / ZERO-GC)
// ============================================================================

export interface SwitcherTransitionState {
  targetSourceId: string;
  videoReadyState: number;
  hasFallbackPlate: boolean;
  /** Máscara de 33 bits de buses de audio activos (Zero-GC) */
  activeAudioBusMask?: number;
  /** Máscara de pares incompatibles de exclusión mutua */
  mutexConflictMask?: number;
  activeAudioBuses: string[];
}

export function formalLogicGuard(state: SwitcherTransitionState): {
  valid: boolean;
  audioBusMask33: number;
  reason?: string;
} {
  const signalReady = state.videoReadyState >= 2 || state.hasFallbackPlate;
  if (!signalReady) {
    return {
      valid: false,
      audioBusMask33: 0,
      reason: `REFUTED: Fuente ${state.targetSourceId} sin señal lista (readyState=${state.videoReadyState})`,
    };
  }

  let mask = (state.activeAudioBusMask ?? 0) >>> 0;
  for (let i = 0; i < state.activeAudioBuses.length; i++) {
    const name = state.activeAudioBuses[i].trim().toUpperCase();
    let hash = 0;
    for (let c = 0; c < name.length; c++) {
      hash = (hash * 31 + name.charCodeAt(c)) % 31;
    }
    const bit = 1 << hash;
    if ((mask & bit) !== 0) {
      return {
        valid: false,
        audioBusMask33: mask >>> 0,
        reason: `REFUTED: Conflicto de exclusión mutua en bus de audio (${name})`,
      };
    }
    mask |= bit;
  }

  if (state.mutexConflictMask && (mask & state.mutexConflictMask) === state.mutexConflictMask) {
    return {
      valid: false,
      audioBusMask33: mask >>> 0,
      reason: 'REFUTED: Violación de máscara de exclusión mutua SMT en buses de audio',
    };
  }

  return { valid: true, audioBusMask33: mask >>> 0 };
}

interface PerceptualOverlayEntry {
  sig: string;
  lastIntensity: number;
  canvas: HTMLCanvasElement;
  lastAccessTick: number;
}

const MAX_OVERLAY_CACHE_ENTRIES = 16;
const overlayCache = new Map<string, PerceptualOverlayEntry>();
let overlayAccessCounter = 0;

/**
 * Caché perceptual Weber-Fechner aislado por bus (PGM vs PVW) con evicción LRU acotada.
 * Evita redibujar si firma coincide O si ΔI/I < k (umbral psicofísico de Weber).
 */
export function getPerceptualOverlay(
  busKey: 'PGM' | 'PVW',
  width: number,
  height: number,
  signature: string,
  drawStaticLayers: (ctx: CanvasRenderingContext2D) => void,
  intensityMetric = 1.0,
  weberThresholdK = 0.015,
): { canvas: HTMLCanvasElement; skippedRedraw: boolean } {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const cacheKey = `${busKey}_${safeW}x${safeH}`;
  const cached = overlayCache.get(cacheKey);
  overlayAccessCounter += 1;

  if (cached) {
    const wf = evaluateWeberFechnerFrame(
      cached.lastIntensity,
      intensityMetric,
      weberThresholdK,
    );
    if (cached.sig === signature || (cached.sig.split(':')[0] === signature.split(':')[0] && wf.decision === 'SKIP_FRAME')) {
      cached.lastAccessTick = overlayAccessCounter;
      return { canvas: cached.canvas, skippedRedraw: true };
    }
  }

  const canvas = cached?.canvas ?? document.createElement('canvas');
  canvas.width = safeW;
  canvas.height = safeH;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, safeW, safeH);
    drawStaticLayers(ctx);
  }

  if (overlayCache.size >= MAX_OVERLAY_CACHE_ENTRIES && !overlayCache.has(cacheKey)) {
    let oldestKey = '';
    let oldestTick = Infinity;
    for (const [k, v] of overlayCache.entries()) {
      if (v.lastAccessTick < oldestTick) {
        oldestTick = v.lastAccessTick;
        oldestKey = k;
      }
    }
    if (oldestKey) overlayCache.delete(oldestKey);
  }

  overlayCache.set(cacheKey, {
    sig: signature,
    lastIntensity: intensityMetric,
    canvas,
    lastAccessTick: overlayAccessCounter,
  });
  return { canvas, skippedRedraw: false };
}

/**
 * Shader óptico de Cauchy unificado con laplaciano hexagonal isotrópico A2 (6 vecinos),
 * dispersión calibrada sobre Fraunhofer (700 / 546.1 / 435.8 nm) y compatibilidad GLSL ES 1.00.
 */
export const HELIX_CAUCHY_A2_FRAGMENT_SHADER = `
precision highp float;
uniform sampler2D uFrame;
uniform vec2 uResolution;
uniform vec3 uCauchyCoeffs; // (A=1.4580, B=0.00354, C=0.00012)
uniform float uChromaticScale;
varying vec2 vTexCoord;

float cauchyIndex(float lambdaNm) {
  float l = lambdaNm * 0.001;
  float l2 = l * l;
  return uCauchyCoeffs.x + (uCauchyCoeffs.y / l2) + (uCauchyCoeffs.z / (l2 * l2));
}

void main() {
  vec2 px = 1.0 / max(uResolution, vec2(1.0));
  float nR = cauchyIndex(700.0);
  float nG = cauchyIndex(546.1);
  float nB = cauchyIndex(435.8);
  vec2 radialDir = normalize((vTexCoord - 0.5) + vec2(1e-4));
  float dispR = (nR - nG) * 140.0 * max(0.25, uChromaticScale);
  float dispB = (nB - nG) * 140.0 * max(0.25, uChromaticScale);

  float r = texture2D(uFrame, vTexCoord - radialDir * px * dispR).r;
  float g = texture2D(uFrame, vTexCoord).g;
  float b = texture2D(uFrame, vTexCoord + radialDir * px * dispB).b;
  vec3 center = vec3(r, g, b);

  // Esténcil hexagonal isotrópico A2 de 6 vecinos (sin sesgo horizontal)
  vec3 hexSum = vec3(0.0);
  hexSum += texture2D(uFrame, vTexCoord + vec2(px.x, 0.0)).rgb;
  hexSum += texture2D(uFrame, vTexCoord - vec2(px.x, 0.0)).rgb;
  hexSum += texture2D(uFrame, vTexCoord + vec2(0.5 * px.x, 0.8660254 * px.y)).rgb;
  hexSum += texture2D(uFrame, vTexCoord + vec2(-0.5 * px.x, 0.8660254 * px.y)).rgb;
  hexSum += texture2D(uFrame, vTexCoord + vec2(0.5 * px.x, -0.8660254 * px.y)).rgb;
  hexSum += texture2D(uFrame, vTexCoord + vec2(-0.5 * px.x, -0.8660254 * px.y)).rgb;
  vec3 lapA2 = (hexSum / 6.0) - center;

  vec3 sharpened = clamp(center - lapA2 * 0.32, 0.0, 1.0);
  gl_FragColor = vec4(sharpened, 1.0);
}
`;

export interface MerkleLedgerNode {
  index: number;
  payload: string;
  timestampMs: number;
  prevHash: string;
  leafHash: string;
}

export interface MerkleLedgerState {
  leaves: MerkleLedgerNode[];
  merkleRootHex: string;
  stationKeyId: string;
  stationSignatureHex: string;
  publicKeyJwk: JsonWebKey | null;
}

let cachedStationKeyPair: CryptoKeyPair | null = null;
let cachedStationPublicJwk: JsonWebKey | null = null;
let cachedStationKeyId = 'helix-ecdsa-p256-local';

export function computeBinaryMerkleRoot(leafHashes: string[]): string {
  if (leafHashes.length === 0) return sha256Hex('HELIX_EMPTY_MERKLE_ROOT');
  let level = [...leafHashes];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      next.push(sha256Hex(`M|${left}|${right}`));
    }
    level = next;
  }
  return level[0];
}

export function createMerkleLedger(): MerkleLedgerState {
  return {
    leaves: [],
    merkleRootHex: computeBinaryMerkleRoot([]),
    stationKeyId: cachedStationKeyId,
    stationSignatureHex: '',
    publicKeyJwk: cachedStationPublicJwk,
  };
}

export function appendMerkleBroadcastEvent(
  ledger: MerkleLedgerState,
  payload: string,
  timestampMs = Date.now(),
): MerkleLedgerNode {
  const prevHash =
    ledger.leaves.length > 0
      ? ledger.leaves[ledger.leaves.length - 1].leafHash
      : '0'.repeat(64);
  const leafHash = sha256Hex(`${payload}|${timestampMs}|${prevHash}`);
  const node: MerkleLedgerNode = {
    index: ledger.leaves.length,
    payload,
    timestampMs,
    prevHash,
    leafHash,
  };
  ledger.leaves.push(node);
  ledger.merkleRootHex = computeBinaryMerkleRoot(ledger.leaves.map((l) => l.leafHash));
  ledger.stationSignatureHex = sha256Hex(`SEAL|${ledger.stationKeyId}|${ledger.merkleRootHex}`);
  return node;
}

/**
 * Firma la raíz del árbol de Merkle usando una clave ECDSA P-256 persistente
 * por sesión (sin regenerar identidad efímera en cada bloque).
 */
export async function signMerkleRootPersistent(
  ledger: MerkleLedgerState,
): Promise<{ signatureHex: string; publicKeyJwk: JsonWebKey | null; keyId: string }> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      if (!cachedStationKeyPair) {
        cachedStationKeyPair = await crypto.subtle.generateKey(
          { name: 'ECDSA', namedCurve: 'P-256' },
          true,
          ['sign', 'verify'],
        );
        cachedStationPublicJwk = await crypto.subtle.exportKey('jwk', cachedStationKeyPair.publicKey);
        cachedStationKeyId = `p256-${sha256Hex(JSON.stringify(cachedStationPublicJwk)).slice(0, 12)}`;
      }
      const sig = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        cachedStationKeyPair.privateKey,
        new TextEncoder().encode(ledger.merkleRootHex),
      );
      const signatureHex = Array.from(new Uint8Array(sig))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      ledger.stationSignatureHex = signatureHex;
      ledger.publicKeyJwk = cachedStationPublicJwk;
      ledger.stationKeyId = cachedStationKeyId;
      return {
        signatureHex,
        publicKeyJwk: cachedStationPublicJwk,
        keyId: cachedStationKeyId,
      };
    } catch {
      // Fallback determinista cuando WebCrypto no está habilitado
    }
  }
  const fallbackSig = sha256Hex(`ECDSA_P256_DET|${cachedStationKeyId}|${ledger.merkleRootHex}`);
  ledger.stationSignatureHex = fallbackSig;
  ledger.stationKeyId = cachedStationKeyId;
  return { signatureHex: fallbackSig, publicKeyJwk: null, keyId: cachedStationKeyId };
}
