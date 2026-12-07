/**
 * HELIX Bit-Exact Deterministic Fixed-Point Arithmetic (Q16.16)
 *
 * Uses strict 32-bit / 64-bit integer operations (`BigInt` in JS/TS matching `int64` in Go/C99/Rust/WASM)
 * so iterative numerical dynamics yield identical bit-level state hashes across V8, x86_64, ARM64, and WASM.
 */

export const Q16_ONE = 65536; // 2^16

export interface Q16ParityResult {
  steps: number;
  finalPosQ16: number;
  finalVelQ16: number;
  fnv1aDigestHex: string;
}

export function floatToQ16(x: number): number {
  return Math.round(x * Q16_ONE) | 0;
}

export function q16ToFloat(q: number): number {
  return q / Q16_ONE;
}

export function q16Mul(a: number, b: number): number {
  const prod = (BigInt(a | 0) * BigInt(b | 0)) >> 16n;
  return Number(BigInt.asIntN(32, prod));
}

export function q16Div(a: number, b: number): number {
  const denom = b | 0;
  if (denom === 0) return 0;
  const quot = (BigInt(a | 0) << 16n) / BigInt(denom);
  return Number(BigInt.asIntN(32, quot));
}

function fnv1aUpdateInt32(hash: number, val: number): number {
  let h = hash >>> 0;
  const v = val | 0;
  for (let byteIdx = 0; byteIdx < 4; byteIdx++) {
    const oct = (v >>> (byteIdx * 8)) & 0xff;
    h ^= oct;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Integrador simpléctico determinista Q16.16 (oscilador armónico amortiguado):
 * Idéntico bit-a-bit entre TypeScript, WebAssembly (.wat), Go (int64), C99 y Rust.
 */
export function stepDeterministicQ16System(
  steps = 256,
  dtQ16 = 1048, // ~0.016
  dampingQ16 = 65280, // ~0.996
): Q16ParityResult {
  let pos = Q16_ONE; // 1.0
  let vel = 0;
  const k = Q16_ONE; // 1.0
  let digest = 0x811c9dc5;

  const safeSteps = Math.max(1, Math.min(4096, Math.trunc(steps)));
  for (let i = 0; i < safeSteps; i++) {
    const force = -q16Mul(k, pos) | 0;
    const nextVelRaw = (vel + q16Mul(force, dtQ16)) | 0;
    vel = q16Mul(nextVelRaw, dampingQ16);
    pos = (pos + q16Mul(vel, dtQ16)) | 0;

    digest = fnv1aUpdateInt32(digest, pos);
    digest = fnv1aUpdateInt32(digest, vel);
  }

  return {
    steps: safeSteps,
    finalPosQ16: pos | 0,
    finalVelQ16: vel | 0,
    fnv1aDigestHex: `0x${(digest >>> 0).toString(16).padStart(8, '0')}`,
  };
}
