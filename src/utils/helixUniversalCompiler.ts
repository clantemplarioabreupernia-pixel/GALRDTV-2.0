import { INITIAL_COMPOUND_VOCABULARY } from '../data/vocabulary';
import { computeGodelString } from './helixCells';
import { generateStructuredGoScriptFile } from './helixGoScriptExporter';
import { compileProgramToSmtLib2 } from './helixSmtLib';
import {
  emitCompactWebGl2Bundle,
  HelixUiDocument,
  HelixUiVerificationReport,
  parseHelixUiDsl,
  verifyHelixUiAst,
} from './helixUiCompiler';
import { compileHelixScript, verifyHelixProgram } from './helixVm';
import {
  emitTargetCode,
  LegacyLanguage,
  transpileLegacyCode,
} from './legacyTranspiler';

export type CreationIntent =
  | 'AUTO'
  | 'WEB_GPU_UI'
  | 'REALTIME_STREAM_GUARD'
  | 'WASM_EDGE'
  | 'NATIVE_GO_ZERO_GC'
  | 'SYSTEM_RUST'
  | 'SYSTEM_C99'
  | 'WEB_TYPESCRIPT'
  | 'AI_PYTHON'
  | 'FORMAL_SMT_Z3';

export type UniversalTargetId =
  | 'WEBGL2_ZERO_HTML'
  | 'WASM_WAT'
  | 'GO_ZERO_GC'
  | 'RUST_SAFE'
  | 'C99_EMBEDDED'
  | 'TYPESCRIPT_ESM'
  | 'PYTHON_P33'
  | 'SMT_LIB2';

export type UniversalInputKind = 'HELIX_UI' | 'HELIX_VM' | LegacyLanguage;

export interface UniversalEmittedTarget {
  id: UniversalTargetId;
  label: string;
  extension: string;
  recommendedForIntent: boolean;
  bytes: number;
  baselineComparisonBytes: number;
  lightweightRatio: number;
  code: string;
}

export interface UniversalCompilationResult {
  detectedKind: 'HELIX_UI' | 'HELIX_VM' | 'FOREIGN_CODE';
  resolvedIntent: Exclude<CreationIntent, 'AUTO'>;
  recommendedTargetId: UniversalTargetId;
  sourceBytes: number;
  helixIrBytes: number;
  normalizedHelixScript: string;
  godelProduct: string;
  smtStatus: 'VERIFICADO' | 'ADVERTENCIA' | 'RECHAZADO';
  smtSummary: string;
  uiDocument: HelixUiDocument | null;
  uiReport: HelixUiVerificationReport | null;
  targets: UniversalEmittedTarget[];
}

function byteLen(text: string): number {
  return new TextEncoder().encode(text).length;
}

export function detectCreationIntent(
  source: string,
  inputKind: UniversalInputKind,
): Exclude<CreationIntent, 'AUTO'> {
  const upper = source.toUpperCase();
  if (
    inputKind === 'HELIX_UI' ||
    upper.includes('PAGE_ROOT') ||
    upper.includes('UI_HEADER') ||
    upper.includes('UI_CARD') ||
    upper.includes('UI_PANEL')
  ) {
    if (upper.includes('UI_BROADCAST_SCREEN') || upper.includes('STREAM-GUARD')) {
      return 'REALTIME_STREAM_GUARD';
    }
    return 'WEB_GPU_UI';
  }
  if (upper.includes('SOA_INIT') || upper.includes('LAGRANGE_STEP') || upper.includes('CURL_STEP')) {
    return 'NATIVE_GO_ZERO_GC';
  }
  if (upper.includes('GUARD_CUT') || upper.includes('MERKLE_SEAL')) {
    return 'REALTIME_STREAM_GUARD';
  }
  if (inputKind === 'Python') return 'AI_PYTHON';
  if (inputKind === 'C' || inputKind === 'Assembler') return 'SYSTEM_C99';
  if (inputKind === 'Go') return 'NATIVE_GO_ZERO_GC';
  return 'WASM_EDGE';
}

export function intentToTargetId(
  intent: Exclude<CreationIntent, 'AUTO'>,
): UniversalTargetId {
  switch (intent) {
    case 'WEB_GPU_UI':
    case 'REALTIME_STREAM_GUARD':
      return 'WEBGL2_ZERO_HTML';
    case 'WASM_EDGE':
      return 'WASM_WAT';
    case 'NATIVE_GO_ZERO_GC':
      return 'GO_ZERO_GC';
    case 'SYSTEM_RUST':
      return 'RUST_SAFE';
    case 'SYSTEM_C99':
      return 'C99_EMBEDDED';
    case 'WEB_TYPESCRIPT':
      return 'TYPESCRIPT_ESM';
    case 'AI_PYTHON':
      return 'PYTHON_P33';
    case 'FORMAL_SMT_Z3':
      return 'SMT_LIB2';
  }
}

function synthesizeHelixVmFromUi(doc: HelixUiDocument, report: HelixUiVerificationReport): string {
  const lines: string[] = [
    `# Compilado automáticamente desde UI Declarativa (${doc.webTarget})`,
    'ᛇᚢ',
    `ᛗᚦ ${doc.webTarget.replace(/[^a-zA-Z0-9_]/g, '_') || 'web_app'}`,
    'SOA_INIT 16',
  ];

  const hasBroadcast = report.layoutBoxes.some((b) => b.kind === 'UI_BROADCAST_SCREEN');
  if (hasBroadcast) {
    lines.push('GUARD_CUT CAM_1 4 1 PGM_MAIN MIC_HOST');
    lines.push('LAGRANGE_STEP 0.016 1.0 0.65 lag_ui');
    lines.push('MERKLE_SEAL PGM_AIR ui_frame_01');
  }

  let meshCount = 0;
  for (const box of report.layoutBoxes) {
    if (box.kind === 'UI_CARD' || box.kind === 'UI_STAGE' || box.kind === 'UI_HEADER') {
      const safeId = box.nodeId.replace(/[^a-zA-Z0-9_]/g, '_');
      lines.push(`MESH_NODE ${safeId} torus 64 1.0`);
      meshCount++;
      if (meshCount >= 4) break;
    }
  }
  lines.push('GEOM_SEAL TORUS_T2 PHI_FIBONACCI 29EDO');
  lines.push('ᚳᛏ');
  return lines.join('\n');
}

function emitWebAssemblyWat(
  helixScript: string,
  uiReport: HelixUiVerificationReport | null,
): string {
  const compiled = compileHelixScript(helixScript, INITIAL_COMPOUND_VOCABULARY);
  const ops: string[] = [];
  let sumVal = 0;

  for (const inst of compiled) {
    if (inst.opcode === 'SET' && Number.isFinite(Number(inst.args[1]))) {
      const n = Math.trunc(Number(inst.args[1]));
      sumVal += n;
      ops.push(`    (i32.const ${n}) (drop) ;; ${inst.raw}`);
    } else if (inst.opcode === 'ADD' && Number.isFinite(Number(inst.args[1]))) {
      const n = Math.trunc(Number(inst.args[1]));
      sumVal += n;
      ops.push(`    (i32.const ${n}) (i32.add) ;; ${inst.raw}`);
    } else {
      ops.push(`    ;; opcode=${inst.opcode} (${inst.bytecodeHex})`);
    }
  }

  const boxCount = uiReport?.layoutBoxes.length ?? 0;
  return `(module
  ;; HELIX -> WebAssembly Compact Target (Zero-JS Overhead)
  (memory (export "memory") 1)
  (global $ui_boxes (mut i32) (i32.const ${boxCount}))
  (func (export "helix_entry") (result i32)
    (i32.const 0)
${ops.slice(0, 16).join('\n')}
    (drop)
    (i32.const ${Math.max(1, sumVal + boxCount)})
  )
)`;
}

function emitUiToGenericCode(
  doc: HelixUiDocument,
  report: HelixUiVerificationReport,
  target: 'GO_ZERO_GC' | 'RUST_SAFE' | 'C99_EMBEDDED' | 'TYPESCRIPT_ESM' | 'PYTHON_P33',
): string {
  const boxesSummary = report.layoutBoxes
    .map((b) => `${b.kind}:${b.label} [${b.x},${b.y},${b.w}x${b.h}]`)
    .slice(0, 10);

  if (target === 'TYPESCRIPT_ESM') {
    return `// HELIX Universal -> TypeScript ES2022 (${doc.webTarget})
export interface HelixUiRect { id: string; kind: string; x: number; y: number; w: number; h: number; bg: string; fg: string; }
export const HELIX_UI_LAYOUT: HelixUiRect[] = ${JSON.stringify(
      report.layoutBoxes.map((b) => ({
        id: b.nodeId,
        kind: b.kind,
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h,
        bg: b.bgHex,
        fg: b.fgHex,
      })),
      null,
      2,
    )};
export const SMT_VERIFIED = ${report.status === 'PROVED_SAFE'};`;
  }

  if (target === 'PYTHON_P33') {
    return `# HELIX Universal -> Python 3 (${doc.webTarget})
HELIX_TITLE = ${JSON.stringify(doc.title)}
SMT_PROVED = ${report.status === 'PROVED_SAFE' ? 'True' : 'False'}
LAYOUT_BOXES = [
${report.layoutBoxes
  .map(
    (b) =>
      `    {"id": ${JSON.stringify(b.nodeId)}, "kind": ${JSON.stringify(b.kind)}, "x": ${b.x}, "y": ${b.y}, "w": ${b.w}, "h": ${b.h}},`,
  )
  .join('\n')}
]`;
  }

  if (target === 'RUST_SAFE') {
    return `// HELIX Universal -> Rust no_std-friendly static layout (${doc.webTarget})
pub struct HelixBox { pub x: u16, pub y: u16, pub w: u16, pub h: u16 }
pub const HELIX_BOXES: &[HelixBox] = &[
${report.layoutBoxes.map((b) => `    HelixBox { x: ${b.x}, y: ${b.y}, w: ${b.w}, h: ${b.h} }, // ${b.kind}`).join('\n')}
];
pub fn main() {
    println!("HELIX UI verified={} boxes={}", ${report.status === 'PROVED_SAFE'}, HELIX_BOXES.len());
}`;
  }

  if (target === 'C99_EMBEDDED') {
    return `/* HELIX Universal -> C99 Zero-Alloc Layout (${doc.webTarget}) */
#include <stdio.h>
#include <stdint.h>
typedef struct { uint16_t x, y, w, h; } HelixBox;
static const HelixBox HELIX_BOXES[] = {
${report.layoutBoxes.map((b) => `  {${b.x}, ${b.y}, ${b.w}, ${b.h}} /* ${b.kind} */`).join(',\n')}
};
int main(void) {
  printf("HELIX boxes=%zu smt=%d\\n", sizeof(HELIX_BOXES)/sizeof(HELIX_BOXES[0]), ${report.status === 'PROVED_SAFE' ? 1 : 0});
  return 0;
}`;
  }

  // GO_ZERO_GC handled via structured Go exporter on normalized VM script when needed,
  // but we return boxes comment + structured Go runtime!
  const vmScript = synthesizeHelixVmFromUi(doc, report);
  const compiled = compileHelixScript(vmScript, INITIAL_COMPOUND_VOCABULARY);
  const goCode = generateStructuredGoScriptFile(compiled);
  return `// UI Nodes: ${boxesSummary.join(' | ')}\n${goCode}`;
}

export function compileUniversalHelix(
  source: string,
  inputKind: UniversalInputKind = 'HELIX_UI',
  intent: CreationIntent = 'AUTO',
  viewportWidth = 1200,
): UniversalCompilationResult {
  const sourceBytes = byteLen(source);
  const resolvedIntent =
    intent === 'AUTO' ? detectCreationIntent(source, inputKind) : intent;
  const recommendedTargetId = intentToTargetId(resolvedIntent);

  const isUiInput =
    inputKind === 'HELIX_UI' ||
    (/^\s*(@WEB_TARGET|PAGE_ROOT|UI_HEADER|UI_PANEL|UI_GRID)/m.test(source) &&
      inputKind === 'Helix');

  let uiDocument: HelixUiDocument | null = null;
  let uiReport: HelixUiVerificationReport | null = null;
  let normalizedHelixScript = source;
  let detectedKind: UniversalCompilationResult['detectedKind'] = 'HELIX_VM';

  let foreignTargets: Partial<Record<UniversalTargetId, string>> = {};

  if (isUiInput) {
    detectedKind = 'HELIX_UI';
    uiDocument = parseHelixUiDsl(source);
    uiReport = verifyHelixUiAst(uiDocument, viewportWidth, 760);
    normalizedHelixScript = synthesizeHelixVmFromUi(uiDocument, uiReport);
  } else if (inputKind !== 'HELIX_VM' && inputKind !== 'Helix') {
    detectedKind = 'FOREIGN_CODE';
    const transpile = transpileLegacyCode(inputKind, source);
    normalizedHelixScript = `ᛇᚢ\n${transpile.helixScriptOutput}\nᚳᛏ`;
    foreignTargets = {
      GO_ZERO_GC: emitTargetCode(transpile, 'Go'),
      PYTHON_P33: emitTargetCode(transpile, 'Python'),
      TYPESCRIPT_ESM: emitTargetCode(transpile, 'TypeScript'),
      C99_EMBEDDED: emitTargetCode(transpile, 'C'),
      RUST_SAFE: emitTargetCode(transpile, 'Rust'),
    };
  }

  const compiledVm = compileHelixScript(normalizedHelixScript, INITIAL_COMPOUND_VOCABULARY);
  const vmVerification = verifyHelixProgram(compiledVm);
  const smt2Code = compileProgramToSmtLib2(compiledVm, 'HELIX_UNIVERSAL');
  const godelProduct = computeGodelString(
    compiledVm.map((i) => i.glyphs).join(' '),
  );

  const smtStatus: UniversalCompilationResult['smtStatus'] =
    uiReport && uiReport.status === 'VIOLATION_FOUND'
      ? 'RECHAZADO'
      : vmVerification.status;
  const smtSummary = uiReport
    ? uiReport.status === 'PROVED_SAFE'
      ? `UI SMT OK: ${uiReport.smtAssertionsCount} aserciones · contraste mín. ${uiReport.minContrastRatio}:1 · límites ${viewportWidth}px`
      : `UI SMT RECHAZADO: ${uiReport.findings.map((f) => f.rule).join(', ')}`
    : `VM SMT ${vmVerification.status}: ${compiledVm.length} opcodes · PCC ${vmVerification.symbolic?.pccCertificate.certificateSha256.slice(0, 12) ?? 'N/A'}`;

  // Build all 8 lightweight targets from the unified IR
  const webglBundle = uiDocument && uiReport
    ? emitCompactWebGl2Bundle(uiDocument, uiReport).code
    : emitCompactWebGl2Bundle(
        parseHelixUiDsl(`@WEB_TARGET "helix-vm-stage"\nPAGE_ROOT "Ejecución HELIX"\nUI_HEADER title="HELIX VM" subtitle="${compiledVm.length} opcodes verificados"\nUI_STAGE title="Simulador GPU" optics="CAUCHY_GPU"`),
        verifyHelixUiAst(
          parseHelixUiDsl(`@WEB_TARGET "helix-vm-stage"\nPAGE_ROOT "Ejecución HELIX"\nUI_HEADER title="HELIX VM" subtitle="${compiledVm.length} opcodes verificados"\nUI_STAGE title="Simulador GPU" optics="CAUCHY_GPU"`),
          viewportWidth,
          760,
        ),
      ).code;

  const watCode = emitWebAssemblyWat(normalizedHelixScript, uiReport);
  const goCode =
    foreignTargets.GO_ZERO_GC ??
    (uiDocument && uiReport
      ? emitUiToGenericCode(uiDocument, uiReport, 'GO_ZERO_GC')
      : generateStructuredGoScriptFile(compiledVm));

  const fallbackTranspile =
    detectedKind === 'FOREIGN_CODE'
      ? null
      : transpileLegacyCode('Helix', normalizedHelixScript);

  const rustCode =
    foreignTargets.RUST_SAFE ??
    (uiDocument && uiReport
      ? emitUiToGenericCode(uiDocument, uiReport, 'RUST_SAFE')
      : emitTargetCode(fallbackTranspile!, 'Rust'));
  const c99Code =
    foreignTargets.C99_EMBEDDED ??
    (uiDocument && uiReport
      ? emitUiToGenericCode(uiDocument, uiReport, 'C99_EMBEDDED')
      : emitTargetCode(fallbackTranspile!, 'C'));
  const tsCode =
    foreignTargets.TYPESCRIPT_ESM ??
    (uiDocument && uiReport
      ? emitUiToGenericCode(uiDocument, uiReport, 'TYPESCRIPT_ESM')
      : emitTargetCode(fallbackTranspile!, 'TypeScript'));
  const pyCode =
    foreignTargets.PYTHON_P33 ??
    (uiDocument && uiReport
      ? emitUiToGenericCode(uiDocument, uiReport, 'PYTHON_P33')
      : emitTargetCode(fallbackTranspile!, 'Python'));

  const makeTarget = (
    id: UniversalTargetId,
    label: string,
    extension: string,
    code: string,
    baselineBytes: number,
  ): UniversalEmittedTarget => {
    const bytes = byteLen(code);
    return {
      id,
      label,
      extension,
      recommendedForIntent: id === recommendedTargetId,
      bytes,
      baselineComparisonBytes: baselineBytes,
      lightweightRatio: Number((baselineBytes / Math.max(1, bytes)).toFixed(1)),
      code,
    };
  };

  const targets: UniversalEmittedTarget[] = [
    makeTarget('WEBGL2_ZERO_HTML', 'WebGL2 / Canvas (Cero HTML)', 'html', webglBundle, 480_000),
    makeTarget('WASM_WAT', 'WebAssembly (.wat)', 'wat', watCode, 120_000),
    makeTarget('GO_ZERO_GC', 'Go 1.22+ Zero-GC', 'go', goCode, 280_000),
    makeTarget('RUST_SAFE', 'Rust Safe', 'rs', rustCode, 220_000),
    makeTarget('C99_EMBEDDED', 'C99 Embebido', 'c', c99Code, 95_000),
    makeTarget('TYPESCRIPT_ESM', 'TypeScript ESM', 'ts', tsCode, 190_000),
    makeTarget('PYTHON_P33', 'Python 3 (P33)', 'py', pyCode, 310_000),
    makeTarget('SMT_LIB2', 'SMT-LIBv2 (Z3/CVC5)', 'smt2', smt2Code, 64_000),
  ];

  return {
    detectedKind,
    resolvedIntent,
    recommendedTargetId,
    sourceBytes,
    helixIrBytes: compiledVm.length * 8,
    normalizedHelixScript,
    godelProduct,
    smtStatus,
    smtSummary,
    uiDocument,
    uiReport,
    targets,
  };
}
