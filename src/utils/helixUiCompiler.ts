import { RUNES } from '../data/runes';
import {
  computeCauchySpectralTriple,
  evaluateWeberFechnerFrame,
} from './helixPhysics';
import { GOLDEN_ANGLE_DEG, GOLDEN_RATIO_PHI } from './helixGeometry';
import { formalLogicGuard } from './helixUnifiedEngine';

export type HelixUiNodeKind =
  | 'PAGE_ROOT'
  | 'UI_HEADER'
  | 'UI_BROADCAST_SCREEN'
  | 'UI_GRID'
  | 'UI_CARD'
  | 'UI_PANEL'
  | 'UI_STAGE'
  | 'UI_TEXT'
  | 'UI_TRIGGER'
  | 'UI_FORM';

export interface HelixUiAction {
  raw: string;
  fn: string;
  arg: string;
  valid: boolean;
}

export interface HelixUiNode {
  id: string;
  lineNumber: number;
  kind: HelixUiNodeKind;
  props: Record<string, string>;
  action: HelixUiAction | null;
  children: HelixUiNode[];
}

export interface HelixUiDocument {
  webTarget: string;
  goldenAngleDeg: number;
  title: string;
  nodes: HelixUiNode[];
  parseErrors: string[];
  sourceBytes: number;
}

export interface HelixUiLayoutBox {
  nodeId: string;
  kind: HelixUiNodeKind;
  label: string;
  subtitle?: string;
  runeGlyph?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  bgHex: string;
  fgHex: string;
  accentHex: string;
  contrastRatio: number;
  action: HelixUiAction | null;
  props: Record<string, string>;
}

export interface HelixUiSmtFinding {
  lineNumber: number;
  nodeId: string;
  severity: 'ERROR' | 'WARN';
  rule:
    | 'SMT_UI_CONTRAST'
    | 'SMT_UI_BOUNDS'
    | 'SMT_UI_ACTION'
    | 'SMT_UI_GRID'
    | 'SMT_UI_BROADCAST';
  detail: string;
}

export interface HelixUiVerificationReport {
  status: 'PROVED_SAFE' | 'VIOLATION_FOUND';
  viewportWidth: number;
  viewportHeight: number;
  minContrastRatio: number;
  allActionsWired: boolean;
  allBoundsInsideViewport: boolean;
  layoutBoxes: HelixUiLayoutBox[];
  findings: HelixUiSmtFinding[];
  smtAssertionsCount: number;
}

export const PROCEDURAL_GPU_WEB_PRESET = `# INTERFAZ PROCEDURAL DETERMINISTA EN HELIX (CERO HTML / CERO CSS)
@WEB_TARGET "helix-gpu-studio"
@THEME_GOLDEN_ANGLE 137.507764

PAGE_ROOT "HELIX · Síntesis Procedural GPU & Verificación Formal" {
  UI_HEADER title="HELIX Procedural Studio" subtitle="Motor Determinista · Óptica Cauchy WebGL2 + Caché Weber-Fechner" rune="ᛟ"

  UI_STAGE title="Campo Lagrangiano y Dispersión Espectral" source="/gpu-stage" resolution="1920x1080" optics="CAUCHY_GPU"

  UI_GRID columns=3 {
    UI_CARD rune="ᚹ" title="Flujo Curl 3D" subtitle="Incompresible ∇·v ≈ 0" action=PLAY_SCENE("curl_vortex")
    UI_CARD rune="ᚱ" title="Síntesis Armónica" subtitle="Portadora 432.0 Hz" action=PLAY_AUDIO("432.0Hz")
    UI_CARD rune="ᛟ" title="Semántica Formal" subtitle="Teorema de Corrección" action=OPEN_CHAPTER(1)
  }

  UI_PANEL title="Control Determinista y Especificación Activa" {
    UI_TEXT body="Renderizado directo en GPU por dispersión de Cauchy (700 / 546.1 / 435.8 nm) y caché diferencial Weber-Fechner."
    UI_TRIGGER label="Ver Sección de Paridad TS/Go" action=OPEN_CHAPTER(2)
    UI_FORM title="Validación de Parámetros Verificados" action=SUBMIT_FORM("helix_param_check")
  }
}`;

export const STREAM_CASE_STUDY_WEB_PRESET = `# CASO DE ESTUDIO DE VALIDACIÓN: FLUJO PROTEGIDO Y TELEMETRÍA (CERO HTML)
@WEB_TARGET "helix-case-study"
@THEME_GOLDEN_ANGLE 137.507764

PAGE_ROOT "Caso de Estudio · Guardas Deterministas y Telemetría" {
  UI_HEADER title="HELIX Case Study" subtitle="Validación externa: Guarda de Flujo + Telemetría Pauli-SoA 28 B" rune="ᛇ"
  UI_BROADCAST_SCREEN source="/stream-guard" resolution="1920x1080" optics="CAUCHY_GPU" guard="CAM_1:READY"
  UI_GRID columns=2 {
    UI_CARD rune="ᛗ" title="Registro Determinista" subtitle="Caso Estudio Modbus FC 0x10" action=MODBUS_SYNC("unit1_reg100")
    UI_CARD rune="ᛋ" title="Señal de Calibración" subtitle="Portadora 457.84 Hz" action=PLAY_AUDIO("457.84Hz")
  }
  UI_PANEL title="Invariantes de Validación" {
    UI_TEXT body="Caso de estudio externo: invariantes visuales, contraste WCAG AA y guarda de señal verificados antes de dibujar."
    UI_TRIGGER label="Verificar Guarda de Flujo" action=GUARD_CUT("CAM_1")
  }
}`;

export const BROKEN_UI_TEST_HELIX_SOURCE = `# PRUEBA NEGATIVA SMT UI (CONTRASTE ROTO Y ACCIÓN NO CONECTADA)
@WEB_TARGET "broken-ui-demo"
@THEME_GOLDEN_ANGLE 137.507764

PAGE_ROOT "Prueba de Rechazo SMT Visual" {
  UI_HEADER title="Cabecera Inválida" subtitle="Contraste insuficiente y acción fantasma" bg="#1e293b" fg="#273449"
  UI_BROADCAST_SCREEN source="/tv" resolution="1920x1080" optics="CAUCHY_GPU" guard="CAM_DEAD:OFF"
  UI_GRID columns=0 {
    UI_CARD rune="ᚠ" title="Botón Roto" action=UNKNOWN_OP("bad")
  }
}`;

const VALID_ACTIONS = new Set([
  'PLAY_SCENE',
  'PLAY_AUDIO',
  'OPEN_CHAPTER',
  'GUARD_CUT',
  'SUBMIT_FORM',
  'MODBUS_SYNC',
  'NAVIGATE',
  'RESET_VIEW',
]);

function parseAttributes(raw: string): Record<string, string> {
  const props: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*("[^"]*"|[A-Z_]+\([^)]*\)|[^\s{}]+)/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(raw)) !== null) {
    const key = match[1];
    let val = match[2];
    if (val.startsWith('"') && val.endsWith('"')) {
      val = val.slice(1, -1);
    }
    props[key] = val;
  }
  return props;
}

function parseAction(rawAction: string | undefined): HelixUiAction | null {
  if (!rawAction) return null;
  const trimmed = rawAction.trim();
  const m = /^([A-Z_][A-Z0-9_]*)\((.*)\)$/.exec(trimmed);
  if (!m) {
    return { raw: trimmed, fn: trimmed, arg: '', valid: false };
  }
  const fn = m[1];
  let arg = m[2].trim();
  if ((arg.startsWith('"') && arg.endsWith('"')) || (arg.startsWith("'") && arg.endsWith("'"))) {
    arg = arg.slice(1, -1);
  }
  return {
    raw: trimmed,
    fn,
    arg,
    valid: VALID_ACTIONS.has(fn),
  };
}

export function parseHelixUiDsl(source: string): HelixUiDocument {
  const lines = source.split(/\r?\n/);
  let webTarget = 'helix-app';
  let goldenAngleDeg = GOLDEN_ANGLE_DEG;
  let pageTitle = 'HELIX Declarative App';
  const rootNodes: HelixUiNode[] = [];
  const stack: { kind: HelixUiNodeKind; children: HelixUiNode[] }[] = [];
  const parseErrors: string[] = [];
  let seq = 0;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNumber = idx + 1;
    const rawLine = lines[idx].trim();
    if (!rawLine || rawLine.startsWith('#') || rawLine.startsWith('//')) continue;

    if (rawLine.startsWith('@WEB_TARGET')) {
      const m = /"([^"]+)"/.exec(rawLine);
      if (m) webTarget = m[1];
      continue;
    }

    if (rawLine.startsWith('@THEME_GOLDEN_ANGLE')) {
      const m = /([0-9]+(?:\.[0-9]+)?)/.exec(rawLine);
      if (m) goldenAngleDeg = Number(m[1]) || GOLDEN_ANGLE_DEG;
      continue;
    }

    if (rawLine === '}') {
      if (stack.length === 0) {
        parseErrors.push(`L${lineNumber}: llave de cierre '}' sin bloque abierto.`);
      } else {
        stack.pop();
      }
      continue;
    }

    const headMatch = /^(PAGE_ROOT|UI_HEADER|UI_BROADCAST_SCREEN|UI_GRID|UI_CARD|UI_PANEL|UI_STAGE|UI_TEXT|UI_TRIGGER|UI_FORM)\b(.*)$/.exec(
      rawLine,
    );
    if (!headMatch) {
      parseErrors.push(`L${lineNumber}: directiva UI desconocida "${rawLine.split(/\s+/)[0]}".`);
      continue;
    }

    const kind = headMatch[1] as HelixUiNodeKind;
    let rest = headMatch[2].trim();
    const opensBlock = rest.endsWith('{');
    if (opensBlock) {
      rest = rest.slice(0, -1).trim();
    }

    const props = parseAttributes(rest);
    if (kind === 'PAGE_ROOT') {
      const titleMatch = /^"([^"]+)"/.exec(rest);
      if (titleMatch) {
        pageTitle = titleMatch[1];
        props.title = titleMatch[1];
      }
    }

    const node: HelixUiNode = {
      id: `ui_${++seq}_${kind.toLowerCase()}`,
      lineNumber,
      kind,
      props,
      action: parseAction(props.action),
      children: [],
    };

    if (kind === 'PAGE_ROOT') {
      rootNodes.push(node);
      if (opensBlock) {
        stack.push({ kind, children: node.children });
      }
    } else {
      const targetList = stack.length > 0 ? stack[stack.length - 1].children : rootNodes;
      targetList.push(node);
      if (opensBlock) {
        stack.push({ kind, children: node.children });
      }
    }
  }

  if (stack.length > 0) {
    parseErrors.push(`Bloque(s) sin cerrar con '}': ${stack.map((s) => s.kind).join(', ')}`);
  }

  return {
    webTarget,
    goldenAngleDeg,
    title: pageTitle,
    nodes: rootNodes,
    parseErrors,
    sourceBytes: new TextEncoder().encode(source).length,
  };
}

function hslToRgb(hDeg: number, sPct: number, lPct: number): [number, number, number] {
  const h = ((hDeg % 360) + 360) % 360;
  const s = sPct / 100;
  const l = lPct / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
      .join('')
  );
}

function parseHexColor(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function computeWcagContrastRatio(bgHex: string, fgHex: string): number {
  const bg = parseHexColor(bgHex) ?? [15, 23, 42];
  const fg = parseHexColor(fgHex) ?? [248, 250, 252];
  const rel = ([r, g, b]: [number, number, number]) => {
    const ch = [r, g, b].map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const l1 = rel(bg);
  const l2 = rel(fg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function goldenColorForRune(runeGlyph: string | undefined, angleDeg: number, index: number): string {
  const rune = runeGlyph ? RUNES.find((r) => r.glyph === runeGlyph) : undefined;
  const prime = rune ? rune.prime : RUNES[index % RUNES.length].prime;
  const hue = (prime * angleDeg) % 360;
  const [r, g, b] = hslToRgb(hue, 78, 56);
  return rgbToHex(r, g, b);
}

/**
 * Verificador SMT estático para UI declarativa:
 *  - Contraste WCAG AA (>= 4.5:1) calculado desde ángulos áureos o colores declarados
 *  - Cotas estrictas dentro de viewport (390px móvil / 1440px desktop / 1920px TV)
 *  - Conexión válida de acciones y columnas de grilla [1..6]
 *  - Guarda FormalLogicGuard en UI_BROADCAST_SCREEN
 */
export function verifyHelixUiAst(
  doc: HelixUiDocument,
  viewportWidth = 1200,
  viewportHeight = 760,
): HelixUiVerificationReport {
  const findings: HelixUiSmtFinding[] = [];
  const layoutBoxes: HelixUiLayoutBox[] = [];
  let smtAssertionsCount = 0;

  for (const err of doc.parseErrors) {
    findings.push({
      lineNumber: 1,
      nodeId: 'parser',
      severity: 'ERROR',
      rule: 'SMT_UI_BOUNDS',
      detail: err,
    });
  }

  const padding = Math.max(16, Math.round(viewportWidth * 0.025));
  const innerW = Math.max(200, viewportWidth - padding * 2);
  let cursorY = padding;
  let itemIdx = 0;

  const flatRoots: HelixUiNode[] = [];
  for (const n of doc.nodes) {
    if (n.kind === 'PAGE_ROOT') {
      flatRoots.push(...n.children);
    } else {
      flatRoots.push(n);
    }
  }

  const resolveColors = (node: HelixUiNode, defaultBg: string, defaultFg: string, idx: number) => {
    const bgHex = node.props.bg || defaultBg;
    const fgHex = node.props.fg || defaultFg;
    const accentHex = goldenColorForRune(node.props.rune, doc.goldenAngleDeg, idx);
    const contrastRatio = computeWcagContrastRatio(bgHex, fgHex);
    smtAssertionsCount++;
    if (contrastRatio < 4.5) {
      findings.push({
        lineNumber: node.lineNumber,
        nodeId: node.id,
        severity: 'ERROR',
        rule: 'SMT_UI_CONTRAST',
        detail: `Contraste ${contrastRatio}:1 (< 4.5:1 WCAG AA) entre fondo ${bgHex} y texto ${fgHex}.`,
      });
    }
    return { bgHex, fgHex, accentHex, contrastRatio };
  };

  const checkAction = (node: HelixUiNode) => {
    if (!node.action) return;
    smtAssertionsCount++;
    if (!node.action.valid) {
      findings.push({
        lineNumber: node.lineNumber,
        nodeId: node.id,
        severity: 'ERROR',
        rule: 'SMT_UI_ACTION',
        detail: `Acción no conectada o no reconocida: ${node.action.raw}`,
      });
    }
  };

  const processNode = (node: HelixUiNode) => {
    itemIdx++;
    if (node.kind === 'UI_HEADER') {
      const h = Math.round(64 + 8 * GOLDEN_RATIO_PHI);
      const cols = resolveColors(node, '#0f172a', '#f8fafc', itemIdx);
      layoutBoxes.push({
        nodeId: node.id,
        kind: node.kind,
        label: node.props.title || doc.title,
        subtitle: node.props.subtitle || doc.webTarget,
        runeGlyph: node.props.rune,
        x: padding,
        y: cursorY,
        w: innerW,
        h,
        ...cols,
        action: node.action,
        props: node.props,
      });
      cursorY += h + 14;
      return;
    }

    if (node.kind === 'UI_BROADCAST_SCREEN' || node.kind === 'UI_STAGE') {
      const aspectH = Math.min(270, Math.max(170, Math.round(innerW / (GOLDEN_RATIO_PHI * 2.1))));
      const cols = resolveColors(node, '#0b1120', '#e2e8f0', itemIdx);
      if (node.kind === 'UI_BROADCAST_SCREEN' && node.props.guard) {
        smtAssertionsCount++;
        const isDead = node.props.guard.includes(':OFF') || node.props.guard.includes('DEAD');
        const guard = formalLogicGuard({
          targetSourceId: node.props.guard.split(':')[0] || 'CAM_1',
          videoReadyState: isDead ? 0 : 4,
          hasFallbackPlate: !isDead,
          activeAudioBuses: ['PGM_MAIN', 'MIC_HOST'],
        });
        if (!guard.valid) {
          findings.push({
            lineNumber: node.lineNumber,
            nodeId: node.id,
            severity: 'ERROR',
            rule: 'SMT_UI_BROADCAST',
            detail: guard.reason || 'Señal de pantalla broadcast sin respaldo.',
          });
        }
      }
      layoutBoxes.push({
        nodeId: node.id,
        kind: node.kind,
        label:
          node.props.title ||
          (node.kind === 'UI_BROADCAST_SCREEN' ? 'Flujo Verificado · Cauchy GPU' : 'Escenario GPU'),
        subtitle: `${node.props.source || '/tv'} · ${node.props.resolution || '1920x1080'} · ${node.props.optics || 'CAUCHY_GPU'}`,
        x: padding,
        y: cursorY,
        w: innerW,
        h: aspectH,
        ...cols,
        action: node.action,
        props: node.props,
      });
      cursorY += aspectH + 14;
      return;
    }

    if (node.kind === 'UI_GRID') {
      const rawCols = Number(node.props.columns ?? 3);
      smtAssertionsCount++;
      if (!Number.isInteger(rawCols) || rawCols < 1 || rawCols > 6) {
        findings.push({
          lineNumber: node.lineNumber,
          nodeId: node.id,
          severity: 'ERROR',
          rule: 'SMT_UI_GRID',
          detail: `Columnas inválidas (${node.props.columns ?? '?'}); se requiere entero en [1..6].`,
        });
      }
      const responsiveCols =
        viewportWidth < 540 ? 1 : Math.max(1, Math.min(6, Number.isInteger(rawCols) ? rawCols : 3));
      const gap = 12;
      const cellW = Math.floor((innerW - gap * (responsiveCols - 1)) / responsiveCols);
      const cellH = 92;

      node.children.forEach((child, cIdx) => {
        itemIdx++;
        const colIdx = cIdx % responsiveCols;
        const rowIdx = Math.floor(cIdx / responsiveCols);
        const cx = padding + colIdx * (cellW + gap);
        const cy = cursorY + rowIdx * (cellH + gap);
        const cols = resolveColors(child, '#111827', '#f8fafc', itemIdx);
        checkAction(child);
        layoutBoxes.push({
          nodeId: child.id,
          kind: child.kind,
          label: child.props.title || child.props.label || 'Elemento',
          subtitle: child.props.subtitle || child.action?.raw,
          runeGlyph: child.props.rune,
          x: cx,
          y: cy,
          w: cellW,
          h: cellH,
          ...cols,
          action: child.action,
          props: child.props,
        });
      });

      const totalRows = Math.max(1, Math.ceil(node.children.length / responsiveCols));
      cursorY += totalRows * cellH + (totalRows - 1) * gap + 14;
      return;
    }

    if (node.kind === 'UI_PANEL') {
      const panelKids = node.children.length > 0 ? node.children : [];
      const padIn = 14;
      const innerPanelW = innerW - padIn * 2;
      let panelY = cursorY + padIn + 24;
      const panelStartY = cursorY;

      const panelCols = resolveColors(node, '#0f172a', '#f1f5f9', itemIdx);
      const childBoxes: HelixUiLayoutBox[] = [];

      for (const kid of panelKids) {
        itemIdx++;
        const cols = resolveColors(kid, '#1e293b', '#f8fafc', itemIdx);
        checkAction(kid);
        const kh = kid.kind === 'UI_TEXT' ? 48 : kid.kind === 'UI_FORM' ? 54 : 44;
        childBoxes.push({
          nodeId: kid.id,
          kind: kid.kind,
          label: kid.props.title || kid.props.label || kid.props.body || kid.kind,
          subtitle: kid.action?.raw,
          runeGlyph: kid.props.rune,
          x: padding + padIn,
          y: panelY,
          w: innerPanelW,
          h: kh,
          ...cols,
          action: kid.action,
          props: kid.props,
        });
        panelY += kh + 10;
      }

      const totalH = Math.max(76, panelY - panelStartY + padIn - 4);
      layoutBoxes.push({
        nodeId: node.id,
        kind: node.kind,
        label: node.props.title || 'Panel',
        x: padding,
        y: panelStartY,
        w: innerW,
        h: totalH,
        ...panelCols,
        action: null,
        props: node.props,
      });
      layoutBoxes.push(...childBoxes);
      cursorY += totalH + 14;
      return;
    }

    // Standalone nodes: UI_CARD, UI_TEXT, UI_TRIGGER, UI_FORM
    const h = node.kind === 'UI_CARD' ? 86 : 48;
    const cols = resolveColors(node, '#111827', '#f8fafc', itemIdx);
    checkAction(node);
    layoutBoxes.push({
      nodeId: node.id,
      kind: node.kind,
      label: node.props.title || node.props.label || node.props.body || node.kind,
      subtitle: node.props.subtitle || node.action?.raw,
      runeGlyph: node.props.rune,
      x: padding,
      y: cursorY,
      w: innerW,
      h,
      ...cols,
      action: node.action,
      props: node.props,
    });
    cursorY += h + 12;
  };

  for (const n of flatRoots) {
    processNode(n);
  }

  let minContrastRatio = 21;
  let allBoundsInsideViewport = true;
  for (const box of layoutBoxes) {
    minContrastRatio = Math.min(minContrastRatio, box.contrastRatio);
    smtAssertionsCount++;
    if (box.w <= 0 || box.h <= 0 || box.x < 0 || box.x + box.w > viewportWidth) {
      allBoundsInsideViewport = false;
      findings.push({
        lineNumber: 1,
        nodeId: box.nodeId,
        severity: 'ERROR',
        rule: 'SMT_UI_BOUNDS',
        detail: `Caja ${box.nodeId} excede el ancho del viewport (${box.x + box.w} > ${viewportWidth}).`,
      });
    }
  }
  if (layoutBoxes.length === 0) minContrastRatio = 0;

  const allActionsWired = !findings.some((f) => f.rule === 'SMT_UI_ACTION');
  const hasErrors = findings.some((f) => f.severity === 'ERROR');

  return {
    status: hasErrors ? 'VIOLATION_FOUND' : 'PROVED_SAFE',
    viewportWidth,
    viewportHeight: Math.max(viewportHeight, cursorY + padding),
    minContrastRatio,
    allActionsWired,
    allBoundsInsideViewport,
    layoutBoxes,
    findings,
    smtAssertionsCount,
  };
}

export interface HelixUiRenderTelemetry {
  cauchyIndexes: { r: number; g: number; b: number };
  weberDecision: 'RENDER_FRAME' | 'SKIP_FRAME';
  webgl2Active: boolean;
  renderedBoxes: number;
}

/**
 * Renderizador matemático directo en GPU/Canvas (cero HTML/CSS generado en el DOM):
 * Aplica espectro de dispersión Cauchy n(λ) y filtrado perceptual Weber-Fechner.
 */
export function renderHelixUiToCanvas(
  sourceCanvas: HTMLCanvasElement,
  report: HelixUiVerificationReport,
  runtimeState: {
    activeScene: string;
    activeChapter: number;
    activeFreqHz: number;
    timeSec: number;
    prevSignatureMetric: number;
    useCauchyGpu: boolean;
  },
  displayWebGlCanvas?: HTMLCanvasElement | null,
): { telemetry: HelixUiRenderTelemetry; nextMetric: number } {
  const w = report.viewportWidth;
  const h = report.viewportHeight;
  if (sourceCanvas.width !== w) sourceCanvas.width = w;
  if (sourceCanvas.height !== h) sourceCanvas.height = h;

  const cauchy = computeCauchySpectralTriple();
  const frameMetric =
    0.5 +
    0.04 * Math.sin(runtimeState.timeSec * 1.8) +
    runtimeState.activeChapter * 0.07 +
    (runtimeState.activeFreqHz % 100) * 0.002;
  const wf = evaluateWeberFechnerFrame(runtimeState.prevSignatureMetric, frameMetric, 0.015);

  const ctx = sourceCanvas.getContext('2d');
  if (ctx && (wf.decision === 'RENDER_FRAME' || runtimeState.timeSec < 0.08)) {
    ctx.fillStyle = '#070b14';
    ctx.fillRect(0, 0, w, h);

    for (const box of report.layoutBoxes) {
      ctx.save();
      // Fondo del bloque
      ctx.fillStyle = box.bgHex;
      ctx.fillRect(box.x, box.y, box.w, box.h);

      // Borde físico con acento áureo
      ctx.strokeStyle = box.kind === 'UI_PANEL' ? '#334155' : box.accentHex;
      ctx.lineWidth = box.kind === 'UI_CARD' || box.kind === 'UI_TRIGGER' ? 1.5 : 1;
      ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);

      if (box.kind === 'UI_HEADER') {
        ctx.fillStyle = box.accentHex;
        ctx.fillRect(box.x, box.y, 4, box.h);
        ctx.fillStyle = box.fgHex;
        ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(
          `${box.runeGlyph ? `${box.runeGlyph}  ` : ''}${box.label}`,
          box.x + 18,
          box.y + 32,
        );
        if (box.subtitle) {
          ctx.fillStyle = '#94a3b8';
          ctx.font = '400 12px "JetBrains Mono", monospace';
          ctx.fillText(box.subtitle, box.x + 18, box.y + 54);
        }
      } else if (box.kind === 'UI_BROADCAST_SCREEN' || box.kind === 'UI_STAGE') {
        // Campo de ondas cimáticas y dispersión espectral en vivo
        const cx = box.x + box.w * 0.5;
        const cy = box.y + box.h * 0.52;
        const freqNorm = Math.max(0.5, runtimeState.activeFreqHz / 220);

        for (let ring = 1; ring <= 4; ring++) {
          const radius = (Math.min(box.w, box.h) * 0.1) * ring + 6 * Math.sin(runtimeState.timeSec * 2.5 + ring);
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(8, radius), 0, Math.PI * 2);
          ctx.strokeStyle = ring % 2 === 0 ? '#38bdf8' : box.accentHex;
          ctx.globalAlpha = 0.45 / (ring * 0.65);
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // Onda armónica proporcional a activeFreqHz
        ctx.beginPath();
        const steps = 64;
        for (let i = 0; i <= steps; i++) {
          const px = box.x + 20 + ((box.w - 40) * i) / steps;
          const phase = (i / steps) * Math.PI * 4 * freqNorm + runtimeState.timeSec * 3.2;
          const py = cy + Math.sin(phase) * (box.h * 0.16) * Math.cos((i / steps - 0.5) * Math.PI);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#f8fafc';
        ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(
          `${box.label} · Escena: ${runtimeState.activeScene} · Cap. ${runtimeState.activeChapter}`,
          box.x + 16,
          box.y + 26,
        );
        ctx.fillStyle = '#94a3b8';
        ctx.font = '400 11px "JetBrains Mono", monospace';
        ctx.fillText(
          `${box.subtitle || ''} · ${runtimeState.activeFreqHz.toFixed(1)} Hz · Cauchy n=(${cauchy.nRed.toFixed(4)}, ${cauchy.nGreen.toFixed(4)}, ${cauchy.nBlue.toFixed(4)})`,
          box.x + 16,
          box.y + box.h - 14,
        );
      } else if (box.kind === 'UI_CARD') {
        ctx.fillStyle = box.accentHex;
        ctx.font = '700 22px system-ui, sans-serif';
        ctx.fillText(box.runeGlyph || '◈', box.x + 14, box.y + 34);
        ctx.fillStyle = box.fgHex;
        ctx.font = '600 14px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(box.label, box.x + 44, box.y + 32);
        if (box.subtitle) {
          ctx.fillStyle = '#94a3b8';
          ctx.font = '400 11px "JetBrains Mono", monospace';
          ctx.fillText(box.subtitle, box.x + 14, box.y + 64, box.w - 28);
        }
      } else if (box.kind === 'UI_PANEL') {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(box.label, box.x + 14, box.y + 22);
      } else if (box.kind === 'UI_TRIGGER' || box.kind === 'UI_FORM') {
        ctx.fillStyle = box.accentHex;
        ctx.fillRect(box.x, box.y, 4, box.h);
        ctx.fillStyle = box.fgHex;
        ctx.font = '600 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(box.label, box.x + 14, box.y + 27);
        if (box.subtitle) {
          ctx.fillStyle = '#94a3b8';
          ctx.font = '400 11px "JetBrains Mono", monospace';
          ctx.fillText(box.subtitle, box.x + box.w - 195, box.y + 27, 180);
        }
      } else {
        ctx.fillStyle = box.fgHex;
        ctx.font = '400 12px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(box.label, box.x + 12, box.y + 28, box.w - 24);
      }
      ctx.restore();
    }
  }

  let webgl2Active = false;
  if (displayWebGlCanvas && runtimeState.useCauchyGpu) {
    webgl2Active = applyCauchyWebGl2PostPass(sourceCanvas, displayWebGlCanvas);
  }

  return {
    telemetry: {
      cauchyIndexes: {
        r: Number(cauchy.nRed.toFixed(6)),
        g: Number(cauchy.nGreen.toFixed(6)),
        b: Number(cauchy.nBlue.toFixed(6)),
      },
      weberDecision: wf.decision,
      webgl2Active,
      renderedBoxes: report.layoutBoxes.length,
    },
    nextMetric: wf.decision === 'RENDER_FRAME' ? frameMetric : runtimeState.prevSignatureMetric,
  };
}

const GL_PASS_STATE = new WeakMap<
  HTMLCanvasElement,
  { gl: WebGLRenderingContext; tex: WebGLTexture }
>();

function applyCauchyWebGl2PostPass(
  src: HTMLCanvasElement,
  dst: HTMLCanvasElement,
): boolean {
  if (dst.width !== src.width) dst.width = src.width;
  if (dst.height !== src.height) dst.height = src.height;

  let cached = GL_PASS_STATE.get(dst);
  if (!cached) {
    const gl =
      (dst.getContext('webgl2') as WebGLRenderingContext | null) ||
      dst.getContext('webgl');
    if (!gl) return false;

    const vsSrc = `attribute vec2 a_pos; varying vec2 v_texCoord; void main() { v_texCoord = vec2((a_pos.x+1.0)*0.5, 1.0-(a_pos.y+1.0)*0.5); gl_Position = vec4(a_pos, 0.0, 1.0); }`;
    const fsSrc = `precision mediump float;
uniform sampler2D u_frame;
uniform vec2 u_resolution;
varying vec2 v_texCoord;
float cauchyIndex(float lambdaNm) {
  float l = lambdaNm * 0.001;
  return 1.4580 + (0.00354 / (l * l)) + (0.00008 / (l * l * l * l));
}
void main() {
  vec2 px = 1.0 / u_resolution;
  float dispR = (cauchyIndex(700.0) - 1.46) * 1.4;
  float dispB = (cauchyIndex(435.8) - 1.46) * 1.4;
  float r = texture2D(u_frame, v_texCoord + vec2(px.x * dispR, 0.0)).r;
  float g = texture2D(u_frame, v_texCoord).g;
  float b = texture2D(u_frame, v_texCoord - vec2(px.x * dispB, 0.0)).b;
  vec3 col = vec3(r, g, b);
  vec3 n = texture2D(u_frame, v_texCoord + vec2(0.0, px.y)).rgb;
  vec3 s = texture2D(u_frame, v_texCoord - vec2(0.0, px.y)).rgb;
  vec3 edge = col * 1.08 - (n + s) * 0.04;
  gl_FragColor = vec4(clamp(edge, 0.0, 1.0), 1.0);
}`;

    const compile = (type: number, code: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, code);
      gl.compileShader(sh);
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    if (!vs || !fs || !prog) return false;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    if (!tex) return false;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const resLoc = gl.getUniformLocation(prog, 'u_resolution');
    gl.uniform2f(resLoc, dst.width, dst.height);
    cached = { gl, tex };
    GL_PASS_STATE.set(dst, cached);
  }

  const { gl, tex } = cached;
  gl.viewport(0, 0, dst.width, dst.height);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  return true;
}

/**
 * Compila la UI declarativa HELIX en un micro-bundle HTML/WebGL2 autónomo ultra-ligero (< 10 KB),
 * sin hojas CSS externas, sin frameworks ni assets pesados.
 */
export function emitCompactWebGl2Bundle(
  doc: HelixUiDocument,
  report: HelixUiVerificationReport,
): { code: string; bytes: number } {
  const safeBoxes = JSON.stringify(
    report.layoutBoxes.map((b) => ({
      id: b.nodeId,
      kind: b.kind,
      label: b.label,
      sub: b.subtitle || '',
      rune: b.runeGlyph || '',
      x: b.x,
      y: b.y,
      w: b.w,
      h: b.h,
      bg: b.bgHex,
      fg: b.fgHex,
      ac: b.accentHex,
      act: b.action ? `${b.action.fn}:${b.action.arg}` : '',
    })),
  ).replace(/</g, '\\u003c');

  const safeTitle = doc.title.replace(/[<>&"]/g, '');
  const code = `<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title></head>
<body style="margin:0;background:#070b14;display:flex;justify-content:center;font-family:system-ui,sans-serif">
<canvas id="c" width="${report.viewportWidth}" height="${report.viewportHeight}" style="max-width:100%;height:auto;cursor:pointer"></canvas>
<script>
const B=${safeBoxes},c=document.getElementById('c'),x=c.getContext('2d');
let s='curl_vortex',f=432,t=0;
function draw(){
  x.fillStyle='#070b14';x.fillRect(0,0,c.width,c.height);
  for(const b of B){
    x.fillStyle=b.bg;x.fillRect(b.x,b.y,b.w,b.h);
    x.strokeStyle=b.ac;x.strokeRect(b.x+.5,b.y+.5,b.w-1,b.h-1);
    x.fillStyle=b.fg;x.font='600 14px system-ui';x.fillText((b.rune?b.rune+' ':'')+b.label,b.x+14,b.y+28);
    if(b.kind==='UI_BROADCAST_SCREEN'||b.kind==='UI_STAGE'){
      x.beginPath();
      for(let i=0;i<=48;i++){const px=b.x+20+(b.w-40)*i/48,py=b.y+b.h*.55+Math.sin(i*.4+t*(f/120))*18;i?x.lineTo(px,py):x.moveTo(px,py);}
      x.strokeStyle='#60a5fa';x.lineWidth=2;x.stroke();
      x.fillStyle='#94a3b8';x.font='11px monospace';x.fillText(s+' · '+f+' Hz',b.x+14,b.y+b.h-14);
    }
  }
  t+=0.03;requestAnimationFrame(draw);
}
c.addEventListener('click',e=>{
  const r=c.getBoundingClientRect(),mx=(e.clientX-r.left)*(c.width/r.width),my=(e.clientY-r.top)*(c.height/r.height);
  for(const b of B){if(b.act&&mx>=b.x&&mx<=b.x+b.w&&my>=b.y&&my<=b.y+b.h){const[fn,arg]=b.act.split(':');if(fn==='PLAY_SCENE')s=arg;if(fn==='PLAY_AUDIO')f=parseFloat(arg)||432;}}
});
draw();
</script>
</body>
</html>`;

  return {
    code,
    bytes: new TextEncoder().encode(code).length,
  };
}
