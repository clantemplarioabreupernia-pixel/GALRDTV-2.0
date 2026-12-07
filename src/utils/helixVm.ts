import { RUNES } from '../data/runes';
import {
  createCube6F,
  Cube6FState,
  ingestLidarPointsToCube,
  raycastCubeAndTriggerSolidity,
  setCubeFaceBit33,
} from './helixCube6F';
import { INITIAL_COMPOUND_VOCABULARY, CompoundWord } from '../data/vocabulary';
import { parseHelixPhrase } from './helixEngine';
import { solveHelixConstraints, SymbolicReport } from './helixSolver';
import { ProofCarryingCertificate } from './helixPcc';
import { generateStructuredGoScriptFile } from './helixGoScriptExporter';
import {
  checkDenominatorInP33,
  formatRationalP33,
  makeRationalP33,
} from './rationalP33';
import {
  createSoABuffer,
  packToSoABuffer,
  SoAHolographicBuffer,
} from './helixSignal';
import {
  BlochState,
  createBlochState,
  createPauliSoAPhysicsState,
  evaluateWeberFechnerFrame,
  evolveSchrodingerPauli,
  PauliSoAPhysicsState,
  PauliSoAPhysicsStepReport,
  projectorFromBlochAngle,
  stepNemesisCauchy,
  stepPauliSoAPhysics,
  verifyBirkhoffVonNeumannNonDistributivity,
} from './helixPhysics';
import {
  applyGeomSealToSoA,
  evaluateGeomSeal,
  GeomSealReport,
} from './helixGeometry';
import {
  appendMerkleBroadcastEvent,
  createHoloVoxelGrid,
  createLagrangianSystemState,
  createMerkleLedger,
  CubeFaceIndex as HoloCubeFaceIndex,
  formalLogicGuard,
  HoloFaces6,
  HolographicInterferenceReport,
  HoloVoxelGrid,
  LagrangianSystemState,
  LidarScanReport,
  LivingMorphPreset,
  MerkleLedgerState,
  recombineHoloVoxels,
  runHelixLidarScan,
  setHoloVoxelCube,
  stepLagrangianUnified,
} from './helixUnifiedEngine';
import {
  BidirectionalTimelineRecorder,
  ChoreographyMood,
  createHybridCellAtlas,
  createKalmanCameraState,
  createProceduralRig24,
  evaluateActSpeechEnvelope,
  evaluateSdfMorphPhase,
  HybridCellAtlas,
  identityMat3,
  KalmanCameraState6Dof,
  Mat3,
  parseProceduralActs,
  populateHybridCellsFromLidar,
  ProceduralChoreoAct,
  ProceduralRig24,
  projectRig24ToHybridAtlas,
  SdfMorphEvaluation,
  SdfMorphPhase,
  solveToricCameraComposition,
  stepKalmanCameraFilter,
  stepKelvinVoigtMat3,
  stepProceduralRig24,
  verifyAndClampCauchyMat3,
} from './helixCauchyProcedural';

export interface MemoryBlock {
  id: string;
  address: number;
  size: number;
  locked: boolean;
  ownerPid: number;
  status: 'ALLOCATED' | 'FREED';
}

export interface ProcessEntry {
  pid: number;
  parentPid: number;
  name: string;
  priority: number;
  state: 'READY' | 'RUNNING' | 'SANDBOXED' | 'TERMINATED';
  exitCode: number | null;
}

export interface VirtualFileEntry {
  name: string;
  owner: string;
  content: string;
  sizeBytes: number;
  updatedAtTick: number;
}

export interface ExecutionLogEntry {
  step: number;
  line: number;
  raw: string;
  opcode: string;
  glyphs: string;
  bytecodeHex: string;
  status: 'OK' | 'RECHAZADO';
  detail: string;
}

export interface LoopFrame {
  startPc: number;
  remaining: number;
}

export interface CallFrame {
  returnPc: number;
  fnName: string;
  savedVars: Record<string, number | string>;
  destVar?: string;
}

export type HelixMeshShape = 'torus' | 'lathe' | 'extrude' | 'prism';

export interface HelixSceneNode {
  id: string;
  shape: HelixMeshShape;
  triangles: number;
  scale: number;
  ao: number;
  roughness: number;
  metalness: number;
  colorHex: string;
}

export interface HelixCamera6Dof {
  x: number;
  y: number;
  z: number;
  yawDeg: number;
  pitchDeg: number;
  fov: number;
}

export interface HelixWsEvent {
  id: string;
  channel: string;
  payload: string;
  tick: number;
  qpskMaskHex: string;
}

export interface HelixVmState {
  kernelBooted: boolean;
  authenticatedUid: string | null;
  totalMemoryBytes: number;
  usedMemoryBytes: number;
  memoryBlocks: MemoryBlock[];
  processes: ProcessEntry[];
  nextPid: number;
  activePid: number | null;
  variables: Record<string, number | string>;
  arrays: Record<string, (number | string)[]>;
  files: Record<string, VirtualFileEntry>;
  loopStack: LoopFrame[];
  callStack: CallFrame[];
  ioBuffer: string[];
  ioPaused: boolean;
  pipeCursor: number;
  clockTicks: number;
  persistedRegisters: Record<string, string>;
  entropySeed: number;
  sceneNodes: HelixSceneNode[];
  camera6Dof: HelixCamera6Dof;
  wsOutbox: HelixWsEvent[];
  soaBuffer: SoAHolographicBuffer | null;
  soaPhysics: PauliSoAPhysicsState | null;
  soaReport: PauliSoAPhysicsStepReport | null;
  blochState: BlochState;
  bvnLastNonDistributive: boolean | null;
  weberDecision: 'RENDER_FRAME' | 'SKIP_FRAME' | null;
  weberSkippedFrames: number;
  weberRenderedFrames: number;
  nemesisTensionPeak: number;
  geomSeal: GeomSealReport | null;
  voxelGrid: HoloVoxelGrid;
  lastInterference: HolographicInterferenceReport | null;
  lastLidar: LidarScanReport | null;
  lagrangian: LagrangianSystemState;
  livingSequence: LivingMorphPreset;
  merkleLedger: MerkleLedgerState;
  lastGuardValid: boolean | null;
  lastGuardReason: string | null;
  cube6F: Cube6FState | null;
  cauchyF: Mat3;
  cauchyDetF: number;
  hybridAtlas: HybridCellAtlas | null;
  rig24: ProceduralRig24 | null;
  kalmanCam: KalmanCameraState6Dof;
  timeline: BidirectionalTimelineRecorder;
  sdfMorph: SdfMorphEvaluation | null;
  choreoActs: ProceduralChoreoAct[];
  lastRecJobId: string | null;
  stepCount: number;
  halted: boolean;
  logs: ExecutionLogEntry[];
}

export interface ParsedScriptInstruction {
  lineNumber: number;
  raw: string;
  glyphs: string;
  opcode: string;
  args: string[];
  bytecodeHex: string;
  elsePc?: number;
  endPc?: number;
  loopStartPc?: number;
}

export interface VerificationFinding {
  lineNumber: number;
  severity: 'ERROR' | 'WARN';
  rule: string;
  detail: string;
}

export interface ProgramVerificationReport {
  status: 'VERIFICADO' | 'ADVERTENCIA' | 'RECHAZADO';
  errorCount: number;
  warningCount: number;
  findings: VerificationFinding[];
  symbolic?: SymbolicReport;
}

export const MAX_VM_EXECUTION_STEPS = 500;

export const DEFAULT_HELIX_PROGRAM = `# Programa completo HELIX: variables, bucles, condicionales y VFS
ᛇᚢ                  # KERN_BOOT: Inicializar núcleo
ᛗᚦ root             # AUTH_CHECK: Autenticar UID root
SET tam 64          # Declarar variable numérica
LOOP 2              # Asignar 2 bloques crecientes
  ᚠᚷ tam            # MEM_ALLOC usando variable tam
  ADD tam 64        # tam = tam + 64
END
IF tam > 128        # Control de flujo condicional
  ᛒᚢ worker         # PROC_FORK worker
  ᚱᚳ                # PROC_RUN
END
FILE_WRITE init.cfg boot_ok
ᚩᛖ pkt_01           # IO_BUS_TX
ᛣᚪ                  # REG_PERSIST
ᚳᛏ                  # EXIT_OK`;

export const DEFAULT_HELIX_3D_PROGRAM = `# Escena 3D PBR + Telemetría WebSocket construida íntegramente en Helix
ᛇᚢ                          # KERN_BOOT: Inicializar núcleo
ᛗᚦ render_admin             # AUTH_CHECK: Autenticar sesión de escena
SET rotorScale 1.15         # Escala base del rotor
MESH_NODE hub lathe 960 1.0
MAT_ORM hub 0.92 0.28 0.85
MESH_NODE ring torus 1280 rotorScale
MAT_ORM ring 0.88 0.22 0.90
LOOP 3                      # 3 aletas procedurales extruidas
  MESH_NODE fin extrude 360 0.85
END
MAT_ORM fin 0.95 0.36 0.72
MESH_NODE core prism 240 0.75
MAT_ORM core 0.90 0.18 0.94
CAM_6DOF 3.2 2.1 3.8 38 18 45
WS_EMIT telemetry rotor_ready
ᛣᚪ                          # REG_PERSIST
ᚳᛏ                          # EXIT_OK`;

export const DEFAULT_HELIX_CONTRACT_PROGRAM = `# Funciones con Contratos (REQUIRES/ENSURES) + Arreglos Acotados (ARRAY)
ᛇᚢ                          # KERN_BOOT: Inicializar núcleo
ᛗᚦ sys_admin                # AUTH_CHECK: Autenticar sesión
FN asignar_cuota base
  REQUIRES base >= 32
  ENSURES RET_VAL >= 64
  SET total base
  ADD total 32
  ᚠᚷ total
  RET total
END
ARRAY cuotas 4 0
CALL asignar_cuota 64 -> cuota0
ASET cuotas 0 cuota0
ASET cuotas 1 96
AGET cuotas 0 leido0
FILE_WRITE contrato.hlx leido0
ᚳᛏ                          # EXIT_OK`;

export const DEFAULT_HELIX_PHYSICS_PROGRAM = `# Núcleo Físico-Cuántico Implícito HELIX (Pauli-SoA 28B + Curl + Némesis + Bloch + BvN + Weber)
ᛇᚢ                          # KERN_BOOT: Inicializar núcleo físico
ᛗᚦ phys_kernel              # AUTH_CHECK: Sesión determinista
SOA_INIT 16                 # Asignar 16 celdas Pauli-SoA (448 B Zero-GC)
LOOP 3
  CURL_STEP 0.45 0.008      # Navier-Stokes Curl Noise (∇·v ≈ 0) + Kelvin-Voigt
  NEMESIS_DECAY 0.08        # Ley Némesis de Cauchy hacia 0.0f
END
BLOCH_ROT 0 1 0 1.5708 1    # Schrödinger unitario U(t) = exp(-iHt/ħ)
BVN_LATTICE 1.5708 0 3.1416 q_nondist
WEBER_GUARD 0.015 1.0 1.004 wf_render
FILE_WRITE physics.hlx q_nondist
GEOM_SEAL TORUS_T2 PHI_FIBONACCI 29EDO   # Epílogo geométrico universal (χ=0, φ, Helmholtz)
ᚳᛏ                          # EXIT_OK`;

export const DEFAULT_HELIX_PROCEDURAL_CINEMA_PROGRAM = `# Motor Procedural HELIX: Tensor Cauchy + Splat Híbrido 28B + Rig-24 + Cámara Tórica/Kalman + SDF + Timeline
ᛇᚢ                                          # KERN_BOOT: Inicializar núcleo
ᛗᚦ procedural_director                      # AUTH_CHECK: Autenticar sesión
CAUCHY_MAT 1.08 0.04 0 0 0.96 0.02 0 0 1.02 # Tensor F 3x3 (verificado det(F)>0 por SMT)
SPLAT_HYBRID 64                             # Atlas R32UI 28 B/celda (Light Field + Gaussian Splat)
ACT_CHOREO epic Secuencia cinematica procedural determinista
RIG_24 1.45 0.016 0.52                      # Marcha péndulo invertido 24 huesos -> deltas int16
RIG_SPEAK 0.78 0.62 0.016                   # Articulación labial críticamente amortiguada
TORIC_CAM 0.52 42 1.8                       # Composición analítica tórica + filtro Kalman 6-DoF
SDF_MORPH transition 0.75                   # Morfología C^infty con preservación de volumen
TIMELINE_KEY 0.0 act_0                      # Keyframe geométrico inicial (Mat3 + ViewMatrix)
CAUCHY_MAT STEP 45 1.2 0.016                # Integración exponencial Kelvin-Voigt
TIMELINE_KEY 1.5 act_1                      # Keyframe final para scrubbing bidireccional
REC_MP4 helix_seq 30                        # Captura WebCodecs H.264 + bridge FFmpeg MP4
ᚳᛏ                                          # EXIT_OK`;

export function createInitialVmState(
  initialFiles: Record<string, VirtualFileEntry> = {},
): HelixVmState {
  return {
    kernelBooted: false,
    authenticatedUid: null,
    totalMemoryBytes: 1024,
    usedMemoryBytes: 0,
    memoryBlocks: [],
    processes: [
      {
        pid: 1,
        parentPid: 0,
        name: 'init',
        priority: 10,
        state: 'READY',
        exitCode: null,
      },
    ],
    nextPid: 2,
    activePid: 1,
    variables: {},
    arrays: {},
    files: { ...initialFiles },
    loopStack: [],
    callStack: [],
    ioBuffer: [],
    ioPaused: false,
    pipeCursor: 0,
    clockTicks: 0,
    persistedRegisters: {},
    entropySeed: 0x1a2b,
    sceneNodes: [],
    camera6Dof: { x: 3.4, y: 2.2, z: 3.8, yawDeg: 40, pitchDeg: 22, fov: 45 },
    wsOutbox: [],
    soaBuffer: null,
    soaPhysics: null,
    soaReport: null,
    blochState: createBlochState(0, 0),
    bvnLastNonDistributive: null,
    weberDecision: null,
    weberSkippedFrames: 0,
    weberRenderedFrames: 0,
    nemesisTensionPeak: 0,
    geomSeal: null,
    voxelGrid: createHoloVoxelGrid(32),
    lastInterference: null,
    lastLidar: null,
    lagrangian: createLagrangianSystemState(),
    livingSequence: 'toroidal_dome',
    merkleLedger: createMerkleLedger(),
    lastGuardValid: null,
    lastGuardReason: null,
    cube6F: null,
    cauchyF: identityMat3(),
    cauchyDetF: 1.0,
    hybridAtlas: null,
    rig24: null,
    kalmanCam: createKalmanCameraState(),
    timeline: new BidirectionalTimelineRecorder(),
    sdfMorph: null,
    choreoActs: [],
    lastRecJobId: null,
    stepCount: 0,
    halted: false,
    logs: [],
  };
}

export function compileHelixScript(
  source: string,
  vocabulary: CompoundWord[] = INITIAL_COMPOUND_VOCABULARY,
): ParsedScriptInstruction[] {
  const lines = source.split(/\r?\n/);
  const byGlyphs = new Map(vocabulary.map((v) => [v.glyphs, v]));
  const byOpcode = new Map(vocabulary.map((v) => [v.opcode.toUpperCase(), v]));
  const instructions: ParsedScriptInstruction[] = [];

  lines.forEach((rawLine, idx) => {
    const withoutComment = rawLine.split('#')[0].trim();
    if (!withoutComment) return;

    const parts = withoutComment.split(/\s+/);
    const head = parts[0];
    const args = parts.slice(1);

    const BUILTIN_PHYSICS: Record<string, { opcode: string; glyphs: string }> = {
      SOA_INIT: { opcode: 'SOA_INIT', glyphs: 'ᚠᛗ' },
      'ᚠᛗ': { opcode: 'SOA_INIT', glyphs: 'ᚠᛗ' },
      CURL_STEP: { opcode: 'CURL_STEP', glyphs: 'ᛟᚱ' },
      'ᛟᚱ': { opcode: 'CURL_STEP', glyphs: 'ᛟᚱ' },
      NEMESIS_DECAY: { opcode: 'NEMESIS_DECAY', glyphs: 'ᛏᛜ' },
      'ᛏᛜ': { opcode: 'NEMESIS_DECAY', glyphs: 'ᛏᛜ' },
      BLOCH_ROT: { opcode: 'BLOCH_ROT', glyphs: 'ᛒᚣ' },
      'ᛒᚣ': { opcode: 'BLOCH_ROT', glyphs: 'ᛒᚣ' },
      BVN_LATTICE: { opcode: 'BVN_LATTICE', glyphs: 'ᛉᛣ' },
      'ᛉᛣ': { opcode: 'BVN_LATTICE', glyphs: 'ᛉᛣ' },
      WEBER_GUARD: { opcode: 'WEBER_GUARD', glyphs: 'ᚹᛋ' },
      'ᚹᛋ': { opcode: 'WEBER_GUARD', glyphs: 'ᚹᛋ' },
      GEOM_SEAL: { opcode: 'GEOM_SEAL', glyphs: 'ᛟᚹ' },
      'ᛟᚹ': { opcode: 'GEOM_SEAL', glyphs: 'ᛟᚹ' },
      CUBE_HEX: { opcode: 'CUBE_HEX', glyphs: 'ᛟᚷ' },
      'ᛟᚷ': { opcode: 'CUBE_HEX', glyphs: 'ᛟᚷ' },
      HOLO_VEC: { opcode: 'HOLO_VEC', glyphs: 'ᛟᛒ' },
      'ᛟᛒ': { opcode: 'HOLO_VEC', glyphs: 'ᛟᛒ' },
      LIDAR_SCAN: { opcode: 'LIDAR_SCAN', glyphs: 'ᚣᛋ' },
      'ᚣᛋ': { opcode: 'LIDAR_SCAN', glyphs: 'ᚣᛋ' },
      'ᚣᛣ': { opcode: 'LIDAR_SCAN', glyphs: 'ᚣᛣ' },
      LAGRANGE_STEP: { opcode: 'LAGRANGE_STEP', glyphs: 'ᛋᛞ' },
      'ᛋᛞ': { opcode: 'LAGRANGE_STEP', glyphs: 'ᛋᛞ' },
      BIO_NODE: { opcode: 'BIO_NODE', glyphs: 'ᛈᚹ' },
      'ᛈᚹ': { opcode: 'BIO_NODE', glyphs: 'ᛈᚹ' },
      FRAME_SEQ: { opcode: 'FRAME_SEQ', glyphs: 'ᛄᚹ' },
      'ᛄᚹ': { opcode: 'FRAME_SEQ', glyphs: 'ᛄᚹ' },
      GUARD_CUT: { opcode: 'GUARD_CUT', glyphs: 'ᚦᚹ' },
      'ᚦᚹ': { opcode: 'GUARD_CUT', glyphs: 'ᚦᚹ' },
      MERKLE_SEAL: { opcode: 'MERKLE_SEAL', glyphs: 'ᚫᚪ' },
      'ᚫᚪ': { opcode: 'MERKLE_SEAL', glyphs: 'ᚫᚪ' },
      CUBE_6F: { opcode: 'CUBE_6F', glyphs: 'ᛟᚠ' },
      'ᛟᚠ': { opcode: 'CUBE_6F', glyphs: 'ᛟᚠ' },
      RAY_CAST: { opcode: 'RAY_CAST', glyphs: 'ᚣᚦ' },
      'ᚣᚦ': { opcode: 'RAY_CAST', glyphs: 'ᚣᚦ' },
      CHAIN_TX: { opcode: 'CHAIN_TX', glyphs: 'ᛗᚪ' },
      'ᛗᚪ': { opcode: 'CHAIN_TX', glyphs: 'ᛗᚪ' },
      CAUCHY_MAT: { opcode: 'CAUCHY_MAT', glyphs: 'ᚳᛗ' },
      'ᚳᛗ': { opcode: 'CAUCHY_MAT', glyphs: 'ᚳᛗ' },
      SPLAT_HYBRID: { opcode: 'SPLAT_HYBRID', glyphs: 'ᛜᛟ' },
      'ᛜᛟ': { opcode: 'SPLAT_HYBRID', glyphs: 'ᛜᛟ' },
      RIG_24: { opcode: 'RIG_24', glyphs: 'ᛒᛞ' },
      'ᛒᛞ': { opcode: 'RIG_24', glyphs: 'ᛒᛞ' },
      RIG_SPEAK: { opcode: 'RIG_SPEAK', glyphs: 'ᛒᚩ' },
      'ᛒᚩ': { opcode: 'RIG_SPEAK', glyphs: 'ᛒᚩ' },
      TORIC_CAM: { opcode: 'TORIC_CAM', glyphs: 'ᚱᛉ' },
      'ᚱᛉ': { opcode: 'TORIC_CAM', glyphs: 'ᚱᛉ' },
      TIMELINE_KEY: { opcode: 'TIMELINE_KEY', glyphs: 'ᛞᛥ' },
      'ᛞᛥ': { opcode: 'TIMELINE_KEY', glyphs: 'ᛞᛥ' },
      REC_MP4: { opcode: 'REC_MP4', glyphs: 'ᚪᛖ' },
      'ᚪᛖ': { opcode: 'REC_MP4', glyphs: 'ᚪᛖ' },
      SDF_MORPH: { opcode: 'SDF_MORPH', glyphs: 'ᛜᛄ' },
      'ᛜᛄ': { opcode: 'SDF_MORPH', glyphs: 'ᛜᛄ' },
      ACT_CHOREO: { opcode: 'ACT_CHOREO', glyphs: 'ᛄᚱ' },
      'ᛄᚱ': { opcode: 'ACT_CHOREO', glyphs: 'ᛄᚱ' },
    };

    const vocabMatch = byGlyphs.get(head) ?? byOpcode.get(head.toUpperCase());
    const builtinPhys = BUILTIN_PHYSICS[head] ?? BUILTIN_PHYSICS[head.toUpperCase()];
    let glyphs = head;
    let opcode = head.toUpperCase();

    if (vocabMatch) {
      glyphs = vocabMatch.glyphs;
      opcode = vocabMatch.opcode;
    } else if (builtinPhys) {
      glyphs = builtinPhys.glyphs;
      opcode = builtinPhys.opcode;
    } else {
      const parsed = parseHelixPhrase(head, vocabulary);
      if (parsed.isValid && parsed.runes.length > 0) {
        glyphs = parsed.runes.map((r) => r.glyph).join('');
        opcode =
          parsed.runes.length === 1
            ? parsed.runes[0].osTag
            : `OP_${parsed.runes.map((r) => r.name).join('_')}`;
      }
    }

    // Normalizar alias en español para funciones/contratos/arreglos
    const upperOp = opcode.toUpperCase();
    if (upperOp === 'LLAMAR') opcode = 'CALL';
    else if (upperOp === 'BIEN' || upperOp === 'RETORNO') opcode = 'RET';
    else if (upperOp === 'FORMACION' || upperOp === 'FORMACIÓN') opcode = 'ARRAY';

    const parsedHead = parseHelixPhrase(glyphs, vocabulary);
    const bytecodeHex =
      parsedHead.runes.length > 0
        ? parsedHead.runes
            .map((r) => r.index.toString(16).padStart(2, '0').toUpperCase())
            .join(' ')
        : opcodeBytecode(opcode);

    instructions.push({
      lineNumber: idx + 1,
      raw: withoutComment,
      glyphs,
      opcode,
      args,
      bytecodeHex,
    });
  });

  // Link IF / ELSE / LOOP / FN / END control-flow targets
  const stack: { type: 'IF' | 'ELSE' | 'LOOP' | 'FN'; index: number }[] = [];
  instructions.forEach((inst, idx) => {
    const op = inst.opcode.toUpperCase();
    if (op === 'IF') {
      stack.push({ type: 'IF', index: idx });
    } else if (op === 'ELSE') {
      const top = stack.pop();
      if (top && top.type === 'IF') {
        instructions[top.index].elsePc = idx;
        stack.push({ type: 'ELSE', index: idx });
      }
    } else if (op === 'LOOP') {
      stack.push({ type: 'LOOP', index: idx });
    } else if (op === 'FN') {
      stack.push({ type: 'FN', index: idx });
    } else if (op === 'END') {
      const top = stack.pop();
      if (top) {
        if (top.type === 'IF' || top.type === 'FN') {
          instructions[top.index].endPc = idx;
        } else if (top.type === 'ELSE') {
          instructions[top.index].endPc = idx;
          // Also find preceding IF referencing this ELSE
          for (let j = top.index - 1; j >= 0; j--) {
            if (instructions[j].elsePc === top.index) {
              instructions[j].endPc = idx;
              break;
            }
          }
        } else if (top.type === 'LOOP') {
          instructions[top.index].endPc = idx;
          inst.loopStartPc = top.index;
        }
      }
    }
  });

  return instructions;
}

export function verifyHelixProgram(
  instructions: ParsedScriptInstruction[],
): ProgramVerificationReport {
  const findings: VerificationFinding[] = [];
  const stack: { type: 'IF' | 'ELSE' | 'LOOP' | 'FN'; line: number }[] = [];
  const declaredFns = new Map<string, number>();
  for (const inst of instructions) {
    if (inst.opcode.toUpperCase() === 'FN' && inst.args[0]) {
      declaredFns.set(inst.args[0], Math.max(0, inst.args.length - 1));
    }
  }
  let seenBoot = false;
  let seenAuth = false;

  for (const inst of instructions) {
    const op = inst.opcode.toUpperCase();

    if (op === 'KERN_BOOT') {
      seenBoot = true;
    } else if (op === 'AUTH_CHECK') {
      seenAuth = true;
    } else if (op === 'FN') {
      if (stack.some((s) => s.type === 'FN')) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'AST_NESTED_FN',
          detail: 'No se permiten definiciones FN anidadas.',
        });
      }
      if (!inst.args[0]) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'AST_FN_SYNTAX',
          detail: 'FN requiere un nombre de función: FN <nombre> [param...].',
        });
      }
      stack.push({ type: 'FN', line: inst.lineNumber });
    } else if (op === 'RET') {
      if (!stack.some((s) => s.type === 'FN')) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'AST_ORPHAN_RET',
          detail: 'RET/BIEN solo puede usarse dentro de un bloque FN ... END.',
        });
      }
    } else if (op === 'CALL') {
      const target = inst.args[0];
      const arrowIdx = inst.args.indexOf('->');
      const callArgs = arrowIdx >= 0 ? inst.args.slice(1, arrowIdx) : inst.args.slice(1);
      if (!target || !declaredFns.has(target)) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'AST_UNKNOWN_FN',
          detail: `CALL/LLAMAR invoca función no declarada "${target ?? '?'}".`,
        });
      } else if (callArgs.length !== (declaredFns.get(target) ?? 0)) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'AST_CALL_ARITY',
          detail: `CALL "${target}" esperaba ${declaredFns.get(target)} argumento(s), recibió ${callArgs.length}.`,
        });
      }
    } else if (op === 'ARRAY') {
      const sizeNum = Number(inst.args[1]);
      if (!inst.args[0] || Number.isNaN(sizeNum) || sizeNum < 1 || sizeNum > 256) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'BOUNDED_ARRAY',
          detail: `ARRAY/FORMACION "${inst.args[0] ?? '?'}" requiere tamaño entero acotado en [1..256].`,
        });
      }
    } else if (op === 'IF') {
      stack.push({ type: 'IF', line: inst.lineNumber });
      if (inst.args.length < 3) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'AST_IF_ARITY',
          detail: 'IF requiere 3 operandos: IF <izq> <op> <der>.',
        });
      }
    } else if (op === 'ELSE') {
      const top = stack.pop();
      if (!top || top.type !== 'IF') {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'AST_ORPHAN_ELSE',
          detail: 'ELSE sin bloque IF abierto correspondiente.',
        });
      } else {
        stack.push({ type: 'ELSE', line: inst.lineNumber });
      }
    } else if (op === 'LOOP') {
      stack.push({ type: 'LOOP', line: inst.lineNumber });
      const literalCount = Number(inst.args[0]);
      if (
        inst.args[0] !== undefined &&
        !Number.isNaN(literalCount) &&
        (literalCount < 0 || literalCount > 100)
      ) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'BOUNDED_LOOP',
          detail: `LOOP ${literalCount} fuera del límite determinista [0..100].`,
        });
      }
    } else if (op === 'END') {
      const top = stack.pop();
      if (!top) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'AST_ORPHAN_END',
          detail: 'END sin bloque IF, LOOP o FN previo.',
        });
      }
    }

    if (op === 'DIV') {
      const denomArg = inst.args[1];
      const denomNum = Number(denomArg);
      if (denomArg === '0' || denomNum === 0) {
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'NO_DIV_ZERO',
          detail: 'División estática por cero detectada antes de ejecutar.',
        });
      } else if (
        denomArg !== undefined &&
        /^-?\d+$/.test(denomArg) &&
        !checkDenominatorInP33(BigInt(denomArg)).inSubringP33
      ) {
        const chk = checkDenominatorInP33(BigInt(denomArg));
        findings.push({
          lineNumber: inst.lineNumber,
          severity: 'ERROR',
          rule: 'P33_DENOMINATOR',
          detail: `Divisor ${denomArg} contiene factor primo fuera del subanillo P33 (residuo ${chk.remainderFactor.toString()}).`,
        });
      }
    }

    const needsBoot =
      op === 'MEM_INIT' ||
      op === 'MEM_ALLOC' ||
      op === 'MEM_LOCK' ||
      op === 'MEM_FREE' ||
      op === 'FILE_WRITE' ||
      op === 'FILE_READ' ||
      op === 'FILE_DEL' ||
      op === 'PROC_FORK' ||
      op === 'PROC_RUN' ||
      op === 'MESH_NODE' ||
      op === 'MAT_ORM' ||
      op === 'CAM_6DOF' ||
      op === 'WS_EMIT' ||
      op === 'SOA_INIT' ||
      op === 'CURL_STEP' ||
      op === 'NEMESIS_DECAY' ||
      op === 'BLOCH_ROT' ||
      op === 'BVN_LATTICE' ||
      op === 'WEBER_GUARD' ||
      op === 'GEOM_SEAL' ||
      op === 'CUBE_HEX' ||
      op === 'HOLO_VEC' ||
      op === 'LIDAR_SCAN' ||
      op === 'LAGRANGE_STEP' ||
      op === 'BIO_NODE' ||
      op === 'FRAME_SEQ' ||
      op === 'GUARD_CUT' ||
      op === 'MERKLE_SEAL' ||
      op === 'CUBE_6F' ||
      op === 'RAY_CAST' ||
      op === 'CHAIN_TX' ||
      op === 'CAUCHY_MAT' ||
      op === 'SPLAT_HYBRID' ||
      op === 'RIG_24' ||
      op === 'RIG_SPEAK' ||
      op === 'TORIC_CAM' ||
      op === 'TIMELINE_KEY' ||
      op === 'REC_MP4' ||
      op === 'SDF_MORPH' ||
      op === 'ACT_CHOREO';

    if (needsBoot && !seenBoot) {
      findings.push({
        lineNumber: inst.lineNumber,
        severity: 'WARN',
        rule: 'BOOT_PRECONDITION',
        detail: `${op} aparece sin KERN_BOOT (ᛇᚢ) previo en el flujo lineal.`,
      });
    }

    const needsAuth =
      op === 'FILE_WRITE' ||
      op === 'FILE_DEL' ||
      op === 'SIGKILL' ||
      op === 'IO_GUARD';

    if (needsAuth && !seenAuth) {
      findings.push({
        lineNumber: inst.lineNumber,
        severity: 'WARN',
        rule: 'ACL_PRECONDITION',
        detail: `${op} requiere sesión autenticada previa (AUTH_CHECK / ᛗᚦ).`,
      });
    }
  }

  for (const unclosed of stack) {
    findings.push({
      lineNumber: unclosed.line,
      severity: 'ERROR',
      rule: 'AST_UNCLOSED_BLOCK',
      detail: `Bloque ${unclosed.type} abierto sin instrucción END de cierre.`,
    });
  }

  const hasStructuralAstError = findings.some((f) => f.rule.startsWith('AST_'));
  let symbolic: SymbolicReport | undefined;

  if (!hasStructuralAstError && instructions.length > 0) {
    symbolic = solveHelixConstraints(instructions);
    for (const sf of symbolic.findings) {
      if (sf.severity === 'INFO') continue;
      if (
        sf.rule === 'SMT_DIV_ZERO' &&
        findings.some((f) => f.lineNumber === sf.lineNumber && f.rule === 'NO_DIV_ZERO')
      ) {
        continue;
      }
      if (
        sf.rule === 'SMT_P33_VAR' &&
        findings.some((f) => f.lineNumber === sf.lineNumber && f.rule === 'P33_DENOMINATOR')
      ) {
        continue;
      }
      findings.push({
        lineNumber: sf.lineNumber,
        severity: sf.severity,
        rule: sf.rule,
        detail: sf.detail,
      });
    }
  }

  const errorCount = findings.filter((f) => f.severity === 'ERROR').length;
  const warningCount = findings.filter((f) => f.severity === 'WARN').length;
  const status =
    errorCount > 0 ? 'RECHAZADO' : warningCount > 0 ? 'ADVERTENCIA' : 'VERIFICADO';

  return {
    status,
    errorCount,
    warningCount,
    findings,
    symbolic,
  };
}

function opcodeBytecode(opcode: string): string {
  const table: Record<string, string> = {
    SET: 'A0',
    ADD: 'A1',
    SUB: 'A2',
    MUL: 'A3',
    DIV: 'A4',
    IF: 'B0',
    ELSE: 'B1',
    LOOP: 'B2',
    END: 'B3',
    FILE_WRITE: 'C0',
    FILE_READ: 'C1',
    FILE_DEL: 'C2',
    MESH_NODE: 'D0',
    MAT_ORM: 'D1',
    CAM_6DOF: 'D2',
    WS_EMIT: 'D3',
    FN: 'E0',
    CALL: 'E1',
    RET: 'E2',
    REQUIRES: 'E3',
    ENSURES: 'E4',
    ARRAY: 'E5',
    ASET: 'E6',
    AGET: 'E7',
    SOA_INIT: 'F0',
    CURL_STEP: 'F1',
    NEMESIS_DECAY: 'F2',
    BLOCH_ROT: 'F3',
    BVN_LATTICE: 'F4',
    WEBER_GUARD: 'F5',
    GEOM_SEAL: 'F6',
    CUBE_HEX: 'F7',
    HOLO_VEC: 'F8',
    LIDAR_SCAN: 'F9',
    LAGRANGE_STEP: 'FA',
    BIO_NODE: 'FB',
    FRAME_SEQ: 'FC',
    GUARD_CUT: 'FD',
    MERKLE_SEAL: 'FE',
    CUBE_6F: 'FF',
    RAY_CAST: 'E8',
    CHAIN_TX: 'E9',
    CAUCHY_MAT: 'D4',
    SPLAT_HYBRID: 'D5',
    RIG_24: 'D6',
    RIG_SPEAK: 'D7',
    TORIC_CAM: 'D8',
    TIMELINE_KEY: 'D9',
    REC_MP4: 'DA',
    SDF_MORPH: 'DB',
    ACT_CHOREO: 'DC',
  };
  return table[opcode] ?? 'F0';
}

function resolveNumeric(
  token: string | undefined,
  vars: Record<string, number | string>,
): number {
  if (token === undefined) return NaN;
  if (Object.prototype.hasOwnProperty.call(vars, token)) {
    return Number(vars[token]);
  }
  return Number(token);
}

function resolveValue(
  token: string | undefined,
  vars: Record<string, number | string>,
): number | string {
  if (token === undefined) return '';
  if (Object.prototype.hasOwnProperty.call(vars, token)) {
    return vars[token];
  }
  const asNum = Number(token);
  return token !== '' && !Number.isNaN(asNum) ? asNum : token;
}

function evaluateCondition(
  args: string[],
  vars: Record<string, number | string>,
): { valid: boolean; result: boolean; summary: string } {
  if (args.length < 3) {
    return { valid: false, result: false, summary: 'Sintaxis esperada: IF <izq> <op> <der>' };
  }
  const left = resolveValue(args[0], vars);
  const cmp = args[1];
  const right = resolveValue(args[2], vars);

  const nLeft = Number(left);
  const nRight = Number(right);
  const bothNum = !Number.isNaN(nLeft) && !Number.isNaN(nRight);

  let result = false;
  switch (cmp) {
    case '==':
      result = bothNum ? nLeft === nRight : String(left) === String(right);
      break;
    case '!=':
      result = bothNum ? nLeft !== nRight : String(left) !== String(right);
      break;
    case '>':
      result = bothNum && nLeft > nRight;
      break;
    case '<':
      result = bothNum && nLeft < nRight;
      break;
    case '>=':
      result = bothNum && nLeft >= nRight;
      break;
    case '<=':
      result = bothNum && nLeft <= nRight;
      break;
    default:
      return { valid: false, result: false, summary: `Operador relacional no soportado: ${cmp}` };
  }

  return {
    valid: true,
    result,
    summary: `${left} ${cmp} ${right} → ${result ? 'VERDADERO' : 'FALSO'}`,
  };
}

export function stepHelixVm(
  state: HelixVmState,
  inst: ParsedScriptInstruction,
): HelixVmState {
  return stepHelixVmWithPc(state, [inst], 0).nextState;
}

export function stepHelixVmWithPc(
  state: HelixVmState,
  instructions: ParsedScriptInstruction[],
  pc: number,
): { nextState: HelixVmState; nextPc: number } {
  const inst = instructions[pc];
  if (!inst) {
    return { nextState: state, nextPc: pc };
  }

  const arraysCopy: Record<string, (number | string)[]> = {};
  for (const [ak, av] of Object.entries(state.arrays)) {
    arraysCopy[ak] = [...av];
  }

  const next: HelixVmState = {
    ...state,
    memoryBlocks: state.memoryBlocks.map((b) => ({ ...b })),
    processes: state.processes.map((p) => ({ ...p })),
    variables: { ...state.variables },
    arrays: arraysCopy,
    files: { ...state.files },
    loopStack: state.loopStack.map((f) => ({ ...f })),
    callStack: state.callStack.map((c) => ({ ...c, savedVars: { ...c.savedVars } })),
    ioBuffer: [...state.ioBuffer],
    persistedRegisters: { ...state.persistedRegisters },
    sceneNodes: state.sceneNodes.map((n) => ({ ...n })),
    camera6Dof: { ...state.camera6Dof },
    wsOutbox: state.wsOutbox.map((e) => ({ ...e })),
    voxelGrid: {
      ...state.voxelGrid,
      packedLow32: new Uint32Array(state.voxelGrid.packedLow32),
      packedHigh32: new Uint32Array(state.voxelGrid.packedHigh32),
      posX: new Float32Array(state.voxelGrid.posX),
      posY: new Float32Array(state.voxelGrid.posY),
      posZ: new Float32Array(state.voxelGrid.posZ),
      halfExtent: new Float32Array(state.voxelGrid.halfExtent),
      faceVectors: new Float32Array(state.voxelGrid.faceVectors),
      cubes: state.voxelGrid.cubes.map((c) => ({
        ...c,
        center: [...c.center] as [number, number, number],
        faces: [...c.faces] as HoloFaces6,
      })),
    },
    lagrangian: {
      ...state.lagrangian,
      rdU: new Float32Array(state.lagrangian.rdU),
      rdV: new Float32Array(state.lagrangian.rdV),
    },
    merkleLedger: {
      ...state.merkleLedger,
      leaves: state.merkleLedger.leaves.map((l) => ({ ...l })),
    },
    cube6F: state.cube6F
      ? {
          ...state.cube6F,
          faces33: [...state.cube6F.faces33] as [bigint, bigint, bigint, bigint, bigint, bigint],
          qpsk99Symbols: [...state.cube6F.qpsk99Symbols],
          packed25Bytes: new Uint8Array(state.cube6F.packed25Bytes),
          atomicPrimeTokens: [...state.cube6F.atomicPrimeTokens],
        }
      : null,
    cauchyF: [...state.cauchyF] as Mat3,
    hybridAtlas: state.hybridAtlas
      ? (() => {
          const clonedBuf = state.hybridAtlas.buffer.slice(0);
          return {
            ...state.hybridAtlas,
            buffer: clonedBuf,
            words: new Uint32Array(clonedBuf),
            view: new DataView(clonedBuf),
            cauchyF: [...state.hybridAtlas.cauchyF] as Mat3,
          };
        })()
      : null,
    rig24: state.rig24
      ? {
          ...state.rig24,
          bonePositions: new Float32Array(state.rig24.bonePositions),
        }
      : null,
    kalmanCam: {
      x: [...state.kalmanCam.x] as [number, number, number, number, number, number],
      p: [...state.kalmanCam.p] as [number, number, number, number, number, number],
      viewMatrix: new Float32Array(state.kalmanCam.viewMatrix),
    },
    timeline: (() => {
      const tl = new BidirectionalTimelineRecorder();
      for (const kf of state.timeline.keyframes) {
        tl.keyframes.push({
          ...kf,
          cauchyF: [...kf.cauchyF] as Mat3,
          viewMatrix: [...kf.viewMatrix],
        });
      }
      return tl;
    })(),
    sdfMorph: state.sdfMorph
      ? {
          ...state.sdfMorph,
          cauchyF: [...state.sdfMorph.cauchyF] as Mat3,
        }
      : null,
    choreoActs: state.choreoActs.map((a) => ({
      ...a,
      targetF: [...a.targetF] as Mat3,
    })),
    logs: [...state.logs],
    stepCount: state.stepCount + 1,
    clockTicks: state.clockTicks + 1,
  };

  let nextPc = pc + 1;

  const fail = (detail: string): { nextState: HelixVmState; nextPc: number } => {
    next.logs.unshift({
      step: next.stepCount,
      line: inst.lineNumber,
      raw: inst.raw,
      opcode: inst.opcode,
      glyphs: inst.glyphs,
      bytecodeHex: inst.bytecodeHex,
      status: 'RECHAZADO',
      detail,
    });
    return { nextState: next, nextPc };
  };

  const ok = (detail: string): { nextState: HelixVmState; nextPc: number } => {
    next.logs.unshift({
      step: next.stepCount,
      line: inst.lineNumber,
      raw: inst.raw,
      opcode: inst.opcode,
      glyphs: inst.glyphs,
      bytecodeHex: inst.bytecodeHex,
      status: 'OK',
      detail,
    });
    return { nextState: next, nextPc };
  };

  if (next.stepCount > MAX_VM_EXECUTION_STEPS) {
    next.halted = true;
    return fail(`Límite de seguridad alcanzado (${MAX_VM_EXECUTION_STEPS} pasos). Ejecución detenida.`);
  }

  const op = inst.opcode.toUpperCase();

  // Control flow & variable instructions
  if (op === 'SET') {
    const varName = inst.args[0];
    if (!varName || inst.args.length < 2) {
      return fail('Sintaxis inválida en SET: usa SET <nombre> <valor>.');
    }
    const val = resolveValue(inst.args.slice(1).join(' '), next.variables);
    next.variables[varName] = val;
    return ok(`Variable ${varName} = ${val}.`);
  }

  if (op === 'ADD' || op === 'SUB' || op === 'MUL' || op === 'DIV') {
    const varName = inst.args[0];
    if (!varName || !Object.prototype.hasOwnProperty.call(next.variables, varName)) {
      return fail(`Variable "${varName ?? ''}" no declarada.`);
    }
    const current = Number(next.variables[varName]);
    const operand = resolveNumeric(inst.args[1], next.variables);
    if (Number.isNaN(current) || Number.isNaN(operand)) {
      return fail(`Operación ${op} requiere operandos numéricos.`);
    }
    if (op === 'DIV' && operand === 0) {
      return fail('Invariante aritmético violado: división por cero rechazada.');
    }
    if (op === 'DIV' && Number.isInteger(operand)) {
      const p33Check = checkDenominatorInP33(BigInt(operand));
      if (!p33Check.inSubringP33) {
        return fail(
          `Invariante P33 violado: divisor ${operand} tiene residuo primo (${p33Check.remainderFactor.toString()}) fuera de (2..137).`,
        );
      }
    }
    const computed =
      op === 'ADD'
        ? current + operand
        : op === 'SUB'
          ? current - operand
          : op === 'MUL'
            ? current * operand
            : current / operand;
    next.variables[varName] = computed;
    if (op === 'DIV' && Number.isInteger(current) && Number.isInteger(operand)) {
      const exact = makeRationalP33(BigInt(current), BigInt(operand));
      return ok(`${varName} actualizado a ${computed} (P33 exacto: ${formatRationalP33(exact)}).`);
    }
    return ok(`${varName} actualizado a ${computed}.`);
  }

  if (op === 'IF') {
    const cond = evaluateCondition(inst.args, next.variables);
    if (!cond.valid) {
      return fail(cond.summary);
    }
    if (!cond.result) {
      nextPc =
        inst.elsePc !== undefined
          ? inst.elsePc + 1
          : inst.endPc !== undefined
            ? inst.endPc + 1
            : pc + 1;
    }
    return ok(`IF (${cond.summary}).`);
  }

  if (op === 'ELSE') {
    nextPc = inst.endPc !== undefined ? inst.endPc + 1 : pc + 1;
    return ok('Rama ELSE omitida tras rama IF verdadera.');
  }

  if (op === 'LOOP') {
    const count = Math.floor(resolveNumeric(inst.args[0], next.variables));
    if (Number.isNaN(count) || count < 0 || count > 100) {
      return fail('LOOP requiere un contador entero entre 0 y 100.');
    }
    if (count === 0) {
      nextPc = inst.endPc !== undefined ? inst.endPc + 1 : pc + 1;
      return ok('LOOP 0: bloque omitido.');
    }
    next.loopStack.push({ startPc: pc, remaining: count });
    return ok(`Inicio de bucle LOOP (${count} iteraciones).`);
  }

  if (op === 'FN') {
    nextPc = inst.endPc !== undefined ? inst.endPc + 1 : pc + 1;
    return ok(`Definición de función verificable ${inst.args[0] ?? 'anon'}(${inst.args.slice(1).join(', ')}) registrada.`);
  }

  if (op === 'REQUIRES') {
    const cond = evaluateCondition(inst.args, next.variables);
    if (!cond.valid || !cond.result) {
      next.halted = true;
      return fail(`Contrato REQUIRES violado en runtime: ${cond.summary}`);
    }
    return ok(`Contrato REQUIRES verificado (${cond.summary}).`);
  }

  if (op === 'ENSURES') {
    return ok(`Postcondición ENSURES (${inst.args.join(' ')}) registrada para RET.`);
  }

  const checkEnsuresForFn = (
    fnName: string,
    retVal: number | string,
    localVars: Record<string, number | string>,
  ): string | null => {
    const fnIdx = instructions.findIndex(
      (candidate) => candidate.opcode.toUpperCase() === 'FN' && candidate.args[0] === fnName,
    );
    if (fnIdx < 0) return null;
    const fnEnd = instructions[fnIdx].endPc ?? instructions.length - 1;
    const postVars = { ...localVars, RET_VAL: retVal };
    for (let j = fnIdx + 1; j < fnEnd; j++) {
      const sub = instructions[j];
      if (sub.opcode.toUpperCase() === 'ENSURES') {
        const cond = evaluateCondition(sub.args, postVars);
        if (!cond.valid || !cond.result) {
          return `Postcondición ENSURES violada en ${fnName}: ${cond.summary}`;
        }
      }
    }
    return null;
  };

  if (op === 'CALL') {
    const fnName = inst.args[0];
    const fnPc = instructions.findIndex(
      (candidate) => candidate.opcode.toUpperCase() === 'FN' && candidate.args[0] === fnName,
    );
    if (fnPc < 0) {
      return fail(`Función no encontrada: ${fnName ?? '?'}`);
    }
    if (next.callStack.length >= 16) {
      next.halted = true;
      return fail('Invariante violado: profundidad máxima de pila de llamadas (16) alcanzada.');
    }
    const fnInst = instructions[fnPc];
    const params = fnInst.args.slice(1);
    const arrowIdx = inst.args.indexOf('->');
    const rawArgs = arrowIdx >= 0 ? inst.args.slice(1, arrowIdx) : inst.args.slice(1);
    const destVar = arrowIdx >= 0 ? inst.args[arrowIdx + 1] : undefined;

    const callerVarsSnapshot = { ...next.variables };
    const boundLocals: Record<string, number | string> = {};
    params.forEach((pName, idx) => {
      boundLocals[pName] = resolveValue(rawArgs[idx], callerVarsSnapshot);
    });

    next.callStack.push({
      returnPc: pc + 1,
      fnName,
      savedVars: callerVarsSnapshot,
      destVar,
    });
    next.variables = boundLocals;
    nextPc = fnPc + 1;
    return ok(`CALL ${fnName}(${rawArgs.map((a) => String(resolveValue(a, callerVarsSnapshot))).join(', ')})`);
  }

  if (op === 'RET') {
    const frame = next.callStack.pop();
    if (!frame) {
      return fail('RET/BIEN ejecutado sin marco de llamada activo.');
    }
    const retVal = inst.args[0] !== undefined ? resolveValue(inst.args[0], next.variables) : 0;
    const ensuresErr = checkEnsuresForFn(frame.fnName, retVal, next.variables);
    if (ensuresErr) {
      next.halted = true;
      return fail(ensuresErr);
    }
    next.variables = {
      ...frame.savedVars,
      RET_VAL: retVal,
      ...(frame.destVar ? { [frame.destVar]: retVal } : {}),
    };
    nextPc = frame.returnPc;
    return ok(`RET de ${frame.fnName} => ${retVal}`);
  }

  if (op === 'ARRAY') {
    const arrName = inst.args[0];
    const size = Math.floor(resolveNumeric(inst.args[1], next.variables));
    const initVal = inst.args[2] !== undefined ? resolveValue(inst.args[2], next.variables) : 0;
    if (!arrName || Number.isNaN(size) || size < 1 || size > 256) {
      return fail(`ARRAY "${arrName ?? '?'}" requiere tamaño entero en [1..256].`);
    }
    next.arrays[arrName] = Array.from({ length: size }, () => initVal);
    return ok(`ARRAY ${arrName}[${size}] inicializado con ${initVal}.`);
  }

  if (op === 'ASET') {
    const [arrName, idxTok, valTok] = inst.args;
    const arr = arrName ? next.arrays[arrName] : undefined;
    if (!arr) return fail(`ARRAY "${arrName ?? '?'}" no declarado.`);
    const idx = Math.floor(resolveNumeric(idxTok, next.variables));
    if (Number.isNaN(idx) || idx < 0 || idx >= arr.length) {
      return fail(`Índice fuera de rango en ASET ${arrName}[${idx}] (rango 0..${arr.length - 1}).`);
    }
    const val = resolveValue(valTok, next.variables);
    arr[idx] = val;
    return ok(`${arrName}[${idx}] = ${val}.`);
  }

  if (op === 'AGET') {
    const [arrName, idxTok, destVar] = inst.args;
    const arr = arrName ? next.arrays[arrName] : undefined;
    if (!arr) return fail(`ARRAY "${arrName ?? '?'}" no declarado.`);
    const idx = Math.floor(resolveNumeric(idxTok, next.variables));
    if (Number.isNaN(idx) || idx < 0 || idx >= arr.length) {
      return fail(`Índice fuera de rango en AGET ${arrName}[${idx}] (rango 0..${arr.length - 1}).`);
    }
    if (destVar) {
      next.variables[destVar] = arr[idx];
    }
    return ok(`${destVar ?? 'tmp'} = ${arrName}[${idx}] (${arr[idx]}).`);
  }

  if (op === 'END') {
    const top = next.loopStack[next.loopStack.length - 1];
    if (inst.loopStartPc !== undefined && top && top.startPc === inst.loopStartPc) {
      top.remaining -= 1;
      if (top.remaining > 0) {
        nextPc = top.startPc + 1;
        return ok(`Iteración completada (restan ${top.remaining}).`);
      }
      next.loopStack.pop();
      return ok('Bucle LOOP finalizado.');
    }
    const activeCall = next.callStack[next.callStack.length - 1];
    const isFnEnd =
      activeCall &&
      instructions.some(
        (fnInst) => fnInst.opcode.toUpperCase() === 'FN' && fnInst.args[0] === activeCall.fnName && fnInst.endPc === pc,
      );
    if (isFnEnd && activeCall) {
      next.callStack.pop();
      const ensuresErr = checkEnsuresForFn(activeCall.fnName, 0, next.variables);
      if (ensuresErr) {
        next.halted = true;
        return fail(ensuresErr);
      }
      next.variables = {
        ...activeCall.savedVars,
        RET_VAL: 0,
        ...(activeCall.destVar ? { [activeCall.destVar]: 0 } : {}),
      };
      nextPc = activeCall.returnPc;
      return ok(`Retorno implícito de ${activeCall.fnName} => 0.`);
    }
    return ok('Fin de bloque condicional.');
  }

  // Kernel & Auth
  if (op === 'KERN_BOOT') {
    next.kernelBooted = true;
    return ok('Núcleo inicializado; subsistemas listos.');
  }

  if (op === 'AUTH_CHECK') {
    const uid = inst.args[0] || 'sys_admin';
    next.authenticatedUid = uid;
    return ok(`Credenciales verificadas para UID "${uid}".`);
  }

  if (!next.kernelBooted && op !== 'CLK_OK') {
    return fail('Invariante violado: el núcleo no ha sido inicializado (ejecuta KERN_BOOT / ᛇᚢ primero).');
  }

  // Virtual File System
  if (op === 'FILE_WRITE') {
    const fileName = inst.args[0];
    if (!fileName) return fail('FILE_WRITE requiere un nombre de archivo.');
    if (!next.authenticatedUid) {
      return fail('Permiso denegado (EACCES): FILE_WRITE requiere sesión autenticada.');
    }
    const existing = next.files[fileName];
    if (
      existing &&
      existing.owner !== next.authenticatedUid &&
      next.authenticatedUid !== 'root'
    ) {
      return fail(`Acceso denegado: "${fileName}" pertenece a "${existing.owner}".`);
    }
    const rawContent = inst.args.slice(1).join(' ') || 'empty';
    const content = Object.prototype.hasOwnProperty.call(next.variables, rawContent)
      ? String(next.variables[rawContent])
      : rawContent;
    next.files[fileName] = {
      name: fileName,
      owner: next.authenticatedUid,
      content,
      sizeBytes: new Blob([content]).size,
      updatedAtTick: next.clockTicks,
    };
    return ok(`Archivo "${fileName}" escrito (${content.length} chars) por ${next.authenticatedUid}.`);
  }

  if (op === 'FILE_READ') {
    const fileName = inst.args[0];
    if (!fileName || !next.files[fileName]) {
      return fail(`ENOENT: el archivo "${fileName ?? ''}" no existe en el VFS.`);
    }
    const file = next.files[fileName];
    next.variables['LAST_READ'] = file.content;
    return ok(`Leído "${fileName}": "${file.content}" -> variable LAST_READ.`);
  }

  if (op === 'FILE_DEL') {
    const fileName = inst.args[0];
    if (!fileName || !next.files[fileName]) {
      return fail(`ENOENT: el archivo "${fileName ?? ''}" no existe.`);
    }
    if (!next.authenticatedUid) {
      return fail('Permiso denegado: FILE_DEL requiere autenticación.');
    }
    const file = next.files[fileName];
    if (file.owner !== next.authenticatedUid && next.authenticatedUid !== 'root') {
      return fail(`EACCES: "${fileName}" solo puede ser eliminado por "${file.owner}" o root.`);
    }
    delete next.files[fileName];
    return ok(`Archivo "${fileName}" eliminado del VFS.`);
  }

  // OS Subsystems
  switch (op) {
    case 'MEM_INIT':
    case 'MEM_ALLOC': {
      const resolved = inst.args[0] ? resolveNumeric(inst.args[0], next.variables) : 128;
      if (!Number.isFinite(resolved) || resolved <= 0) {
        return fail('Precondición inválida: el tamaño de memoria debe ser > 0.');
      }
      if (next.usedMemoryBytes + resolved > next.totalMemoryBytes) {
        return fail(
          `Invariante de memoria violado: ${resolved} B solicitados superan el espacio libre (${next.totalMemoryBytes - next.usedMemoryBytes} B).`,
        );
      }
      const lastEnd = next.memoryBlocks.reduce(
        (max, b) => (b.status === 'ALLOCATED' ? Math.max(max, b.address + b.size) : max),
        0,
      );
      const id = `blk_${next.memoryBlocks.length + 1}`;
      next.memoryBlocks.push({
        id,
        address: lastEnd,
        size: resolved,
        locked: false,
        ownerPid: next.activePid ?? 1,
        status: 'ALLOCATED',
      });
      next.usedMemoryBytes += resolved;
      return ok(`Asignado ${id} (${resolved} B en @0x${lastEnd.toString(16).padStart(4, '0')}).`);
    }

    case 'MEM_LOCK': {
      const target = [...next.memoryBlocks]
        .reverse()
        .find((b) => b.status === 'ALLOCATED' && !b.locked);
      if (!target) {
        return fail('Precondición fallida: no hay bloque asignado desbloqueado para proteger.');
      }
      target.locked = true;
      return ok(`Bloque ${target.id} marcado como solo lectura.`);
    }

    case 'MEM_FREE': {
      const targetId = inst.args[0];
      const target = targetId
        ? next.memoryBlocks.find((b) => b.id === targetId)
        : [...next.memoryBlocks].reverse().find((b) => b.status === 'ALLOCATED');
      if (!target) {
        return fail('Error de memoria: no existe bloque asignado para liberar.');
      }
      if (target.status === 'FREED') {
        return fail(`Invariante double-free bloqueado sobre ${target.id}.`);
      }
      if (target.locked) {
        return fail(`Invariante de protección: ${target.id} está bloqueado en solo lectura.`);
      }
      target.status = 'FREED';
      next.usedMemoryBytes = Math.max(0, next.usedMemoryBytes - target.size);
      return ok(`Liberado ${target.id} (${target.size} B recuperados).`);
    }

    case 'HEAP_CAP': {
      const extra = inst.args[0] ? resolveNumeric(inst.args[0], next.variables) : 256;
      if (!Number.isFinite(extra) || extra <= 0) {
        return fail('Expansión inválida: se requiere incremento positivo.');
      }
      next.totalMemoryBytes += extra;
      return ok(`Límite del heap ampliado a ${next.totalMemoryBytes} B.`);
    }

    case 'PROC_FORK': {
      const name = inst.args[0] || `proc_${next.nextPid}`;
      const pid = next.nextPid++;
      next.processes.push({
        pid,
        parentPid: next.activePid ?? 1,
        name,
        priority: 5,
        state: 'READY',
        exitCode: null,
      });
      next.activePid = pid;
      return ok(`Proceso "${name}" creado con PID ${pid}.`);
    }

    case 'PROC_RUN': {
      const target =
        next.processes.find((p) => p.pid === next.activePid && p.state !== 'TERMINATED') ??
        next.processes.find((p) => p.state === 'READY');
      if (!target) {
        return fail('No hay procesos listos en la cola de planificación.');
      }
      next.processes.forEach((p) => {
        if (p.state === 'RUNNING') p.state = 'READY';
      });
      target.state = 'RUNNING';
      next.activePid = target.pid;
      return ok(`PID ${target.pid} (${target.name}) en ejecución.`);
    }

    case 'SCHED_PRIO': {
      const prio = inst.args[0] ? resolveNumeric(inst.args[0], next.variables) : 1;
      const target = next.processes.find((p) => p.pid === next.activePid);
      if (!target) return fail('No hay proceso activo para ajustar prioridad.');
      target.priority = Math.max(1, Math.min(99, prio));
      return ok(`Prioridad de PID ${target.pid} actualizada a ${target.priority}.`);
    }

    case 'TRAP_SANDBOX': {
      const target = next.processes.find((p) => p.pid === next.activePid);
      if (!target) return fail('No hay proceso activo para aislar.');
      target.state = 'SANDBOXED';
      return ok(`PID ${target.pid} aislado en sandbox tras captura de evento.`);
    }

    case 'SIGKILL': {
      if (!next.authenticatedUid) {
        return fail('Permiso denegado (EACCES): SIGKILL requiere sesión UID autenticada.');
      }
      const targetPid = Number(inst.args[0] ?? next.activePid);
      const target = next.processes.find((p) => p.pid === targetPid && p.pid !== 1);
      if (!target) {
        return fail('No se puede terminar el proceso raíz init o PID inexistente.');
      }
      target.state = 'TERMINATED';
      target.exitCode = 137;
      return ok(`PID ${target.pid} terminado forzosamente (código 137).`);
    }

    case 'EXIT_OK': {
      const target = next.processes.find(
        (p) => p.pid === next.activePid && p.state !== 'TERMINATED',
      );
      if (!target) return fail('No existe proceso activo para finalizar.');
      target.state = 'TERMINATED';
      target.exitCode = 0;
      const fallback = next.processes.find((p) => p.state !== 'TERMINATED');
      next.activePid = fallback ? fallback.pid : null;
      return ok(`PID ${target.pid} finalizado limpiamente con código 0.`);
    }

    case 'IO_BUS_TX':
    case 'IO_GUARD': {
      if (op === 'IO_GUARD' && !next.authenticatedUid) {
        return fail('Acceso denegado: IO_GUARD exige autenticación UID.');
      }
      if (next.ioPaused) {
        return fail('Flujo pausado: el búfer de E/S está bloqueado (BUF_PAUSE).');
      }
      const payload = inst.args.join(' ') || `frame_${next.stepCount}`;
      next.ioBuffer.push(payload);
      return ok(`Trama "${payload}" enviada al bus de E/S.`);
    }

    case 'BUF_PAUSE': {
      next.ioPaused = true;
      return ok('Lectura y escritura del búfer de E/S pausada.');
    }

    case 'PIPE_SEEK': {
      const offset = inst.args[0] ? resolveNumeric(inst.args[0], next.variables) : 0;
      if (!Number.isFinite(offset) || offset < 0) {
        return fail('Desplazamiento inválido en PIPE_SEEK.');
      }
      next.pipeCursor = offset;
      return ok(`Cursor de tubería desplazado a posición ${offset}.`);
    }

    case 'REG_PERSIST': {
      next.persistedRegisters['LAST_PID'] = String(next.activePid ?? 0);
      next.persistedRegisters['MEM_USED'] = `${next.usedMemoryBytes}B`;
      next.persistedRegisters['TICKS'] = String(next.clockTicks);
      return ok('Registros de estado guardados de forma persistente.');
    }

    case 'CLK_OK':
    case 'SVC_WAKE':
    case 'SCHED_CRON':
    case 'UID_CTX':
    case 'FS_MOUNT_RO': {
      return ok(`Instrucción ${op} ejecutada correctamente en el subsistema.`);
    }

    case 'CSPRNG_ECC': {
      next.entropySeed = (next.entropySeed * 1103515245 + 12345) & 0x7fffffff;
      return ok(`Semilla CSPRNG actualizada: 0x${next.entropySeed.toString(16).toUpperCase()}.`);
    }

    case 'MESH_NODE': {
      const baseId = inst.args[0] || `node_${next.sceneNodes.length + 1}`;
      const rawShape = (inst.args[1] || 'lathe').toLowerCase();
      const shape: HelixMeshShape =
        rawShape === 'torus' || rawShape === 'lathe' || rawShape === 'extrude' || rawShape === 'prism'
          ? rawShape
          : 'lathe';
      const triangles = Math.round(resolveNumeric(inst.args[2] ?? '240', next.variables));
      const scale = resolveNumeric(inst.args[3] ?? '1', next.variables);
      if (!Number.isFinite(triangles) || triangles <= 0) {
        return fail(`MESH_NODE "${baseId}": triángulos inválidos.`);
      }
      const curTotal = next.sceneNodes.reduce((acc, n) => acc + n.triangles, 0);
      if (curTotal + triangles > 10000) {
        return fail(`SMT_MESH_BUDGET: ${curTotal + triangles} triángulos superan el límite de 10000.`);
      }
      const samePrefixCount = next.sceneNodes.filter(
        (n) => n.id === baseId || n.id.startsWith(`${baseId}_`),
      ).length;
      const nodeId = samePrefixCount === 0 ? baseId : `${baseId}_${samePrefixCount + 1}`;
      const runeColor = RUNES[(next.sceneNodes.length * 5 + 2) % RUNES.length]?.colorHex ?? '#2563EB';
      next.sceneNodes.push({
        id: nodeId,
        shape,
        triangles,
        scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
        ao: 0.9,
        roughness: 0.35,
        metalness: 0.78,
        colorHex: runeColor,
      });
      return ok(`Nodo 3D "${nodeId}" (${shape}, ${triangles} Δ, escala=${scale}) añadido a escena.`);
    }

    case 'MAT_ORM': {
      const targetPrefix = inst.args[0] || 'node_1';
      const ao = resolveNumeric(inst.args[1], next.variables);
      const roughness = resolveNumeric(inst.args[2], next.variables);
      const metalness = resolveNumeric(inst.args[3], next.variables);
      if (
        [ao, roughness, metalness].some((v) => !Number.isFinite(v) || v < 0 || v > 1)
      ) {
        return fail(`SMT_ORM_BOUNDS: canales ORM de "${targetPrefix}" fuera de [0, 1].`);
      }
      let matched = 0;
      next.sceneNodes.forEach((n) => {
        if (n.id === targetPrefix || n.id.startsWith(`${targetPrefix}_`)) {
          n.ao = ao;
          n.roughness = roughness;
          n.metalness = metalness;
          matched++;
        }
      });
      if (matched === 0) {
        return fail(`MAT_ORM: no se encontró nodo "${targetPrefix}" en la escena.`);
      }
      return ok(`ORM(${targetPrefix}) = [AO:${ao}, R:${roughness}, M:${metalness}] en ${matched} nodo(s).`);
    }

    case 'CAM_6DOF': {
      const x = resolveNumeric(inst.args[0] ?? '3.4', next.variables);
      const y = resolveNumeric(inst.args[1] ?? '2.2', next.variables);
      const z = resolveNumeric(inst.args[2] ?? '3.8', next.variables);
      const yawDeg = resolveNumeric(inst.args[3] ?? '40', next.variables);
      const pitchDeg = resolveNumeric(inst.args[4] ?? '22', next.variables);
      const rawFov = resolveNumeric(inst.args[5] ?? '45', next.variables);
      if ([x, y, z, yawDeg, pitchDeg, rawFov].some((v) => !Number.isFinite(v))) {
        return fail('CAM_6DOF requiere 6 coordenadas numéricas (x y z yaw pitch fov).');
      }
      next.camera6Dof = {
        x,
        y,
        z,
        yawDeg,
        pitchDeg,
        fov: Math.max(25, Math.min(100, rawFov)),
      };
      return ok(`Cámara 6-DoF posicionada en (${x}, ${y}, ${z}) yaw=${yawDeg}° fov=${next.camera6Dof.fov}°.`);
    }

    case 'WS_EMIT': {
      const channel = inst.args[0] || 'telemetry';
      const rawPayload = inst.args.slice(1).join(' ') || `tick_${next.clockTicks}`;
      const payload = Object.prototype.hasOwnProperty.call(next.variables, rawPayload)
        ? String(next.variables[rawPayload])
        : rawPayload;
      const maskHex = ((next.sceneNodes.length * 0x101 + next.clockTicks * 17 + next.usedMemoryBytes) & 0xffffffff)
        .toString(16)
        .toUpperCase()
        .padStart(8, '0');
      next.wsOutbox.push({
        id: `ws_${next.stepCount}_${next.clockTicks}`,
        channel,
        payload,
        tick: next.clockTicks,
        qpskMaskHex: `0x${maskHex}`,
      });
      next.ioBuffer.push(`[WS:${channel}] ${payload}`);
      return ok(`Evento WS_EMIT [${channel}] "${payload}" (QPSK 0x${maskHex}) encolado.`);
    }

    case 'SOA_INIT': {
      const cells = Math.floor(resolveNumeric(inst.args[0] ?? '16', next.variables));
      if (Number.isNaN(cells) || cells < 1 || cells > 256) {
        return fail(`SOA_INIT: capacidad ${cells} fuera de rango [1..256].`);
      }
      const reqBytes = cells * 28;
      if (next.usedMemoryBytes + reqBytes > next.totalMemoryBytes) {
        return fail(
          `SOA_INIT: ${reqBytes} B (${cells}×28 B) exceden memoria libre (${next.totalMemoryBytes - next.usedMemoryBytes} B).`,
        );
      }
      const soa = createSoABuffer(cells);
      for (let i = 0; i < cells; i++) {
        const angle = i * 0.45;
        packToSoABuffer(
          soa,
          i,
          Math.cos(angle) * 0.65,
          (i / Math.max(1, cells - 1) - 0.5) * 1.2,
          Math.sin(angle) * 0.65,
          i / cells,
          0.5,
          0.5,
          (i % 4) as 0 | 1 | 2 | 3,
        );
      }
      const lastEnd = next.memoryBlocks.reduce(
        (max, b) => (b.status === 'ALLOCATED' ? Math.max(max, b.address + b.size) : max),
        0,
      );
      next.memoryBlocks.push({
        id: `soa_${next.memoryBlocks.length + 1}`,
        address: lastEnd,
        size: reqBytes,
        locked: false,
        ownerPid: next.activePid ?? 1,
        status: 'ALLOCATED',
      });
      next.usedMemoryBytes += reqBytes;
      next.soaBuffer = soa;
      next.soaPhysics = createPauliSoAPhysicsState(cells);
      next.soaReport = {
        maxTension: 0,
        meanTension: 0,
        totalKineticEnergy: 0,
        maxCurlDivergence: 0,
      };
      return ok(`Pauli-SoA asignado: ${cells} celdas (${reqBytes} B contiguos, Zero-GC).`);
    }

    case 'CURL_STEP': {
      if (!next.soaBuffer || !next.soaPhysics) {
        return fail('CURL_STEP requiere inicializar memoria Pauli-SoA con SOA_INIT (ᚠᛗ) primero.');
      }
      const gain = resolveNumeric(inst.args[0] ?? '0.35', next.variables);
      const dt = resolveNumeric(inst.args[1] ?? '0.008333', next.variables);
      if (!Number.isFinite(gain) || gain < 0 || gain > 8 || !Number.isFinite(dt) || dt <= 0 || dt > 0.25) {
        return fail(`SMT_PHYSICS_STABILITY: CURL_STEP gain=${gain}, dt=${dt} fuera de región estable.`);
      }
      const report = stepPauliSoAPhysics(next.soaBuffer, next.soaPhysics, next.clockTicks * dt, dt, {
        curlGain: gain,
      });
      next.soaReport = report;
      next.nemesisTensionPeak = Math.max(next.nemesisTensionPeak, report.maxTension);
      return ok(
        `Curl+KV: maxT=${report.maxTension.toFixed(5)}, E_cin=${report.totalKineticEnergy.toFixed(5)}, max|∇·v|=${report.maxCurlDivergence.toExponential(1)}.`,
      );
    }

    case 'NEMESIS_DECAY': {
      const gamma = resolveNumeric(inst.args[0] ?? '0.08', next.variables);
      if (!Number.isFinite(gamma) || gamma <= 0 || gamma >= 1) {
        return fail(`SMT_PHYSICS_STABILITY: NEMESIS_DECAY γ=${gamma} debe estar en (0, 1).`);
      }
      if (!next.soaBuffer || !next.soaPhysics) {
        return fail('NEMESIS_DECAY requiere búfer Pauli-SoA inicializado con SOA_INIT.');
      }
      let maxT = 0;
      let sumT = 0;
      const n = next.soaBuffer.capacity;
      for (let i = 0; i < n; i++) {
        const nextT = stepNemesisCauchy(next.soaPhysics.tension[i], gamma);
        next.soaPhysics.tension[i] = nextT;
        next.soaBuffer.amp[i] = Math.max(0, next.soaBuffer.amp[i] * (1 - gamma) + nextT * 0.25);
        if (nextT > maxT) maxT = nextT;
        sumT += nextT;
      }
      next.soaReport = {
        maxTension: maxT,
        meanTension: n > 0 ? sumT / n : 0,
        totalKineticEnergy: next.soaReport?.totalKineticEnergy ?? 0,
        maxCurlDivergence: next.soaReport?.maxCurlDivergence ?? 0,
      };
      return ok(`Némesis(γ=${gamma}): tensión max=${maxT.toFixed(5)} disipando hacia 0.0f.`);
    }

    case 'BLOCH_ROT': {
      const nx = resolveNumeric(inst.args[0] ?? '0', next.variables);
      const ny = resolveNumeric(inst.args[1] ?? '1', next.variables);
      const nz = resolveNumeric(inst.args[2] ?? '0', next.variables);
      const omega = resolveNumeric(inst.args[3] ?? '1.5708', next.variables);
      const dt = resolveNumeric(inst.args[4] ?? '1', next.variables);
      if (
        [nx, ny, nz, omega, dt].some((v) => !Number.isFinite(v)) ||
        Math.hypot(nx, ny, nz) <= 1e-9 ||
        dt < 0
      ) {
        return fail('SMT_QUANTUM_UNITARY: BLOCH_ROT requiere eje no nulo y dt >= 0.');
      }
      next.blochState = evolveSchrodingerPauli(next.blochState, [nx, ny, nz], omega, dt);
      const [bx, by, bz] = next.blochState.blochVector;
      return ok(
        `U(t) Schrödinger: ||ψ||²=${next.blochState.normSq.toFixed(9)}, Bloch=(${bx.toFixed(3)}, ${by.toFixed(3)}, ${bz.toFixed(3)}).`,
      );
    }

    case 'BVN_LATTICE': {
      const thP = resolveNumeric(inst.args[0] ?? '1.5708', next.variables);
      const thQ = resolveNumeric(inst.args[1] ?? '0', next.variables);
      const thR = resolveNumeric(inst.args[2] ?? '3.1416', next.variables);
      const destVar = inst.args[3];
      if ([thP, thQ, thR].some((v) => !Number.isFinite(v))) {
        return fail('SMT_QUANTUM_UNITARY: ángulos inválidos en BVN_LATTICE.');
      }
      const check = verifyBirkhoffVonNeumannNonDistributivity(
        projectorFromBlochAngle(thP, 0),
        projectorFromBlochAngle(thQ, 0),
        projectorFromBlochAngle(thR, 0),
      );
      const nonDist = !check.distributiveHolds;
      next.bvnLastNonDistributive = nonDist;
      if (destVar) {
        next.variables[destVar] = nonDist ? 1 : 0;
      }
      return ok(
        `Reticulado BvN: noDistributivo=${nonDist} (rank ${check.lhsRank} vs ${check.rhsRank}, ΔF=${check.frobeniusDiff.toFixed(3)}).`,
      );
    }

    case 'WEBER_GUARD': {
      const k = resolveNumeric(inst.args[0] ?? '0.015', next.variables);
      const prevI = resolveNumeric(inst.args[1] ?? '1.0', next.variables);
      const nextI = resolveNumeric(inst.args[2] ?? '1.004', next.variables);
      const destVar = inst.args[3];
      if (!Number.isFinite(k) || k <= 0 || k >= 1 || !Number.isFinite(prevI) || !Number.isFinite(nextI)) {
        return fail(`SMT_PHYSICS_STABILITY: WEBER_GUARD k=${k} fuera de (0, 1).`);
      }
      const evalRes = evaluateWeberFechnerFrame(prevI, nextI, k);
      next.weberDecision = evalRes.decision;
      if (evalRes.decision === 'SKIP_FRAME') {
        next.weberSkippedFrames += 1;
      } else {
        next.weberRenderedFrames += 1;
      }
      if (destVar) {
        next.variables[destVar] = evalRes.decision === 'SKIP_FRAME' ? 0 : 1;
      }
      return ok(
        `Weber-Fechner: ΔI/I=${(evalRes.deltaRatio * 100).toFixed(2)}% < ${(k * 100).toFixed(2)}% => ${evalRes.decision}.`,
      );
    }

    case 'GEOM_SEAL': {
      const topologyRaw = inst.args[0] ?? 'TORUS_T2';
      const samplingRaw = inst.args[1] ?? 'PHI_FIBONACCI';
      const freqArg = inst.args[2] ?? '457.84';
      const resolvedFreq =
        freqArg.toUpperCase() === '29EDO'
          ? 457.84
          : Number.isFinite(resolveNumeric(freqArg, next.variables))
            ? resolveNumeric(freqArg, next.variables)
            : 457.84;
      const report = evaluateGeomSeal(
        topologyRaw,
        samplingRaw,
        resolvedFreq,
        next.sceneNodes.length > 0 ? 2 : 1,
      );
      if (!report.valid) {
        return fail(`SMT_GEOM_TOPOLOGY: ${report.reason}`);
      }
      next.geomSeal = report;
      next.persistedRegisters['GEOM_SEAL'] =
        `${report.topology}:${report.sampling}:chi=${report.eulerChi}:k=${report.wavenumberK}`;
      if (next.soaBuffer) {
        applyGeomSealToSoA(next.soaBuffer, report);
      }
      return ok(`Sello geométrico universal: ${report.reason}.`);
    }

    case 'CUBE_HEX': {
      const id = inst.args[0] || `cube_${next.voxelGrid.activeCount + 1}`;
      const faces: HoloFaces6 = [
        Math.round(resolveNumeric(inst.args[1] ?? '1', next.variables)),
        Math.round(resolveNumeric(inst.args[2] ?? '2', next.variables)),
        Math.round(resolveNumeric(inst.args[3] ?? '3', next.variables)),
        Math.round(resolveNumeric(inst.args[4] ?? '4', next.variables)),
        Math.round(resolveNumeric(inst.args[5] ?? '5', next.variables)),
        Math.round(resolveNumeric(inst.args[6] ?? '6', next.variables)),
      ];
      if (faces.some((f) => !Number.isInteger(f) || f < 0 || f > 33)) {
        return fail('SMT_VOXEL_BOUNDS: CUBE_HEX exige 6 caras enteras en base [0..33].');
      }
      const cx = inst.args[7] !== undefined ? resolveNumeric(inst.args[7], next.variables) : 0;
      const cy = inst.args[8] !== undefined ? resolveNumeric(inst.args[8], next.variables) : 0.9;
      const cz = inst.args[9] !== undefined ? resolveNumeric(inst.args[9], next.variables) : 0;
      const half = inst.args[10] !== undefined ? resolveNumeric(inst.args[10], next.variables) : 0.45;
      if ([cx, cy, cz, half].some((v) => !Number.isFinite(v)) || half <= 0) {
        return fail('SMT_VOXEL_BOUNDS: coordenadas o semiextensión inválidas en CUBE_HEX.');
      }
      const meta = setHoloVoxelCube(next.voxelGrid, id, [cx, cy, cz], half, faces, next.clockTicks * 0.25);
      return ok(
        `Cubo [0..33]⁶ "${meta.id}" en slot #${meta.slot}: caras=[${meta.faces.join(',')}], Gödel=${meta.godelProduct}, f̄=${meta.meanFreqHz}Hz.`,
      );
    }

    case 'HOLO_VEC': {
      if (next.voxelGrid.activeCount === 0) {
        return fail('HOLO_VEC requiere al menos un cubo holográfico CUBE_HEX (ᛟᚷ) activo.');
      }
      const slotA = Math.max(0, Math.min(next.voxelGrid.activeCount - 1, Math.floor(resolveNumeric(inst.args[0] ?? '0', next.variables))));
      const slotB = Math.max(0, Math.min(next.voxelGrid.activeCount - 1, Math.floor(resolveNumeric(inst.args[1] ?? '0', next.variables))));
      const faceA = Math.max(0, Math.min(5, Math.floor(resolveNumeric(inst.args[2] ?? '0', next.variables)))) as HoloCubeFaceIndex;
      const faceB = Math.max(0, Math.min(5, Math.floor(resolveNumeric(inst.args[3] ?? '1', next.variables)))) as HoloCubeFaceIndex;
      const destVar = inst.args[4];
      const report = recombineHoloVoxels(next.voxelGrid, slotA, slotB, faceA, faceB);
      next.lastInterference = report;
      if (destVar) {
        next.variables[destVar] = report.resultantAmplitude;
      }
      return ok(
        `Interferencia ${report.cubeA}[${faceA}]⊕${report.cubeB}[${faceB}] => ${report.emergentReaction} (|Ψ|=${report.resultantAmplitude}, Δf=${report.beatFrequencyHz}Hz, Gödel=${report.compositeGodelProduct}).`,
      );
    }

    case 'LIDAR_SCAN': {
      const rays = Math.round(resolveNumeric(inst.args[0] ?? '64', next.variables));
      if (!Number.isFinite(rays) || rays < 8 || rays > 256) {
        return fail(`SMT_VOXEL_BOUNDS: LIDAR_SCAN rayos=${rays} fuera de [8..256].`);
      }
      const ox = inst.args[1] !== undefined ? resolveNumeric(inst.args[1], next.variables) : 0;
      const oy = inst.args[2] !== undefined ? resolveNumeric(inst.args[2], next.variables) : 1.2;
      const oz = inst.args[3] !== undefined ? resolveNumeric(inst.args[3], next.variables) : 4.2;
      const destVar = inst.args[4];
      const report = runHelixLidarScan(next.voxelGrid, [ox, oy, oz], rays, [0, 0.9, 0]);
      next.lastLidar = report;
      if (next.cube6F && next.soaBuffer) {
        const pts = Array.from({ length: Math.min(next.soaBuffer.capacity, 16) }, (_, idx) => ({
          x: ox + Math.cos(idx * 0.4) * 0.5,
          y: oy - 0.3 + (idx % 4) * 0.15,
          z: oz - 3.2 + Math.sin(idx * 0.4) * 0.5,
          intensity: 0.8,
        }));
        next.cube6F = ingestLidarPointsToCube(next.cube6F, next.soaBuffer, pts).cube;
      }
      if (destVar) {
        next.variables[destVar] = report.hitCount;
      }
      return ok(
        `LiDAR S² (${report.rayCount} rayos): impactos=${report.hitCount}, d_min=${report.minDistance}m, dom=[${report.dominantToken033}], Cauchy=${report.meanCauchyReturn}.`,
      );
    }

    case 'LAGRANGE_STEP': {
      const dt = resolveNumeric(inst.args[0] ?? '0.016', next.variables);
      const tScale = inst.args[1] !== undefined ? resolveNumeric(inst.args[1], next.variables) : 1.0;
      const vScale = inst.args[2] !== undefined ? resolveNumeric(inst.args[2], next.variables) : 0.65;
      const destVar = inst.args[3];
      if (!Number.isFinite(dt) || dt <= 0 || dt > 0.25 || !Number.isFinite(tScale) || tScale < 0 || !Number.isFinite(vScale) || vScale < 0) {
        return fail(`SMT_LAGRANGIAN_ENERGY: LAGRANGE_STEP dt=${dt} fuera de (0, 0.25] o escalas negativas.`);
      }
      const kinT = (next.soaReport?.totalKineticEnergy ?? 0.42) + tScale * 0.35;
      const potEl = (next.soaReport?.meanTension ?? 0.18) * 1.2 + vScale * 0.22;
      const potHolo = (next.lastInterference?.resultantAmplitude ?? 0.5) * 0.15;
      const freqHz = next.geomSeal ? (next.geomSeal.wavenumberK * 457.8448) / (2 * Math.PI) : 457.84;
      const res = stepLagrangianUnified(next.lagrangian, kinT, potEl, potHolo, dt, freqHz);
      next.lagrangian = res;
      if (destVar) {
        next.variables[destVar] = res.lagrangianL;
      }
      return ok(
        `Lagrangiano ℒ=${res.lagrangianL.toFixed(4)} J (H=${res.hamiltonianH.toFixed(4)}, S=${res.actionIntegralS.toFixed(4)}, drift=${res.noetherInvariantDrift.toFixed(5)}, S_RD=${res.reactionDiffusionEntropy.toFixed(3)}).`,
      );
    }

    case 'BIO_NODE': {
      const zone = inst.args[0] || 'core';
      const primeIdx = Math.max(1, Math.min(33, Math.floor(resolveNumeric(inst.args[1] ?? '1', next.variables))));
      const cue = inst.args.slice(2).join(' ') || zone;
      const rune = RUNES[primeIdx - 1] ?? RUNES[0];
      next.persistedRegisters[`BIO_NODE_${zone.toUpperCase()}`] =
        `p=${rune.prime}:${rune.frequencyHz}Hz:${rune.phoneme}:${cue}`;
      return ok(
        `BIO_NODE [${zone}] vinculado a ${rune.glyph} (p=${rune.prime}, ${rune.frequencyHz}Hz, ${rune.phoneme}) · cue="${cue}".`,
      );
    }

    case 'FRAME_SEQ': {
      const rawPreset = (inst.args[0] || 'toroidal_dome').toLowerCase();
      const preset: LivingMorphPreset =
        rawPreset === 'avatar_humanoid' || rawPreset === 'ocean_creature' || rawPreset === 'harmonic_reactor' || rawPreset === 'toroidal_dome'
          ? rawPreset
          : 'toroidal_dome';
      const cue = inst.args.slice(1).join(' ');
      next.livingSequence = preset;
      next.persistedRegisters['LIVING_SEQ'] = cue ? `${preset}:${cue}` : preset;
      return ok(`Secuencia viva activada: ${preset}${cue ? ` (cue="${cue}")` : ''}.`);
    }

    case 'GUARD_CUT': {
      const targetSourceId = inst.args[0] || 'CAM_1';
      const readyState = Math.floor(resolveNumeric(inst.args[1] ?? '4', next.variables));
      const fallbackRaw = inst.args[2] ?? '0';
      const hasFallbackPlate = fallbackRaw === '1' || fallbackRaw.toLowerCase() === 'true';
      const activeAudioBuses = inst.args.slice(3).length > 0 ? inst.args.slice(3) : ['PGM_MAIN'];
      const guard = formalLogicGuard({
        targetSourceId,
        videoReadyState: Number.isFinite(readyState) ? readyState : 0,
        hasFallbackPlate,
        activeAudioBuses,
      });
      next.lastGuardValid = guard.valid;
      next.lastGuardReason = guard.reason ?? `CUT_OK:${targetSourceId}:mask=0x${guard.audioBusMask33.toString(16)}`;
      if (!guard.valid) {
        return fail(`SMT_BROADCAST_GUARD: ${guard.reason ?? 'Transición bloqueada'}`);
      }
      return ok(
        `GUARD_CUT aprobado sobre "${targetSourceId}" (readyState=${readyState}, fallback=${hasFallbackPlate}, mask33=0x${guard.audioBusMask33.toString(16)}).`,
      );
    }

    case 'MERKLE_SEAL': {
      const channel = inst.args[0] || 'PGM_AIR';
      const rawPayload = inst.args.slice(1).join(' ') || `tick_${next.clockTicks}`;
      const payload = Object.prototype.hasOwnProperty.call(next.variables, rawPayload)
        ? String(next.variables[rawPayload])
        : rawPayload;
      const leaf = appendMerkleBroadcastEvent(next.merkleLedger, `${channel}:${payload}`, 1700000000000 + next.clockTicks * 1000);
      next.persistedRegisters['MERKLE_ROOT'] = next.merkleLedger.merkleRootHex;
      return ok(
        `MERKLE_SEAL #${leaf.index} [${channel}] leaf=${leaf.leafHash.slice(0, 12)}… root=${next.merkleLedger.merkleRootHex.slice(0, 12)}….`,
      );
    }

    case 'CUBE_6F': {
      const id = inst.args[0] || `cube6f_${next.clockTicks}`;
      const tokenBit = Math.max(0, Math.min(32, Math.floor(resolveNumeric(inst.args[1] ?? '0', next.variables))));
      let c = createCube6F(id);
      c = setCubeFaceBit33(c, 0, tokenBit, true);
      c = setCubeFaceBit33(c, 4, tokenBit, true); // Face 4: SMT truth proof bit
      next.cube6F = c;
      next.persistedRegisters['CUBE_6F_CID'] = c.immutableCidSha256;
      return ok(
        `CUBE_6F "${c.id}" (198 bits / 25 B / 99 QPSK Z4): Gödel=${c.godelSignature}, CID=${c.immutableCidSha256.slice(0, 16)}….`,
      );
    }

    case 'RAY_CAST': {
      if (!next.cube6F) {
        next.cube6F = createCube6F(`cube6f_${next.clockTicks}`);
      }
      if (!next.soaBuffer) {
        next.soaBuffer = createSoABuffer(16);
        packToSoABuffer(next.soaBuffer, 0, 0, 0, 1.5, 0.5, 0.5, 0.9, 1);
      }
      const ox = resolveNumeric(inst.args[0] ?? '0', next.variables);
      const oy = resolveNumeric(inst.args[1] ?? '0', next.variables);
      const oz = resolveNumeric(inst.args[2] ?? '0', next.variables);
      const dx = resolveNumeric(inst.args[3] ?? '0', next.variables);
      const dy = resolveNumeric(inst.args[4] ?? '0', next.variables);
      const dz = resolveNumeric(inst.args[5] ?? '1', next.variables);
      next.cube6F = raycastCubeAndTriggerSolidity(next.cube6F, next.soaBuffer, [ox, oy, oz], [dx, dy, dz]);
      const hit = next.cube6F.lastRaycastHit;
      return ok(
        hit?.hit
          ? `RAY_CAST impacto slot #${hit.slotIndex} (d=${hit.distance}m), Solidity ABI=${next.cube6F.lastSolidityCall?.abiSelectorHex ?? 'none'}.`
          : `RAY_CAST sin impacto desde (${ox}, ${oy}, ${oz}).`,
      );
    }

    case 'CHAIN_TX': {
      if (!next.cube6F) {
        next.cube6F = createCube6F(`cube6f_${next.clockTicks}`);
      }
      next.cube6F = setCubeFaceBit33(next.cube6F, 3, next.clockTicks % 33, true);
      next.cube6F = setCubeFaceBit33(next.cube6F, 5, next.clockTicks % 33, true);
      const method = inst.args[0] || 'anchorState(bytes32)';
      next.persistedRegisters['CHAIN_TX_CID'] = next.cube6F.immutableCidSha256;
      return ok(
        `CHAIN_TX "${method}" anclado en Cube6F CID=${next.cube6F.immutableCidSha256.slice(0, 16)}… (Gödel=${next.cube6F.godelSignature}).`,
      );
    }

    case 'CAUCHY_MAT': {
      const mode = (inst.args[0] ?? '').toUpperCase();
      if (mode === 'STEP') {
        const E = resolveNumeric(inst.args[1] ?? '45', next.variables);
        const eta = resolveNumeric(inst.args[2] ?? '1.2', next.variables);
        const dt = resolveNumeric(inst.args[3] ?? '0.016', next.variables);
        if (!Number.isFinite(E) || !Number.isFinite(eta) || !Number.isFinite(dt) || dt <= 0) {
          return fail('SMT_CAUCHY_JACOBIAN: parámetros inválidos en CAUCHY_MAT STEP.');
        }
        const stepped = stepKelvinVoigtMat3(next.cauchyF, identityMat3(), dt, E, eta);
        const guard = verifyAndClampCauchyMat3(stepped);
        if (!guard.valid) {
          return fail(`SMT_CAUCHY_JACOBIAN: ${guard.reason ?? 'Tensor inválido.'}`);
        }
        next.cauchyF = guard.clamped;
        next.cauchyDetF = guard.detF;
        if (next.hybridAtlas) {
          next.hybridAtlas.cauchyF = guard.clamped;
        }
        return ok(
          `Kelvin-Voigt STEP(E=${E}, η=${eta}, dt=${dt}): det(F)=${guard.detF.toFixed(4)}, ||F-I||=${guard.deviatoricStress.toFixed(4)}.`,
        );
      }

      const nums = inst.args.map((a) => resolveNumeric(a, next.variables));
      let rawMat: Mat3;
      if (nums.length >= 9 && nums.slice(0, 9).every((v) => Number.isFinite(v))) {
        rawMat = [
          nums[0], nums[1], nums[2],
          nums[3], nums[4], nums[5],
          nums[6], nums[7], nums[8],
        ];
      } else {
        const sx = Number.isFinite(nums[0]) ? nums[0] : 1;
        const sy = Number.isFinite(nums[1]) ? nums[1] : sx;
        const sz = Number.isFinite(nums[2]) ? nums[2] : sx;
        rawMat = [sx, 0, 0, 0, sy, 0, 0, 0, sz];
      }
      const guard = verifyAndClampCauchyMat3(rawMat);
      if (!guard.valid) {
        return fail(`SMT_CAUCHY_JACOBIAN: ${guard.reason ?? 'det(F) <= 0.05.'}`);
      }
      next.cauchyF = guard.clamped;
      next.cauchyDetF = guard.detF;
      if (next.hybridAtlas) {
        next.hybridAtlas.cauchyF = guard.clamped;
      }
      return ok(
        `CAUCHY_MAT verificado por SMT: det(F)=${guard.detF.toFixed(4)}, ||F||_F=${guard.frobeniusNorm.toFixed(4)}.`,
      );
    }

    case 'SPLAT_HYBRID': {
      const count = Math.round(resolveNumeric(inst.args[0] ?? '64', next.variables));
      const radius = resolveNumeric(inst.args[1] ?? '1.1', next.variables);
      if (!Number.isFinite(count) || count < 1 || count > 4096 || !Number.isFinite(radius) || radius <= 0) {
        return fail(`SMT_MEM_BOUNDS: SPLAT_HYBRID count=${count} o radio inválido.`);
      }
      const atlas = createHybridCellAtlas(count);
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      const pts = Array.from({ length: count }, (_, idx) => {
        const y = 1 - (idx / Math.max(1, count - 1)) * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y)) * radius;
        const theta = goldenAngle * idx;
        return {
          x: Math.cos(theta) * r,
          y: y * radius * 0.8 + 0.9,
          z: Math.sin(theta) * r,
          intensity: 0.45 + 0.55 * ((idx % 11) / 10),
        };
      });
      populateHybridCellsFromLidar(atlas, pts, next.cauchyF);
      next.hybridAtlas = atlas;
      return ok(
        `SPLAT_HYBRID inicializado: ${atlas.activeCount} celdas (${atlas.buffer.byteLength} B @ 28 B/celda Zero-GC, Light Field 6-caras + Splatting 3D).`,
      );
    }

    case 'RIG_24': {
      const walkSpeed = resolveNumeric(inst.args[0] ?? '1.4', next.variables);
      const dt = resolveNumeric(inst.args[1] ?? '0.016', next.variables);
      const armSwing = resolveNumeric(inst.args[2] ?? '0.48', next.variables);
      if (!Number.isFinite(walkSpeed) || !Number.isFinite(dt) || dt <= 0 || dt > 0.25) {
        return fail(`SMT_PHYSICS_STABILITY: RIG_24 dt=${dt} o velocidad inválidos.`);
      }
      if (!next.rig24) {
        next.rig24 = createProceduralRig24(walkSpeed, Number.isFinite(armSwing) ? armSwing : 0.48);
      } else {
        next.rig24.walkSpeed = walkSpeed;
        if (Number.isFinite(armSwing)) next.rig24.armSwingAmp = armSwing;
        stepProceduralRig24(next.rig24, dt);
      }
      if (next.hybridAtlas) {
        projectRig24ToHybridAtlas(next.rig24, next.hybridAtlas);
      }
      const pelvisY = next.rig24.bonePositions[1];
      return ok(
        `RIG_24 integrado (24 huesos): fase=${next.rig24.phase.toFixed(3)} rad, pelvisY=${pelvisY.toFixed(4)}m.`,
      );
    }

    case 'RIG_SPEAK': {
      const energy = resolveNumeric(inst.args[0] ?? '0.75', next.variables);
      const formant = resolveNumeric(inst.args[1] ?? '0.5', next.variables);
      const dt = resolveNumeric(inst.args[2] ?? '0.016', next.variables);
      if (!Number.isFinite(energy) || energy < 0 || energy > 1 || !Number.isFinite(formant) || formant < 0 || formant > 1 || !Number.isFinite(dt) || dt <= 0 || dt > 0.25) {
        return fail('SMT_PHYSICS_STABILITY: RIG_SPEAK exige energy ∈ [0,1], formant ∈ [0,1], dt ∈ (0, 0.25].');
      }
      if (!next.rig24) {
        next.rig24 = createProceduralRig24(0.8, 0.35);
      }
      next.rig24.vocalEnergy = energy;
      next.rig24.vocalFormant = formant;
      stepProceduralRig24(next.rig24, dt);
      return ok(
        `RIG_SPEAK labial amortiguado: energía=${energy.toFixed(2)}, jaw=${next.rig24.jawOpenAngle.toFixed(4)}m, spread=${next.rig24.lipSpread.toFixed(3)}.`,
      );
    }

    case 'TORIC_CAM': {
      const azimuth = resolveNumeric(inst.args[0] ?? '0.52', next.variables);
      const fov = resolveNumeric(inst.args[1] ?? '42', next.variables);
      const safetyR = resolveNumeric(inst.args[2] ?? '1.65', next.variables);
      if (!Number.isFinite(azimuth) || !Number.isFinite(fov) || fov < 20 || fov > 95 || !Number.isFinite(safetyR) || safetyR <= 0) {
        return fail('SMT_SAFE_BOUND: TORIC_CAM exige fov ∈ [20..95] y radio de seguridad > 0.');
      }
      const subjA: [number, number, number] = next.rig24
        ? [next.rig24.bonePositions[0], next.rig24.bonePositions[1], next.rig24.bonePositions[2]]
        : [-0.6, 0.9, 0];
      const subjB: [number, number, number] = [0.6, 1.0, 0];
      const solved = solveToricCameraComposition(subjA, subjB, azimuth, fov, safetyR);
      next.kalmanCam = stepKalmanCameraFilter(
        next.kalmanCam,
        [solved.position[0], solved.position[1], solved.position[2], solved.yawDeg, solved.pitchDeg, solved.fov],
        solved.target,
      );
      next.camera6Dof = {
        x: Number(next.kalmanCam.x[0].toFixed(3)),
        y: Number(next.kalmanCam.x[1].toFixed(3)),
        z: Number(next.kalmanCam.x[2].toFixed(3)),
        yawDeg: Number(next.kalmanCam.x[3].toFixed(2)),
        pitchDeg: Number(next.kalmanCam.x[4].toFixed(2)),
        fov: Number(next.kalmanCam.x[5].toFixed(1)),
      };
      return ok(
        `TORIC_CAM + Kalman 6-DoF: pos=(${next.camera6Dof.x},${next.camera6Dof.y},${next.camera6Dof.z}), dist=${solved.toricDistance}m.`,
      );
    }

    case 'TIMELINE_KEY': {
      const mode = (inst.args[0] ?? '').toUpperCase();
      if (mode === 'SEEK') {
        const targetT = resolveNumeric(inst.args[1] ?? '0', next.variables);
        const sought = next.timeline.seekBidirectional(Number.isFinite(targetT) ? targetT : 0);
        if (!sought) {
          return fail('TIMELINE_KEY SEEK requiere al menos 1 keyframe capturado.');
        }
        next.cauchyF = sought.cauchyF;
        next.cauchyDetF = verifyAndClampCauchyMat3(sought.cauchyF).detF;
        next.kalmanCam = {
          ...next.kalmanCam,
          viewMatrix: sought.viewMatrix,
        };
        return ok(
          `Timeline Seek(${sought.timestampSec}s -> ${sought.sceneId}): det(F)=${next.cauchyDetF.toFixed(4)}, ρ=${sought.morphRho.toFixed(3)}.`,
        );
      }
      const tSec = resolveNumeric(inst.args[0] ?? String(next.clockTicks * 0.5), next.variables);
      const sceneId = inst.args[1] || `scene_${next.timeline.keyframes.length}`;
      const kf = next.timeline.captureKeyframe(
        Number.isFinite(tSec) ? tSec : 0,
        sceneId,
        next.cauchyF,
        next.kalmanCam.viewMatrix,
        next.sdfMorph?.rho ?? 1.0,
        next.rig24?.phase ?? 0,
      );
      return ok(
        `TIMELINE_KEY #${kf.index} @${kf.timestampSec}s (${kf.sceneId}) · ${next.timeline.payloadBytesEstimate} B totales (0 B vídeo RAM).`,
      );
    }

    case 'REC_MP4': {
      const jobId = (inst.args[0] || `helix_rec_${next.clockTicks}`).replace(/[^a-zA-Z0-9_-]/g, '');
      const fps = Math.max(15, Math.min(60, Math.round(resolveNumeric(inst.args[1] ?? '30', next.variables) || 30)));
      next.lastRecJobId = jobId;
      next.persistedRegisters['REC_MP4_JOB'] = `${jobId}@${fps}fps`;
      return ok(
        `REC_MP4 preparado: job="${jobId}", ${fps} FPS, WebCodecs H.264 -> /api/mp4-mux.`,
      );
    }

    case 'SDF_MORPH': {
      const rawPhase = (inst.args[0] ?? 'transition').toLowerCase();
      const phase: SdfMorphPhase =
        rawPhase === 'condense' || rawPhase === 'dissolve' || rawPhase === 'transition'
          ? rawPhase
          : 'transition';
      const rho = resolveNumeric(inst.args[1] ?? '0.5', next.variables);
      if (!Number.isFinite(rho) || rho < 0 || rho > 1) {
        return fail(`SMT_GEOM_TOPOLOGY: SDF_MORPH rho=${rho} fuera de [0..1].`);
      }
      const ev = evaluateSdfMorphPhase(phase, rho, next.cauchyF);
      next.sdfMorph = ev;
      next.cauchyF = ev.cauchyF;
      next.cauchyDetF = verifyAndClampCauchyMat3(ev.cauchyF).detF;
      return ok(
        `SDF_MORPH(${ev.phase}, ρ=${ev.rho.toFixed(2)}): Hermite=${ev.hermiteBlend}, curl=${ev.curlAmplitude}, det(F)=${next.cauchyDetF.toFixed(4)}.`,
      );
    }

    case 'ACT_CHOREO': {
      const rawMood = (inst.args[0] ?? 'contemplative').toLowerCase();
      const mood: ChoreographyMood =
        rawMood === 'epic' || rawMood === 'mystic' || rawMood === 'dynamic' || rawMood === 'contemplative'
          ? rawMood
          : 'contemplative';
      const lineText = inst.args.slice(1).join(' ') || 'Secuencia procedural verificada';
      const acts = parseProceduralActs(lineText, mood);
      const act = acts[0];
      next.choreoActs.push(act);
      next.cauchyF = act.targetF;
      next.cauchyDetF = act.detF;
      const env = evaluateActSpeechEnvelope(act, act.durationSec * 0.5);
      if (!next.rig24) {
        next.rig24 = createProceduralRig24(act.gaitSpeed, 0.45);
      }
      next.rig24.walkSpeed = act.gaitSpeed;
      next.rig24.vocalEnergy = env.vocalEnergy;
      next.rig24.vocalFormant = env.vocalFormant;
      stepProceduralRig24(next.rig24, 0.016);
      return ok(
        `ACT_CHOREO[${act.mood}] "${act.text.slice(0, 36)}": ${act.syllables} síl (${act.durationSec}s), det(F)=${act.detF}, f=${act.harmonicFreqHz}Hz.`,
      );
    }

    default:
      return ok(`Opcode simbólico ${op} evaluado en ciclo ${next.clockTicks}.`);
  }
}

export function runHelixProgram(
  instructions: ParsedScriptInstruction[],
  initialState?: HelixVmState,
): { finalState: HelixVmState; finalPc: number } {
  let state = initialState ?? createInitialVmState();
  let pc = 0;
  let guard = 0;
  while (pc < instructions.length && !state.halted && guard <= MAX_VM_EXECUTION_STEPS) {
    const res = stepHelixVmWithPc(state, instructions, pc);
    state = res.nextState;
    pc = res.nextPc;
    guard++;
  }
  return { finalState: state, finalPc: pc };
}

export function generateGoRuntimeCode(
  instructions: ParsedScriptInstruction[],
  cert?: ProofCarryingCertificate,
): string {
  return generateStructuredGoScriptFile(instructions, cert);
}



