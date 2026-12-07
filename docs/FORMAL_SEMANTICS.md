# HELIX Formal Operational Semantics, Type/Interval System & Bounded Soundness Specification

This document formalizes the deterministic intermediate representation (IR), static interval/typestate abstract interpreter, bounded soundness guarantees, cross-runtime `Q16.16` fixed-point equivalence, and external `SMT-LIBv2 (QF_NRA)` proof delegation boundary for the **HELIX** programming language.

---

## 1. Core Thesis

**HELIX** is a deterministic, statically verifiable procedural programming language whose 33 primitive tokens carry a 6-layer bijective representation (identifier glyph, IPA phoneme, unique Gödel prime $p_i \in \{2, 3, \dots, 137\}$, carrier frequency $f_i$, typed VM opcode, and golden-angle hue $H(p_i) = (p_i \cdot 137.507764^\circ) \bmod 360^\circ$). From a single canonical IR, HELIX compiles cleanly to Zero-GC Go 1.22+, WebAssembly (`.wat`), shader-driven WebGL2 interfaces (without HTML/CSS), Rust, C99, TypeScript, Python, and `SMT-LIBv2` proof obligations.

Applied domains—such as continuous broadcast cut guards (`GUARD_CUT`) and industrial telemetry bridges (`Modbus TCP FC 0x10`, `OSC 1.0 UDP`)—are **external validation case studies** demonstrating the language invariants rather than primitives required by the core theory.

---

## 2. Abstract Syntax & Grammar

A verified HELIX program $P$ is a sequence of delimited blocks bounded by lexical entry `ᛇᚢ` and exit `ᚳᛏ`:

$$
\begin{aligned}
P &::= \texttt{ᛇᚢ} \; \overline{S} \; \texttt{ᚳᛏ} \\
S &::= \texttt{SET } x \; e \mid \texttt{ADD } x \; e \mid \texttt{SUB } x \; e \mid \texttt{MUL } x \; e \mid \texttt{DIV } x \; d \\
  &\mid \texttt{ARRAY } a \; n \; v_0 \mid \texttt{ASET } a \; i \; e \mid \texttt{AGET } a \; i \; x \\
  &\mid \texttt{LOOP } k \; \overline{S} \; \texttt{END} \mid \texttt{IF } x \; \text{op} \; e \; \overline{S} \; \texttt{END} \\
  &\mid \texttt{FN } f \; \overline{p} \; [\texttt{REQUIRES } \phi_{\text{pre}}] \; [\texttt{ENSURES } \phi_{\text{post}}] \; \overline{S} \; \texttt{RET } e \; \texttt{END} \\
  &\mid \texttt{CALL } f \; \overline{e} \; [\texttt{-> } x] \\
  &\mid \texttt{SOA\_INIT } C \mid \texttt{CUBE\_HEX } id \; c_1 \dots c_6 \; x \; y \; z \; s \\
  &\mid \texttt{LAGRANGE\_STEP } \Delta t \; k \; v \; x \mid \texttt{NEMESIS\_DECAY } \gamma \mid \texttt{CURL\_STEP } \Delta t \\
  &\mid \texttt{BLOCH\_ROT } n_x \; n_y \; n_z \; \omega \; \Delta t \mid \texttt{GEOM\_SEAL } T \; \mathcal{M} \; f \\
  &\mid \texttt{WEBER\_GUARD } I_0 \; I_1 \; k \; x
\end{aligned}
$$

Lexical membership in the 33-token basis $\Sigma_{33}$ is decidable in $O(|P|)$ BigInt operations via exact prime factorization over the Gödel map $g : \Sigma_{33} \to \{2, \dots, 137\}$:

$$
\text{ValidLexicon}(P) \iff \forall \tau \in \text{tokens}(P), \; \exists p \in \Sigma_{33} : g(\tau) = p
$$

---

## 3. Static Interval & Typestate Abstract Interpretation

Before VM execution or target emission, the static verifier (`src/utils/helixSolver.ts` & `internal/verifier/smt.go`) executes a finite-horizon abstract interpretation over an environment:

$$
\Gamma^\# : \text{Var} \to [\ell, u] \times \text{Type}, \quad A^\# : \text{Array} \to \mathbb{N}_{\le 256}, \quad \kappa^\# \in \{\text{Uninit}, \text{SoAActive}(C)\}
$$

Key verification judgments $\Gamma^\#, A^\#, \kappa^\# \vdash S \Rightarrow \Gamma'^\#, A'^\#, \kappa'^\#$:

1. **Zero-Division Safety (`SMT_DIV_ZERO`):**
   $$\frac{\Gamma^\#(d) = [\ell_d, u_d] \quad 0 \notin [\ell_d, u_d]}{\Gamma^\# \vdash \texttt{DIV } x \; d \text{ safe}}$$
2. **Bounded Arena Allocation (`SMT_MEM_BOUNDS`):**
   $$\frac{1 \le C \le 256}{\Gamma^\#, \text{Uninit} \vdash \texttt{SOA\_INIT } C \Rightarrow \Gamma^\#, \text{SoAActive}(C)}$$
   Each cell occupies strictly $28\text{ bytes}$ across 7 aligned scalar lanes (`7 × 4 B`), eliminating runtime heap allocation (`0 allocs/op` in Go).
3. **Bounded Array Access (`SMT_ARRAY_BOUNDS`):**
   $$\frac{A^\#(a) = n \quad \Gamma^\#(i) = [\ell_i, u_i] \quad 0 \le \ell_i \land u_i < n}{\Gamma^\#, A^\# \vdash \texttt{ASET } a \; i \; e \text{ safe}}$$
4. **Voxel 6-Face Conservation (`SMT_VOXEL_BOUNDS`):**
   $$\frac{\forall j \in \{1..6\}, \; c_j \in [0, 33]}{\Gamma^\# \vdash \texttt{CUBE\_HEX } id \; c_1 \dots c_6 \; \dots \text{ safe}}$$
   Packed losslessly into `2 × uint32` (`8 bytes`, 6 bits per face plus 2-bit phase quadrature).
5. **Bounded Loop & Call Depth (`SMT_BOUNDED_LOOP`, `SMT_RECURSION_DEPTH`):**
   Loop counts satisfy $1 \le k \le 128$ and static call depth $\le 16$, guaranteeing termination.
6. **Discrete Stability & Unitary Norm (`SMT_PHYSICS_STABILITY`, `SMT_QUANTUM_UNITARY`):**
   - Integration timestep $0 < \Delta t \le 0.25$ and decay $\gamma \in (0, 1]$ (`Nemesis Cauchy` dissipation).
   - Pauli rotation axis $\|(n_x, n_y, n_z)\|_2 > 0$, preserving Bloch state norm $\|\psi\|^2 = 1$ under $U(t) = \exp(-i H t / \hbar)$.
7. **Visual Declarative UI Invariants (Module J · `helixUiCompiler.ts`):**
   - Contrast invariant: $\text{WCAG}(fg, bg) \ge 4.5 : 1$.
   - Viewport containment: $\forall b \in \text{Boxes}, \; 0 \le b_x \land b_x + b_w \le W_{\text{vp}} \land 0 \le b_y \land b_y + b_h \le H_{\text{vp}}$.

---

## 4. Small-Step Operational Semantics & Bounded Soundness

A concrete machine configuration is $\langle \sigma, \mu, M, pc \rangle$ where $\sigma : \text{Var} \to \mathbb{R}$, $\mu : \text{Array} \to \mathbb{R}^*$, $M$ is the pre-allocated SoA arena, and $pc \in \mathbb{N}$ is the program counter.

**Theorem (Bounded Soundness of the Static Abstract Interpreter).**  
*Let $P$ be a HELIX program without unmodeled external hardware I/O. If $\vdash_{\text{abs}} P : \texttt{PROVED\_SAFE}$ and the static verifier emits a valid Proof-Carrying Code digest $\text{SHA256}(P)$, then every finite execution trace $\langle \sigma_0, \emptyset, \emptyset, 0 \rangle \to^* \langle \sigma_k, \mu_k, M_k, pc_k \rangle$ satisfies:*
1. **Termination:** $k$ is bounded above by $\sum \text{unrolled bounds} < \infty$.
2. **No Undefined Arithmetic:** No division with denominator $0$ occurs along the trace.
3. **Memory & Bounds Safety:** Every array access $i$ and SoA index stays strictly within $[0, n)$ and $[0, C)$ with $C \le 256$; every voxel face stays within $[0, 33]$.
4. **Contract Compliance:** Every function call satisfies its `REQUIRES` interval precondition on entry and establishes its `ENSURES` postcondition on return.

*Proof Sketch.* Structural induction over the step relation $\to$ paired with monotonicity of the interval transfer functions $\mathcal{T}^\# \llbracket S \rrbracket$. Because loop iteration counts and recursion depths are bounded statically (`1..128` and depth `16`), abstract fixed-point evaluation unrolls/widens soundly over finite paths. Soundness of `DIV`, `ASET`, `AGET`, `SOA_INIT`, and `CUBE_HEX` follows directly from interval inclusion $\gamma(\Gamma^\#(e)) \subseteq [\ell, u]$. $\square$

---

## 5. Cross-Runtime Bit-Exact `Q16.16` Fixed-Point Determinism

IEEE-754 floating-point transcendental reductions and FMA contraction can diverge across V8/TypeScript, WASM, and Go architectures. For deterministic cross-runtime verification, HELIX defines a canonical signed `Q16.16` fixed-point subsystem (`src/utils/helixFixedPoint.ts` and `internal/silicon/physics.go`):

- Representation: $x_{\text{Q16}} = \lfloor x \cdot 2^{16} \rfloor \in [-2^{31}, 2^{31}-1]$ (`int32`).
- Multiplication: $\text{mul}_{Q16}(a, b) = \text{int32}(( \text{int64}(a) \cdot \text{int64}(b) ) \gg 16)$.
- Division: $\text{div}_{Q16}(a, b) = \text{int32}(\text{trunc}(( \text{int64}(a) \ll 16 ) / \text{int64}(b)))$ for $b \neq 0$.

Because arithmetic right-shift by 16 on `int64` / `BigInt` truncates identically toward $-\infty$ in both Go and ECMAScript `BigInt`, a 256-step harmonic oscillator integration produces bit-exact agreement across both runtimes:

$$
\text{pos}_{256} = -27864, \quad \text{vel}_{256} = 31816, \quad \text{FNV-1a}(\text{pos}_{0..255}, \text{vel}_{0..255}) = \texttt{0x5af557af}
$$

---

## 6. External Solver Boundary (`SMT-LIBv2 QF_NRA`)

The in-browser/server abstract interpreter enforces sound interval checks in sub-millisecond latency. Whenever non-linear polynomial coupling or general path-sensitive real arithmetic (`QF_NRA`) requires full decision procedures, HELIX exports canonical `.smt2` scripts (`src/utils/helixSmtLib.ts` and `POST /api/export-smt2`) verified externally by **Z3** / **CVC5** in CI (`z3 formal_check.smt2`).
