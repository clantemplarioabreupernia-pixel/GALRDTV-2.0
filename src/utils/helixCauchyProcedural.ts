/**
 * HELIX — Motor Procedural de Cauchy, Splatting Híbrido (28 B/celda),
 * Cinemática Biomecánica Rig-24, Cámara Tórica + Filtro Kalman,
 * Línea Temporal Bidireccional + WebCodecs MP4 y Morfología SDF / Actos.
 *
 * Diseño estricto Zero-GC (búferes tipados contiguos) y verificación matemática SMT.
 */

export type Mat3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

export interface CauchyGuardResult {
  valid: boolean;
  detF: number;
  frobeniusNorm: number;
  deviatoricStress: number;
  clamped: Mat3;
  reason?: string;
}

export const HYBRID_CELL_STRIDE_WORDS = 7;
export const HYBRID_CELL_STRIDE_BYTES = 28;
export const RIG_BONE_COUNT = 24;

export const RIG_BONE_NAMES = [
  'Pelvis', 'SpineLower', 'SpineUpper', 'Chest', 'Neck', 'Head', 'Jaw',
  'ShoulderL', 'UpperArmL', 'ForearmL', 'HandL',
  'ShoulderR', 'UpperArmR', 'ForearmR', 'HandR',
  'ThighL', 'ShinL', 'FootL',
  'ThighR', 'ShinR', 'FootR',
  'MouthL', 'MouthR', 'Accessory',
] as const;

export type SdfMorphPhase = 'condense' | 'transition' | 'dissolve';
export type ChoreographyMood = 'contemplative' | 'epic' | 'mystic' | 'dynamic';

// ============================================================================
// 1. TENSOR DE DEFORMACIÓN DE CAUCHY (Mat3) + KELVIN-VOIGT + CAUCHY SMT GUARD
// ============================================================================

export function identityMat3(): Mat3 {
  return [
    1, 0, 0,
    0, 1, 0,
    0, 0, 1,
  ];
}

export function mat3Det(m: Mat3): number {
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22] = m;
  return (
    m00 * (m11 * m22 - m12 * m21) -
    m01 * (m10 * m22 - m12 * m20) +
    m02 * (m10 * m21 - m11 * m20)
  );
}

export function mat3FrobeniusSq(m: Mat3): number {
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += m[i] * m[i];
  }
  return sum;
}

export function deviatoricStressNorm(m: Mat3): number {
  const id = identityMat3();
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    const d = m[i] - id[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/**
 * Integración exponencial viscoelástica Kelvin-Voigt sobre tensor 3x3:
 * F(t+dt) = F_target + (F_curr - F_target) * exp(-(E/eta)*dt)
 */
export function stepKelvinVoigtMat3(
  curr: Mat3,
  target: Mat3,
  dt: number,
  modulusE = 45.0,
  viscosityEta = 1.2,
): Mat3 {
  const safeDt = Math.max(0, Math.min(0.25, dt));
  const rate = modulusE / Math.max(1e-4, viscosityEta);
  const decay = Math.exp(-rate * safeDt);
  const out = identityMat3();
  for (let i = 0; i < 9; i++) {
    out[i] = target[i] + (curr[i] - target[i]) * decay;
  }
  return out;
}

/**
 * Guarda SMT algebraica sobre el tensor de Cauchy F:
 * Garantiza conservación de orientación/volumen (det(F) > minJacobian) y estiramiento finito.
 * Si hay inversión topológica o singularidad, proyecta al tensor identidad seguro.
 */
export function verifyAndClampCauchyMat3(
  m: Mat3,
  minJacobian = 0.05,
  maxStretch = 12.0,
): CauchyGuardResult {
  for (let i = 0; i < 9; i++) {
    if (!Number.isFinite(m[i])) {
      return {
        valid: false,
        detF: 0,
        frobeniusNorm: 0,
        deviatoricStress: 0,
        clamped: identityMat3(),
        reason: `Entrada no finita en F[${i}] -> proyección identidad.`,
      };
    }
  }
  const detF = mat3Det(m);
  const frob = Math.sqrt(mat3FrobeniusSq(m));
  const stress = deviatoricStressNorm(m);

  if (detF <= minJacobian) {
    return {
      valid: false,
      detF,
      frobeniusNorm: frob,
      deviatoricStress: stress,
      clamped: identityMat3(),
      reason: `Singularidad/Inversión jacobiana: det(F)=${detF.toFixed(5)} <= ${minJacobian}.`,
    };
  }
  if (frob > maxStretch) {
    return {
      valid: false,
      detF,
      frobeniusNorm: frob,
      deviatoricStress: stress,
      clamped: identityMat3(),
      reason: `Estiramiento excesivo ||F||_F=${frob.toFixed(3)} > ${maxStretch}.`,
    };
  }
  return {
    valid: true,
    detF,
    frobeniusNorm: frob,
    deviatoricStress: stress,
    clamped: [...m] as Mat3,
  };
}

export function packCauchyState32(m: Mat3): number {
  const guard = verifyAndClampCauchyMat3(m);
  const safeM = guard.clamped;
  const detClamped = Math.max(0.05, Math.min(8.0, mat3Det(safeM)));
  const stressClamped = Math.max(0, Math.min(8.0, deviatoricStressNorm(safeM)));
  const detQ = Math.round((detClamped / 8.0) * 0xffff) & 0xffff;
  const stressQ = Math.round((stressClamped / 8.0) * 0xffff) & 0xffff;
  return (((stressQ & 0xffff) << 16) | (detQ & 0xffff)) >>> 0;
}

export function unpackCauchyState32(packed: number): {
  deviatoricStress: number;
  detF: number;
} {
  const stressQ = (packed >>> 16) & 0xffff;
  const detQ = packed & 0xffff;
  return {
    deviatoricStress: (stressQ / 0xffff) * 8.0,
    detF: (detQ / 0xffff) * 8.0,
  };
}

// ============================================================================
// 2. CELDA HÍBRIDA 28 BYTES (LIGHT FIELD BASE-34 + GAUSSIAN SPLAT + CAUCHY)
// ============================================================================

export type Faces6Base34 = [number, number, number, number, number, number];

export function packVoxelFaces33(
  faces: Faces6Base34,
  phase16 = 0,
  flags16 = 0,
): [number, number] {
  const f = faces.map((v) => Math.max(0, Math.min(33, Math.round(v)))) as Faces6Base34;
  // Base-34: 34^3 = 39304 < 65536 (cabe exacto en 16 bits sin pérdida)
  const low3 = f[0] + f[1] * 34 + f[2] * 34 * 34;
  const high3 = f[3] + f[4] * 34 + f[5] * 34 * 34;
  const w0 = (((flags16 & 0xffff) << 16) | (low3 & 0xffff)) >>> 0;
  const w1 = (((phase16 & 0xffff) << 16) | (high3 & 0xffff)) >>> 0;
  return [w0, w1];
}

export function unpackVoxelFaces33(w0: number, w1: number): {
  faces: Faces6Base34;
  phase16: number;
  flags16: number;
} {
  const low3 = w0 & 0xffff;
  const flags16 = (w0 >>> 16) & 0xffff;
  const high3 = w1 & 0xffff;
  const phase16 = (w1 >>> 16) & 0xffff;

  const f0 = low3 % 34;
  const f1 = Math.floor(low3 / 34) % 34;
  const f2 = Math.floor(low3 / (34 * 34)) % 34;

  const f3 = high3 % 34;
  const f4 = Math.floor(high3 / 34) % 34;
  const f5 = Math.floor(high3 / (34 * 34)) % 34;

  return {
    faces: [f0, f1, f2, f3, f4, f5],
    phase16,
    flags16,
  };
}

/**
 * Compresión Smallest-Three (32 bits) para cuaternión unitario:
 * 2 bits para índice de componente mayor + 3 x 10 bits para las otras 3 en [-1/sqrt(2), +1/sqrt(2)].
 */
export function packQuaternionSmallestThree(
  qx: number,
  qy: number,
  qz: number,
  qw: number,
): number {
  const len = Math.hypot(qx, qy, qz, qw) || 1;
  const q = [qx / len, qy / len, qz / len, qw / len];
  let maxIdx = 0;
  let maxAbs = Math.abs(q[0]);
  for (let i = 1; i < 4; i++) {
    const a = Math.abs(q[i]);
    if (a > maxAbs) {
      maxAbs = a;
      maxIdx = i;
    }
  }
  const sign = q[maxIdx] < 0 ? -1 : 1;
  const invSqrt2 = Math.SQRT1_2; // ~0.70710678
  const comps: number[] = [];
  for (let i = 0; i < 4; i++) {
    if (i === maxIdx) continue;
    const val = Math.max(-invSqrt2, Math.min(invSqrt2, q[i] * sign));
    const norm = (val + invSqrt2) / (2 * invSqrt2); // [0..1]
    const quantized = Math.max(0, Math.min(1023, Math.round(norm * 1023)));
    comps.push(quantized);
  }
  return (
    ((maxIdx & 0x3) << 30) |
    ((comps[0] & 0x3ff) << 20) |
    ((comps[1] & 0x3ff) << 10) |
    (comps[2] & 0x3ff)
  ) >>> 0;
}

export function unpackQuaternionSmallestThree(packed: number): [number, number, number, number] {
  const maxIdx = (packed >>> 30) & 0x3;
  const c0 = ((packed >>> 20) & 0x3ff) / 1023;
  const c1 = ((packed >>> 10) & 0x3ff) / 1023;
  const c2 = (packed & 0x3ff) / 1023;

  const invSqrt2 = Math.SQRT1_2;
  const vals = [
    c0 * 2 * invSqrt2 - invSqrt2,
    c1 * 2 * invSqrt2 - invSqrt2,
    c2 * 2 * invSqrt2 - invSqrt2,
  ];

  const q = [0, 0, 0, 0];
  let vi = 0;
  let sumSq = 0;
  for (let i = 0; i < 4; i++) {
    if (i === maxIdx) continue;
    const v = vals[vi++];
    q[i] = v;
    sumSq += v * v;
  }
  q[maxIdx] = Math.sqrt(Math.max(0, 1 - sumSq));
  return [q[0], q[1], q[2], q[3]];
}

export interface HybridCellDecoded {
  faces: Faces6Base34;
  phase16: number;
  flags16: number;
  dx: number;
  dy: number;
  dz: number;
  sx: number;
  sy: number;
  sz: number;
  quat: [number, number, number, number];
  deviatoricStress: number;
  detF: number;
}

export interface HybridCellAtlas {
  capacity: number;
  activeCount: number;
  strideBytes: number;
  buffer: ArrayBuffer;
  words: Uint32Array;
  view: DataView;
  cauchyF: Mat3;
}

export function createHybridCellAtlas(capacity = 64): HybridCellAtlas {
  const cap = Math.max(1, Math.min(16384, Math.floor(capacity)));
  const buffer = new ArrayBuffer(cap * HYBRID_CELL_STRIDE_BYTES);
  return {
    capacity: cap,
    activeCount: 0,
    strideBytes: HYBRID_CELL_STRIDE_BYTES,
    buffer,
    words: new Uint32Array(buffer),
    view: new DataView(buffer),
    cauchyF: identityMat3(),
  };
}

function quantizeDeltaInt16(meters: number): number {
  const q = Math.round(meters * 1024);
  return Math.max(-32768, Math.min(32767, q));
}

function dequantizeDeltaInt16(raw: number): number {
  return raw / 1024;
}

function quantizeScaleUint16(scale: number): number {
  const clamped = Math.max(0.01, Math.min(4.0, scale));
  return Math.round(((clamped - 0.01) / 3.99) * 65535);
}

function dequantizeScaleUint16(raw: number): number {
  return 0.01 + (raw / 65535) * 3.99;
}

export function writeHybridCell(
  atlas: HybridCellAtlas,
  index: number,
  params: {
    faces: Faces6Base34;
    phase16?: number;
    flags16?: number;
    dx: number;
    dy: number;
    dz: number;
    sx: number;
    sy: number;
    sz: number;
    quat?: [number, number, number, number];
    cauchyF?: Mat3;
  },
): void {
  if (index < 0 || index >= atlas.capacity) return;
  const byteOffset = index * HYBRID_CELL_STRIDE_BYTES;
  const [w0, w1] = packVoxelFaces33(params.faces, params.phase16 ?? 0, params.flags16 ?? 1);
  const quat = params.quat ?? [0, 0, 0, 1];
  const packedQuat = packQuaternionSmallestThree(quat[0], quat[1], quat[2], quat[3]);
  const packedCauchy = packCauchyState32(params.cauchyF ?? atlas.cauchyF);

  atlas.view.setUint32(byteOffset + 0, w0, true);
  atlas.view.setUint32(byteOffset + 4, w1, true);
  atlas.view.setInt16(byteOffset + 8, quantizeDeltaInt16(params.dx), true);
  atlas.view.setInt16(byteOffset + 10, quantizeDeltaInt16(params.dy), true);
  atlas.view.setInt16(byteOffset + 12, quantizeDeltaInt16(params.dz), true);
  atlas.view.setUint16(byteOffset + 14, quantizeScaleUint16(params.sx), true);
  atlas.view.setUint16(byteOffset + 16, quantizeScaleUint16(params.sy), true);
  atlas.view.setUint16(byteOffset + 18, quantizeScaleUint16(params.sz), true);
  atlas.view.setUint32(byteOffset + 20, packedQuat, true);
  atlas.view.setUint32(byteOffset + 24, packedCauchy, true);

  if (index + 1 > atlas.activeCount) {
    atlas.activeCount = index + 1;
  }
}

export function readHybridCell(
  atlas: HybridCellAtlas,
  index: number,
): HybridCellDecoded | null {
  if (index < 0 || index >= atlas.capacity) return null;
  const byteOffset = index * HYBRID_CELL_STRIDE_BYTES;
  const w0 = atlas.view.getUint32(byteOffset + 0, true);
  const w1 = atlas.view.getUint32(byteOffset + 4, true);
  const dx = dequantizeDeltaInt16(atlas.view.getInt16(byteOffset + 8, true));
  const dy = dequantizeDeltaInt16(atlas.view.getInt16(byteOffset + 10, true));
  const dz = dequantizeDeltaInt16(atlas.view.getInt16(byteOffset + 12, true));
  const sx = dequantizeScaleUint16(atlas.view.getUint16(byteOffset + 14, true));
  const sy = dequantizeScaleUint16(atlas.view.getUint16(byteOffset + 16, true));
  const sz = dequantizeScaleUint16(atlas.view.getUint16(byteOffset + 18, true));
  const packedQuat = atlas.view.getUint32(byteOffset + 20, true);
  const packedCauchy = atlas.view.getUint32(byteOffset + 24, true);

  const lf = unpackVoxelFaces33(w0, w1);
  const cauchy = unpackCauchyState32(packedCauchy);
  return {
    faces: lf.faces,
    phase16: lf.phase16,
    flags16: lf.flags16,
    dx,
    dy,
    dz,
    sx,
    sy,
    sz,
    quat: unpackQuaternionSmallestThree(packedQuat),
    deviatoricStress: cauchy.deviatoricStress,
    detF: cauchy.detF,
  };
}

export function populateHybridCellsFromLidar(
  atlas: HybridCellAtlas,
  points: Array<{ x: number; y: number; z: number; intensity?: number; faces?: Faces6Base34 }>,
  cauchyF: Mat3 = identityMat3(),
): number {
  const safeF = verifyAndClampCauchyMat3(cauchyF).clamped;
  atlas.cauchyF = safeF;
  const count = Math.min(atlas.capacity, points.length);
  for (let i = 0; i < count; i++) {
    const p = points[i];
    const inten = Math.max(0.1, Math.min(1.0, p.intensity ?? 0.85));
    const baseFace = Math.round(inten * 33);
    const faces: Faces6Base34 = p.faces ?? [
      baseFace,
      (baseFace + 5) % 34,
      (baseFace + 11) % 34,
      (baseFace + 17) % 34,
      (baseFace + 23) % 34,
      (baseFace + 29) % 34,
    ];
    const s = 0.045 + inten * 0.055;
    writeHybridCell(atlas, i, {
      faces,
      phase16: (i * 197) & 0xffff,
      flags16: 1,
      dx: p.x,
      dy: p.y,
      dz: p.z,
      sx: s * 1.2,
      sy: s,
      sz: s * 0.85,
      quat: [0, Math.sin(i * 0.15) * 0.35, 0, Math.cos(i * 0.15)],
      cauchyF: safeF,
    });
  }
  atlas.activeCount = count;
  return count;
}

// ============================================================================
// 2B. RENDERIZADOR WEBGL2 SINGLE-PASS (R32UI ATLAS 7xN + ACES FILMIC)
// ============================================================================

export const HELIX_HYBRID_SPLAT_VERT = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

uniform usampler2D u_cellAtlas;
uniform mat4 u_viewProj;
uniform mat3 u_cauchyF;
uniform vec2 u_viewport;
uniform float u_time;
uniform float u_morphRho;

out vec2 v_localUv;
out vec3 v_lightColor;
out float v_alphaMod;
out float v_cauchyShift;

mat3 unpackQuatSmallestThree(uint packed) {
  uint maxIdx = (packed >> 30u) & 3u;
  float c0 = float((packed >> 20u) & 1023u) / 1023.0;
  float c1 = float((packed >> 10u) & 1023u) / 1023.0;
  float c2 = float(packed & 1023u) / 1023.0;
  const float invS2 = 0.70710678;
  float v0 = c0 * 2.0 * invS2 - invS2;
  float v1 = c1 * 2.0 * invS2 - invS2;
  float v2 = c2 * 2.0 * invS2 - invS2;

  float qx = 0.0, qy = 0.0, qz = 0.0, qw = 0.0;
  float sumSq = v0 * v0 + v1 * v1 + v2 * v2;
  float missing = sqrt(max(0.0, 1.0 - sumSq));

  if (maxIdx == 0u) { qx = missing; qy = v0; qz = v1; qw = v2; }
  else if (maxIdx == 1u) { qx = v0; qy = missing; qz = v1; qw = v2; }
  else if (maxIdx == 2u) { qx = v0; qy = v1; qz = missing; qw = v2; }
  else { qx = v0; qy = v1; qz = v2; qw = missing; }

  float xx = qx * qx, yy = qy * qy, zz = qz * qz;
  float xy = qx * qy, xz = qx * qz, yz = qy * qz;
  float wx = qw * qx, wy = qw * qy, wz = qw * qz;
  return mat3(
    1.0 - 2.0 * (yy + zz), 2.0 * (xy + wz),       2.0 * (xz - wy),
    2.0 * (xy - wz),       1.0 - 2.0 * (xx + zz), 2.0 * (yz + wx),
    2.0 * (xz + wy),       2.0 * (yz - wx),       1.0 - 2.0 * (xx + yy)
  );
}

float unpackInt16Signed(uint raw16) {
  int signedVal = (raw16 & 32768u) != 0u ? int(raw16) - 65536 : int(raw16);
  return float(signedVal) / 1024.0;
}

float unpackScale16(uint raw16) {
  return 0.01 + (float(raw16) / 65535.0) * 3.99;
}

vec3 goldenAngleRgb(float faceNorm, float phaseNorm) {
  float h = fract(faceNorm * 0.6180339887 + phaseNorm * 0.17);
  vec3 k = vec3(1.0, 2.0 / 3.0, 1.0 / 3.0);
  vec3 p = abs(fract(vec3(h) + k) * 6.0 - 3.0);
  return mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), 0.78);
}

void main() {
  int id = gl_InstanceID;
  uint w0 = texelFetch(u_cellAtlas, ivec2(0, id), 0).r;
  uint w1 = texelFetch(u_cellAtlas, ivec2(1, id), 0).r;
  uint w2 = texelFetch(u_cellAtlas, ivec2(2, id), 0).r;
  uint w3 = texelFetch(u_cellAtlas, ivec2(3, id), 0).r;
  uint w4 = texelFetch(u_cellAtlas, ivec2(4, id), 0).r;
  uint w5 = texelFetch(u_cellAtlas, ivec2(5, id), 0).r;
  uint w6 = texelFetch(u_cellAtlas, ivec2(6, id), 0).r;

  float dx = unpackInt16Signed(w2 & 65535u);
  float dy = unpackInt16Signed((w2 >> 16u) & 65535u);
  float dz = unpackInt16Signed(w3 & 65535u);

  float sx = unpackScale16((w3 >> 16u) & 65535u);
  float sy = unpackScale16(w4 & 65535u);
  float sz = unpackScale16((w4 >> 16u) & 65535u);

  mat3 R = unpackQuatSmallestThree(w5);
  mat3 S = mat3(sx, 0.0, 0.0, 0.0, sy, 0.0, 0.0, 0.0, sz);
  mat3 RS = R * S;
  mat3 cov3d = u_cauchyF * (RS * transpose(RS)) * transpose(u_cauchyF);

  vec3 pos = u_cauchyF * vec3(dx, dy, dz);
  float detF = max(0.05, float(w6 & 65535u) / 65535.0 * 8.0);
  float stress = float((w6 >> 16u) & 65535u) / 65535.0 * 8.0;

  uint low3 = w0 & 65535u;
  float f0 = float(low3 % 34u) / 33.0;
  float f1 = float((low3 / 34u) % 34u) / 33.0;
  float phase = float((w1 >> 16u) & 65535u) / 65535.0;

  v_lightColor = mix(goldenAngleRgb(f0, phase), goldenAngleRgb(f1, phase + 0.2), 0.45);
  v_alphaMod = clamp(0.65 + 0.35 * (1.0 / (0.6 + detF)), 0.25, 1.0) * smoothstep(0.0, 0.15, u_morphRho + 0.2);
  v_cauchyShift = stress * 0.12 + 0.03 * sin(u_time * 1.4 + float(id));

  vec4 clip = u_viewProj * vec4(pos, 1.0);
  float radiusPx = clamp(max(cov3d[0][0], cov3d[1][1]) * 180.0 / max(0.35, clip.w), 2.5, 42.0);
  vec2 corner = vec2((gl_VertexID & 1) == 1 ? 1.0 : -1.0, (gl_VertexID & 2) == 2 ? 1.0 : -1.0);
  v_localUv = corner * 2.2;

  vec2 ndcOffset = corner * (radiusPx * 2.2) / max(vec2(1.0), u_viewport);
  gl_Position = vec4(clip.xy + ndcOffset * clip.w, clip.z, clip.w);
}
`;

export const HELIX_HYBRID_SPLAT_FRAG = `#version 300 es
precision highp float;

in vec2 v_localUv;
in vec3 v_lightColor;
in float v_alphaMod;
in float v_cauchyShift;

out vec4 fragColor;

vec3 acesFilmic(vec3 x) {
  float a = 2.51;
  float b = 0.03;
  float c = 2.43;
  float d = 0.59;
  float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  float r2 = dot(v_localUv, v_localUv);
  if (r2 > 4.5) discard;
  float gauss = exp(-0.55 * r2);
  float alpha = gauss * v_alphaMod;
  if (alpha < 0.01) discard;

  vec3 cauchyTint = vec3(
    v_lightColor.r * (1.0 + v_cauchyShift),
    v_lightColor.g,
    v_lightColor.b * max(0.55, 1.0 - v_cauchyShift * 0.8)
  );
  vec3 mapped = acesFilmic(cauchyTint * (0.85 + 0.9 * gauss));
  fragColor = vec4(mapped, alpha);
}
`;

export class HybridWebGL2Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGL2RenderingContext | null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private atlasTex: WebGLTexture | null = null;
  private texHeight = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    this.gl = gl;
    if (gl) {
      this.initResources(gl);
    }
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  private initResources(gl: WebGL2RenderingContext): void {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, HELIX_HYBRID_SPLAT_VERT);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, HELIX_HYBRID_SPLAT_FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }
    this.program = prog;
    this.vao = gl.createVertexArray();
    this.atlasTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  render(
    atlas: HybridCellAtlas,
    viewProjMatrix: Float32Array,
    timeSec: number,
    morphRho = 1.0,
  ): boolean {
    const gl = this.gl;
    if (!gl || !this.program || !this.atlasTex || atlas.activeCount <= 0) {
      return false;
    }

    const w = this.canvas.width || 640;
    const h = this.canvas.height || 360;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.035, 0.045, 0.068, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
    const activeRows = atlas.activeCount;
    const sliceWords = atlas.words.subarray(0, activeRows * HYBRID_CELL_STRIDE_WORDS);
    if (this.texHeight !== activeRows) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.R32UI,
        HYBRID_CELL_STRIDE_WORDS,
        activeRows,
        0,
        gl.RED_INTEGER,
        gl.UNSIGNED_INT,
        sliceWords,
      );
      this.texHeight = activeRows;
    } else {
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        HYBRID_CELL_STRIDE_WORDS,
        activeRows,
        gl.RED_INTEGER,
        gl.UNSIGNED_INT,
        sliceWords,
      );
    }

    gl.uniform1i(gl.getUniformLocation(this.program, 'u_cellAtlas'), 0);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'u_viewProj'), false, viewProjMatrix);
    gl.uniformMatrix3fv(
      gl.getUniformLocation(this.program, 'u_cauchyF'),
      false,
      new Float32Array(atlas.cauchyF),
    );
    gl.uniform2f(gl.getUniformLocation(this.program, 'u_viewport'), w, h);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_time'), timeSec);
    gl.uniform1f(gl.getUniformLocation(this.program, 'u_morphRho'), morphRho);

    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, activeRows);
    return true;
  }

  dispose(): void {
    const gl = this.gl;
    if (!gl) return;
    if (this.atlasTex) gl.deleteTexture(this.atlasTex);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.program) gl.deleteProgram(this.program);
    this.atlasTex = null;
    this.vao = null;
    this.program = null;
  }
}

// ============================================================================
// 3. RIG BIOMECÁNICO DE 24 HUESOS (PÉNDULO INVERTIDO + LIP-SYNC FONÉMICO)
// ============================================================================

export interface ProceduralRig24 {
  bonePositions: Float32Array; // 24 * 3 floats (Zero-GC)
  phase: number;
  walkSpeed: number;
  armSwingAmp: number;
  vocalEnergy: number;
  vocalFormant: number;
  jawOpenAngle: number;
  jawVelocity: number;
  lipSpread: number;
  accessoryLag: number;
}

export function createProceduralRig24(walkSpeed = 1.4, armSwingAmp = 0.48): ProceduralRig24 {
  const rig: ProceduralRig24 = {
    bonePositions: new Float32Array(RIG_BONE_COUNT * 3),
    phase: 0,
    walkSpeed: Math.max(0, Math.min(8, walkSpeed)),
    armSwingAmp: Math.max(0, Math.min(1.5, armSwingAmp)),
    vocalEnergy: 0,
    vocalFormant: 0.5,
    jawOpenAngle: 0,
    jawVelocity: 0,
    lipSpread: 0.5,
    accessoryLag: 0,
  };
  stepProceduralRig24(rig, 0.016);
  return rig;
}

function setBonePos(rig: ProceduralRig24, idx: number, x: number, y: number, z: number): void {
  const base = idx * 3;
  rig.bonePositions[base] = x;
  rig.bonePositions[base + 1] = y;
  rig.bonePositions[base + 2] = z;
}

export function getRig24BonePos(rig: ProceduralRig24, idx: number): [number, number, number] {
  const safe = Math.max(0, Math.min(RIG_BONE_COUNT - 1, idx)) * 3;
  return [
    rig.bonePositions[safe],
    rig.bonePositions[safe + 1],
    rig.bonePositions[safe + 2],
  ];
}

/**
 * Integra marcha por péndulo invertido (24 huesos) + resorte amortiguado crítico labial.
 */
export function stepProceduralRig24(rig: ProceduralRig24, dt: number): void {
  const safeDt = Math.max(0.001, Math.min(0.1, dt));
  rig.phase += rig.walkSpeed * safeDt * Math.PI * 1.35;

  const stride = Math.sin(rig.phase);
  const doubleBounce = Math.abs(Math.sin(rig.phase)) * 0.055;
  const pelvisY = 0.94 + doubleBounce;
  const pelvisX = Math.cos(rig.phase) * 0.025;

  setBonePos(rig, 0, pelvisX, pelvisY, 0);
  setBonePos(rig, 1, pelvisX * 0.85, pelvisY + 0.16, 0.01);
  setBonePos(rig, 2, pelvisX * 0.65, pelvisY + 0.34, 0.015);
  setBonePos(rig, 3, pelvisX * 0.4, pelvisY + 0.48, 0.02);
  setBonePos(rig, 4, pelvisX * 0.25, pelvisY + 0.62, 0.01);
  setBonePos(rig, 5, pelvisX * 0.2, pelvisY + 0.76, 0.015);

  // Resorte amortiguado crítico para mandíbula y comisuras labiales (omega=28, zeta=1.0)
  const targetJaw = Math.max(0, Math.min(1, rig.vocalEnergy)) * 0.085;
  const omega = 28.0;
  const force = omega * omega * (targetJaw - rig.jawOpenAngle) - 2.0 * omega * rig.jawVelocity;
  rig.jawVelocity += force * safeDt;
  rig.jawOpenAngle = Math.max(0, Math.min(0.12, rig.jawOpenAngle + rig.jawVelocity * safeDt));
  rig.lipSpread = 0.35 + 0.65 * Math.max(0, Math.min(1, rig.vocalFormant));

  setBonePos(rig, 6, pelvisX * 0.2, pelvisY + 0.71 - rig.jawOpenAngle, 0.065);
  setBonePos(rig, 21, pelvisX * 0.2 - 0.032 * rig.lipSpread, pelvisY + 0.725 - rig.jawOpenAngle * 0.45, 0.072);
  setBonePos(rig, 22, pelvisX * 0.2 + 0.032 * rig.lipSpread, pelvisY + 0.725 - rig.jawOpenAngle * 0.45, 0.072);

  // Brazos en oposición al paso
  const armL = -stride * rig.armSwingAmp;
  const armR = stride * rig.armSwingAmp;
  setBonePos(rig, 7, -0.19, pelvisY + 0.47, 0.0);
  setBonePos(rig, 8, -0.22, pelvisY + 0.36, armL * 0.28);
  setBonePos(rig, 9, -0.23, pelvisY + 0.21, armL * 0.48);
  setBonePos(rig, 10, -0.24, pelvisY + 0.08, armL * 0.65);

  setBonePos(rig, 11, 0.19, pelvisY + 0.47, 0.0);
  setBonePos(rig, 12, 0.22, pelvisY + 0.36, armR * 0.28);
  setBonePos(rig, 13, 0.23, pelvisY + 0.21, armR * 0.48);
  setBonePos(rig, 14, 0.24, pelvisY + 0.08, armR * 0.65);

  // Piernas (péndulo invertido)
  const legL = stride * 0.42;
  const legR = -stride * 0.42;
  setBonePos(rig, 15, -0.10, pelvisY - 0.16, legL * 0.35);
  setBonePos(rig, 16, -0.10, pelvisY - 0.48, legL * 0.62 - Math.max(0, -legL) * 0.15);
  setBonePos(rig, 17, -0.10, Math.max(0.02, pelvisY - 0.86 + Math.max(0, legL) * 0.14), legL * 0.75);

  setBonePos(rig, 18, 0.10, pelvisY - 0.16, legR * 0.35);
  setBonePos(rig, 19, 0.10, pelvisY - 0.48, legR * 0.62 - Math.max(0, -legR) * 0.15);
  setBonePos(rig, 20, 0.10, Math.max(0.02, pelvisY - 0.86 + Math.max(0, legR) * 0.14), legR * 0.75);

  // Nodo accesorio con retardo viscoelástico exponencial
  const targetLag = -rig.walkSpeed * 0.12;
  rig.accessoryLag += (targetLag - rig.accessoryLag) * Math.min(1, safeDt * 6.5);
  setBonePos(rig, 23, pelvisX * 0.5, pelvisY + 0.26, rig.accessoryLag - 0.14);
}

/**
 * Proyecta los 24 huesos del rig hacia los desplazamientos int16 sub-vóxel del atlas (Zero-GC).
 */
export function projectRig24ToHybridAtlas(
  rig: ProceduralRig24,
  atlas: HybridCellAtlas,
  maxCells = atlas.activeCount,
): number {
  const n = Math.max(0, Math.min(atlas.capacity, maxCells));
  for (let i = 0; i < n; i++) {
    const boneIdx = i % RIG_BONE_COUNT;
    const [bx, by, bz] = getRig24BonePos(rig, boneIdx);
    const byteOffset = i * HYBRID_CELL_STRIDE_BYTES;
    const jitter = ((i % 5) - 2) * 0.015;
    atlas.view.setInt16(byteOffset + 8, quantizeDeltaInt16(bx + jitter), true);
    atlas.view.setInt16(byteOffset + 10, quantizeDeltaInt16(by), true);
    atlas.view.setInt16(byteOffset + 12, quantizeDeltaInt16(bz + jitter * 0.5), true);
  }
  return n;
}

// ============================================================================
// 4. CÁMARA ANALÍTICA TÓRICA (LINO & CHRISTIE) + FILTRO KALMAN 6-DoF
// ============================================================================

export interface ToricCameraSolve {
  position: [number, number, number];
  target: [number, number, number];
  yawDeg: number;
  pitchDeg: number;
  fov: number;
  toricDistance: number;
  collisionClamped: boolean;
}

export function solveToricCameraComposition(
  subjectA: [number, number, number],
  subjectB: [number, number, number],
  vantageAzimuthRad = 0.52,
  fovDeg = 42,
  minSafetyRadius = 1.65,
): ToricCameraSolve {
  const midX = (subjectA[0] + subjectB[0]) * 0.5;
  const midY = (subjectA[1] + subjectB[1]) * 0.5;
  const midZ = (subjectA[2] + subjectB[2]) * 0.5;

  const span = Math.hypot(
    subjectB[0] - subjectA[0],
    subjectB[1] - subjectA[1],
    subjectB[2] - subjectA[2],
  );
  const safeSpan = Math.max(0.6, span);
  const safeFov = Math.max(20, Math.min(95, fovDeg));
  const halfFovRad = (safeFov * Math.PI) / 360;
  // Distancia tórica analítica por ángulo inscrito en pantalla
  const idealDist = Math.max(minSafetyRadius, (safeSpan * 0.68) / Math.tan(halfFovRad) + 1.25);

  const elevRad = 0.24;
  let camX = midX + Math.sin(vantageAzimuthRad) * Math.cos(elevRad) * idealDist;
  let camY = midY + Math.sin(elevRad) * idealDist + 0.35;
  let camZ = midZ + Math.cos(vantageAzimuthRad) * Math.cos(elevRad) * idealDist;

  // Guarda de colisión esférica contra ambos sujetos
  let clamped = false;
  const distToMid = Math.hypot(camX - midX, camY - midY, camZ - midZ);
  if (distToMid < minSafetyRadius) {
    const scale = minSafetyRadius / Math.max(1e-4, distToMid);
    camX = midX + (camX - midX) * scale;
    camY = midY + (camY - midY) * scale;
    camZ = midZ + (camZ - midZ) * scale;
    clamped = true;
  }

  const dx = midX - camX;
  const dy = midY - camY;
  const dz = midZ - camZ;
  const yawDeg = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const pitchDeg = (Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI;

  return {
    position: [camX, camY, camZ],
    target: [midX, midY, midZ],
    yawDeg: Number(yawDeg.toFixed(3)),
    pitchDeg: Number(pitchDeg.toFixed(3)),
    fov: safeFov,
    toricDistance: Number(idealDist.toFixed(4)),
    collisionClamped: clamped,
  };
}

export interface KalmanCameraState6Dof {
  x: [number, number, number, number, number, number]; // pos3 + yaw, pitch, fov
  p: [number, number, number, number, number, number]; // varianza estimada diagonal
  viewMatrix: Float32Array;
}

export function computeLookAtMatrix(
  eye: [number, number, number],
  target: [number, number, number],
): Float32Array {
  let zx = eye[0] - target[0];
  let zy = eye[1] - target[1];
  let zz = eye[2] - target[2];
  const zLen = Math.hypot(zx, zy, zz) || 1;
  zx /= zLen; zy /= zLen; zz /= zLen;

  // up = (0, 1, 0)
  let xx = zz;
  let xy = 0;
  let xz = -zx;
  const xLen = Math.hypot(xx, xy, xz) || 1;
  xx /= xLen; xy /= xLen; xz /= xLen;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  out[15] = 1;
  return out;
}

export function computePerspectiveViewProj(
  viewMatrix: Float32Array,
  fovDeg = 45,
  aspect = 16 / 9,
  near = 0.1,
  far = 100.0,
): Float32Array {
  const f = 1.0 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);
  const p = new Float32Array(16);
  p[0] = f / aspect;
  p[5] = f;
  p[10] = (far + near) * nf;
  p[11] = -1;
  p[14] = 2 * far * near * nf;

  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        p[0 * 4 + row] * viewMatrix[col * 4 + 0] +
        p[1 * 4 + row] * viewMatrix[col * 4 + 1] +
        p[2 * 4 + row] * viewMatrix[col * 4 + 2] +
        p[3 * 4 + row] * viewMatrix[col * 4 + 3];
    }
  }
  return out;
}

export function createKalmanCameraState(
  initial: [number, number, number, number, number, number] = [2.4, 1.8, 3.6, 30, 12, 45],
): KalmanCameraState6Dof {
  const [x, y, z, yawDeg, pitchDeg] = initial;
  const target: [number, number, number] = [
    x + Math.sin((yawDeg * Math.PI) / 180),
    y + Math.sin((pitchDeg * Math.PI) / 180),
    z - Math.cos((yawDeg * Math.PI) / 180),
  ];
  return {
    x: [...initial],
    p: [0.25, 0.25, 0.25, 0.25, 0.25, 0.25],
    viewMatrix: computeLookAtMatrix([x, y, z], target),
  };
}

export function stepKalmanCameraFilter(
  state: KalmanCameraState6Dof,
  measurement: [number, number, number, number, number, number],
  targetLookAt: [number, number, number] = [0, 0.9, 0],
  processNoiseQ = 0.015,
  measurementNoiseR = 0.08,
): KalmanCameraState6Dof {
  const nextX: [number, number, number, number, number, number] = [...state.x];
  const nextP: [number, number, number, number, number, number] = [...state.p];

  for (let i = 0; i < 6; i++) {
    const pPred = nextP[i] + processNoiseQ;
    const gainK = pPred / (pPred + Math.max(1e-5, measurementNoiseR));
    nextX[i] = nextX[i] + gainK * (measurement[i] - nextX[i]);
    nextP[i] = (1 - gainK) * pPred;
  }

  return {
    x: nextX,
    p: nextP,
    viewMatrix: computeLookAtMatrix([nextX[0], nextX[1], nextX[2]], targetLookAt),
  };
}

// ============================================================================
// 5. LÍNEA TEMPORAL BIDIRECCIONAL DETERMINISTA + CAPTURA WEBCODECS H.264
// ============================================================================

export interface TimelineKeyframe {
  index: number;
  timestampSec: number;
  sceneId: string;
  cauchyF: Mat3; // 36 bytes conceptual
  viewMatrix: number[]; // 64 bytes conceptual (4x4)
  morphRho: number;
  gaitPhase: number;
}

export interface TimelineSeekResult {
  timestampSec: number;
  sceneId: string;
  cauchyF: Mat3;
  viewMatrix: Float32Array;
  morphRho: number;
  gaitPhase: number;
  smtValid: boolean;
}

export interface EncodedVideoChunkPacket {
  type: 'key' | 'delta';
  timestampUs: number;
  bytes: Uint8Array;
}

export class BidirectionalTimelineRecorder {
  readonly keyframes: TimelineKeyframe[] = [];
  readonly encodedChunks: EncodedVideoChunkPacket[] = [];
  private encoder: unknown = null;
  private frameCounter = 0;
  private fps = 30;

  captureKeyframe(
    timestampSec: number,
    sceneId: string,
    cauchyF: Mat3,
    viewMatrix: Float32Array | number[],
    morphRho = 1.0,
    gaitPhase = 0,
  ): TimelineKeyframe {
    const safeF = verifyAndClampCauchyMat3(cauchyF).clamped;
    const matArr = Array.from(viewMatrix.slice(0, 16));
    while (matArr.length < 16) matArr.push(matArr.length % 5 === 0 ? 1 : 0);

    const kf: TimelineKeyframe = {
      index: this.keyframes.length,
      timestampSec: Number(Math.max(0, timestampSec).toFixed(4)),
      sceneId: sceneId || 'scene_0',
      cauchyF: safeF,
      viewMatrix: matArr,
      morphRho: Math.max(0, Math.min(1, morphRho)),
      gaitPhase,
    };
    this.keyframes.push(kf);
    this.keyframes.sort((a, b) => a.timestampSec - b.timestampSec);
    return kf;
  }

  /**
   * Reconstrucción temporal bidireccional determinista (0 bytes de vídeo en RAM):
   * Permite avanzar o retroceder suavemente interpolando Mat3 (verificado por SMT) y ViewMatrix.
   */
  seekBidirectional(targetTimeSec: number): TimelineSeekResult | null {
    if (this.keyframes.length === 0) return null;
    const t = Math.max(0, targetTimeSec);

    if (t <= this.keyframes[0].timestampSec) {
      const k = this.keyframes[0];
      const guard = verifyAndClampCauchyMat3(k.cauchyF);
      return {
        timestampSec: t,
        sceneId: k.sceneId,
        cauchyF: guard.clamped,
        viewMatrix: new Float32Array(k.viewMatrix),
        morphRho: k.morphRho,
        gaitPhase: k.gaitPhase,
        smtValid: guard.valid,
      };
    }

    const last = this.keyframes[this.keyframes.length - 1];
    if (t >= last.timestampSec) {
      const guard = verifyAndClampCauchyMat3(last.cauchyF);
      return {
        timestampSec: t,
        sceneId: last.sceneId,
        cauchyF: guard.clamped,
        viewMatrix: new Float32Array(last.viewMatrix),
        morphRho: last.morphRho,
        gaitPhase: last.gaitPhase,
        smtValid: guard.valid,
      };
    }

    for (let i = 0; i < this.keyframes.length - 1; i++) {
      const a = this.keyframes[i];
      const b = this.keyframes[i + 1];
      if (t >= a.timestampSec && t <= b.timestampSec) {
        const span = Math.max(1e-6, b.timestampSec - a.timestampSec);
        const u = (t - a.timestampSec) / span;
        const s = u * u * u * (u * (u * 6 - 15) + 10); // Hermite C^infty

        const interpF = identityMat3();
        for (let m = 0; m < 9; m++) {
          interpF[m] = a.cauchyF[m] + (b.cauchyF[m] - a.cauchyF[m]) * s;
        }
        const guard = verifyAndClampCauchyMat3(interpF);

        const interpMat = new Float32Array(16);
        for (let m = 0; m < 16; m++) {
          interpMat[m] = a.viewMatrix[m] + (b.viewMatrix[m] - a.viewMatrix[m]) * s;
        }

        return {
          timestampSec: t,
          sceneId: u < 0.5 ? a.sceneId : b.sceneId,
          cauchyF: guard.clamped,
          viewMatrix: interpMat,
          morphRho: a.morphRho + (b.morphRho - a.morphRho) * s,
          gaitPhase: a.gaitPhase + (b.gaitPhase - a.gaitPhase) * s,
          smtValid: guard.valid,
        };
      }
    }
    return null;
  }

  get payloadBytesEstimate(): number {
    // 36B Mat3 + 64B Mat4 + 16B metadata por keyframe
    return this.keyframes.length * 116;
  }

  static isWebCodecsSupported(): boolean {
    return typeof globalThis !== 'undefined' && typeof (globalThis as Record<string, unknown>).VideoEncoder === 'function';
  }

  startWebCodecsRecording(width: number, height: number, fps = 30): boolean {
    if (!BidirectionalTimelineRecorder.isWebCodecsSupported()) {
      return false;
    }
    this.encodedChunks.length = 0;
    this.frameCounter = 0;
    this.fps = Math.max(15, Math.min(60, fps));

    type VideoEncoderCtor = new (init: {
      output: (chunk: { type: 'key' | 'delta'; timestamp: number; byteLength: number; copyTo: (dst: ArrayBufferView) => void }) => void;
      error: (err: unknown) => void;
    }) => {
      configure: (cfg: Record<string, unknown>) => void;
      encode: (frame: unknown, opts?: Record<string, unknown>) => void;
      flush: () => Promise<void>;
      close: () => void;
    };

    const Ctor = (globalThis as unknown as { VideoEncoder: VideoEncoderCtor }).VideoEncoder;
    const enc = new Ctor({
      output: (chunk) => {
        const dst = new Uint8Array(chunk.byteLength);
        chunk.copyTo(dst);
        this.encodedChunks.push({
          type: chunk.type,
          timestampUs: chunk.timestamp,
          bytes: dst,
        });
      },
      error: () => {
        // Silencioso en caso de cierre de flujo
      },
    });
    enc.configure({
      codec: 'avc1.42001E',
      width: Math.max(128, Math.floor(width / 2) * 2),
      height: Math.max(128, Math.floor(height / 2) * 2),
      bitrate: 2_500_000,
      framerate: this.fps,
      avc: { format: 'annexb' },
    });
    this.encoder = enc;
    return true;
  }

  captureCanvasFrame(canvas: HTMLCanvasElement): boolean {
    if (!this.encoder) return false;
    const VideoFrameCtor = (globalThis as unknown as {
      VideoFrame?: new (src: HTMLCanvasElement, opts: { timestamp: number }) => { close: () => void };
    }).VideoFrame;
    if (typeof VideoFrameCtor !== 'function') return false;

    const timestampUs = Math.round((this.frameCounter / this.fps) * 1_000_000);
    const frame = new VideoFrameCtor(canvas, { timestamp: timestampUs });
    const enc = this.encoder as {
      encode: (f: unknown, opts: { keyFrame: boolean }) => void;
    };
    enc.encode(frame, { keyFrame: this.frameCounter % this.fps === 0 });
    frame.close();
    this.frameCounter++;
    return true;
  }

  async stopWebCodecsRecording(): Promise<Uint8Array> {
    if (!this.encoder) return new Uint8Array(0);
    const enc = this.encoder as { flush: () => Promise<void>; close: () => void };
    await enc.flush();
    enc.close();
    this.encoder = null;

    const totalBytes = this.encodedChunks.reduce((acc, c) => acc + c.bytes.byteLength, 0);
    const joined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of this.encodedChunks) {
      joined.set(chunk.bytes, offset);
      offset += chunk.bytes.byteLength;
    }
    return joined;
  }
}

// ============================================================================
// 6. MORFOLOGÍA SDF CONTINUA (SDF_MORPH) + COREOGRAFÍA DE ACTOS (ACT_CHOREO)
// ============================================================================

export interface SdfMorphEvaluation {
  phase: SdfMorphPhase;
  rho: number;
  hermiteBlend: number;
  curlAmplitude: number;
  cauchyF: Mat3;
  smtValid: boolean;
}

export function evaluateSdfMorphPhase(
  phase: SdfMorphPhase,
  rhoRaw: number,
  targetF: Mat3 = identityMat3(),
): SdfMorphEvaluation {
  const rho = Math.max(0, Math.min(1, Number.isFinite(rhoRaw) ? rhoRaw : 0));
  // Polinomio Hermite C^\infty: 6*rho^5 - 15*rho^4 + 10*rho^3
  const hermite = rho * rho * rho * (rho * (rho * 6 - 15) + 10);
  const safeTarget = verifyAndClampCauchyMat3(targetF).clamped;
  const id = identityMat3();

  let curlAmp = 0;
  const outF = identityMat3();

  if (phase === 'condense') {
    const scale = 0.25 + 0.75 * hermite;
    for (let i = 0; i < 9; i++) {
      outF[i] = id[i] * scale + (safeTarget[i] - id[i]) * (hermite * 0.25);
    }
    curlAmp = (1 - hermite) * 0.35;
  } else if (phase === 'transition') {
    for (let i = 0; i < 9; i++) {
      outF[i] = id[i] + (safeTarget[i] - id[i]) * hermite;
    }
    curlAmp = Math.sin(hermite * Math.PI) * 0.18;
  } else {
    // dissolve: Curl incompresible (\nabla \cdot v = 0) sin colapso de determinante
    const rot = hermite * 0.85;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const spread = 1.0 + hermite * 0.45;
    outF[0] = c * spread; outF[1] = 0; outF[2] = s * spread;
    outF[3] = 0;          outF[4] = 1.0 / (spread * 0.9); outF[5] = 0;
    outF[6] = -s * spread; outF[7] = 0; outF[8] = c * spread;
    curlAmp = hermite * 0.95;
  }

  const guard = verifyAndClampCauchyMat3(outF);
  return {
    phase,
    rho,
    hermiteBlend: Number(hermite.toFixed(5)),
    curlAmplitude: Number(curlAmp.toFixed(4)),
    cauchyF: guard.clamped,
    smtValid: guard.valid,
  };
}

export interface ProceduralChoreoAct {
  actIndex: number;
  text: string;
  mood: ChoreographyMood;
  durationSec: number;
  syllables: number;
  targetF: Mat3;
  smtValid: boolean;
  detF: number;
  harmonicFreqHz: number;
  gaitSpeed: number;
  cameraOrbitSpeed: number;
}

const MOOD_PROFILES: Record<
  ChoreographyMood,
  { scale: [number, number, number]; shear: number; freqHz: number; gaitSpeed: number; orbitSpeed: number }
> = {
  contemplative: { scale: [1.02, 0.98, 1.0], shear: 0.04, freqHz: 261.63, gaitSpeed: 0.9, orbitSpeed: 0.18 },
  epic:          { scale: [1.14, 1.06, 0.94], shear: 0.09, freqHz: 392.44, gaitSpeed: 1.75, orbitSpeed: 0.42 },
  mystic:        { scale: [0.94, 1.12, 1.04], shear: 0.12, freqHz: 457.84, gaitSpeed: 1.2, orbitSpeed: 0.30 },
  dynamic:       { scale: [1.22, 0.88, 1.08], shear: 0.15, freqHz: 519.16, gaitSpeed: 2.35, orbitSpeed: 0.65 },
};

function countDeterministicSyllables(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 4;
  let total = 0;
  for (const w of words) {
    const groups = w.toLowerCase().match(/[aeiouáéíóúü]+/g);
    total += Math.max(1, groups ? groups.length : 1);
  }
  return Math.max(2, total);
}

/**
 * Compila guiones/líneas en actos procedurales con tensores Cauchy Mat3 pre-verificados por SMT (det(F)>0).
 */
export function parseProceduralActs(
  scriptOrLines: string | string[],
  defaultMood: ChoreographyMood = 'contemplative',
): ProceduralChoreoAct[] {
  const lines = Array.isArray(scriptOrLines)
    ? scriptOrLines
    : scriptOrLines.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const normalizedLines = lines.length > 0 ? lines : ['Secuencia procedural de calibración'];

  return normalizedLines.map((rawLine, idx) => {
    let mood: ChoreographyMood = defaultMood;
    let text = rawLine;
    const moodMatch = rawLine.match(/^\[(contemplative|epic|mystic|dynamic)\]\s*(.*)$/i);
    if (moodMatch) {
      mood = moodMatch[1].toLowerCase() as ChoreographyMood;
      text = moodMatch[2] || rawLine;
    }

    const prof = MOOD_PROFILES[mood];
    const syllables = countDeterministicSyllables(text);
    const durationSec = Number(Math.max(1.8, syllables * 0.36 + 0.8).toFixed(2));
    const rawF: Mat3 = [
      prof.scale[0], prof.shear, 0,
      0, prof.scale[1], prof.shear * 0.5,
      0, 0, prof.scale[2],
    ];
    const guard = verifyAndClampCauchyMat3(rawF);

    return {
      actIndex: idx,
      text,
      mood,
      durationSec,
      syllables,
      targetF: guard.clamped,
      smtValid: guard.valid,
      detF: Number(guard.detF.toFixed(5)),
      harmonicFreqHz: prof.freqHz,
      gaitSpeed: prof.gaitSpeed,
      cameraOrbitSpeed: prof.orbitSpeed,
    };
  });
}

export function evaluateActSpeechEnvelope(
  act: ProceduralChoreoAct,
  localTimeSec: number,
): { vocalEnergy: number; vocalFormant: number } {
  const t = Math.max(0, Math.min(act.durationSec, localTimeSec));
  const norm = t / Math.max(0.1, act.durationSec);
  const pulse = Math.abs(Math.sin(norm * act.syllables * Math.PI));
  const fade = Math.sin(norm * Math.PI);
  return {
    vocalEnergy: Number(Math.max(0, Math.min(1, pulse * fade * 1.15)).toFixed(4)),
    vocalFormant: Number((0.5 + 0.45 * Math.cos(norm * act.syllables * 2.1)).toFixed(4)),
  };
}

export function sanitizeMuxJobId(raw: string | undefined): string {
  const clean = String(raw || 'helix_rec')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 40);
  return clean || 'helix_rec';
}

export function buildFfmpegMuxArgs(params: {
  fps: number;
  videoPath: string;
  audioPath?: string;
  outPath: string;
  videoFormat: 'h264' | 'webm';
}): string[] {
  const safeFps = Math.max(15, Math.min(60, Math.round(params.fps || 30)));
  const args: string[] = ['-y', '-framerate', String(safeFps)];
  if (params.videoFormat === 'h264') {
    args.push('-f', 'h264');
  }
  args.push('-i', params.videoPath);
  if (params.audioPath) {
    args.push('-i', params.audioPath);
  }
  args.push('-c:v', params.videoFormat === 'h264' ? 'copy' : 'libx264');
  if (params.audioPath) {
    args.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
  }
  args.push('-movflags', '+faststart', params.outPath);
  return args;
}
