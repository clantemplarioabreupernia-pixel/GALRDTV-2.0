# HELIX — Verifiable Deterministic Procedural Multi-Target Language

[![CI (TypeScript + Go 1.22+ + Z3)](https://github.com/helix-lang/helix/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-blue.svg)](LICENSE)

**HELIX** is a deterministic, statically verifiable procedural programming language that compiles from a compact 33-token intermediate representation (IR) with 6-layer bijective lexical encoding into **Zero-GC Go 1.22+**, **WebGL2 GPU interfaces (zero HTML/CSS)**, **WebAssembly (`.wat`)**, **Rust**, **C99**, **TypeScript**, **Python**, and **`SMT-LIBv2` (`QF_NRA`)** proof obligations—paired with grammar-constrained neural decoding.

> **Formal Specification:** See [docs/FORMAL_SEMANTICS.md](docs/FORMAL_SEMANTICS.md) for the abstract syntax, static interval/typestate typing rules, **Bounded Soundness Theorem**, `Q16.16` cross-runtime fixed-point proof, and `Z3` verification boundary.

---

## 1. Core Thesis & Scientific Scope

HELIX addresses a single language-design question: *Can one compact procedural IR simultaneously enforce pre-execution safety bounds, grammar-constrained neural token masking, cross-runtime bit-exact determinism, and Zero-GC / GPU-native compilation?*

| Subsystem | Formal / Engineering Mechanism | Scope & Explicit Boundary |
| --- | --- | --- |
| **6-Layer Bijective Lexicon** | 33 primitive tokens mapping 1-to-1 across glyph, IPA phoneme, unique Gödel prime ($2 \dots 137$), carrier frequency (Hz), VM opcode, and golden-angle hue $H(p) = (p \cdot 137.507764^\circ) \bmod 360^\circ$. | **Encoding convention**, not a physical law. Yields $O(|P|)$ collision-free lexical membership via prime factorization. |
| **Bounded Abstract Interpreter & PCC** | Static interval/typestate analyzer (`helixSolver.ts`, mirrored in `server.ts` and Go `internal/verifier/smt.go`) + SHA-256 Proof-Carrying Code (`helixPcc.ts`). | Enforces loop bounds (`<=128`), division-by-zero checks, array bounds, `SOA_INIT <= 256` (`28 B/cell`), `[0..33]` voxel face limits, `REQUIRES`/`ENSURES` contracts, and WCAG contrast / viewport containment for UI ASTs. |
| **External `SMT-LIBv2 (QF_NRA)`** | Canonical `.smt2` generator (`helixSmtLib.ts`, `POST /api/export-smt2`) invoked against Z3/CVC5 in CI. | Built-in checker is a fast bounded abstract interpreter; general `QF_NRA` satisfiability delegates to **Z3 / CVC5**. |
| **Bit-Exact `Q16.16` Kernel** | Identical arithmetic right-shift fixed-point integrator (`helixFixedPoint.ts` & Go `internal/silicon/physics.go`). | Verified bit-identical across TS/V8 and Go 1.22+ (`256 steps -> pos=-27864, vel=31816, FNV-1a=0x5af557af`). |
| **Grammar-Constrained Decoding (GCD)** | Incremental CFG/PDA + SMT token mask (`helixGrammarMask.ts`) coupled to a 128D Pre-LN Mini-GPT (`helixNeuralEngine.ts`). | Masks invalid tokens prior to softmax sampling, reaching `100%` statically valid emissions in benchmarked trials. |
| **Zero-GC SoA & WebGL2 Renderer** | Contiguous Pauli-SoA arenas (`28 B/cell`), lossless 6-face bit-packed voxels (`8 B` in `2×uint32`), Weber-Fechner differential frame skip ($\Delta I/I < k$), and single-pass Cauchy dispersion shader ($700.0, 546.1, 435.8\text{ nm}$). | Compiles declarative UI ASTs directly to WebGL2 micro-bundles without hand-written HTML or CSS. |

---

## 2. Empirical Validation: 30-Run Ablation & Benchmarks

Every claim is backed by deterministic tests (`npm test` -> **42/42 tests**) and a reproducible **30-run statistical ablation study** (`runScientificAblationStudy(30)` in `src/utils/helixIndustrialAudit.ts` and Module I UI):

1. **Ablation Arms (`30` independent runs each, reporting Mean ± σ & P95):**
   - **Arm 1 — Baseline:** Dynamic V8 heap objects (`~112 B/cell`), full frame redraw (`40/40`), no static verifier (`0%` fault blocking).
   - **Arm 2 — + Pauli-SoA Zero-GC & 8 B Voxel:** Reduces 64-cell state memory by `4.0×` (`7,168 B -> 1,792 B`) and voxel representation by `8.0×` (`64 B -> 8 B`).
   - **Arm 3 — + Weber-Fechner Differential Cache:** Eliminates `90%` of redundant frame redraws (`4/40` rendered) when luminance change remains below perceptual threshold $k = 0.015$.
   - **Arm 4 — Full HELIX Pipeline (SMT + SoA + Weber + Cauchy):** Combines memory compaction, `90%` frame skip, and `100%` pre-execution fault rejection (`DIV 0`, `SOA_INIT 1024`, out-of-range voxel face `99`, invalid contracts).
2. **Go 1.22+ Zero-Allocation & Parity Benchmarks (CI):**
   - `TestCrossRuntimeQ16Parity`: asserts exact Go parity with TypeScript (`0x5af557af`).
   - `BenchmarkPauliSoAZeroAlloc`: `go test -bench=. -benchmem ./...` measures exact throughput and `0 allocs/op` per physics step in `silicon.SoAArena`.

---

## 3. Reproducible Verification Commands

```bash
# 1. Install dependencies (Node 22+ required for built-in node:sqlite)
npm ci

# 2. TypeScript typecheck
npm run lint

# 3. Run full 42-test verification suite, Q16.16 parity, comparative baselines & 30-run ablation
npm test

# 4. Export native Go 1.22+ runtime + formal .smt2 check, verify with Go & Z3
npx tsx scripts/verify-ci.ts --export-go /tmp/helix-go
z3 /tmp/helix-go/formal_check.smt2
cd /tmp/helix-go && go test -v -race -bench=. -benchmem ./...

# 5. Production bundle
npm run build
```

---

## 4. External Validation Case Studies

To test HELIX under real-world operational constraints, the repository ships two **applied validation case studies** strictly separated from the core language semantics:

1. **Case Study A — Guarded Continuous Stream Transitions (`GUARD_CUT` + `MERKLE_SEAL`):**
   Validates pre-cut signal readiness (`videoReadyState >= 2 || hasFallback`), case-insensitive audio bus mutex exclusion, isolated `PGM`/`PVW` Weber-Fechner caches, and tamper-evident Merkle SHA-256 + ECDSA P-256 logs persisted in SQLite WAL (`server/helixIndustrialStore.ts`).
2. **Case Study B — Industrial Protocol Loopback (`Modbus TCP FC 0x10` & `OSC 1.0 UDP`):**
   Dispatches verified VM state registers over live Node TCP/UDP loopback sockets (`server/helixIndustrialIo.ts`) gated by `crypto.scrypt` + HMAC-SHA256 RBAC (`admin`, `operator`, `auditor`). Physical plant PLCs or SDI capture cards require host drivers outside this repository.

---

## 5. Architecture Map

- `docs/FORMAL_SEMANTICS.md` — Operational semantics, typing rules, Bounded Soundness proof, Q16.16 specification.
- `src/data/runes.ts`, `src/utils/godel.ts` — 33 primitive tokens & prime factorization check.
- `src/utils/helixVm.ts`, `src/utils/helixSolver.ts`, `src/utils/helixSmtLib.ts`, `src/utils/helixPcc.ts` — Deterministic VM, static verifier, `.smt2` emitter, PCC digests.
- `src/utils/helixFixedPoint.ts` — Bit-exact `Q16.16` fixed-point kernel (`TS === Go`).
- `src/utils/helixGrammarMask.ts`, `src/utils/helixNeuralEngine.ts` — CFG/SMT logit mask & 128D Mini-GPT.
- `src/utils/helixUiCompiler.ts`, `src/utils/helixUniversalCompiler.ts` — Zero-HTML/CSS WebGL2 declarative UI compiler & 8-target Universal Compiler.
- `src/utils/helixGoDistribution.ts` — 12-file Go 1.22+ runtime exporter (`helixd`) with `go test -benchmem` & `TestCrossRuntimeQ16Parity`.
- `server.ts`, `server/helixIndustrialStore.ts`, `server/helixIndustrialIo.ts` — SQLite WAL persistence, RBAC, and real TCP/UDP protocol bridges.

---

## 6. License & Citation

Released under the [Apache License 2.0](LICENSE). Academic citation metadata is provided in [CITATION.cff](CITATION.cff).
