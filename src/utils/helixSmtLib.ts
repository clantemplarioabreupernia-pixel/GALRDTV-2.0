import type { ParsedScriptInstruction } from './helixVm';

export function exportScriptToSmtLib2(script: string, label = 'HELIX_SCRIPT'): string {
  const lines = script.split(/\r?\n/);
  const assertions: string[] = [
    `; HELIX (${label}) — Exportación Formal SMT-LIBv2 (QF_NRA)`,
    '(set-logic QF_NRA)',
    '(declare-const helix_mesh_budget Int)',
    '(assert (<= helix_mesh_budget 10000))',
  ];

  let idx = 0;
  for (const raw of lines) {
    const clean = raw.split('#')[0].trim();
    if (!clean) continue;
    const parts = clean.split(/\s+/);
    const head = parts[0].toUpperCase();
    const args = parts.slice(1);
    idx++;

    if (head === 'CUBE_HEX' || head === 'ᛟᚷ') {
      for (let f = 1; f <= 6; f++) {
        if (args[f] !== undefined && Number.isFinite(Number(args[f]))) {
          const v = Number(args[f]);
          assertions.push(`(declare-const cube_${idx}_f${f} Int)`);
          assertions.push(`(assert (= cube_${idx}_f${f} ${Math.trunc(v)}))`);
          assertions.push(`(assert (and (>= cube_${idx}_f${f} 0) (<= cube_${idx}_f${f} 33)))`);
        }
      }
    } else if (head === 'LAGRANGE_STEP' || head === 'ᛋᛞ') {
      const dt = Number(args[0] ?? '0.016');
      assertions.push(`(declare-const lag_dt_${idx} Real)`);
      assertions.push(`(assert (= lag_dt_${idx} ${Number.isFinite(dt) ? dt : 0.016}))`);
      assertions.push(`(assert (and (> lag_dt_${idx} 0.0) (<= lag_dt_${idx} 0.25)))`);
    } else if (head === 'GUARD_CUT' || head === 'ᚦᚹ') {
      const ready = Number(args[1] ?? '0');
      const fallback = Number(args[2] ?? '0');
      assertions.push(`(declare-const guard_ready_${idx} Int)`);
      assertions.push(`(declare-const guard_fallback_${idx} Int)`);
      assertions.push(`(assert (= guard_ready_${idx} ${Math.trunc(ready)}))`);
      assertions.push(`(assert (= guard_fallback_${idx} ${Math.trunc(fallback)}))`);
      assertions.push(`(assert (or (>= guard_ready_${idx} 2) (>= guard_fallback_${idx} 1)))`);
    } else if (head === 'SOA_INIT' || head === 'ᚠᛗ') {
      const cap = Number(args[0] ?? '16');
      assertions.push(`(declare-const soa_cap_${idx} Int)`);
      assertions.push(`(assert (= soa_cap_${idx} ${Math.trunc(Number.isFinite(cap) ? cap : 16)}))`);
      assertions.push(`(assert (and (>= soa_cap_${idx} 1) (<= soa_cap_${idx} 256)))`);
    } else if (head === 'CAUCHY_MAT' || head === 'ᚳᛗ') {
      const sub = (args[0] ?? '').toUpperCase();
      if (sub !== 'STEP') {
        const nums = args.map((a) => Number(a)).filter((n) => Number.isFinite(n));
        let entries: number[];
        if (nums.length >= 9) {
          entries = nums.slice(0, 9);
        } else {
          const sx = nums[0] ?? 1;
          const sy = nums[1] ?? sx;
          const sz = nums[2] ?? sx;
          entries = [sx, 0, 0, 0, sy, 0, 0, 0, sz];
        }
        for (let k = 0; k < 9; k++) {
          assertions.push(`(declare-const cauchy_${idx}_f${k} Real)`);
          assertions.push(`(assert (= cauchy_${idx}_f${k} ${entries[k]}))`);
        }
        assertions.push(`(declare-const cauchy_${idx}_det Real)`);
        assertions.push(
          `(assert (= cauchy_${idx}_det (- (+ (* cauchy_${idx}_f0 (- (* cauchy_${idx}_f4 cauchy_${idx}_f8) (* cauchy_${idx}_f5 cauchy_${idx}_f7))) (* cauchy_${idx}_f2 (- (* cauchy_${idx}_f3 cauchy_${idx}_f7) (* cauchy_${idx}_f4 cauchy_${idx}_f6)))) (* cauchy_${idx}_f1 (- (* cauchy_${idx}_f3 cauchy_${idx}_f8) (* cauchy_${idx}_f5 cauchy_${idx}_f6))))))`,
        );
        assertions.push(`(assert (> cauchy_${idx}_det 0.05))`);
      }
    } else if (head === 'SPLAT_HYBRID' || head === 'ᛜᛟ') {
      const cells = Number(args[0] ?? '64');
      assertions.push(`(declare-const hybrid_cells_${idx} Int)`);
      assertions.push(`(assert (= hybrid_cells_${idx} ${Math.trunc(Number.isFinite(cells) ? cells : 64)}))`);
      assertions.push(`(assert (and (>= hybrid_cells_${idx} 1) (<= hybrid_cells_${idx} 4096)))`);
    } else if (head === 'SDF_MORPH' || head === 'ᛜᛄ') {
      const rho = Number(args[1] ?? '0.5');
      assertions.push(`(declare-const sdf_rho_${idx} Real)`);
      assertions.push(`(assert (= sdf_rho_${idx} ${Number.isFinite(rho) ? rho : 0.5}))`);
      assertions.push(`(assert (and (>= sdf_rho_${idx} 0.0) (<= sdf_rho_${idx} 1.0)))`);
    }
  }

  assertions.push('(check-sat)');
  assertions.push('(get-model)');
  return assertions.join('\n');
}

export function compileProgramToSmtLib2(
  instructions: ParsedScriptInstruction[],
  label = 'HELIX_UNIVERSAL',
): string {
  const script = instructions.map((i) => i.raw).join('\n');
  return exportScriptToSmtLib2(script, label);
}
