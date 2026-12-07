import { exportScriptToSmtLib2 } from './helixSmtLib';

export type SmtSort = 'Int' | 'Real' | 'Bool';

export type SmtExpr =
  | { kind: 'num'; value: number }
  | { kind: 'bool'; value: boolean }
  | { kind: 'sym'; name: string }
  | { kind: 'app'; op: string; args: SmtExpr[] };

export interface SmtModelValue {
  name: string;
  sort: SmtSort;
  value: number | boolean;
}

export interface NativeSmtResult {
  engine: 'HELIX-SMT-DPLL(T)-v1';
  logic: string;
  status: 'SAT' | 'UNSAT' | 'UNKNOWN';
  latencyMs: number;
  assertionsCount: number;
  declarationsCount: number;
  propagations: number;
  dpllBranches: number;
  intervalSplits: number;
  model: SmtModelValue[];
  unsatCore: string[];
  smtLib2Output: string;
}

interface Interval {
  min: number;
  max: number;
  isInt: boolean;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function tokenizeSmt(input: string): string[] {
  const tokens: string[] = [];
  const lines = input.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.split(';')[0];
    let i = 0;
    while (i < line.length) {
      const ch = line[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (ch === '(' || ch === ')') {
        tokens.push(ch);
        i++;
        continue;
      }
      let j = i;
      while (j < line.length && !/\s/.test(line[j]) && line[j] !== '(' && line[j] !== ')') {
        j++;
      }
      tokens.push(line.slice(i, j));
      i = j;
    }
  }
  return tokens;
}

type SExp = string | SExp[];

function parseSExps(tokens: string[]): SExp[] {
  const stack: SExp[][] = [[]];
  for (const tok of tokens) {
    if (tok === '(') {
      const child: SExp[] = [];
      stack[stack.length - 1].push(child);
      stack.push(child);
    } else if (tok === ')') {
      if (stack.length > 1) {
        stack.pop();
      }
    } else {
      stack[stack.length - 1].push(tok);
    }
  }
  return stack[0];
}

function compileSExp(node: SExp): SmtExpr {
  if (typeof node === 'string') {
    if (node === 'true') return { kind: 'bool', value: true };
    if (node === 'false') return { kind: 'bool', value: false };
    const n = Number(node);
    if (node !== '' && Number.isFinite(n)) return { kind: 'num', value: n };
    return { kind: 'sym', name: node };
  }
  if (node.length === 0) return { kind: 'bool', value: true };
  const head = typeof node[0] === 'string' ? node[0] : 'nop';
  const args = node.slice(1).map(compileSExp);
  if (head === '-' && args.length === 1 && args[0].kind === 'num') {
    return { kind: 'num', value: -args[0].value };
  }
  return { kind: 'app', op: head, args };
}

function formatExpr(expr: SmtExpr): string {
  if (expr.kind === 'num') return String(expr.value);
  if (expr.kind === 'bool') return String(expr.value);
  if (expr.kind === 'sym') return expr.name;
  return `(${expr.op} ${expr.args.map(formatExpr).join(' ')})`;
}

function splitTopConjuncts(expr: SmtExpr): SmtExpr[] {
  if (expr.kind === 'app' && expr.op === 'and') {
    return expr.args.flatMap(splitTopConjuncts);
  }
  return [expr];
}

function cloneEnv(env: Map<string, Interval>): Map<string, Interval> {
  const out = new Map<string, Interval>();
  for (const [k, v] of env.entries()) {
    out.set(k, { min: v.min, max: v.max, isInt: v.isInt });
  }
  return out;
}

function evalInterval(expr: SmtExpr, env: Map<string, Interval>): Interval {
  if (expr.kind === 'num') return { min: expr.value, max: expr.value, isInt: Number.isInteger(expr.value) };
  if (expr.kind === 'bool') {
    const v = expr.value ? 1 : 0;
    return { min: v, max: v, isInt: true };
  }
  if (expr.kind === 'sym') {
    return env.get(expr.name) ?? { min: -1e6, max: 1e6, isInt: false };
  }
  const args = expr.args.map((a) => evalInterval(a, env));
  switch (expr.op) {
    case '+': {
      let min = 0;
      let max = 0;
      for (const a of args) {
        min += a.min;
        max += a.max;
      }
      return { min, max, isInt: args.every((a) => a.isInt) };
    }
    case '-': {
      if (args.length === 1) {
        return { min: -args[0].max, max: -args[0].min, isInt: args[0].isInt };
      }
      const [a, b] = args;
      return { min: a.min - b.max, max: a.max - b.min, isInt: a.isInt && b.isInt };
    }
    case '*': {
      if (args.length < 2) return args[0] ?? { min: 1, max: 1, isInt: true };
      let cur = args[0];
      for (let i = 1; i < args.length; i++) {
        const b = args[i];
        const prods = [cur.min * b.min, cur.min * b.max, cur.max * b.min, cur.max * b.max];
        cur = {
          min: Math.min(...prods),
          max: Math.max(...prods),
          isInt: cur.isInt && b.isInt,
        };
      }
      return cur;
    }
    case '/': {
      const [a, b] = args;
      if (!a || !b) return { min: -1e6, max: 1e6, isInt: false };
      if (b.min <= 0 && b.max >= 0) return { min: -1e6, max: 1e6, isInt: false };
      const quots = [a.min / b.min, a.min / b.max, a.max / b.min, a.max / b.max];
      return { min: Math.min(...quots), max: Math.max(...quots), isInt: false };
    }
    case 'abs': {
      const a = args[0];
      if (!a) return { min: 0, max: 1e6, isInt: false };
      if (a.min >= 0) return a;
      if (a.max <= 0) return { min: -a.max, max: -a.min, isInt: a.isInt };
      return { min: 0, max: Math.max(-a.min, a.max), isInt: a.isInt };
    }
    default:
      return { min: -1e6, max: 1e6, isInt: false };
  }
}

type TruthState = 'TRUE' | 'FALSE' | 'UNKNOWN';

function checkConstraintTruth(expr: SmtExpr, env: Map<string, Interval>): TruthState {
  if (expr.kind === 'bool') return expr.value ? 'TRUE' : 'FALSE';
  if (expr.kind === 'sym') {
    const iv = env.get(expr.name);
    if (!iv) return 'UNKNOWN';
    if (iv.min >= 1) return 'TRUE';
    if (iv.max <= 0) return 'FALSE';
    return 'UNKNOWN';
  }
  if (expr.kind !== 'app') return 'UNKNOWN';

  if (expr.op === 'not' && expr.args[0]) {
    const inner = checkConstraintTruth(expr.args[0], env);
    return inner === 'TRUE' ? 'FALSE' : inner === 'FALSE' ? 'TRUE' : 'UNKNOWN';
  }
  if (expr.op === 'and') {
    let anyUnknown = false;
    for (const a of expr.args) {
      const t = checkConstraintTruth(a, env);
      if (t === 'FALSE') return 'FALSE';
      if (t === 'UNKNOWN') anyUnknown = true;
    }
    return anyUnknown ? 'UNKNOWN' : 'TRUE';
  }
  if (expr.op === 'or') {
    let anyUnknown = false;
    for (const a of expr.args) {
      const t = checkConstraintTruth(a, env);
      if (t === 'TRUE') return 'TRUE';
      if (t === 'UNKNOWN') anyUnknown = true;
    }
    return anyUnknown ? 'UNKNOWN' : 'FALSE';
  }
  if (expr.op === '=>' && expr.args.length === 2) {
    const lhs = checkConstraintTruth(expr.args[0], env);
    const rhs = checkConstraintTruth(expr.args[1], env);
    if (lhs === 'FALSE' || rhs === 'TRUE') return 'TRUE';
    if (lhs === 'TRUE' && rhs === 'FALSE') return 'FALSE';
    return 'UNKNOWN';
  }

  if (expr.args.length === 2) {
    const a = evalInterval(expr.args[0], env);
    const b = evalInterval(expr.args[1], env);
    const eps = 1e-9;
    switch (expr.op) {
      case '<=':
        if (a.max <= b.min + eps) return 'TRUE';
        if (a.min > b.max + eps) return 'FALSE';
        return 'UNKNOWN';
      case '<':
        if (a.max < b.min - eps) return 'TRUE';
        if (a.min >= b.max - eps) return 'FALSE';
        return 'UNKNOWN';
      case '>=':
        if (a.min >= b.max - eps) return 'TRUE';
        if (a.max < b.min - eps) return 'FALSE';
        return 'UNKNOWN';
      case '>':
        if (a.min > b.max + eps) return 'TRUE';
        if (a.max <= b.min + eps) return 'FALSE';
        return 'UNKNOWN';
      case '=':
        if (a.min === a.max && b.min === b.max && Math.abs(a.min - b.min) <= eps) return 'TRUE';
        if (a.max < b.min - eps || b.max < a.min - eps) return 'FALSE';
        return 'UNKNOWN';
    }
  }
  return 'UNKNOWN';
}

function tightenVar(
  env: Map<string, Interval>,
  varName: string,
  newMin: number,
  newMax: number,
): { ok: boolean; changed: boolean } {
  const cur = env.get(varName);
  if (!cur) return { ok: true, changed: false };
  let lo = Math.max(cur.min, newMin);
  let hi = Math.min(cur.max, newMax);
  if (cur.isInt) {
    lo = Math.ceil(lo - 1e-9);
    hi = Math.floor(hi + 1e-9);
  }
  if (lo > hi + 1e-9) return { ok: false, changed: false };
  const changed = lo > cur.min + 1e-12 || hi < cur.max - 1e-12;
  cur.min = lo;
  cur.max = hi;
  return { ok: true, changed };
}

function propagateRelational(
  expr: SmtExpr,
  env: Map<string, Interval>,
): { ok: boolean; changed: boolean } {
  if (expr.kind === 'sym') {
    return tightenVar(env, expr.name, 1, 1);
  }
  if (expr.kind !== 'app') return { ok: true, changed: false };

  if (expr.op === 'not' && expr.args[0]) {
    const inner = expr.args[0];
    if (inner.kind === 'sym') {
      return tightenVar(env, inner.name, 0, 0);
    }
    if (inner.kind === 'app' && inner.args.length === 2) {
      const flip: Record<string, string> = {
        '<=': '>',
        '<': '>=',
        '>=': '<',
        '>': '<=',
      };
      const fop = flip[inner.op];
      if (fop) {
        return propagateRelational({ kind: 'app', op: fop, args: inner.args }, env);
      }
    }
    return { ok: true, changed: false };
  }

  if (expr.args.length !== 2) return { ok: true, changed: false };
  const [lhs, rhs] = expr.args;

  // Direct variable vs expression tightening (and affine x + c vs b)
  const tightenSide = (
    target: SmtExpr,
    other: SmtExpr,
    rel: '<=' | '<' | '>=' | '>' | '=',
  ): { ok: boolean; changed: boolean } => {
    const otherIv = evalInterval(other, env);
    if (target.kind === 'sym') {
      const iv = env.get(target.name);
      const strictStep = iv?.isInt ? 1 : 1e-6;
      if (rel === '=') return tightenVar(env, target.name, otherIv.min, otherIv.max);
      if (rel === '<=') return tightenVar(env, target.name, -Infinity, otherIv.max);
      if (rel === '<') return tightenVar(env, target.name, -Infinity, otherIv.max - strictStep);
      if (rel === '>=') return tightenVar(env, target.name, otherIv.min, Infinity);
      return tightenVar(env, target.name, otherIv.min + strictStep, Infinity);
    }
    // Affine pattern: (+ x c) or (- x c)
    if (target.kind === 'app' && target.args.length === 2 && target.args[0].kind === 'sym') {
      const xSym = target.args[0];
      const cIv = evalInterval(target.args[1], env);
      if (target.op === '+') {
        const shifted: Interval = {
          min: otherIv.min - cIv.max,
          max: otherIv.max - cIv.min,
          isInt: otherIv.isInt && cIv.isInt,
        };
        const iv = env.get(xSym.name);
        const strictStep = iv?.isInt ? 1 : 1e-6;
        if (rel === '=') return tightenVar(env, xSym.name, shifted.min, shifted.max);
        if (rel === '<=') return tightenVar(env, xSym.name, -Infinity, shifted.max);
        if (rel === '<') return tightenVar(env, xSym.name, -Infinity, shifted.max - strictStep);
        if (rel === '>=') return tightenVar(env, xSym.name, shifted.min, Infinity);
        return tightenVar(env, xSym.name, shifted.min + strictStep, Infinity);
      }
      if (target.op === '-') {
        const shifted: Interval = {
          min: otherIv.min + cIv.min,
          max: otherIv.max + cIv.max,
          isInt: otherIv.isInt && cIv.isInt,
        };
        const iv = env.get(xSym.name);
        const strictStep = iv?.isInt ? 1 : 1e-6;
        if (rel === '=') return tightenVar(env, xSym.name, shifted.min, shifted.max);
        if (rel === '<=') return tightenVar(env, xSym.name, -Infinity, shifted.max);
        if (rel === '<') return tightenVar(env, xSym.name, -Infinity, shifted.max - strictStep);
        if (rel === '>=') return tightenVar(env, xSym.name, shifted.min, Infinity);
        return tightenVar(env, xSym.name, shifted.min + strictStep, Infinity);
      }
    }
    return { ok: true, changed: false };
  };

  if (expr.op === '<=' || expr.op === '<' || expr.op === '>=' || expr.op === '>' || expr.op === '=') {
    const r1 = tightenSide(lhs, rhs, expr.op);
    if (!r1.ok) return r1;
    const inv: Record<string, '<=' | '<' | '>=' | '>' | '='> = {
      '<=': '>=',
      '<': '>',
      '>=': '<=',
      '>': '<',
      '=': '=',
    };
    const r2 = tightenSide(rhs, lhs, inv[expr.op]);
    return { ok: r2.ok, changed: r1.changed || r2.changed };
  }
  return { ok: true, changed: false };
}

function pickPointValue(iv: Interval): number {
  if (iv.isInt) {
    const cand = Math.round((iv.min + iv.max) / 2);
    return Math.max(Math.ceil(iv.min), Math.min(Math.floor(iv.max), cand));
  }
  return Number(((iv.min + iv.max) / 2).toFixed(6));
}

/**
 * Motor SMT Nativo de HELIX (DPLL(T) + Propagación Relacional + Branch-and-Bound QF_NRA).
 * Resuelve obligaciones SMT-LIBv2 localmente en TS/Node/Browser sin requerir binario Z3 externo.
 */
export function solveSmtLib2Native(smt2Source: string, maxSplits = 96): NativeSmtResult {
  const t0 = nowMs();
  const sExps = parseSExps(tokenizeSmt(smt2Source));

  let logic = 'QF_NRA';
  const decls = new Map<string, SmtSort>();
  const assertions: SmtExpr[] = [];

  for (const node of sExps) {
    if (!Array.isArray(node) || node.length === 0) continue;
    const cmd = typeof node[0] === 'string' ? node[0] : '';
    if (cmd === 'set-logic' && typeof node[1] === 'string') {
      logic = node[1];
    } else if (cmd === 'declare-const' && typeof node[1] === 'string' && typeof node[2] === 'string') {
      const sort = node[2] === 'Int' || node[2] === 'Real' || node[2] === 'Bool' ? node[2] : 'Real';
      decls.set(node[1], sort);
    } else if (cmd === 'declare-fun' && typeof node[1] === 'string' && typeof node[3] === 'string') {
      const sort = node[3] === 'Int' || node[3] === 'Real' || node[3] === 'Bool' ? node[3] : 'Real';
      decls.set(node[1], sort);
    } else if (cmd === 'assert' && node[1]) {
      assertions.push(...splitTopConjuncts(compileSExp(node[1])));
    }
  }

  const baseEnv = new Map<string, Interval>();
  for (const [name, sort] of decls.entries()) {
    if (sort === 'Bool') {
      baseEnv.set(name, { min: 0, max: 1, isInt: true });
    } else if (sort === 'Int') {
      baseEnv.set(name, { min: -100000, max: 100000, isInt: true });
    } else {
      baseEnv.set(name, { min: -100000, max: 100000, isInt: false });
    }
  }

  let propagations = 0;
  let dpllBranches = 0;
  let intervalSplits = 0;
  const unsatReasons: string[] = [];

  function propagateAll(
    clauses: SmtExpr[],
    env: Map<string, Interval>,
  ): 'OK' | 'CONFLICT' {
    let anyChanged = true;
    let iter = 0;
    while (anyChanged && iter < 24) {
      anyChanged = false;
      iter++;
      for (const c of clauses) {
        const truth = checkConstraintTruth(c, env);
        if (truth === 'FALSE') {
          if (unsatReasons.length < 4) unsatReasons.push(formatExpr(c));
          return 'CONFLICT';
        }
        const pr = propagateRelational(c, env);
        propagations++;
        if (!pr.ok) {
          if (unsatReasons.length < 4) unsatReasons.push(formatExpr(c));
          return 'CONFLICT';
        }
        if (pr.changed) anyChanged = true;
      }
    }
    return 'OK';
  }

  function search(
    clauses: SmtExpr[],
    env: Map<string, Interval>,
    depth: number,
  ): Map<string, Interval> | null {
    if (propagateAll(clauses, env) === 'CONFLICT') {
      return null;
    }

    // Check if all clauses are definitively satisfied
    let firstUnknown: SmtExpr | null = null;
    for (const c of clauses) {
      const t = checkConstraintTruth(c, env);
      if (t === 'FALSE') return null;
      if (t === 'UNKNOWN' && !firstUnknown) firstUnknown = c;
    }

    if (!firstUnknown) {
      return env;
    }

    // DPLL Disjunction Splitting for (or ...) or (=> ...)
    if (firstUnknown.kind === 'app' && firstUnknown.op === 'or') {
      const rest = clauses.filter((c) => c !== firstUnknown);
      for (const branch of firstUnknown.args) {
        dpllBranches++;
        const nextEnv = cloneEnv(env);
        const sol = search([...splitTopConjuncts(branch), ...rest], nextEnv, depth + 1);
        if (sol) return sol;
      }
      return null;
    }

    if (firstUnknown.kind === 'app' && firstUnknown.op === '=>' && firstUnknown.args.length === 2) {
      const rest = clauses.filter((c) => c !== firstUnknown);
      const branches: SmtExpr[] = [
        { kind: 'app', op: 'not', args: [firstUnknown.args[0]] },
        firstUnknown.args[1],
      ];
      for (const branch of branches) {
        dpllBranches++;
        const nextEnv = cloneEnv(env);
        const sol = search([...splitTopConjuncts(branch), ...rest], nextEnv, depth + 1);
        if (sol) return sol;
      }
      return null;
    }

    // Test midpoint witness directly before bisecting
    const pointEnv = new Map<string, Interval>();
    for (const [k, v] of env.entries()) {
      const pt = pickPointValue(v);
      pointEnv.set(k, { min: pt, max: pt, isInt: v.isInt });
    }
    if (clauses.every((c) => checkConstraintTruth(c, pointEnv) === 'TRUE')) {
      return pointEnv;
    }

    // Branch-and-bound domain bisection for QF_LIA / QF_LRA / QF_NRA
    if (intervalSplits >= maxSplits || depth > 28) {
      return null;
    }

    // Choose variable with widest non-singleton interval
    let splitVar: string | null = null;
    let widestSpan = 0;
    for (const [k, iv] of env.entries()) {
      const span = iv.max - iv.min;
      if (span > widestSpan && (iv.isInt ? span >= 1 : span > 1e-4)) {
        widestSpan = span;
        splitVar = k;
      }
    }
    if (!splitVar) return null;

    const iv = env.get(splitVar)!;
    intervalSplits++;

    if (iv.isInt) {
      const mid = Math.floor((iv.min + iv.max) / 2);
      const leftEnv = cloneEnv(env);
      leftEnv.set(splitVar, { min: iv.min, max: mid, isInt: true });
      const leftSol = search(clauses, leftEnv, depth + 1);
      if (leftSol) return leftSol;

      const rightEnv = cloneEnv(env);
      rightEnv.set(splitVar, { min: mid + 1, max: iv.max, isInt: true });
      return search(clauses, rightEnv, depth + 1);
    }

    const mid = (iv.min + iv.max) / 2;
    const leftEnv = cloneEnv(env);
    leftEnv.set(splitVar, { min: iv.min, max: mid, isInt: false });
    const leftSol = search(clauses, leftEnv, depth + 1);
    if (leftSol) return leftSol;

    const rightEnv = cloneEnv(env);
    rightEnv.set(splitVar, { min: mid, max: iv.max, isInt: false });
    return search(clauses, rightEnv, depth + 1);
  }

  const witnessEnv = search(assertions, cloneEnv(baseEnv), 0);
  const latencyMs = Number(Math.max(0.01, nowMs() - t0).toFixed(3));

  if (!witnessEnv) {
    const status: NativeSmtResult['status'] =
      intervalSplits >= maxSplits ? 'UNKNOWN' : 'UNSAT';
    return {
      engine: 'HELIX-SMT-DPLL(T)-v1',
      logic,
      status,
      latencyMs,
      assertionsCount: assertions.length,
      declarationsCount: decls.size,
      propagations,
      dpllBranches,
      intervalSplits,
      model: [],
      unsatCore: unsatReasons,
      smtLib2Output: smt2Source,
    };
  }

  const model: SmtModelValue[] = [];
  for (const [name, sort] of decls.entries()) {
    const iv = witnessEnv.get(name);
    if (!iv) continue;
    const pt = pickPointValue(iv);
    model.push({
      name,
      sort,
      value: sort === 'Bool' ? pt >= 1 : pt,
    });
  }

  return {
    engine: 'HELIX-SMT-DPLL(T)-v1',
    logic,
    status: 'SAT',
    latencyMs,
    assertionsCount: assertions.length,
    declarationsCount: decls.size,
    propagations,
    dpllBranches,
    intervalSplits,
    model,
    unsatCore: [],
    smtLib2Output: smt2Source,
  };
}

export function verifyHelixScriptWithNativeSmt(script: string, label = 'HELIX_SCRIPT'): NativeSmtResult {
  const smt2 = exportScriptToSmtLib2(script, label);
  return solveSmtLib2Native(smt2);
}
