import * as THREE from 'three';

/**
 * MorphogenesisTransition.ts
 * Sistema de partículas GPU (18,000 Biopíxeles) con turbulencia Curl-Noise y siluetas SDF
 * para transformar el rostro 3D en runas y símbolos nórdicos (runa_gar, runa_os, drakkar, yggdrasil, torus_p33).
 */

export type BiopixelSdfShape = 'runa_gar' | 'runa_os' | 'drakkar' | 'yggdrasil' | 'torus_p33';

export interface MorphogenesisOptions {
  particleCount?: number;
  edgeColor?: THREE.ColorRepresentation;
  coreColor?: THREE.ColorRepresentation;
  initialShape?: BiopixelSdfShape;
  turbulence?: number;
}

export function computeSdfPoint(shape: BiopixelSdfShape, i: number, total: number): [number, number, number] {
  const t = i / Math.max(1, total);
  const angle = t * Math.PI * 2 * 13;

  // Coordenada determinista libre de oscilación impredecible por frame
  const jitterA = Math.sin(i * 12.9898) * 0.5;
  const jitterB = Math.cos(i * 78.233) * 0.5;

  if (shape === 'torus_p33') {
    const R = 1.12;
    const r = 0.36;
    const u = t * Math.PI * 2 * 33;
    const v = Math.PI * (1 + Math.sqrt(5)) * i;
    return [
      (R + r * Math.cos(u)) * Math.cos(v),
      (R + r * Math.cos(u)) * Math.sin(v) * 0.86,
      r * Math.sin(u),
    ];
  }

  if (shape === 'drakkar') {
    const u = (t * 2 - 1) * 1.45;
    if (i % 5 === 0) {
      const h = ((i / 5) % 100) / 100;
      return [
        Math.sin(angle) * 0.45 * (1 - h * 0.3),
        -0.1 + h * 1.45,
        Math.cos(angle) * 0.12,
      ];
    }
    const curveY = 0.45 * u * u - 0.55;
    const widthZ = 0.35 * (1 - Math.abs(u) / 1.6);
    return [u, curveY + jitterA * 0.12, Math.sin(angle) * Math.max(0.04, widthZ)];
  }

  if (shape === 'yggdrasil') {
    if (t < 0.35) {
      const y = -1.1 + (t / 0.35) * 1.3;
      return [Math.cos(angle) * 0.18, y, Math.sin(angle) * 0.18];
    }
    const normT = Math.min(1, Math.max(0, (t - 0.35) / 0.65));
    const phi = Math.acos(1 - 2 * normT);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const r = 0.95 + Math.sin(theta * 3) * 0.15;
    return [
      r * Math.sin(phi) * Math.cos(theta),
      0.55 + r * Math.cos(phi) * 0.65,
      r * Math.sin(phi) * Math.sin(theta) * 0.6,
    ];
  }

  if (shape === 'runa_os') {
    if (t < 0.5) {
      return [-0.25 + jitterA * 0.08, -1.1 + (t / 0.5) * 2.2, jitterB * 0.08];
    }
    const branch = t < 0.75 ? (t - 0.5) / 0.25 : (t - 0.75) / 0.25;
    const yOff = t < 0.75 ? 0.85 : 0.35;
    return [-0.25 + branch * 0.95, yOff - branch * 0.55, jitterB * 0.1];
  }

  // Default: 'runa_gar' (ᚸ / ᛥ — Lanza sagrada)
  if (t < 0.4) {
    return [jitterA * 0.07, -1.2 + (t / 0.4) * 2.4, jitterB * 0.07];
  }
  if (t < 0.7) {
    const s = (t - 0.4) / 0.3;
    const x = (s - 0.5) * 1.35;
    const y = 0.25 + (0.5 - Math.abs(s - 0.5)) * 1.15;
    return [x, y, jitterA * 0.08];
  }
  const ringT = ((t - 0.7) / 0.3) * Math.PI * 2;
  return [
    Math.cos(ringT) * 0.52,
    -0.25 + Math.sin(ringT) * 0.52,
    jitterB * 0.09,
  ];
}

export class MorphogenesisTransition {
  public readonly points: THREE.Points;
  public readonly material: THREE.ShaderMaterial;
  public readonly geometry: THREE.BufferGeometry;
  private readonly particleCount: number;
  private activeShape: BiopixelSdfShape;

  constructor(sourceGeometry?: THREE.BufferGeometry | null, options: MorphogenesisOptions = {}) {
    this.particleCount = options.particleCount ?? 18000;
    this.activeShape = options.initialShape ?? 'runa_gar';

    const positions = new Float32Array(this.particleCount * 3);
    const targetSdf = new Float32Array(this.particleCount * 3);
    const seeds = new Float32Array(this.particleCount);

    const posAttr = sourceGeometry ? sourceGeometry.getAttribute('position') : undefined;
    const vCount = posAttr ? posAttr.count : 0;

    for (let i = 0; i < this.particleCount; i++) {
      if (posAttr && vCount > 0) {
        const idx = Math.floor((i / this.particleCount) * vCount) % vCount;
        positions[i * 3] = posAttr.getX(idx) + (Math.random() - 0.5) * 0.08;
        positions[i * 3 + 1] = posAttr.getY(idx) + (Math.random() - 0.5) * 0.08;
        positions[i * 3 + 2] = posAttr.getZ(idx) + (Math.random() - 0.5) * 0.08;
      } else {
        const phi = Math.acos(1 - 2 * ((i + 0.5) / this.particleCount));
        const theta = Math.PI * (1 + Math.sqrt(5)) * i;
        positions[i * 3] = Math.sin(phi) * Math.cos(theta) * 0.78;
        positions[i * 3 + 1] = Math.cos(phi) * 0.96;
        positions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * 0.78;
      }

      const sdfP = computeSdfPoint(this.activeShape, i, this.particleCount);
      targetSdf[i * 3] = sdfP[0];
      targetSdf[i * 3 + 1] = sdfP[1];
      targetSdf[i * 3 + 2] = sdfP[2];

      seeds[i] = Math.random();
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aTargetSdf', new THREE.BufferAttribute(targetSdf, 3));
    this.geometry.setAttribute('aRandomSeed', new THREE.BufferAttribute(seeds, 1));

    const densityScale = this.particleCount >= 10000 ? 0.62 : 1.0;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMorphProgress: { value: 0.22 },
        uVoiceEnergy: { value: 0 },
        uTurbulence: { value: options.turbulence ?? 1.1 },
        uDensityScale: { value: densityScale },
        uEdgeColor: { value: new THREE.Color(options.edgeColor ?? 0x00f0ff) },
        uCoreColor: { value: new THREE.Color(options.coreColor ?? 0x00f0ff) },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aTargetSdf;
        attribute float aRandomSeed;
        uniform float uTime;
        uniform float uMorphProgress;
        uniform float uVoiceEnergy;
        uniform float uTurbulence;
        uniform float uDensityScale;
        varying float vAlpha;
        varying float vMix;

        vec3 pseudoCurl(vec3 p) {
          float x = sin(p.y * 2.2 + uTime * 1.4) + cos(p.z * 1.9 - uTime * 1.1);
          float y = sin(p.z * 2.4 + uTime * 1.2) + cos(p.x * 1.8 + uTime * 1.5);
          float z = sin(p.x * 1.7 - uTime * 1.3) + cos(p.y * 2.1 + uTime * 1.0);
          return vec3(x, y, z) * 0.22;
        }

        void main() {
          float heightFactor = clamp((position.y + 1.1) * 0.45, 0.0, 1.0);
          float thresh = mix(heightFactor, aRandomSeed, 0.45);
          float act = smoothstep(thresh - 0.18, thresh + 0.24, uMorphProgress);

          // Partículas en suspensión espacial que convergen con ruido rotacional Curl Noise
          vec3 suspensionOffset = vec3(
            sin(aRandomSeed * 19.7 + uTime * 0.45),
            cos(aRandomSeed * 13.3 - uTime * 0.38),
            sin(aRandomSeed * 27.1 + uTime * 0.52)
          ) * (0.32 * (1.0 - act) * uTurbulence);

          vec3 curl = pseudoCurl(position * 2.3 + aRandomSeed * 4.0) * uTurbulence * sin(act * 3.14159);
          vec3 pos = mix(position + suspensionOffset, aTargetSdf, pow(act, 1.2)) + curl;
          pos *= (1.0 + uVoiceEnergy * 0.14);

          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (mix(1.9, 4.2, aRandomSeed) + uVoiceEnergy * 3.2) * uDensityScale * (4.0 / max(1.0, -mv.z));
          vAlpha = smoothstep(0.01, 0.12, uMorphProgress + 0.08) * (0.42 + 0.48 * sin(uTime * 2.8 + aRandomSeed * 6.2831));
          vMix = act;
        }
      `,
      fragmentShader: `
        uniform vec3 uEdgeColor;
        uniform vec3 uCoreColor;
        varying float vAlpha;
        varying float vMix;

        void main() {
          vec2 uv = gl_PointCoord - vec2(0.5);
          float d = length(uv);
          if (d > 0.5) discard;
          float glow = pow(1.0 - d * 2.0, 2.0);
          vec3 col = mix(uEdgeColor, uCoreColor, vMix * 0.82);
          gl_FragColor = vec4(col, glow * vAlpha * 0.72);
        }
      `,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
  }

  public getParticleCount(): number {
    return this.particleCount;
  }

  public setSdfTarget(shape: BiopixelSdfShape): void {
    if (shape === this.activeShape) return;
    this.activeShape = shape;
    const attr = this.geometry.getAttribute('aTargetSdf') as THREE.BufferAttribute;
    for (let i = 0; i < this.particleCount; i++) {
      const p = computeSdfPoint(shape, i, this.particleCount);
      attr.setXYZ(i, p[0], p[1], p[2]);
    }
    attr.needsUpdate = true;
  }

  public getSdfTarget(): BiopixelSdfShape {
    return this.activeShape;
  }

  public update(params: {
    time: number;
    morphProgress: number;
    voiceEnergy: number;
    turbulence?: number;
    coreColor?: THREE.ColorRepresentation;
    edgeColor?: THREE.ColorRepresentation;
  }): void {
    this.material.uniforms.uTime.value = params.time;
    this.material.uniforms.uMorphProgress.value = params.morphProgress;
    this.material.uniforms.uVoiceEnergy.value = params.voiceEnergy;
    if (params.turbulence !== undefined) {
      this.material.uniforms.uTurbulence.value = params.turbulence;
    }
    if (params.coreColor !== undefined) {
      this.material.uniforms.uCoreColor.value.set(params.coreColor);
    }
    if (params.edgeColor !== undefined) {
      this.material.uniforms.uEdgeColor.value.set(params.edgeColor);
    }
  }

  public bindToSkinMaterial(material: THREE.MeshStandardMaterial): void {
    const previousOnBeforeCompile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      if (typeof previousOnBeforeCompile === 'function') {
        previousOnBeforeCompile.call(material, shader, renderer);
      }
      shader.uniforms.uMorphProgress = this.material.uniforms.uMorphProgress;
    };
    material.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
