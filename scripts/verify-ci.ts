import fs from 'node:fs';
import path from 'node:path';
import { INITIAL_COMPOUND_VOCABULARY } from '../src/data/vocabulary';
import { stepDeterministicQ16System } from '../src/utils/helixFixedPoint';
import { buildHelixSiliconGoProject } from '../src/utils/helixGoDistribution';
import {
  runScientificAblationStudy,
  runScientificComparativeBaselines,
} from '../src/utils/helixIndustrialAudit';
import { exportScriptToSmtLib2 } from '../src/utils/helixSmtLib';
import { runHelixTestSuite } from '../src/utils/helixTests';
import { DEFAULT_HELIX_PHYSICS_PROGRAM } from '../src/utils/helixVm';

function parseArg(flag: string): string | null {
  const idx = process.argv.indexOf(flag);
  if (idx >= 0 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return null;
}

function checkJsonNoBom(relPath: string): void {
  const abs = path.resolve(process.cwd(), relPath);
  const raw = fs.readFileSync(abs);
  if (raw.length >= 3 && raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) {
    throw new Error(`UTF-8 BOM detected in ${relPath}`);
  }
  JSON.parse(raw.toString('utf8'));
}

function main(): void {
  console.log('=== HELIX Reproducible CI Verification ===');

  // 1. Validate JSON catalog cleanliness (no UTF-8 BOM)
  checkJsonNoBom('package.json');
  checkJsonNoBom('metadata.json');
  checkJsonNoBom('src/data/helix_dna_catalog.json');
  console.log('[OK] JSON artifacts parsed cleanly without UTF-8 BOM.');

  // 2. Run full verification suite (42 tests)
  const tests = runHelixTestSuite();
  const failed = tests.filter((t) => !t.passed);
  for (const t of tests) {
    if (!t.passed) {
      console.error(`[FAIL] ${t.id}: ${t.name} -> ${t.detail}`);
    }
  }
  console.log(`[TESTS] ${tests.length - failed.length}/${tests.length} passed.`);
  if (failed.length > 0) {
    process.exit(1);
  }

  // 3. Print Q16.16 cross-runtime bit-exact reference vector, comparative baselines & 30-run ablation
  const q16Ref = stepDeterministicQ16System(256);
  console.log('[Q16_PARITY]', JSON.stringify(q16Ref));

  const baselines = runScientificComparativeBaselines(INITIAL_COMPOUND_VOCABULARY);
  console.log('[BASELINES]', JSON.stringify(baselines));

  const ablation = runScientificAblationStudy(30, INITIAL_COMPOUND_VOCABULARY);
  console.log('[ABLATION_30]', JSON.stringify(ablation));

  // 4. Optional Go 1.22+ & SMT-LIBv2 export for native `go test -benchmem` and `z3`
  const exportDir = parseArg('--export-go');
  if (exportDir) {
    const absExport = path.resolve(process.cwd(), exportDir);
    const files = buildHelixSiliconGoProject(DEFAULT_HELIX_PHYSICS_PROGRAM);
    for (const f of files) {
      const target = path.join(absExport, f.path);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, f.content, 'utf8');
    }
    const smt2 = exportScriptToSmtLib2(DEFAULT_HELIX_PHYSICS_PROGRAM, 'CI_FORMAL_CHECK');
    fs.writeFileSync(path.join(absExport, 'formal_check.smt2'), smt2, 'utf8');
    console.log(`[GO + SMT2 EXPORT] Wrote ${files.length} Go files + formal_check.smt2 to ${absExport}`);
  }
}

main();
