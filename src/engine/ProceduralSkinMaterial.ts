import * as THREE from 'three';
import { computeCauchySpectralTriple } from '../utils/helixPhysics';

/**
 * ProceduralSkinMaterial.ts
 * Extiende MeshStandardMaterial mediante onBeforeCompile con las leyes físicas de HELIX:
 * - Wrapped Diffuse + Subsurface Scattering (SSS) térmico en zonas de perfil
 * - Micro-relieve de poros procedurales en GLSL sin texturas externas
 * - Dispersión Óptica de Cauchy sobre líneas Fraunhofer C/e/g (computeCauchySpectralTriple)
 * - Halo Fresnel reactivo a la energía vocal (uVoiceEnergy)
 * - Plano de disolución vertical coordinado con MorphogenesisTransition (uMorphProgress)
 */

export interface SkinMaterialOptions {
  baseColor?: THREE.ColorRepresentation;
  subsurfaceColor?: THREE.ColorRepresentation;
  fresnelTint?: THREE.ColorRepresentation;
  roughness?: number;
  metalness?: number;
  dissolveBounds?: [number, number];
  cauchyTension?: number;
}

export interface SkinShaderUniforms {
  uTime: { value: number };
  uMorphProgress: { value: number };
  uVoiceEnergy: { value: number };
  uViscosity: { value: number };
  uSubsurfaceColor: { value: THREE.Color };
  uFresnelTint: { value: THREE.Color };
  uDissolveBounds: { value: THREE.Vector2 };
  uCauchyTriple: { value: THREE.Vector3 };
}

export class ProceduralSkinMaterial extends THREE.MeshStandardMaterial {
  public readonly skinUniforms: SkinShaderUniforms;
  private readonly cauchyTriple = computeCauchySpectralTriple(1.471881, 0.0210, 0.00012);

  constructor(options: SkinMaterialOptions = {}) {
    super({
      color: options.baseColor ?? 0xd8a48f,
      roughness: options.roughness ?? 0.56,
      metalness: options.metalness ?? 0.04,
      envMapIntensity: 0.75,
    });

    const bounds = options.dissolveBounds ?? [-1.15, 1.15];

    this.skinUniforms = {
      uTime: { value: 0 },
      uMorphProgress: { value: 0.15 },
      uVoiceEnergy: { value: 0 },
      uViscosity: { value: options.cauchyTension !== undefined ? 0.65 + options.cauchyTension : 1.1 },
      uSubsurfaceColor: { value: new THREE.Color(options.subsurfaceColor ?? 0xc84b31) },
      uFresnelTint: { value: new THREE.Color(options.fresnelTint ?? 0x00f0ff) },
      uDissolveBounds: { value: new THREE.Vector2(bounds[0], bounds[1]) },
      uCauchyTriple: {
        value: new THREE.Vector3(
          this.cauchyTriple.nRed,
          this.cauchyTriple.nGreen,
          this.cauchyTriple.nBlue,
        ),
      },
    };

    this.customProgramCacheKey = () => 'galdr_procedural_skin_sss_helix_v4';

    this.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.skinUniforms.uTime;
      shader.uniforms.uMorphProgress = this.skinUniforms.uMorphProgress;
      shader.uniforms.uVoiceEnergy = this.skinUniforms.uVoiceEnergy;
      shader.uniforms.uViscosity = this.skinUniforms.uViscosity;
      shader.uniforms.uSubsurfaceColor = this.skinUniforms.uSubsurfaceColor;
      shader.uniforms.uFresnelTint = this.skinUniforms.uFresnelTint;
      shader.uniforms.uDissolveBounds = this.skinUniforms.uDissolveBounds;
      shader.uniforms.uCauchyTriple = this.skinUniforms.uCauchyTriple;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vGaldrLocalPos;
          varying vec3 vGaldrWorldPos;
          `,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vGaldrLocalPos = transformed;
          vGaldrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          `,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uMorphProgress;
          uniform float uVoiceEnergy;
          uniform float uViscosity;
          uniform vec3 uSubsurfaceColor;
          uniform vec3 uFresnelTint;
          uniform vec2 uDissolveBounds;
          uniform vec3 uCauchyTriple;
          varying vec3 vGaldrLocalPos;
          varying vec3 vGaldrWorldPos;

          float galdrSkinHash(vec3 p) {
            p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }

          float galdrProceduralPores(vec3 p) {
            vec3 i = floor(p);
            vec3 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float n000 = galdrSkinHash(i + vec3(0.0, 0.0, 0.0));
            float n100 = galdrSkinHash(i + vec3(1.0, 0.0, 0.0));
            float n010 = galdrSkinHash(i + vec3(0.0, 1.0, 0.0));
            float n110 = galdrSkinHash(i + vec3(1.0, 1.0, 0.0));
            float n001 = galdrSkinHash(i + vec3(0.0, 0.0, 1.0));
            float n101 = galdrSkinHash(i + vec3(1.0, 0.0, 1.0));
            float n011 = galdrSkinHash(i + vec3(0.0, 1.0, 1.0));
            float n111 = galdrSkinHash(i + vec3(1.0, 1.0, 1.0));
            float nx00 = mix(n000, n100, f.x);
            float nx10 = mix(n010, n110, f.x);
            float nx01 = mix(n001, n101, f.x);
            float nx11 = mix(n011, n111, f.x);
            float nxy0 = mix(nx00, nx10, f.y);
            float nxy1 = mix(nx01, nx11, f.y);
            return mix(nxy0, nxy1, f.z);
          }

          // Ley 1 HELIX: Ecuación de Dispersión Óptica de Cauchy n(λ) = A + B/λ² + C/λ⁴ (Fraunhofer C/e/g)
          vec3 galdrCauchyDispersion(float ndv, float tension) {
            float nR = uCauchyTriple.r + tension * 0.08;
            float nG = uCauchyTriple.g + tension * 0.08;
            float nB = uCauchyTriple.b + tension * 0.08;
            float grazing = pow(1.0 - ndv, 3.2);
            return vec3(
              grazing * clamp((nR - 1.48) * 9.0, 0.0, 1.0),
              grazing * clamp((nG - 1.48) * 10.5, 0.0, 1.0),
              grazing * clamp((nB - 1.48) * 11.5, 0.0, 1.0)
            );
          }
          `,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float normHeight = clamp(
            (vGaldrLocalPos.y - uDissolveBounds.x) / max(0.001, (uDissolveBounds.y - uDissolveBounds.x)),
            0.0,
            1.0
          );
          float macroPore = galdrProceduralPores(vGaldrLocalPos * 24.0);
          float finePore = galdrProceduralPores(vGaldrLocalPos * 68.0);
          float poreField = mix(macroPore, finePore, 0.42);
          float microDetail = (poreField - 0.5) * 0.085;

          // Calidez dérmica sutil en pómulos y puente nasal
          float cheekMask = smoothstep(0.55, 0.0, length(vec2(abs(vGaldrLocalPos.x) - 0.28, vGaldrLocalPos.y - 0.06)));
          diffuseColor.rgb = clamp(diffuseColor.rgb + microDetail + vec3(0.055, -0.008, -0.012) * cheekMask, 0.0, 1.0);

          float viscoRipple = sin(vGaldrLocalPos.x * 5.0 + uTime * 2.2) * 0.025 * uViscosity;
          float dissolveWave = mix(normHeight + viscoRipple, poreField, 0.28);
          if (uMorphProgress > 0.015 && dissolveWave < uMorphProgress * 0.96) {
            discard;
          }
          `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float poreRough = galdrProceduralPores(vGaldrLocalPos * 52.0);
          float tZoneSpec = smoothstep(0.45, 0.0, abs(vGaldrLocalPos.x)) * 0.11;
          roughnessFactor = clamp(roughnessFactor + (poreRough - 0.5) * 0.16 - tZoneSpec, 0.24, 0.88);
          `,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          vec3 viewDirV = normalize(vViewPosition);
          vec3 viewNorm = normalize(vNormal);
          float ndv = clamp(dot(viewNorm, viewDirV), 0.0, 1.0);

          // Wrapped Diffuse + Subsurface Scattering en bordes traslúcidos de rostro/orejas
          float sssWrap = pow(1.0 - ndv, 2.0) * 0.46;
          float dermalScatter = clamp((viewNorm.x * 0.35 + viewNorm.y * 0.25 + 0.55), 0.0, 1.0) * 0.18;
          totalEmissiveRadiance += uSubsurfaceColor * (sssWrap + dermalScatter);

          // Dispersión Cromática de Cauchy + Aura Fresnel rúnica reactiva a la voz
          vec3 cauchyRgb = galdrCauchyDispersion(ndv, uViscosity * 0.15 + uVoiceEnergy * 0.35);
          float fresnelRim = pow(1.0 - ndv, 3.0);
          float voiceGlow = 0.24 + uVoiceEnergy * 1.15;
          totalEmissiveRadiance += (uFresnelTint * fresnelRim + cauchyRgb * 0.42) * voiceGlow;

          // Brillo en el frente de disolución de biopíxeles
          float normH = clamp(
            (vGaldrLocalPos.y - uDissolveBounds.x) / max(0.001, (uDissolveBounds.y - uDissolveBounds.x)),
            0.0,
            1.0
          );
          float poreVal = galdrProceduralPores(vGaldrLocalPos * 28.0);
          float viscoRip = sin(vGaldrLocalPos.x * 5.0 + uTime * 2.2) * 0.025 * uViscosity;
          float dWave = mix(normH + viscoRip, poreVal, 0.28);
          float edgeBand = 1.0 - smoothstep(0.0, 0.09, abs(dWave - uMorphProgress * 0.96));
          totalEmissiveRadiance += uFresnelTint * edgeBand * step(0.015, uMorphProgress) * (1.2 + uVoiceEnergy);
          `,
        );
    };
  }

  public getCauchyMetrics() {
    return this.cauchyTriple;
  }

  public setTime(timeSec: number): void {
    this.skinUniforms.uTime.value = timeSec;
  }

  public setCauchyTension(tension: number): void {
    this.skinUniforms.uViscosity.value = Math.max(0.1, Math.min(3.0, 0.5 + tension));
  }

  public updateUniforms(params: {
    time?: number;
    morphProgress?: number;
    voiceEnergy?: number;
    viscosity?: number;
    skinColor?: THREE.ColorRepresentation;
    subsurfaceColor?: THREE.ColorRepresentation;
    fresnelTint?: THREE.ColorRepresentation;
  }): void {
    if (params.time !== undefined) this.skinUniforms.uTime.value = params.time;
    if (params.morphProgress !== undefined) this.skinUniforms.uMorphProgress.value = params.morphProgress;
    if (params.voiceEnergy !== undefined) this.skinUniforms.uVoiceEnergy.value = params.voiceEnergy;
    if (params.viscosity !== undefined) this.skinUniforms.uViscosity.value = params.viscosity;
    if (params.skinColor !== undefined) this.color.set(params.skinColor);
    if (params.subsurfaceColor !== undefined) this.skinUniforms.uSubsurfaceColor.value.set(params.subsurfaceColor);
    if (params.fresnelTint !== undefined) this.skinUniforms.uFresnelTint.value.set(params.fresnelTint);
  }
}
