import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ProceduralLipSync, VisemeState } from './ProceduralLipSync';
import { ProceduralSkinMaterial } from './ProceduralSkinMaterial';
import { MorphogenesisTransition, BiopixelSdfShape } from './MorphogenesisTransition';
import { AcousticCodeModem, BiopixelCommand } from '../utils/AcousticCodeModem';
import { buscarRunaPorGlifo, RUNAS_33 } from '../data/runas33';
import { PRESETS_INSTRUMENTOS, tocarInstrumento } from '../utils/galdrAudio';
import { GaldrProductionPackage, GaldrScene } from '../types/galdrProduction';
import { buildHelixScriptForScene } from '../services/qOmegaCore';
import { evaluateWeberFechnerFrame, stepNemesisCauchy, computeCauchySpectralTriple } from '../utils/helixPhysics';
import { sha256Hex } from '../utils/helixPcc';
import { verifyHelixScriptWithNativeSmt } from '../utils/helixNativeSmt';

/**
 * EstudioCinematograficoEngine.ts
 * Motor 3D + DSP Audio + Kernel Formal HELIX del Estudio Cinematográfico Procedural de GALDR TV.
 * - Escena Three.js con RoomEnvironment (PMREM), rig de 3 luces cálido/frío y avatar anatómico multicapa.
 * - ProceduralSkinMaterial (SSS + micro-poros + dispersión óptica Cauchy Fraunhofer C/e/g + disolución).
 * - MorphogenesisTransition (18,000 biopíxeles GPU con Curl Noise y objetivos SDF).
 * - ProceduralLipSync (3 bandas FFT Zero-GC) + Auto-Ducking automático del 45% en el MCR.
 * - AcousticCodeModem (FSK ultrasónico de 4 bits) para que la música dirija la escena 3D.
 * - Verificación formal HELIX en vivo: compilación + SMT + Némesis de Cauchy + puerta Weber-Fechner + PCC SHA-256.
 */

export const P33_BASE_HZ = 163516 / 625; // 261.6256 Hz

export type CanonicalCameraPreset =
  | 'CLOSEUP'
  | 'MEDIUM'
  | 'WIDE'
  | 'ORBIT_10D'
  | 'LOW_ANGLE';

export type CameraPresetMode =
  | CanonicalCameraPreset
  | 'primer_plano'
  | 'plano_medio'
  | 'panoramica_runica';

export function normalizeCameraPreset(mode: CameraPresetMode): CanonicalCameraPreset {
  if (mode === 'primer_plano') return 'CLOSEUP';
  if (mode === 'plano_medio') return 'MEDIUM';
  if (mode === 'panoramica_runica') return 'WIDE';
  return mode;
}

export interface RunicChordPayload {
  id: string;
  label: string;
  freqsHz: number[];
  dissolveHex: string;
  coreHex: string;
  viscosity: number;
  morphTarget: number;
  sdfShape: BiopixelSdfShape;
  fskCommand: BiopixelCommand;
}

export interface StudioEngineConfig {
  container: HTMLElement;
  particleCount?: number;
  initialSkinHex?: string;
  initialFresnelHex?: string;
  initialMorph?: number;
  initialTurbulence?: number;
  initialSdf?: BiopixelSdfShape;
  onDuckingChange?: (active: boolean) => void;
  onTelemetry?: (snapshot: StudioTelemetrySnapshot) => void;
}

export interface HelixRuntimeProgram {
  script: string;
  smtStatus: 'VERIFICADO' | 'ADVERTENCIA' | 'RECHAZADO';
  nativeSmt: 'SAT' | 'UNSAT' | 'UNKNOWN';
  godelProduct: string;
  pccHash: string;
  cauchyAbbe: number;
}

export interface StudioTelemetrySnapshot {
  fps: number;
  frameComputeMs: number;
  particleCount: number;
  baseFreqHz: number;
  morphProgress: number;
  turbulence: number;
  sdfShape: BiopixelSdfShape;
  cameraMode: CameraPresetMode;
  viseme: VisemeState;
  duckingPercent: number;
  activeChordLabel: string;
  dissolveHex: string;
  lastModemCommand: BiopixelCommand | null;
  modemPacketCount: number;
  isAudioReady: boolean;
  isContextLost: boolean;
  isSoftwareGl: boolean;
  // Métricas formales del kernel HELIX
  helixSmtStatus: 'VERIFICADO' | 'ADVERTENCIA' | 'RECHAZADO';
  helixNativeSmt: 'SAT' | 'UNSAT' | 'UNKNOWN';
  weberDecision: 'RENDER_FRAME' | 'SKIP_FRAME';
  cauchyAbbe: number;
  nemesisTension: number;
  godelProduct: string;
  helixPccHash: string;
}

interface PhonemeFormant {
  f1: number;
  f2: number;
  f3: number;
  dur: number;
  fric?: boolean;
  noise?: number;
  pause?: boolean;
}

const PHONEME_FORMANTS: Record<string, PhonemeFormant> = {
  a: { f1: 730, f2: 1090, f3: 2440, dur: 0.11 },
  e: { f1: 530, f2: 1840, f3: 2480, dur: 0.10 },
  i: { f1: 270, f2: 2290, f3: 3010, dur: 0.10 },
  o: { f1: 570, f2: 840, f3: 2410, dur: 0.11 },
  u: { f1: 300, f2: 870, f3: 2240, dur: 0.11 },
  æ: { f1: 660, f2: 1720, f3: 2410, dur: 0.11 },
  y: { f1: 320, f2: 1650, f3: 2250, dur: 0.10 },
  s: { f1: 300, f2: 1600, f3: 2600, dur: 0.10, fric: true, noise: 6000 },
  f: { f1: 320, f2: 1200, f3: 2400, dur: 0.09, fric: true, noise: 3800 },
  þ: { f1: 350, f2: 1400, f3: 2500, dur: 0.10, fric: true, noise: 4800 },
  ð: { f1: 350, f2: 1400, f3: 2500, dur: 0.09, fric: true, noise: 4500 },
  h: { f1: 500, f2: 1500, f3: 2500, dur: 0.08, fric: true, noise: 2200 },
  r: { f1: 420, f2: 1300, f3: 1650, dur: 0.08 },
  l: { f1: 380, f2: 1050, f3: 2650, dur: 0.08 },
  m: { f1: 280, f2: 900, f3: 2200, dur: 0.08 },
  n: { f1: 290, f2: 1350, f3: 2450, dur: 0.08 },
  ' ': { f1: 400, f2: 1200, f3: 2400, dur: 0.12, pause: true },
};

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class EstudioCinematograficoEngine {
  private container: HTMLElement;
  public readonly isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRenderTarget: THREE.WebGLRenderTarget;

  // Jerarquía compuesta del Avatar 3D y Escenario 10D
  private studioStageGroup: THREE.Group;
  private avatarGroup: THREE.Group;
  private headGeo: THREE.SphereGeometry;
  private headMesh: THREE.Mesh;
  private browMesh: THREE.Mesh;
  private noseMesh: THREE.Mesh;
  private jawGroup: THREE.Group;
  private mouthRing: THREE.Mesh;
  private upperLipMesh: THREE.Mesh;
  private mouthCavityMesh: THREE.Mesh;
  private leftEyeGroup: THREE.Group;
  private rightEyeGroup: THREE.Group;
  private leftEyelid: THREE.Mesh;
  private rightEyelid: THREE.Mesh;
  private neckMesh: THREE.Mesh;
  private collarMesh: THREE.Mesh;
  private mantleMesh: THREE.Mesh;
  private runicRingMesh: THREE.Mesh;
  private outerRunicRingMesh: THREE.Mesh;
  private armorMaterial: THREE.MeshStandardMaterial;
  private scleraMaterial: THREE.MeshStandardMaterial;
  private irisMaterial: THREE.MeshStandardMaterial;
  private pupilMaterial: THREE.MeshStandardMaterial;
  private corneaMaterial: THREE.MeshPhysicalMaterial;
  private oralCavityMaterial: THREE.MeshStandardMaterial;
  private stageFloorMaterial: THREE.MeshStandardMaterial;
  private ringMaterial: THREE.MeshStandardMaterial;
  private outerRingMaterial: THREE.MeshStandardMaterial;

  // Shaders y partículas
  private skinMaterial: ProceduralSkinMaterial;
  private morphogenesis: MorphogenesisTransition;

  // Estado cinemático y de morfología (cero alocaciones en bucle)
  private morphTarget = 0.22;
  private morphCurrent = 0.22;
  private turbulence = 1.1;
  private dissolveHex = '#00f0ff';
  private activeChordLabel = 'Base P₃₃ · 261.6256 Hz';
  private cameraMode: CameraPresetMode = 'primer_plano';
  private dragOrbit = { active: false, lastX: 0, yaw: 0 };
  private walkWaveImpulse = 0;

  // Estado Formal del Kernel HELIX
  private helixProgram: HelixRuntimeProgram;
  private nemesisTension = 0.28;
  private prevWeberMetric = 0.22;
  private weberDecision: 'RENDER_FRAME' | 'SKIP_FRAME' = 'RENDER_FRAME';
  private cauchyTriple = computeCauchySpectralTriple(1.471881, 0.0210, 0.00012);

  // Web Audio + LipSync + Módem Acústico FSK
  private audioCtx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicBusGain: GainNode | null = null;
  private voiceBusGain: GainNode | null = null;
  private rockDriveCurve: Float32Array<ArrayBuffer> | null = null;
  private broadcastAudioDest: MediaStreamAudioDestinationNode | null = null;
  public lipSync: ProceduralLipSync | null = null;
  private acousticModem: AcousticCodeModem | null = null;
  private musicAnalyser: AnalyserNode | null = null;
  private musicFreqData: Uint8Array<ArrayBuffer> | null = null;
  private duckingPercent = 0;
  private speechTimers: number[] = [];
  private productionTimers: number[] = [];
  private isProductionPlaying = false;
  private onDuckingChange?: (active: boolean) => void;

  // Ciclo de vida y telemetría
  private resizeObserver: ResizeObserver;
  private frameId = 0;
  private isDisposed = false;
  private isContextLost = false;
  private lastTickTime = performance.now();
  private lastTelemetryEmit = 0;
  private fpsSmoothed = 60;
  private computeMsSmoothed = 0.24;
  private onTelemetry?: (snapshot: StudioTelemetrySnapshot) => void;

  // Event listeners guardados para limpieza exacta
  private handlePointerDownBound: (e: PointerEvent) => void;
  private handlePointerUpBound: () => void;
  private handlePointerMoveBound: (e: PointerEvent) => void;
  private handleContextLostBound: (e: Event) => void;
  private handleContextRestoredBound: () => void;

  constructor(config: StudioEngineConfig) {
    this.container = config.container;
    this.onTelemetry = config.onTelemetry;
    this.onDuckingChange = config.onDuckingChange;
    this.morphTarget = config.initialMorph ?? 0.22;
    this.morphCurrent = this.morphTarget;
    this.turbulence = config.initialTurbulence ?? 1.1;
    this.dissolveHex = config.initialFresnelHex ?? '#00f0ff';

    this.isSoftwareGl = detectSoftwareWebGL();

    // Compilar kernel HELIX inicial para la escena del estudio
    this.helixProgram = this.compileStudioHelixState('Estudio_10D_Base', ['ᚠ', 'ᚸ'], this.turbulence, this.morphTarget);

    // 1. Configurar Renderer PBR
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(320, this.container.clientWidth || 640);
    const height = Math.max(240, this.container.clientHeight || 400);
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.cursor = 'grab';

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // 2. Escena, Niebla de Horizonte y Entorno de Estudio (PMREM + RoomEnvironment)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#05080f');
    this.scene.fog = new THREE.FogExp2('#05080f', 0.085);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmremGenerator.dispose();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.set(0, 0.08, 4.1);

    // 3. Rig de Iluminación de 3 Puntos (Cálido Key + Frío Sky/Ground + Rim Galdr)
    const hemiLight = new THREE.HemisphereLight(0x88ccff, 0x1e130c, 0.72);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1de, 1.85);
    keyLight.position.set(2.8, 3.4, 3.6);
    if (!this.isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2.5;
      keyLight.shadow.camera.right = 2.5;
      keyLight.shadow.camera.top = 2.5;
      keyLight.shadow.camera.bottom = -2.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x00f0ff, 1.55);
    rimLight.position.set(-3.0, 1.6, -2.5);
    this.scene.add(rimLight);

    const warmBackFill = new THREE.PointLight(0xff8c42, 1.1, 10, 1.8);
    warmBackFill.position.set(1.8, -0.4, -2.1);
    this.scene.add(warmBackFill);

    // 4. Material PBR de Piel SSS con Dispersión de Cauchy y aura Fresnel cian (#00f0ff)
    this.skinMaterial = new ProceduralSkinMaterial({
      baseColor: config.initialSkinHex ?? '#d8a48f',
      subsurfaceColor: '#c84b31',
      fresnelTint: this.dissolveHex,
      roughness: 0.56,
      metalness: 0.04,
      dissolveBounds: [-1.15, 1.15],
    });
    this.skinMaterial.updateUniforms({
      morphProgress: this.morphCurrent,
      viscosity: this.turbulence,
    });

    // Materiales anatómicos y de estudio de alta fidelidad
    this.armorMaterial = new THREE.MeshStandardMaterial({
      color: '#16202d',
      roughness: 0.26,
      metalness: 0.85,
      envMapIntensity: 1.3,
    });
    this.scleraMaterial = new THREE.MeshStandardMaterial({
      color: '#e9e4dc',
      roughness: 0.22,
      metalness: 0.02,
      envMapIntensity: 0.9,
    });
    this.irisMaterial = new THREE.MeshStandardMaterial({
      color: '#1b5f70',
      roughness: 0.18,
      metalness: 0.12,
      emissive: new THREE.Color('#006b7a'),
      emissiveIntensity: 0.36,
    });
    this.pupilMaterial = new THREE.MeshStandardMaterial({
      color: '#04060a',
      roughness: 0.08,
      metalness: 0.05,
    });
    this.corneaMaterial = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.03,
      metalness: 0.0,
      transmission: this.isSoftwareGl ? 0 : 0.88,
      transparent: true,
      opacity: 0.38,
      ior: 1.4,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.2,
    });
    this.oralCavityMaterial = new THREE.MeshStandardMaterial({
      color: '#21090c',
      roughness: 0.72,
      metalness: 0.0,
    });
    this.stageFloorMaterial = new THREE.MeshStandardMaterial({
      color: '#080e1a',
      roughness: 0.24,
      metalness: 0.76,
      envMapIntensity: 1.1,
    });
    this.ringMaterial = new THREE.MeshStandardMaterial({
      color: this.dissolveHex,
      roughness: 0.24,
      metalness: 0.9,
      emissive: new THREE.Color(this.dissolveHex),
      emissiveIntensity: 0.48,
    });
    this.outerRingMaterial = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      roughness: 0.32,
      metalness: 0.88,
      emissive: new THREE.Color('#9a5b08'),
      emissiveIntensity: 0.26,
    });

    // 4b. Escenario físico del Estudio 10D (pedestal reflectante + anillo de suelo)
    this.studioStageGroup = new THREE.Group();
    const floorGeo = new THREE.CylinderGeometry(3.4, 3.6, 0.14, 64);
    const floorMesh = new THREE.Mesh(floorGeo, this.stageFloorMaterial);
    floorMesh.position.set(0, -1.64, -0.15);
    floorMesh.receiveShadow = !this.isSoftwareGl;
    this.studioStageGroup.add(floorMesh);

    const floorRingGeo = new THREE.TorusGeometry(2.15, 0.015, 10, 72);
    floorRingGeo.rotateX(Math.PI * 0.5);
    const floorRingMesh = new THREE.Mesh(floorRingGeo, this.ringMaterial);
    floorRingMesh.position.set(0, -1.56, -0.15);
    this.studioStageGroup.add(floorRingMesh);
    this.scene.add(this.studioStageGroup);

    // 5. Ensamblaje Compuesto del Avatar 3D (anatomía multicapa + contraste PBR)
    this.avatarGroup = new THREE.Group();
    this.scene.add(this.avatarGroup);

    // 5a. Cráneo y rostro principal
    this.headGeo = new THREE.SphereGeometry(0.76, 48, 40);
    this.headGeo.scale(0.84, 1.12, 0.92);
    this.headMesh = new THREE.Mesh(this.headGeo, this.skinMaterial);
    this.headMesh.position.set(0, 0.12, 0);
    this.headMesh.castShadow = !this.isSoftwareGl;
    this.headMesh.receiveShadow = !this.isSoftwareGl;
    this.avatarGroup.add(this.headMesh);

    // 5a-2. Pómulos (arcos cigomáticos) y Orejas con SSS translúcido
    const cheekGeo = new THREE.SphereGeometry(0.22, 20, 16);
    cheekGeo.scale(1.15, 0.72, 0.85);
    const leftCheek = new THREE.Mesh(cheekGeo, this.skinMaterial);
    leftCheek.position.set(-0.34, 0.02, 0.48);
    const rightCheek = new THREE.Mesh(cheekGeo, this.skinMaterial);
    rightCheek.position.set(0.34, 0.02, 0.48);
    this.avatarGroup.add(leftCheek, rightCheek);

    const earGeo = new THREE.TorusGeometry(0.14, 0.055, 12, 24);
    earGeo.scale(0.65, 1.25, 0.65);
    const leftEar = new THREE.Mesh(earGeo, this.skinMaterial);
    leftEar.position.set(-0.63, 0.08, -0.02);
    leftEar.rotation.y = -0.28;
    const rightEar = new THREE.Mesh(earGeo, this.skinMaterial);
    rightEar.position.set(0.63, 0.08, -0.02);
    rightEar.rotation.y = 0.28;
    this.avatarGroup.add(leftEar, rightEar);

    // 5b. Arco superciliar (Brow Ridge)
    const browGeo = new THREE.CapsuleGeometry(0.11, 0.42, 8, 16);
    browGeo.rotateZ(Math.PI * 0.5);
    browGeo.scale(1.0, 0.62, 0.72);
    this.browMesh = new THREE.Mesh(browGeo, this.skinMaterial);
    this.browMesh.position.set(0, 0.31, 0.56);
    this.avatarGroup.add(this.browMesh);

    // 5c. Puente nasal esculpido
    const noseGeo = new THREE.ConeGeometry(0.105, 0.39, 18);
    noseGeo.rotateX(Math.PI * 0.14);
    noseGeo.scale(0.72, 1.0, 0.92);
    this.noseMesh = new THREE.Mesh(noseGeo, this.skinMaterial);
    this.noseMesh.position.set(0, 0.04, 0.68);
    this.avatarGroup.add(this.noseMesh);

    // 5d. Ojos multicapa hiperrealistas (esclerótica + iris + pupila + córnea + párpado)
    const buildEyeRig = (sideX: number): { group: THREE.Group; eyelid: THREE.Mesh } => {
      const group = new THREE.Group();
      group.position.set(sideX, 0.21, 0.59);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.092, 24, 18), this.scleraMaterial);
      const iris = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.014, 24), this.irisMaterial);
      iris.rotation.x = Math.PI * 0.5;
      iris.position.z = 0.083;

      const pupil = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.016, 20), this.pupilMaterial);
      pupil.rotation.x = Math.PI * 0.5;
      pupil.position.z = 0.085;

      const cornea = new THREE.Mesh(new THREE.SphereGeometry(0.095, 24, 18), this.corneaMaterial);
      group.add(sclera, iris, pupil, cornea);

      const lidGeo = new THREE.SphereGeometry(0.101, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52);
      const eyelid = new THREE.Mesh(lidGeo, this.skinMaterial);
      eyelid.position.set(sideX, 0.215, 0.59);
      eyelid.rotation.x = -Math.PI * 0.38;

      this.avatarGroup.add(group, eyelid);
      return { group, eyelid };
    };

    const leftRig = buildEyeRig(-0.22);
    const rightRig = buildEyeRig(0.22);
    this.leftEyeGroup = leftRig.group;
    this.rightEyeGroup = rightRig.group;
    this.leftEyelid = leftRig.eyelid;
    this.rightEyelid = rightRig.eyelid;

    // 5e. Mandíbula articulada + Labios + Cavidad Oral Oscura (Lip-Sync 3 bandas)
    const upperLipGeo = new THREE.CapsuleGeometry(0.024, 0.17, 8, 16);
    upperLipGeo.rotateZ(Math.PI * 0.5);
    this.upperLipMesh = new THREE.Mesh(upperLipGeo, this.skinMaterial);
    this.upperLipMesh.position.set(0, -0.24, 0.72);
    this.avatarGroup.add(this.upperLipMesh);

    const cavityGeo = new THREE.SphereGeometry(0.11, 18, 14);
    cavityGeo.scale(1.25, 0.65, 0.5);
    this.mouthCavityMesh = new THREE.Mesh(cavityGeo, this.oralCavityMaterial);
    this.mouthCavityMesh.position.set(0, -0.285, 0.65);
    this.avatarGroup.add(this.mouthCavityMesh);

    this.jawGroup = new THREE.Group();
    this.jawGroup.position.set(0, -0.32, 0.38);
    const jawGeo = new THREE.SphereGeometry(0.45, 32, 24);
    jawGeo.scale(0.90, 0.68, 0.92);
    const jawMesh = new THREE.Mesh(jawGeo, this.skinMaterial);
    jawMesh.position.set(0, -0.14, 0.05);
    this.jawGroup.add(jawMesh);

    const chinGeo = new THREE.SphereGeometry(0.14, 18, 14);
    chinGeo.scale(1.1, 0.85, 0.9);
    const chinMesh = new THREE.Mesh(chinGeo, this.skinMaterial);
    chinMesh.position.set(0, -0.28, 0.34);
    this.jawGroup.add(chinMesh);

    const lipGeo = new THREE.TorusGeometry(0.125, 0.031, 14, 30);
    lipGeo.scale(1.22, 0.52, 0.8);
    this.mouthRing = new THREE.Mesh(lipGeo, this.skinMaterial);
    this.mouthRing.position.set(0, 0.03, 0.36);
    this.jawGroup.add(this.mouthRing);
    this.avatarGroup.add(this.jawGroup);

    // 5f. Cuello + Collar Rúnico + Manto de Hombros + Doble Halo Astrolabio Rúnico
    const neckGeo = new THREE.CylinderGeometry(0.30, 0.36, 0.62, 24);
    this.neckMesh = new THREE.Mesh(neckGeo, this.skinMaterial);
    this.neckMesh.position.set(0, -0.86, -0.06);
    this.avatarGroup.add(this.neckMesh);

    const collarGeo = new THREE.TorusGeometry(0.42, 0.075, 16, 40);
    collarGeo.rotateX(Math.PI * 0.48);
    this.collarMesh = new THREE.Mesh(collarGeo, this.armorMaterial);
    this.collarMesh.position.set(0, -1.04, -0.04);
    this.avatarGroup.add(this.collarMesh);

    const mantleGeo = new THREE.CylinderGeometry(0.48, 0.96, 0.52, 32);
    mantleGeo.scale(1.25, 1.0, 0.72);
    this.mantleMesh = new THREE.Mesh(mantleGeo, this.armorMaterial);
    this.mantleMesh.position.set(0, -1.30, -0.08);
    this.avatarGroup.add(this.mantleMesh);

    const haloGeo = new THREE.TorusGeometry(1.38, 0.015, 10, 80);
    this.runicRingMesh = new THREE.Mesh(haloGeo, this.ringMaterial);
    this.runicRingMesh.position.set(0, 0.05, -0.45);
    this.avatarGroup.add(this.runicRingMesh);

    const outerHaloGeo = new THREE.TorusGeometry(1.68, 0.010, 8, 88);
    this.outerRunicRingMesh = new THREE.Mesh(outerHaloGeo, this.outerRingMaterial);
    this.outerRunicRingMesh.position.set(0, 0.05, -0.58);
    this.outerRunicRingMesh.rotation.y = 0.22;
    this.avatarGroup.add(this.outerRunicRingMesh);

    // 6. Sistema GPU de 18,000 Biopíxeles (MorphogenesisTransition)
    const targetParticles = config.particleCount ?? (this.isSoftwareGl ? 4500 : 18000);
    this.morphogenesis = new MorphogenesisTransition(this.headGeo, {
      particleCount: targetParticles,
      edgeColor: this.dissolveHex,
      coreColor: this.dissolveHex,
      initialShape: config.initialSdf ?? 'runa_gar',
      turbulence: this.turbulence,
    });
    this.avatarGroup.add(this.morphogenesis.points);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 7. Interacción orbital directa sobre el lienzo WebGL + Resiliencia de contexto
    this.handlePointerDownBound = (e: PointerEvent) => {
      this.dragOrbit.active = true;
      this.dragOrbit.lastX = e.clientX;
      this.renderer.domElement.style.cursor = 'grabbing';
    };
    this.handlePointerUpBound = () => {
      this.dragOrbit.active = false;
      this.renderer.domElement.style.cursor = 'grab';
    };
    this.handlePointerMoveBound = (e: PointerEvent) => {
      if (!this.dragOrbit.active) return;
      const dx = e.clientX - this.dragOrbit.lastX;
      this.dragOrbit.lastX = e.clientX;
      this.dragOrbit.yaw = THREE.MathUtils.clamp(this.dragOrbit.yaw + dx * 0.008, -1.45, 1.45);
    };
    this.handleContextLostBound = (e: Event) => {
      e.preventDefault();
      this.isContextLost = true;
      window.cancelAnimationFrame(this.frameId);
      window.clearTimeout(this.frameId);
    };
    this.handleContextRestoredBound = () => {
      this.isContextLost = false;
      this.lastTickTime = performance.now();
      this.scheduleNextTick();
    };

    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDownBound);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestoredBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    window.addEventListener('pointermove', this.handlePointerMoveBound);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Iniciar ciclo a 60 FPS (con pacing seguro en software WebGL)
    this.lastTickTime = performance.now();
    this.scheduleNextTick();
  }

  private compileStudioHelixState(
    sceneTitle: string,
    runeGlyphs: string[],
    viscosity: number,
    cauchyTension: number,
  ): HelixRuntimeProgram {
    const compiled = buildHelixScriptForScene({
      sceneTitle,
      runeGlyphs,
      viscosity,
      cauchyTension,
    });
    const native = verifyHelixScriptWithNativeSmt(compiled.script, 'ESTUDIO_10D');
    return {
      script: compiled.script,
      smtStatus: compiled.smtStatus,
      nativeSmt: native.status,
      godelProduct: compiled.godelProduct,
      pccHash: sha256Hex(compiled.script),
      cauchyAbbe: this.cauchyTriple.abbeEstimate,
    };
  }

  public getCurrentHelixProgram(): HelixRuntimeProgram {
    return this.helixProgram;
  }

  public handleResize(): void {
    if (this.isDisposed) return;
    const w = Math.max(320, this.container.clientWidth || 640);
    const h = Math.max(240, this.container.clientHeight || 400);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  /**
   * Inicializa o reanuda el motor Web Audio (Formantes + Tagelharpa + LipSync + Módem FSK).
   */
  public ensureAudioEngine(): AudioContext {
    if (!this.audioCtx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtor();

      this.masterGain = this.audioCtx.createGain();
      this.masterGain.gain.value = 0.88;

      this.musicBusGain = this.audioCtx.createGain();
      this.musicBusGain.gain.value = 0.72;

      this.voiceBusGain = this.audioCtx.createGain();
      this.voiceBusGain.gain.value = 0.95;

      this.lipSync = new ProceduralLipSync(this.audioCtx, {
        fftSize: 512,
        attackSpeed: 0.45,
        releaseSpeed: 0.2,
        noiseGate: 0.05,
        gainMultiplier: 1.7,
        onDuckingChange: this.onDuckingChange,
      });

      this.musicAnalyser = this.audioCtx.createAnalyser();
      this.musicAnalyser.fftSize = 256;
      this.musicAnalyser.smoothingTimeConstant = 0.7;
      this.musicFreqData = new Uint8Array(new ArrayBuffer(this.musicAnalyser.frequencyBinCount));

      // Módem Acústico FSK de 4 bits acoplado al bus musical
      this.acousticModem = new AcousticCodeModem(this.audioCtx, {
        carrierGain: 0.045,
        threshold: 42,
      });

      const lipNode = this.lipSync.getInputNode();
      if (lipNode) {
        this.voiceBusGain.connect(lipNode);
        lipNode.connect(this.masterGain);
      } else {
        this.voiceBusGain.connect(this.masterGain);
      }

      this.musicBusGain.connect(this.musicAnalyser);
      this.musicAnalyser.connect(this.masterGain);
      this.acousticModem.attachToMusicBus(this.musicBusGain);

      this.masterGain.connect(this.audioCtx.destination);
      this.broadcastAudioDest = this.audioCtx.createMediaStreamDestination();
      this.masterGain.connect(this.broadcastAudioDest);
    }

    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public setMuted(muted: boolean): void {
    if (!this.audioCtx || !this.masterGain) return;
    this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.88, this.audioCtx.currentTime, 0.04);
  }

  public setMorphProgress(value: number): void {
    this.morphTarget = THREE.MathUtils.clamp(value, 0, 1);
  }

  public setTurbulence(value: number): void {
    this.turbulence = THREE.MathUtils.clamp(value, 0.1, 3.0);
  }

  public setSdfShape(shape: BiopixelSdfShape): void {
    this.morphogenesis.setSdfTarget(shape);
    this.nemesisTension = Math.min(1.0, this.nemesisTension + 0.35);
    this.helixProgram = this.compileStudioHelixState(
      `SDF_${shape}`,
      ['ᚠ', 'ᚸ'],
      this.turbulence,
      this.morphTarget,
    );
  }

  public setSkinColor(hex: string): void {
    this.skinMaterial.updateUniforms({ skinColor: hex });
  }

  public setFresnelColor(hex: string): void {
    this.dissolveHex = hex;
    this.skinMaterial.updateUniforms({ fresnelTint: hex });
    this.morphogenesis.update({
      time: performance.now() * 0.001,
      morphProgress: this.morphCurrent,
      voiceEnergy: 0,
      coreColor: hex,
      edgeColor: hex,
    });
    this.ringMaterial.emissive.set(hex);
    this.ringMaterial.color.set(hex);
    this.irisMaterial.emissive.set(hex);
  }

  public setCameraMode(mode: CameraPresetMode): void {
    this.cameraMode = mode;
  }

  public setCameraPreset(mode: CameraPresetMode): void {
    this.setCameraMode(mode);
  }

  public setBiopixelParams(params: {
    shape?: BiopixelSdfShape;
    morphTarget?: number;
    viscosity?: number;
    turbulence?: number;
    coreHex?: string;
    dissolveHex?: string;
  }): void {
    if (params.shape) this.setSdfShape(params.shape);
    if (params.morphTarget !== undefined) this.setMorphProgress(params.morphTarget);
    if (params.turbulence !== undefined) this.setTurbulence(params.turbulence);
    else if (params.viscosity !== undefined) this.setTurbulence(params.viscosity);
    if (params.dissolveHex) this.setFresnelColor(params.dissolveHex);
    if (params.coreHex) this.outerRingMaterial.emissive.set(params.coreHex);
  }

  public getDomCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /**
   * Expone un MediaStream combinado (WebGL 3D + Web Audio) para conectarlo directo al MCR (PGM / PVW).
   */
  public captureBroadcastStream(fps = 30): MediaStream {
    const canvasStream = this.renderer.domElement.captureStream(fps);
    if (this.broadcastAudioDest) {
      this.broadcastAudioDest.stream.getAudioTracks().forEach((track) => {
        canvasStream.addTrack(track);
      });
    }
    return canvasStream;
  }

  /**
   * Dispara síntesis vocal de formantes F1/F2/F3 con Auto-Ducking 45% y Lip-Sync 3D en tiempo real.
   */
  public speakFormantText(text: string, baseHz = 185): number {
    const ctx = this.ensureAudioEngine();
    if (!this.voiceBusGain) return 0;

    this.speechTimers.forEach((id) => window.clearTimeout(id));
    this.speechTimers = [];

    const norm = text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    const now = ctx.currentTime;
    let offset = 0;

    const glottal = ctx.createOscillator();
    glottal.type = 'sawtooth';
    glottal.frequency.setValueAtTime(baseHz, now);

    const vibrato = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vibrato.frequency.value = 5.4;
    vibGain.gain.value = 3.2;
    vibrato.connect(vibGain);
    vibGain.connect(glottal.frequency);

    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.Q.value = 6;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.Q.value = 8;
    const f3 = ctx.createBiquadFilter(); f3.type = 'bandpass'; f3.Q.value = 10;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);

    glottal.connect(f1); glottal.connect(f2); glottal.connect(f3);
    f1.connect(env); f2.connect(env); f3.connect(env);
    env.connect(this.voiceBusGain);

    const bufSize = Math.floor(ctx.sampleRate * 0.35);
    const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const out = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) out[i] = Math.random() * 2 - 1;

    this.setAutoDucking(true);

    for (let i = 0; i < norm.length; i++) {
      const ch = norm[i];
      const p = PHONEME_FORMANTS[ch] || { f1: 420, f2: 1400, f3: 2450, dur: 0.075 };
      const t = now + offset;

      if (p.pause) {
        env.gain.setTargetAtTime(0.0001, t, 0.02);
      } else {
        const pitchContour = baseHz * (1 + 0.06 * Math.sin(i * 0.45));
        glottal.frequency.setTargetAtTime(pitchContour, t, 0.02);
        f1.frequency.setTargetAtTime(p.f1, t, 0.02);
        f2.frequency.setTargetAtTime(p.f2, t, 0.02);
        f3.frequency.setTargetAtTime(p.f3, t, 0.02);
        env.gain.setTargetAtTime(p.fric ? 0.16 : 0.46, t, 0.015);

        if (p.fric) {
          const ns = ctx.createBufferSource();
          ns.buffer = noiseBuf;
          const nf = ctx.createBiquadFilter();
          nf.type = 'bandpass';
          nf.frequency.value = p.noise ?? 4500;
          nf.Q.value = 2.5;
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.001, t);
          ng.gain.linearRampToValueAtTime(0.2, t + 0.02);
          ng.gain.exponentialRampToValueAtTime(0.001, t + p.dur);
          ns.connect(nf); nf.connect(ng); ng.connect(this.voiceBusGain);
          ns.start(t);
          ns.stop(t + p.dur + 0.02);
        }
      }
      offset += p.dur;
    }

    env.gain.setTargetAtTime(0.0001, now + offset, 0.04);
    glottal.start(now);
    vibrato.start(now);
    glottal.stop(now + offset + 0.16);
    vibrato.stop(now + offset + 0.16);

    const timerId = window.setTimeout(() => {
      this.setAutoDucking(false);
    }, Math.ceil((offset + 0.18) * 1000));
    this.speechTimers.push(timerId);
    return offset;
  }

  private getRockDriveCurve(): Float32Array<ArrayBuffer> {
    if (!this.rockDriveCurve) {
      const samples = 256;
      const curve = new Float32Array(new ArrayBuffer(samples * 4));
      for (let i = 0; i < samples; i++) {
        const x = (i * 2) / samples - 1;
        curve[i] = Math.tanh(x * 2.8);
      }
      this.rockDriveCurve = curve;
    }
    return this.rockDriveCurve;
  }

  /**
   * Emite una nota de Tagelharpa acompañada de un comando ultrasónico FSK (AcousticCodeModem)
   * que el receptor de biopíxeles decodifica en directo desde la onda de audio.
   */
  public triggerRunePulse(
    freqHz = P33_BASE_HZ,
    durationSec = 1.15,
    command: BiopixelCommand = BiopixelCommand.FORM_RUNE_GAR,
  ): void {
    const ctx = this.ensureAudioEngine();
    if (!this.musicBusGain || !this.acousticModem) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const drone = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    drone.type = 'sawtooth';
    osc.frequency.setValueAtTime(freqHz, now);
    drone.frequency.setValueAtTime(freqHz * 1.5, now);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freqHz * 2.4, now);
    filter.Q.value = 2.4;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.32, now + 0.06);
    gain.gain.setTargetAtTime(0.18, now + durationSec * 0.4, 0.15);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(filter);
    drone.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicBusGain);

    osc.start(now);
    drone.start(now);
    osc.stop(now + durationSec + 0.05);
    drone.stop(now + durationSec + 0.05);

    this.nemesisTension = Math.min(1.0, this.nemesisTension + 0.42);
    this.acousticModem.injectCommandIntoMusic(this.musicBusGain, command, now + 0.02);
  }

  /**
   * Inyecta un acorde rúnico / rock nórdico con cuerdas Tagelharpa + sub-bajo P₃₃,
   * compilando la escena en código HELIX formal + emitiendo el comando FSK embebido.
   */
  public injectRunicChord(chord: RunicChordPayload, durationSec = 1.65): void {
    const ctx = this.ensureAudioEngine();
    if (!this.musicBusGain || !this.acousticModem) return;

    const now = ctx.currentTime;
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.getRockDriveCurve();
    shaper.oversample = '2x';

    const resonantFilter = ctx.createBiquadFilter();
    resonantFilter.type = 'lowpass';
    resonantFilter.frequency.setValueAtTime(chord.freqsHz[0] * 5.2, now);
    resonantFilter.frequency.exponentialRampToValueAtTime(chord.freqsHz[0] * 2.1, now + durationSec);
    resonantFilter.Q.value = 3.2;

    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.0001, now);
    chordGain.gain.linearRampToValueAtTime(0.28, now + 0.045);
    chordGain.gain.setTargetAtTime(0.16, now + durationSec * 0.45, 0.22);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    shaper.connect(resonantFilter);
    resonantFilter.connect(chordGain);
    chordGain.connect(this.musicBusGain);

    chord.freqsHz.forEach((hz, idx) => {
      const voiceOsc = ctx.createOscillator();
      voiceOsc.type = idx === 0 ? 'sawtooth' : 'triangle';
      voiceOsc.frequency.setValueAtTime(hz, now);
      voiceOsc.detune.setValueAtTime((idx - 1) * 4.5, now);

      const subGain = ctx.createGain();
      subGain.gain.value = idx === 0 ? 0.42 : 0.28;

      voiceOsc.connect(subGain);
      subGain.connect(shaper);
      voiceOsc.start(now);
      voiceOsc.stop(now + durationSec + 0.06);
    });

    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(chord.freqsHz[0] * 0.5, now);
    const subBassGain = ctx.createGain();
    subBassGain.gain.setValueAtTime(0.001, now);
    subBassGain.gain.linearRampToValueAtTime(0.22, now + 0.05);
    subBassGain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    subOsc.connect(subBassGain);
    subBassGain.connect(this.musicBusGain);
    subOsc.start(now);
    subOsc.stop(now + durationSec + 0.06);

    this.activeChordLabel = chord.label;
    this.dissolveHex = chord.dissolveHex;
    this.nemesisTension = 0.65;
    this.setTurbulence(chord.viscosity);
    this.setMorphProgress(chord.morphTarget);
    this.setSdfShape(chord.sdfShape);
    this.skinMaterial.updateUniforms({ fresnelTint: chord.dissolveHex });
    this.morphogenesis.update({
      time: performance.now() * 0.001,
      morphProgress: this.morphCurrent,
      voiceEnergy: 0.45,
      edgeColor: chord.dissolveHex,
      coreColor: chord.coreHex,
    });
    this.ringMaterial.emissive.set(chord.coreHex);
    this.ringMaterial.color.set(chord.dissolveHex);
    this.irisMaterial.emissive.set(chord.dissolveHex);
    this.outerRingMaterial.emissive.set(chord.coreHex);

    this.helixProgram = this.compileStudioHelixState(
      chord.label,
      ['ᚠ', 'ᚦ', 'ᛸ'],
      chord.viscosity,
      chord.morphTarget,
    );

    this.acousticModem.injectCommandIntoMusic(this.musicBusGain, chord.fskCommand, now + 0.02);
  }

  public playProceduralTale(params: {
    text: string;
    pitchHz?: number;
    camera: CameraPresetMode;
    chord: RunicChordPayload;
  }): number {
    this.setCameraMode(params.camera);
    this.injectRunicChord(params.chord, 2.4);
    return this.speakFormantText(params.text, params.pitchHz ?? 164);
  }

  public stopProductionPackage(): void {
    this.isProductionPlaying = false;
    this.productionTimers.forEach((id) => window.clearTimeout(id));
    this.productionTimers = [];
    this.speechTimers.forEach((id) => window.clearTimeout(id));
    this.speechTimers = [];
    this.setAutoDucking(false);
  }

  /**
   * Aplica únicamente la puesta en escena visual 3D/10D + compilación formal HELIX (sin despertar Web Audio).
   */
  public applySceneVisuals(scene: GaldrScene, idx = 0): void {
    const primaryRuna = buscarRunaPorGlifo(scene.runeGlyph) ?? RUNAS_33[idx % RUNAS_33.length];
    const safeSdf: BiopixelSdfShape =
      scene.sdfShape === 'runa_gar' ||
      scene.sdfShape === 'runa_os' ||
      scene.sdfShape === 'drakkar' ||
      scene.sdfShape === 'yggdrasil' ||
      scene.sdfShape === 'torus_p33'
        ? scene.sdfShape
        : primaryRuna.sdfShape;

    const dissolveHex = scene.dissolveHex || primaryRuna.dissolveHex;
    const coreHex = scene.coreHex || primaryRuna.coreHex;
    const viscosity = Number.isFinite(scene.viscosity) ? scene.viscosity : primaryRuna.viscosity;
    const morphTarget = Number.isFinite(scene.morphTarget) ? scene.morphTarget : 0.45;

    this.activeChordLabel = `${primaryRuna.glyph} ${primaryRuna.nombre} · p=${primaryRuna.primo} · ${scene.speaker}`;
    this.dissolveHex = dissolveHex;
    this.nemesisTension = 0.55;
    this.setCameraMode(scene.camera);
    this.setTurbulence(scene.turbulence ?? viscosity);
    this.setMorphProgress(morphTarget);
    this.morphogenesis.setSdfTarget(safeSdf);
    this.skinMaterial.updateUniforms({ fresnelTint: dissolveHex });
    this.morphogenesis.update({
      time: performance.now() * 0.001,
      morphProgress: this.morphCurrent,
      voiceEnergy: 0.25,
      edgeColor: dissolveHex,
      coreColor: coreHex,
    });
    this.ringMaterial.emissive.set(coreHex);
    this.ringMaterial.color.set(dissolveHex);
    this.irisMaterial.emissive.set(dissolveHex);
    this.outerRingMaterial.emissive.set(coreHex);

    this.helixProgram = this.compileStudioHelixState(
      scene.title,
      scene.runeSequence?.length ? scene.runeSequence : [primaryRuna.glyph],
      viscosity,
      morphTarget,
    );
  }

  /**
   * Ejecuta automáticamente una producción completa (.galdr.json) generada por el Director IA,
   * sintetizando voz formante, arpegios P₃₃, código HELIX verificado y FSK embebido.
   */
  public playProductionPackage(
    pkg: GaldrProductionPackage,
    callbacks: {
      onSceneChange?: (scene: GaldrScene, index: number) => void;
      onComplete?: () => void;
    } = {},
    startIndex = 0,
    options: { silentVisualOnly?: boolean } = {},
  ): void {
    this.stopProductionPackage();
    if (!pkg.scenes || pkg.scenes.length === 0) return;

    const silentVisualOnly = Boolean(options.silentVisualOnly);
    if (!silentVisualOnly) {
      this.ensureAudioEngine();
    }
    this.isProductionPlaying = true;

    const runSceneAt = (idx: number) => {
      if (this.isDisposed || !this.isProductionPlaying) return;
      if (idx >= pkg.scenes.length) {
        this.isProductionPlaying = false;
        callbacks.onComplete?.();
        return;
      }

      const scene = pkg.scenes[idx];
      callbacks.onSceneChange?.(scene, idx);

      if (silentVisualOnly) {
        this.applySceneVisuals(scene, idx);
        const visualLineWords = (scene.englishLine || scene.spanishLine || '').split(/\s+/).length;
        const nextDelayMs = Math.max(4200, Math.min(7500, visualLineWords * 340));
        const nextTimer = window.setTimeout(() => runSceneAt(idx + 1), nextDelayMs);
        this.productionTimers.push(nextTimer);
        return;
      }

      const primaryRuna = buscarRunaPorGlifo(scene.runeGlyph) ?? RUNAS_33[idx % RUNAS_33.length];
      const safeSdf: BiopixelSdfShape =
        scene.sdfShape === 'runa_gar' ||
        scene.sdfShape === 'runa_os' ||
        scene.sdfShape === 'drakkar' ||
        scene.sdfShape === 'yggdrasil' ||
        scene.sdfShape === 'torus_p33'
          ? scene.sdfShape
          : primaryRuna.sdfShape;

      const safeInst: keyof typeof PRESETS_INSTRUMENTOS =
        scene.instrument in PRESETS_INSTRUMENTOS ? scene.instrument : 'RockTagelharpa';

      const chordPayload: RunicChordPayload = {
        id: `ai_scene_${scene.sceneNumber}_${primaryRuna.primo}`,
        label: `${primaryRuna.glyph} ${primaryRuna.nombre} · p=${primaryRuna.primo} · ${scene.speaker}`,
        freqsHz: [primaryRuna.frecuenciaHz, primaryRuna.frecuenciaHz * 1.5, primaryRuna.frecuenciaHz * 2],
        dissolveHex: scene.dissolveHex || primaryRuna.dissolveHex,
        coreHex: scene.coreHex || primaryRuna.coreHex,
        viscosity: Number.isFinite(scene.viscosity) ? scene.viscosity : primaryRuna.viscosity,
        morphTarget: Number.isFinite(scene.morphTarget) ? scene.morphTarget : 0.45,
        sdfShape: safeSdf,
        fskCommand: primaryRuna.fskCommand,
      };

      this.setCameraMode(scene.camera);
      this.injectRunicChord(chordPayload, 2.2);

      // Arpegio instrumental enrutado al bus musical del estudio (MCR + Módem FSK + OBS)
      const seq =
        Array.isArray(scene.runeSequence) && scene.runeSequence.length > 0
          ? scene.runeSequence
          : [primaryRuna.glyph];

      seq.slice(0, 6).forEach((glyph, stepIdx) => {
        const r = buscarRunaPorGlifo(glyph) ?? primaryRuna;
        const noteTimer = window.setTimeout(() => {
          if (this.isDisposed || !this.isProductionPlaying || !this.audioCtx || !this.musicBusGain) return;
          tocarInstrumento(r.frecuenciaHz, safeInst, 0.48, {
            faseZ4: (stepIdx % 4) as 0 | 1 | 2 | 3,
            driveTanh: safeInst === 'RockTagelharpa' ? 3.1 : 1.9,
            volumen: 0.72,
            audioCtx: this.audioCtx,
            destinationBus: this.musicBusGain,
          });
        }, stepIdx * 360);
        this.productionTimers.push(noteTimer);
      });

      const spokenDurSec = this.speakFormantText(
        scene.spanishLine || scene.englishLine,
        Number.isFinite(scene.voicePitchHz) ? scene.voicePitchHz : 162,
      );

      const nextDelayMs = Math.max(2400, Math.ceil((spokenDurSec + 0.85) * 1000));
      const nextTimer = window.setTimeout(() => runSceneAt(idx + 1), nextDelayMs);
      this.productionTimers.push(nextTimer);
    };

    runSceneAt(Math.max(0, Math.min(startIndex, pkg.scenes.length - 1)));
  }

  private setAutoDucking(active: boolean): void {
    this.onDuckingChange?.(active);
    if (!this.audioCtx || !this.musicBusGain) {
      this.duckingPercent = active ? 45 : 0;
      return;
    }
    const now = this.audioCtx.currentTime;
    if (active) {
      // Atenuación automática exacta del 45% sobre el bus musical (0.72 * 0.55 = 0.396)
      this.musicBusGain.gain.setTargetAtTime(0.396, now, 0.08);
      this.duckingPercent = 45;
    } else {
      this.musicBusGain.gain.setTargetAtTime(0.72, now, 0.25);
      this.duckingPercent = 0;
    }
  }

  private applyAcousticCommand(cmd: BiopixelCommand): void {
    switch (cmd) {
      case BiopixelCommand.IDLE_LIQUID:
        this.setMorphProgress(0.25);
        this.setTurbulence(0.75);
        break;
      case BiopixelCommand.FORM_RUNE_GAR:
        this.morphogenesis.setSdfTarget('runa_gar');
        this.setMorphProgress(0.92);
        this.setTurbulence(1.35);
        break;
      case BiopixelCommand.FORM_AVATAR:
        this.setMorphProgress(0.0);
        this.setTurbulence(0.45);
        break;
      case BiopixelCommand.ACTION_WALK:
        this.walkWaveImpulse = 1.0;
        break;
      case BiopixelCommand.ACTION_SPEAK_GLOW:
        this.morphogenesis.setSdfTarget('runa_os');
        this.setMorphProgress(0.45);
        break;
      case BiopixelCommand.DISSOLVE_STORM:
        this.morphogenesis.setSdfTarget('drakkar');
        this.setMorphProgress(1.0);
        this.setTurbulence(2.35);
        break;
    }
  }

  private scheduleNextTick(): void {
    if (this.isDisposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = window.requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.isDisposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.isDisposed || this.isContextLost) return;

    const tickStartMs = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (tickStartMs - this.lastTickTime) / 1000));
    this.lastTickTime = tickStartMs;
    const t = tickStartMs * 0.001;

    const instFps = 1 / dt;
    this.fpsSmoothed = THREE.MathUtils.damp(this.fpsSmoothed, instFps, 4.0, dt);

    // 1. Leer visemas 3 bandas + Módem Acústico FSK + música FFT
    let viseme: VisemeState = {
      jawOpen: 0,
      mouthFunnel: 0,
      mouthStretch: 0,
      isSpeaking: false,
      totalEnergy: 0,
    };

    if (this.lipSync) {
      viseme = this.lipSync.update(t);
      if (viseme.isSpeaking && this.duckingPercent === 0) {
        this.setAutoDucking(true);
      } else if (!viseme.isSpeaking && this.duckingPercent > 0 && this.speechTimers.length === 0) {
        this.setAutoDucking(false);
      }
    }

    if (this.acousticModem && this.audioCtx) {
      const decoded = this.acousticModem.listenFrame(this.audioCtx.currentTime);
      if (decoded !== null) {
        this.applyAcousticCommand(decoded);
      }
    }

    let musicBassEnergy = 0;
    if (this.musicAnalyser && this.musicFreqData) {
      this.musicAnalyser.getByteFrequencyData(this.musicFreqData);
      musicBassEnergy = (this.musicFreqData[1] + this.musicFreqData[2] + this.musicFreqData[3]) / (3 * 255);
    }

    const combinedEnergy = Math.min(1, viseme.totalEnergy + musicBassEnergy * 0.45);

    // 2. Interpolación exponencial + Ley Némesis de Cauchy + puerta psicofísica Weber-Fechner
    this.morphCurrent = THREE.MathUtils.damp(this.morphCurrent, this.morphTarget, 4.5, dt);
    this.walkWaveImpulse = THREE.MathUtils.damp(this.walkWaveImpulse, 0, 3.0, dt);
    this.nemesisTension = stepNemesisCauchy(this.nemesisTension, 0.035);

    const nextMetric = this.morphCurrent + combinedEnergy * 0.25 + this.nemesisTension * 0.1;
    this.weberDecision = evaluateWeberFechnerFrame(this.prevWeberMetric, nextMetric).decision;
    this.prevWeberMetric = nextMetric;

    // 3. Actualizar Shader SSS + Biopíxeles GPU
    this.skinMaterial.updateUniforms({
      time: t,
      morphProgress: this.morphCurrent,
      voiceEnergy: combinedEnergy,
      viscosity: this.turbulence + this.nemesisTension * 0.25,
    });

    this.morphogenesis.update({
      time: t,
      morphProgress: this.morphCurrent,
      voiceEnergy: combinedEnergy,
      turbulence: this.turbulence,
    });

    // 4. Cinemática orgánica del avatar + Sacadas oculares + Lip-Sync mandibular
    const idleYaw = Math.sin(t * 0.62) * 0.12 + this.dragOrbit.yaw;
    const idlePitch = Math.sin(t * 0.98) * 0.04;
    this.avatarGroup.rotation.y = idleYaw;
    this.avatarGroup.rotation.x = idlePitch;
    this.avatarGroup.position.y = Math.sin(t * 1.55) * 0.025 + Math.sin(t * 7.5) * 0.04 * this.walkWaveImpulse;

    const gazeX = Math.sin(t * 0.9) * 0.075 + Math.sin(t * 2.7) * 0.025;
    const gazeY = Math.cos(t * 0.7) * 0.035;
    this.leftEyeGroup.rotation.y = gazeX;
    this.leftEyeGroup.rotation.x = gazeY;
    this.rightEyeGroup.rotation.y = gazeX;
    this.rightEyeGroup.rotation.x = gazeY;

    const blinkCycle = t % 4.4;
    const blinkT = blinkCycle > 4.22 ? Math.sin(((blinkCycle - 4.22) / 0.18) * Math.PI) : 0;
    const lidAngle = -Math.PI * 0.38 + blinkT * (Math.PI * 0.56);
    this.leftEyelid.rotation.x = lidAngle;
    this.rightEyelid.rotation.x = lidAngle;

    this.jawGroup.position.y = -0.32 - viseme.jawOpen * 0.15;
    this.jawGroup.rotation.x = viseme.jawOpen * 0.26;
    this.mouthRing.scale.set(
      1.22 + viseme.mouthStretch * 0.45 - viseme.mouthFunnel * 0.32,
      0.52 + viseme.jawOpen * 0.92 + viseme.mouthFunnel * 0.38,
      0.8,
    );
    this.mouthCavityMesh.scale.set(
      1.0 + viseme.mouthStretch * 0.25,
      0.35 + viseme.jawOpen * 1.35 + viseme.mouthFunnel * 0.5,
      1.0,
    );

    this.runicRingMesh.rotation.z = t * 0.25;
    this.outerRunicRingMesh.rotation.z = -t * 0.16;
    this.outerRunicRingMesh.rotation.x = Math.sin(t * 0.4) * 0.14;
    this.ringMaterial.emissiveIntensity = 0.28 + combinedEnergy * 0.95;
    this.outerRingMaterial.emissiveIntensity = 0.22 + musicBassEnergy * 0.85;

    // 5. Cámara cinematográfica suavizada (soporta modos Parte 3 + MCR canónicos)
    const canonical = normalizeCameraPreset(this.cameraMode);
    let targetZ = 4.05;
    let targetY = 0.08;
    let targetX = Math.sin(t * 0.35) * 0.08;

    if (canonical === 'MEDIUM') {
      targetZ = 4.95;
      targetY = -0.05;
      targetX = Math.sin(t * 0.3) * 0.14;
    } else if (canonical === 'WIDE') {
      targetZ = 5.85;
      targetY = 0.14;
      targetX = Math.sin(t * 0.25) * 0.24;
    } else if (canonical === 'ORBIT_10D') {
      targetZ = Math.cos(t * 0.35) * 4.65;
      targetX = Math.sin(t * 0.35) * 3.1;
      targetY = 0.28 + Math.sin(t * 0.5) * 0.22;
    } else if (canonical === 'LOW_ANGLE') {
      targetZ = 4.35;
      targetY = -0.58;
      targetX = -0.35;
    }

    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetX, 3.2, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetZ, 3.6, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetY, 3.6, dt);
    this.camera.lookAt(0, -0.08, 0);

    // 6. Renderizar cuadro WebGL
    this.renderer.render(this.scene, this.camera);

    const frameEndMs = performance.now();
    this.computeMsSmoothed = THREE.MathUtils.damp(
      this.computeMsSmoothed,
      Math.max(0.08, frameEndMs - tickStartMs),
      6.0,
      dt,
    );

    // 7. Emitir telemetría hacia React (~12 Hz)
    if (this.onTelemetry && frameEndMs - this.lastTelemetryEmit > 85) {
      this.lastTelemetryEmit = frameEndMs;
      const modemTel = this.acousticModem?.getSpectrumTelemetry();
      this.onTelemetry({
        fps: Math.round(this.fpsSmoothed),
        frameComputeMs: Number(this.computeMsSmoothed.toFixed(2)),
        particleCount: this.morphogenesis.getParticleCount(),
        baseFreqHz: P33_BASE_HZ,
        morphProgress: this.morphCurrent,
        turbulence: this.turbulence,
        sdfShape: this.morphogenesis.getSdfTarget(),
        cameraMode: this.cameraMode,
        viseme: { ...viseme },
        duckingPercent: this.duckingPercent,
        activeChordLabel: this.activeChordLabel,
        dissolveHex: this.dissolveHex,
        lastModemCommand: modemTel?.lastDecodedCommand ?? null,
        modemPacketCount: modemTel?.packetCount ?? 0,
        isAudioReady: Boolean(this.audioCtx && this.audioCtx.state === 'running'),
        isContextLost: this.isContextLost,
        isSoftwareGl: this.isSoftwareGl,
        helixSmtStatus: this.helixProgram.smtStatus,
        helixNativeSmt: this.helixProgram.nativeSmt,
        weberDecision: this.weberDecision,
        cauchyAbbe: this.helixProgram.cauchyAbbe,
        nemesisTension: Number(this.nemesisTension.toFixed(3)),
        godelProduct: this.helixProgram.godelProduct,
        helixPccHash: this.helixProgram.pccHash,
      });
    }

    this.scheduleNextTick();
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.stopProductionPackage();

    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDownBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestoredBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    window.removeEventListener('pointermove', this.handlePointerMoveBound);

    this.avatarGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.dispose();
      }
    });
    this.studioStageGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry.dispose();
      }
    });

    this.skinMaterial.dispose();
    this.armorMaterial.dispose();
    this.scleraMaterial.dispose();
    this.irisMaterial.dispose();
    this.pupilMaterial.dispose();
    this.corneaMaterial.dispose();
    this.oralCavityMaterial.dispose();
    this.stageFloorMaterial.dispose();
    this.ringMaterial.dispose();
    this.outerRingMaterial.dispose();
    this.morphogenesis.dispose();
    this.envRenderTarget.dispose();

    if (this.acousticModem) {
      this.acousticModem.detachFromMusicBus();
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
