import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BridgeDescriptor,
  BuildingDescriptor,
  PierDescriptor,
  PropDescriptor,
  RockDescriptor,
  TreeDescriptor,
  WaterfallDescriptor,
} from '../core/types';
import { CELL_SIZE } from '../core/WorldState';
import { PainterlyTextureLibrary } from '../rendering/PainterlyTextures';

export interface GouacheSharedUniforms {
  uTime: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunWarmth: { value: number };
  uTwilight: { value: number };
  uMistColor: { value: THREE.Color };
  uShadowTintDay: { value: THREE.Color };
  uSunTintDay: { value: THREE.Color };
  uMossColor: { value: THREE.Color };
}

export interface MaterialPalette {
  plaster: THREE.MeshLambertMaterial;
  timber: THREE.MeshLambertMaterial;
  driftwood: THREE.MeshLambertMaterial;
  cedar: THREE.MeshLambertMaterial;
  limestone: THREE.MeshLambertMaterial;
  limestoneDark: THREE.MeshLambertMaterial;
  roofSlate: THREE.MeshLambertMaterial;
  roofBurgundy: THREE.MeshLambertMaterial;
  roofTerracotta: THREE.MeshLambertMaterial;
  roofMossy: THREE.MeshLambertMaterial;
  roofWheat: THREE.MeshLambertMaterial;
  windowGlow: THREE.MeshLambertMaterial;
  bannerGold: THREE.MeshLambertMaterial;
  goldMetal: THREE.MeshLambertMaterial;
  ivySheet: THREE.MeshLambertMaterial;
  bark: THREE.MeshLambertMaterial;
  oakCanopy: THREE.MeshLambertMaterial;
  pineCanopy: THREE.MeshLambertMaterial;
  pinkCanopy: THREE.MeshLambertMaterial;
  rockMat: THREE.MeshLambertMaterial;
  mossCap: THREE.MeshLambertMaterial;
  waterBasin: THREE.MeshLambertMaterial;
  flowerRed: THREE.MeshLambertMaterial;
  flowerGold: THREE.MeshLambertMaterial;
  flowerLilac: THREE.MeshLambertMaterial;
  sailCanvas: THREE.MeshLambertMaterial;
  contactAo: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function createContactAoTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.08,
      size * 0.5,
      size * 0.5,
      size * 0.49
    );
    // Grounded cool blue-slate contact AO beneath walls, arches, and trees
    grad.addColorStop(0.0, 'rgba(42, 58, 72, 0.58)');
    grad.addColorStop(0.54, 'rgba(50, 68, 84, 0.30)');
    grad.addColorStop(0.84, 'rgba(58, 76, 92, 0.08)');
    grad.addColorStop(1.0, 'rgba(58, 76, 92, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Custom Studio Ghibli matte gouache material:
// Completely replaces dark PBR falloff with wrapped 2-tone diffuse ramp:
// Cool lavender-blue shadows (#8794B2) -> Warm daylight cream (#FFF5DE), plus optional mossy base gradient!
function makeGouacheMat(
  shared: GouacheSharedUniforms,
  params: THREE.MeshLambertMaterialParameters,
  opts: { mossStrength?: number; bannerWave?: boolean } = {}
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ ...params });
  const mossStrength = opts.mossStrength ?? 0.0;
  const bannerWave = opts.bannerWave ?? false;
  mat.customProgramCacheKey = () => (bannerWave ? 'gouache-banner-v1' : 'gouache-solid-v1');

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.uSunWarmth = shared.uSunWarmth;
    shader.uniforms.uTwilight = shared.uTwilight;
    shader.uniforms.uMistColor = shared.uMistColor;
    shader.uniforms.uShadowTintDay = shared.uShadowTintDay;
    shader.uniforms.uSunTintDay = shared.uSunTintDay;
    shader.uniforms.uMossColor = shared.uMossColor;
    shader.uniforms.uMossStrength = { value: mossStrength };

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      varying vec3 vGouacheWorldPos;
      varying vec3 vGouacheWorldNormal;
      varying float vGouacheLocalY;`
    );

    if (bannerWave) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hang = clamp(-position.y + 0.5, 0.0, 1.2);
        transformed.z += sin(uTime * 4.2 + position.y * 5.5) * 0.055 * hang;
        transformed.x += cos(uTime * 3.1 + position.y * 4.0) * 0.025 * hang;`
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      #ifdef USE_INSTANCING
        vec4 gWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        vGouacheWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
      #else
        vec4 gWp = modelMatrix * vec4(transformed, 1.0);
        vGouacheWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      #endif
      vGouacheWorldPos = gWp.xyz;
      vGouacheLocalY = gWp.y;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uSunDir;
      uniform float uSunWarmth;
      uniform float uTwilight;
      uniform vec3 uMistColor;
      uniform vec3 uShadowTintDay;
      uniform vec3 uSunTintDay;
      uniform vec3 uMossColor;
      uniform float uMossStrength;
      varying vec3 vGouacheWorldPos;
      varying vec3 vGouacheWorldNormal;
      varying float vGouacheLocalY;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
      `// Crisp Studio Ghibli sunlit gouache lighting with REAL 2048px PCFSoftShadowMap cast shadows tinted cool blue-green (#4F6D82)!
      vec3 gN = normalize(vGouacheWorldNormal);
      float nDotL = dot(gN, normalize(uSunDir));
      float rawDirect = dot(reflectedLight.directDiffuse, vec3(0.3333));
      float albLum = max(dot(diffuseColor.rgb, vec3(0.3333)), 0.04);
      float expDir = max(nDotL, 0.0);
      // KeyLight is the sole directional light, so this ratio directly extracts the exact GPU shadow map!
      float castMask = expDir > 0.06
        ? clamp(rawDirect / (albLum * expDir * 0.44 + 0.002), 0.0, 1.0)
        : 0.0;

      float wrapLit = smoothstep(0.06, 0.58, nDotL * 0.5 + 0.5);
      float lit = wrapLit * smoothstep(0.08, 0.80, castMask);

      vec3 shadowTint = mix(uShadowTintDay, vec3(0.28, 0.24, 0.40), uSunWarmth * 0.72);
      shadowTint = mix(shadowTint, vec3(0.12, 0.17, 0.30), uTwilight * 0.82);

      vec3 sunTint = mix(uSunTintDay, vec3(1.14, 0.76, 0.48), uSunWarmth * 0.78);
      sunTint = mix(sunTint, vec3(0.42, 0.54, 0.80), uTwilight * 0.78);

      vec3 baseAlbedo = diffuseColor.rgb;
      // Grounding base ambient occlusion + subtle mossy tint rooting stone & plaster walls into grass
      if (uMossStrength > 0.01) {
        float mossNoise = sin(vGouacheWorldPos.x * 2.4 + vGouacheWorldPos.z * 1.9) * 0.16;
        float baseBand = (1.0 - smoothstep(0.05, 0.78 + mossNoise, vGouacheLocalY)) * uMossStrength;
        baseAlbedo = mix(baseAlbedo, uMossColor, clamp(baseBand * 0.42, 0.0, 0.44));
        // Darkened ambient occlusion right where masonry meets the ground
        float baseAO = mix(1.0, 0.74, clamp((1.0 - smoothstep(0.0, 0.48, vGouacheLocalY)) * uMossStrength, 0.0, 1.0));
        baseAlbedo *= baseAO;
      }

      vec3 outgoingLight = baseAlbedo * mix(shadowTint, sunTint, lit) + totalEmissiveRadiance;

      // Subtle far-horizon distance mist ONLY (zero haze on the foreground island!)
      float camDistG = length(cameraPosition - vGouacheWorldPos);
      float hMistG = exp(-max(0.0, vGouacheWorldPos.y) * 0.22) * smoothstep(230.0, 440.0, camDistG) * 0.32;
      outgoingLight = mix(outgoingLight, uMistColor, clamp(hMistG, 0.0, 0.36));`
    );
  };

  return mat;
}

// Custom crisp 3-tone hue-shifted gouache foliage material with strong sunlit-vs-shadow value separation!
function makeFoliageGouacheMat(
  shared: GouacheSharedUniforms,
  map: THREE.Texture,
  colSunHex: string,
  colMidHex: string,
  colShadowHex: string,
  alphaTest = 0.48
): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    map,
    vertexColors: true,
    alphaTest,
    side: THREE.DoubleSide,
  });
  mat.customProgramCacheKey = () => 'gouache-foliage-v2';

  const uColSun = { value: new THREE.Color(colSunHex) };
  const uColMid = { value: new THREE.Color(colMidHex) };
  const uColShadow = { value: new THREE.Color(colShadowHex) };

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = shared.uTime;
    shader.uniforms.uSunDir = shared.uSunDir;
    shader.uniforms.uSunWarmth = shared.uSunWarmth;
    shader.uniforms.uTwilight = shared.uTwilight;
    shader.uniforms.uMistColor = shared.uMistColor;
    shader.uniforms.uColSun = uColSun;
    shader.uniforms.uColMid = uColMid;
    shader.uniforms.uColShadow = uColShadow;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;
      varying vec3 vFolWorldPos;
      varying vec3 vFolWorldNormal;
      varying float vFolAO;`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      // Gentle painterly breeze flutter across leaf cards
      vec4 treeOrigin = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float phase = treeOrigin.x * 0.45 + treeOrigin.z * 0.38 + position.y * 1.4 - uTime * 2.1;
      float flutter = sin(phase) * 0.032 * clamp(position.y * 0.45, 0.0, 1.0);
      transformed.x += flutter;
      transformed.z += cos(phase * 0.85) * 0.024 * clamp(position.y * 0.45, 0.0, 1.0);`
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `#include <worldpos_vertex>
      vFolWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vFolWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
      #ifdef USE_COLOR
        vFolAO = color.r;
      #else
        vFolAO = 1.0;
      #endif`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uSunDir;
      uniform float uSunWarmth;
      uniform float uTwilight;
      uniform vec3 uMistColor;
      uniform vec3 uColSun;
      uniform vec3 uColMid;
      uniform vec3 uColShadow;
      varying vec3 vFolWorldPos;
      varying vec3 vFolWorldNormal;
      varying float vFolAO;`
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
      `// High-contrast 3-tone hue-shifted gouache canopy ramp: bright sunlit chartreuse clumps pop sharply against deep forest-teal undersides!
      float nDotL = dot(normalize(vFolWorldNormal), normalize(uSunDir));
      float lit = clamp(smoothstep(-0.28, 0.85, nDotL) * vFolAO, 0.0, 1.0);
      // Strong internal brushstroke clump contrast from the scalloped alpha card
      float texLum = dot(diffuseColor.rgb, vec3(0.3333));
      float dabOffset = clamp((texLum - 0.56) * 0.62, -0.24, 0.24);
      float t = clamp(lit + dabOffset, 0.0, 1.0);

      vec3 col = t < 0.52
        ? mix(uColShadow, uColMid, smoothstep(0.10, 0.52, t))
        : mix(uColMid, uColSun, smoothstep(0.50, 0.86, t));

      // Warm golden hour / cool twilight atmospheric shift
      col = mix(col, col * vec3(1.16, 0.84, 0.62), uSunWarmth * 0.65);
      col = mix(col, col * vec3(0.36, 0.46, 0.72), uTwilight * 0.76);

      // Subtle far-distance mist only (zero milky washout on foreground trees!)
      float camDistF = length(cameraPosition - vFolWorldPos);
      float hMistF = exp(-max(0.0, vFolWorldPos.y) * 0.20) * smoothstep(230.0, 440.0, camDistF) * 0.32;
      vec3 outgoingLight = mix(col, uMistColor, clamp(hMistF, 0.0, 0.36));`
    );
  };

  return mat;
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return ((s >>> 0) % 100000) / 100000;
  };
}

export class ProceduralAssetFactory {
  public readonly mats: MaterialPalette;
  private sharedUniforms: GouacheSharedUniforms;

  private sharedBox = new THREE.BoxGeometry(1, 1, 1);
  private sharedCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  private sharedCone = new THREE.ConeGeometry(1, 1, 12);
  private sharedPlane = new THREE.PlaneGeometry(1, 1);
  private sharedDodeca = new THREE.DodecahedronGeometry(1, 1);

  private gableRoofGeo: THREE.BufferGeometry;
  private hipRoofGeo: THREE.BufferGeometry;

  // Pre-baked multi-card painterly foliage clouds with UNIFIED SPHERICAL NORMAL TRANSFER!
  private broadleafCloudGeos: THREE.BufferGeometry[];
  private pineCloudGeos: THREE.BufferGeometry[];
  private bushCloudGeo: THREE.BufferGeometry;

  // Shared GPU shader material for cozy ambient Christmas string lights (100% invisible during daytime, glowing & twinkling ONLY at night!)
  private christmasLightsMat: THREE.ShaderMaterial;
  private sharedGeoSet: Set<THREE.BufferGeometry>;

  constructor(textures: PainterlyTextureLibrary) {
    this.sharedUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.67, 0.42).normalize() },
      uSunWarmth: { value: 0 },
      uTwilight: { value: 0 },
      uMistColor: { value: new THREE.Color('#9CD1DE') },
      uShadowTintDay: { value: new THREE.Color('#4F6D82') }, // crisp grounded cool blue-green shadow!
      uSunTintDay: { value: new THREE.Color('#FFF5DC') }, // warm sunlit afternoon cream
      uMossColor: { value: new THREE.Color('#587E45') }, // rich mossy stone base tint
    };

    this.gableRoofGeo = this.createGableRoofGeometry();
    this.hipRoofGeo = this.createHipRoofGeometry();

    // Build 2 scalloped 48-card broadleaf clouds, 2 tall slender 48-card drooping spruces, and 1 16-card shrub
    this.broadleafCloudGeos = [
      this.createBroadleafCloudGeometry(101, 48),
      this.createBroadleafCloudGeometry(207, 48),
    ];
    this.pineCloudGeos = [
      this.createPineCloudGeometry(311, 48),
      this.createPineCloudGeometry(419, 48),
    ];
    this.bushCloudGeo = this.createBushCloudGeometry(523, 16);

    const su = this.sharedUniforms;

    this.mats = {
      plaster: makeGouacheMat(su, { map: textures.plasterWall, color: '#F0E6D0' }, { mossStrength: 0.68 }),
      // Rich dark-brown 3D Fachwerk timber beams & pilings for strong architectural contrast!
      timber: makeGouacheMat(su, { color: '#453226' }),
      driftwood: makeGouacheMat(su, { map: textures.woodPlanks, color: '#8A7460' }, { mossStrength: 0.55 }),
      cedar: makeGouacheMat(su, { map: textures.woodPlanks, color: '#A38162' }),
      limestone: makeGouacheMat(su, { map: textures.stoneMasonry, color: '#D8CFC0' }, { mossStrength: 0.95 }),
      limestoneDark: makeGouacheMat(su, { map: textures.stoneMasonry, color: '#B4ACA0' }, { mossStrength: 1.0 }),
      // Muted weathered European shingle tones (slate blue, dusty terracotta, weathered mauve, mossy cedar!)
      roofSlate: makeGouacheMat(su, { map: textures.roofSlate, color: '#6E7F90' }),
      roofBurgundy: makeGouacheMat(su, { map: textures.roofBurgundy, color: '#B87266' }),
      roofTerracotta: makeGouacheMat(su, { map: textures.roofTerracotta, color: '#8E7B8A' }),
      roofMossy: makeGouacheMat(su, { map: textures.roofMossy, color: '#5E7A6D' }),
      roofWheat: makeGouacheMat(su, { map: textures.roofMossy, color: '#A88E68' }),
      // Recessed dark slate-blue window glass in daylight (ZERO yellow glow in daytime!)
      windowGlow: makeGouacheMat(su, {
        color: '#2F4352',
        emissive: new THREE.Color('#FFBE55'),
        emissiveIntensity: 0.0,
      }),
      bannerGold: makeGouacheMat(su, { color: '#E2B448', side: THREE.DoubleSide }, { bannerWave: true }),
      goldMetal: makeGouacheMat(su, { color: '#DCAE44' }),
      // Deep cascading dark-green ivy + crisp high-contrast 3-tone trees!
      ivySheet: makeFoliageGouacheMat(su, textures.ivyCurtain, '#7FB048', '#487B42', '#264E3A', 0.45),
      bark: makeGouacheMat(su, { color: '#4A3629' }),
      oakCanopy: makeFoliageGouacheMat(su, textures.leafCluster, '#A8D14F', '#669C49', '#346348', 0.48),
      pineCanopy: makeFoliageGouacheMat(su, textures.pineBough, '#50876B', '#3A6E5B', '#27554D', 0.45),
      pinkCanopy: makeFoliageGouacheMat(su, textures.leafCluster, '#F5C4D2', '#D4829A', '#7A5272', 0.48),
      rockMat: makeGouacheMat(su, { map: textures.stoneMasonry, color: '#8F969E' }, { mossStrength: 0.90 }),
      mossCap: makeGouacheMat(su, { map: textures.gouacheNoise, color: '#6E9A48' }),
      waterBasin: makeGouacheMat(su, {
        color: '#6AC4CA',
        transparent: true,
        opacity: 0.88,
      }),
      flowerRed: makeGouacheMat(su, { color: '#CE6F7A' }),
      flowerGold: makeGouacheMat(su, { color: '#E4BC4F' }),
      flowerLilac: makeGouacheMat(su, { color: '#AC8CC8' }),
      sailCanvas: makeGouacheMat(su, { map: textures.plasterWall, color: '#F2EBD8', side: THREE.DoubleSide }),
      contactAo: new THREE.MeshBasicMaterial({
        map: createContactAoTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      dispose: () => {
        this.mats.contactAo.map?.dispose();
        Object.values(this.mats).forEach((v) => {
          if (v && typeof (v as THREE.Material).dispose === 'function') {
            (v as THREE.Material).dispose();
          }
        });
      },
    };

    this.sharedGeoSet = new Set<THREE.BufferGeometry>([
      this.sharedBox,
      this.sharedCyl,
      this.sharedCone,
      this.sharedPlane,
      this.sharedDodeca,
      this.gableRoofGeo,
      this.hipRoofGeo,
      ...this.broadleafCloudGeos,
      ...this.pineCloudGeos,
      this.bushCloudGeo,
    ]);

    this.christmasLightsMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uNightGlow: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aPhase;
        uniform float uTime;
        uniform float uNightGlow;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vColor = aColor;
          float wave = sin(uTime * (2.2 + aPhase * 1.1) + aPhase * 17.3) * 0.5 + 0.5;
          vTwinkle = 0.72 + 0.28 * wave;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(1.0, -mvPosition.z);
          // Hide points completely during day by collapsing point size to 0
          gl_PointSize = uNightGlow > 0.02 ? clamp((155.0 / dist) * (0.88 + 0.24 * wave), 2.8, 13.0) : 0.0;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uNightGlow;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          if (uNightGlow <= 0.02) discard;
          vec2 c = gl_PointCoord - vec2(0.5);
          float r2 = dot(c, c);
          if (r2 > 0.25) discard;
          float core = exp(-r2 * 36.0);
          float halo = exp(-r2 * 9.5) * 0.65;
          float intensity = (core + halo) * vTwinkle * uNightGlow;
          vec3 bulbCol = mix(vColor, vec3(1.0, 0.97, 0.88), core * 0.65);
          gl_FragColor = vec4(bulbCol * intensity * 1.35, clamp(intensity, 0.0, 1.0));
        }
      `,
    });
  }

  public update(
    time: number,
    nightGlowIntensity: number,
    sunDir?: THREE.Vector3,
    sunWarmth = 0,
    twilight = 0,
    mistColor?: THREE.Color
  ): void {
    this.sharedUniforms.uTime.value = time;
    this.sharedUniforms.uSunWarmth.value = sunWarmth;
    this.sharedUniforms.uTwilight.value = twilight;
    if (sunDir) this.sharedUniforms.uSunDir.value.copy(sunDir);
    if (mistColor) this.sharedUniforms.uMistColor.value.copy(mistColor);

    // Strictly ZERO yellow glow during daylight! Deep recessed slate-blue #2F4352 in day, warm honey only at sunset/twilight.
    const duskGlow = nightGlowIntensity > 0.15 ? nightGlowIntensity * 1.25 : 0.0;
    this.mats.windowGlow.emissiveIntensity = duskGlow;
    this.mats.windowGlow.color.set(nightGlowIntensity > 0.4 ? '#EBC77A' : '#2F4352');

    // Ambient Christmas fairy string lights appear ONLY once evening/night arrives (0 during day!)
    const christmasGlow = twilight > 0.08 ? Math.min(1.0, (twilight - 0.08) / 0.55) : 0.0;
    this.christmasLightsMat.uniforms.uTime.value = time;
    this.christmasLightsMat.uniforms.uNightGlow.value = christmasGlow;
  }

  private createGableRoofGeometry(): THREE.BufferGeometry {
    const shape = new THREE.Shape();
    shape.moveTo(-0.5, 0);
    shape.lineTo(0.5, 0);
    shape.lineTo(0, 1);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.025,
      bevelSegments: 1,
    });
    geo.translate(0, 0, -0.5);
    geo.computeVertexNormals();
    return geo;
  }

  private createHipRoofGeometry(): THREE.BufferGeometry {
    const geo = new THREE.ConeGeometry(0.75, 1, 4);
    geo.rotateY(Math.PI / 4);
    geo.translate(0, 0.5, 0);
    geo.computeVertexNormals();
    return geo;
  }

  // ==================== UNIFIED MULTI-CARD GOUACHE FOLIAGE CLOUDS (SPHERICAL NORMAL TRANSFER) ====================

  // 46+ overlapping alpha-cutout gouache leaf-dab cards arranged in an asymmetric painted broadleaf cloud.
  // Every vertex normal is overwritten to N = normalize(P_vertex - C_canopy + (0, 0.35, 0))!
  private createBroadleafCloudGeometry(seed: number, cardCount: number): THREE.BufferGeometry {
    const rand = seededRand(seed);
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const canopyCenter = new THREE.Vector3(0, 1.48, 0);
    // Asymmetric multi-lobe cloud silhouette matching Studio Ghibli broadleaf oaks & cherry trees
    const lobes = [
      { cx: 0.0, cy: 1.56, cz: 0.0, rx: 0.72, ry: 0.56, rz: 0.72 },
      { cx: 0.44, cy: 1.38, cz: 0.22, rx: 0.54, ry: 0.44, rz: 0.52 },
      { cx: -0.46, cy: 1.42, cz: -0.18, rx: 0.56, ry: 0.44, rz: 0.54 },
      { cx: 0.14, cy: 1.88, cz: -0.12, rx: 0.48, ry: 0.42, rz: 0.48 },
      { cx: -0.16, cy: 1.24, cz: 0.42, rx: 0.46, ry: 0.38, rz: 0.46 },
    ];

    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();

    let offset = 0;
    for (let i = 0; i < cardCount; i++) {
      const lobe = lobes[i % lobes.length];
      // Place cards around outer shell of each lobe so silhouette is airy, layered, and fluffy
      const u = rand() * Math.PI * 2;
      const cosPhi = rand() * 1.75 - 0.8; // bias slightly upward
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const rad = 0.52 + rand() * 0.52;

      const cx = lobe.cx + Math.cos(u) * sinPhi * lobe.rx * rad;
      const cy = lobe.cy + cosPhi * lobe.ry * rad;
      const cz = lobe.cz + Math.sin(u) * sinPhi * lobe.rz * rad;

      const cardSize = 0.64 + rand() * 0.44;
      e.set((rand() - 0.5) * 1.1, rand() * Math.PI * 2, (rand() - 0.5) * 0.9);
      q.setFromEuler(e);

      const corners: [number, number, number, number][] = [
        [-0.5, -0.5, 0, 0],
        [0.5, -0.5, 1, 0],
        [0.5, 0.5, 1, 1],
        [-0.5, 0.5, 0, 1],
      ];

      for (const [lx, ly, uvx, uvy] of corners) {
        v.set(lx * cardSize, ly * cardSize, 0).applyQuaternion(q);
        v.x += cx;
        v.y += cy;
        v.z += cz;
        positions.push(v.x, v.y, v.z);

        // SPHERICAL NORMAL TRANSFER from unified canopy center (+0.35 Y upward sky bias)
        n.set(v.x - canopyCenter.x, v.y - canopyCenter.y + 0.35, v.z - canopyCenter.z).normalize();
        normals.push(n.x, n.y, n.z);

        // Rich inner-shadow to sunlit-rim canopy AO so clumps have strong depth!
        const distFromCenter = Math.hypot(v.x - canopyCenter.x, (v.y - canopyCenter.y) * 1.15, v.z - canopyCenter.z);
        const yBias = (v.y - canopyCenter.y) * 0.28;
        const ao = Math.min(1.12, Math.max(0.56, 0.62 + distFromCenter * 0.36 + yBias));
        colors.push(ao, ao, ao);
        uvs.push(uvx, uvy);
      }

      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
      offset += 4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  // Tall, slender tiered drooping northern spruce pines with distinct jagged branch gaps & visible dark-brown lower trunk!
  private createPineCloudGeometry(seed: number, cardCount: number): THREE.BufferGeometry {
    const rand = seededRand(seed);
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const canopyCenter = new THREE.Vector3(0, 2.35, 0);
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();

    let offset = 0;
    for (let i = 0; i < cardCount; i++) {
      const t = i / (cardCount - 1); // 0 = lower airy bough tier leaving trunk visible, 1 = tall slender spire tip
      const y = 0.88 + t * 3.15 + (rand() - 0.5) * 0.14;
      const tierRadius = (1.0 - t * 0.86) * 0.56;
      const angle = i * 2.39996 + rand() * 0.52;
      const rad = tierRadius * (0.42 + rand() * 0.62);

      const cx = Math.cos(angle) * rad;
      const cz = Math.sin(angle) * rad;

      const cardW = (0.68 - t * 0.40) * (0.85 + rand() * 0.32);
      const cardH = (0.86 - t * 0.36) * (0.85 + rand() * 0.34);

      // Droop jagged spruce branch cards outward & downward
      e.set(0.36 + (1 - t) * 0.28 + (rand() - 0.5) * 0.22, -angle + Math.PI / 2, (rand() - 0.5) * 0.30);
      q.setFromEuler(e);

      const corners: [number, number, number, number][] = [
        [-0.5, -0.5, 0, 0],
        [0.5, -0.5, 1, 0],
        [0.5, 0.5, 1, 1],
        [-0.5, 0.5, 0, 1],
      ];

      for (const [lx, ly, uvx, uvy] of corners) {
        v.set(lx * cardW, ly * cardH, 0).applyQuaternion(q);
        v.x += cx;
        v.y += y;
        v.z += cz;
        positions.push(v.x, v.y, v.z);

        // Unified spherical normal transfer across the tall spruce crown
        n.set(v.x - canopyCenter.x, (v.y - canopyCenter.y) * 0.55 + 0.30, v.z - canopyCenter.z).normalize();
        normals.push(n.x, n.y, n.z);

        // Strong dark spruce core -> sunlit outer bough tips!
        const ao = Math.min(1.10, Math.max(0.55, 0.58 + t * 0.32 + Math.hypot(v.x, v.z) * 0.22));
        colors.push(ao, ao, ao);
        uvs.push(uvx, uvy);
      }

      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
      offset += 4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private createBushCloudGeometry(seed: number, cardCount: number): THREE.BufferGeometry {
    const rand = seededRand(seed);
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const center = new THREE.Vector3(0, 0.32, 0);
    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();

    let offset = 0;
    for (let i = 0; i < cardCount; i++) {
      const a = (i / cardCount) * Math.PI * 2 + rand() * 0.5;
      const rad = 0.14 + rand() * 0.34;
      const cx = Math.cos(a) * rad;
      const cy = 0.22 + rand() * 0.26;
      const cz = Math.sin(a) * rad;
      const s = 0.46 + rand() * 0.26;

      e.set((rand() - 0.5) * 0.9, rand() * Math.PI * 2, (rand() - 0.5) * 0.8);
      q.setFromEuler(e);

      const corners: [number, number, number, number][] = [
        [-0.5, -0.5, 0, 0],
        [0.5, -0.5, 1, 0],
        [0.5, 0.5, 1, 1],
        [-0.5, 0.5, 0, 1],
      ];

      for (const [lx, ly, uvx, uvy] of corners) {
        v.set(lx * s, ly * s, 0).applyQuaternion(q);
        v.x += cx;
        v.y += cy;
        v.z += cz;
        positions.push(v.x, v.y, v.z);

        n.set(v.x - center.x, v.y - center.y + 0.35, v.z - center.z).normalize();
        normals.push(n.x, n.y, n.z);

        const ao = Math.min(1.04, 0.82 + (v.y * 0.45));
        colors.push(ao, ao, ao);
        uvs.push(uvx, uvy);
      }

      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
      offset += 4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  // Soft cool lavender-slate contact ambient occlusion grounded under buildings, trees, and rocks
  private addContactAO(parent: THREE.Group, sx: number, sz: number, y = 0.03): void {
    const ao = new THREE.Mesh(this.sharedPlane, this.mats.contactAo);
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(0, y, 0);
    ao.scale.set(sx, sz, 1);
    ao.renderOrder = 1;
    parent.add(ao);
  }

  private addMesh(
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx = 0,
    ry = 0,
    rz = 0,
    castShadow = true
  ): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private getRoofMat(tone: number): THREE.MeshLambertMaterial {
    if (tone === 0) return this.mats.roofSlate;
    if (tone === 1) return this.mats.roofBurgundy;
    if (tone === 2) return this.mats.roofTerracotta;
    return this.mats.roofMossy;
  }

  // Deeply recessed dark-framed mullioned window with protruding dark lintel/sill & crisp cream mullions
  private addMullionedWindow(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    faceAxis: 'z+' | 'z-' | 'x+' | 'x-'
  ): void {
    const isZ = faceAxis === 'z+' || faceAxis === 'z-';
    const sign = faceAxis === 'z+' || faceAxis === 'x+' ? 1 : -1;
    const fx = isZ ? x : x + sign * 0.022;
    const fz = isZ ? z + sign * 0.022 : z;
    const gx = isZ ? x : x + sign * 0.018;
    const gz = isZ ? z + sign * 0.018 : z;
    const mx = isZ ? x : x + sign * 0.032;
    const mz = isZ ? z + sign * 0.032 : z;
    const lx = isZ ? x : x + sign * 0.042;
    const lz = isZ ? z + sign * 0.042 : z;

    // Protruding dark timber outer frame & header/sill for crisp recessed depth shadow!
    this.addMesh(parent, this.sharedBox, this.mats.timber, fx, y, fz, isZ ? w + 0.04 : 0.05, h + 0.04, isZ ? 0.05 : w + 0.04, 0, 0, 0, false);
    this.addMesh(parent, this.sharedBox, this.mats.timber, lx, y + h * 0.5 + 0.02, lz, isZ ? w + 0.09 : 0.065, 0.045, isZ ? 0.065 : w + 0.09, 0, 0, 0, false);
    this.addMesh(parent, this.sharedBox, this.mats.timber, lx, y - h * 0.5 - 0.02, lz, isZ ? w + 0.08 : 0.065, 0.04, isZ ? 0.065 : w + 0.08, 0, 0, 0, false);
    // Dark recessed slate glass
    this.addMesh(parent, this.sharedBox, this.mats.windowGlow, gx, y, gz, isZ ? w * 0.78 : 0.052, h * 0.78, isZ ? 0.052 : w * 0.78, 0, 0, 0, false);
    // Crisp cream cross-mullions
    this.addMesh(parent, this.sharedBox, this.mats.plaster, mx, y, mz, isZ ? 0.024 : 0.028, h * 0.78, isZ ? 0.028 : 0.024, 0, 0, 0, false);
    this.addMesh(parent, this.sharedBox, this.mats.plaster, mx, y, mz, isZ ? w * 0.78 : 0.028, 0.024, isZ ? 0.028 : w * 0.78, 0, 0, 0, false);
  }

  // Merges static child meshes sharing the same material & shadow flags inside a single structure group.
  // Cuts each building/bridge from ~45 draw calls down to ~5-6 draw calls so huge villages stay silky smooth!
  private optimizeStaticGroup(group: THREE.Group): void {
    interface Bucket {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      renderOrder: number;
      meshes: THREE.Mesh[];
    }
    const buckets = new Map<string, Bucket>();

    for (const child of group.children) {
      if (!(child instanceof THREE.Mesh)) continue;
      if (child.userData.noMerge) continue;
      const mat = child.material;
      if (Array.isArray(mat) || mat === this.mats.bannerGold) continue;

      const key = `${mat.uuid}|${child.castShadow ? 1 : 0}|${child.receiveShadow ? 1 : 0}|${child.renderOrder}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          mat,
          castShadow: child.castShadow,
          receiveShadow: child.receiveShadow,
          renderOrder: child.renderOrder,
          meshes: [],
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(child);
    }

    for (const bucket of buckets.values()) {
      if (bucket.meshes.length < 2) continue;
      const geos: THREE.BufferGeometry[] = [];
      let canMerge = true;

      for (const m of bucket.meshes) {
        m.updateMatrix();
        const src = m.geometry;
        const g = src.index ? src.toNonIndexed() : src.clone();
        // Normalize attribute set to (position, normal, uv) so mergeGeometries never fails
        for (const attrName of Object.keys(g.attributes)) {
          if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
            g.deleteAttribute(attrName);
          }
        }
        if (!g.attributes.normal) {
          g.computeVertexNormals();
        }
        if (!g.attributes.uv) {
          const count = g.attributes.position.count;
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
        }
        g.applyMatrix4(m.matrix);
        geos.push(g);
      }

      if (!canMerge || geos.length === 0) {
        geos.forEach((g) => g.dispose());
        continue;
      }

      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;

      for (const m of bucket.meshes) {
        group.remove(m);
        if (!this.sharedGeoSet.has(m.geometry)) {
          m.geometry.dispose();
        }
      }

      const mergedMesh = new THREE.Mesh(merged, bucket.mat);
      mergedMesh.castShadow = bucket.castShadow;
      mergedMesh.receiveShadow = bucket.receiveShadow;
      mergedMesh.renderOrder = bucket.renderOrder;
      mergedMesh.userData.ownedGeometry = true;
      group.add(mergedMesh);
    }
  }

  // Drapes warm multi-color ambient Christmas fairy string lights along cottage roof eaves & gables (night-only!)
  private addChristmasStringLights(
    parent: THREE.Group,
    halfW: number,
    halfD: number,
    eaveY: number,
    roofH: number,
    ridgeFlip: boolean,
    seed: number,
    offsetZ = 0
  ): void {
    const palette: [number, number, number][] = [
      [1.0, 0.85, 0.42], // warm golden fairy light
      [1.0, 0.42, 0.46], // cozy holiday crimson
      [0.45, 0.92, 0.58], // soft pine emerald
      [0.52, 0.84, 1.0], // frost ice-blue
      [1.0, 0.68, 0.34], // warm honey amber
    ];

    const positions: number[] = [];
    const colors: number[] = [];
    const phases: number[] = [];
    let bulbIdx = Math.floor(seed * 23);

    const pushBulb = (x: number, y: number, z: number) => {
      positions.push(x, y, z);
      const c = palette[bulbIdx % palette.length];
      colors.push(c[0], c[1], c[2]);
      phases.push(((bulbIdx * 0.37 + seed * 7.1) % 1.0) + 0.1);
      bulbIdx++;
    };

    const addSwag = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      count: number,
      sag: number
    ) => {
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const drop = Math.sin(t * Math.PI) * sag;
        pushBulb(
          x0 + (x1 - x0) * t,
          y0 + (y1 - y0) * t - drop,
          z0 + (z1 - z0) * t
        );
      }
    };

    const ew = halfW + 0.03;
    const ed = halfD + 0.03;
    const ey = eaveY - 0.02;

    // Front, back, left & right draped eave strings
    addSwag(-ew, ey, ed + offsetZ, ew, ey, ed + offsetZ, 6, 0.075);
    addSwag(-ew, ey, -ed + offsetZ, ew, ey, -ed + offsetZ, 6, 0.075);
    addSwag(ew, ey, -ed + offsetZ, ew, ey, ed + offsetZ, 5, 0.065);
    addSwag(-ew, ey, -ed + offsetZ, -ew, ey, ed + offsetZ, 5, 0.065);

    // Gable roofline peak string framing the triangle eaves
    const peakY = eaveY + roofH - 0.02;
    if (ridgeFlip) {
      addSwag(ew, ey, -ed + offsetZ, ew, peakY, offsetZ, 3, 0.03);
      addSwag(ew, peakY, offsetZ, ew, ey, ed + offsetZ, 3, 0.03);
      addSwag(-ew, ey, -ed + offsetZ, -ew, peakY, offsetZ, 3, 0.03);
      addSwag(-ew, peakY, offsetZ, -ew, ey, ed + offsetZ, 3, 0.03);
    } else {
      addSwag(-ew, ey, ed + offsetZ, 0, peakY, ed + offsetZ, 3, 0.03);
      addSwag(0, peakY, ed + offsetZ, ew, ey, ed + offsetZ, 3, 0.03);
      addSwag(-ew, ey, -ed + offsetZ, 0, peakY, -ed + offsetZ, 3, 0.03);
      addSwag(0, peakY, -ed + offsetZ, ew, ey, -ed + offsetZ, 3, 0.03);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 1));

    const pts = new THREE.Points(geo, this.christmasLightsMat);
    pts.renderOrder = 4;
    pts.userData.ownedGeometry = true;
    pts.userData.noMerge = true;
    parent.add(pts);
  }

  // ==================== BUILDINGS (TIERS 1-4 + EMERGENT CHURCH & WINDMILL) ====================

  public createBuildingMesh(desc: BuildingDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y, desc.z);
    group.rotation.y = desc.rotation;

    if (desc.kind === 'shack' || desc.kind === 'stilt_shack') {
      this.buildCoastalShack(group, desc);
    } else if (desc.kind === 'village_church') {
      this.buildVillageChurch(group, desc);
    } else if (desc.kind === 'village_windmill') {
      this.buildVillageWindmill(group, desc);
    } else if (
      desc.kind === 'tudor_small' ||
      desc.kind === 'tudor_tall' ||
      desc.kind === 'tudor_tavern'
    ) {
      this.buildTudorHouse(group, desc);
    } else if (desc.kind === 'castle_wall' || desc.kind === 'castle_gate') {
      this.buildCastleWall(group, desc);
    } else if (desc.kind === 'castle_tower') {
      this.buildCastleTower(group, desc);
    } else {
      this.buildPalacePiece(group, desc);
    }

    this.optimizeStaticGroup(group);
    return group;
  }

  private buildCoastalShack(group: THREE.Group, desc: BuildingDescriptor): void {
    const isStilt = desc.kind === 'stilt_shack';
    const deckY = isStilt ? 0.42 : 0.14;

    if (isStilt) {
      // Heavy weathered stone shore wall behind + tall wooden pilings reaching deep into the water!
      this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, -0.42, -0.22, 1.24, 0.96, 0.98);
      for (const sx of [-0.50, 0, 0.50]) {
        for (const sz of [-0.46, 0.06, 0.56]) {
          this.addMesh(group, this.sharedCyl, this.mats.timber, sx, deckY - 0.85, sz, 0.058, 1.85, 0.058);
        }
      }
      // Diagonal cross-braces between waterfront pilings
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, deckY - 0.36, 0.56, 1.12, 0.048, 0.048, 0, 0, 0.34);
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, deckY - 0.36, 0.56, 1.12, 0.048, 0.048, 0, 0, -0.34);
      this.addMesh(group, this.sharedBox, this.mats.cedar, 0, deckY, 0.16, 1.28, 0.1, 1.48);
      this.addMesh(group, this.sharedBox, this.mats.cedar, 0.12, deckY - 0.16, 0.94, 0.38, 0.07, 0.18);
      this.addMesh(group, this.sharedBox, this.mats.cedar, 0.12, deckY - 0.32, 1.08, 0.38, 0.07, 0.18);
      // Harbor lantern post
      this.addMesh(group, this.sharedCyl, this.mats.timber, 0.54, deckY + 0.44, 0.78, 0.032, 0.86, 0.032);
      this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0.54, deckY + 0.86, 0.78, 0.1, 0.12, 0.1, 0, 0, 0, false);
    } else {
      this.addContactAO(group, 1.85, 1.78);
      this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, -0.22, 0, 1.18, 0.65, 1.12);
    }

    const bodyH = 0.76;
    this.addMesh(group, this.sharedBox, this.mats.driftwood, 0, deckY + bodyH * 0.5, -0.05, 1.02, bodyH, 0.92);

    // 3D protruding dark timber framing & horizontal fascia
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, deckY + bodyH - 0.02, -0.05, 1.14, 0.07, 1.02);
    for (const sx of [-0.51, 0.51]) {
      for (const sz of [-0.51, 0.41]) {
        this.addMesh(group, this.sharedBox, this.mats.timber, sx, deckY + bodyH * 0.5, sz, 0.075, bodyH + 0.06, 0.075);
      }
    }

    const roofMat = desc.seed > 0.52 ? this.mats.roofSlate : this.mats.roofMossy;
    // Dark underside eave soffit shadow strip under overhanging roof
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, deckY + bodyH + 0.01, -0.05, 1.24, 0.06, 1.14);
    this.addMesh(group, this.gableRoofGeo, roofMat, 0, deckY + bodyH + 0.02, -0.05, 1.26, 0.68, 1.16);
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, deckY + bodyH + 0.68, -0.05, 0.085, 0.085, 1.20);

    this.addMesh(group, this.sharedBox, this.mats.timber, -0.06, deckY + 0.28, 0.42, 0.28, 0.52, 0.06);
    this.addMullionedWindow(group, 0.28, deckY + 0.46, 0.41, 0.24, 0.24, 'z+');

    this.addMesh(group, this.sharedCyl, this.mats.cedar, -0.38, deckY + 0.16, 0.58, 0.11, 0.26, 0.11);
    this.addMesh(group, this.sharedBox, this.mats.driftwood, -0.2, deckY + 0.15, 0.64, 0.2, 0.2, 0.2);

    // ~42% of cozy harbor cottages wear festive night-only Christmas string lights along the eaves
    if (desc.seed < 0.42) {
      this.addChristmasStringLights(group, 0.63, 0.58, deckY + bodyH + 0.02, 0.68, false, desc.seed, -0.05);
    }
  }

  private buildVillageChurch(group: THREE.Group, desc: BuildingDescriptor): void {
    this.addContactAO(group, 2.25, 2.55);
    const plinthDepth = Math.max(0.7, desc.retainingDrop + 0.6);
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, -plinthDepth * 0.5 + 0.1, 0, 1.38, plinthDepth, 1.88);

    const naveH = 1.28;
    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, 0.34, -0.08, 1.24, 0.68, 1.66);
    this.addMesh(group, this.sharedBox, this.mats.plaster, 0, 0.68 + (naveH - 0.68) * 0.5, -0.08, 1.22, naveH - 0.68, 1.64);
    for (const sx of [-0.66, 0.66]) {
      for (const sz of [-0.52, 0.16]) {
        this.addMesh(group, this.sharedBox, this.mats.limestone, sx, 0.54, sz, 0.14, 1.08, 0.18);
      }
    }

    this.addMesh(group, this.gableRoofGeo, this.mats.roofSlate, 0, naveH - 0.02, -0.08, 1.46, 0.96, 1.84);
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, naveH + 0.94, -0.08, 0.08, 0.08, 1.86);

    const towerH = 2.48;
    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, towerH * 0.5, 0.68, 0.78, towerH, 0.78);
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, towerH - 0.05, 0.68, 0.88, 0.14, 0.88);
    for (const side of [-1, 1]) {
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, towerH - 0.42, 0.68 + side * 0.39, 0.24, 0.42, 0.05);
      this.addMesh(group, this.sharedBox, this.mats.timber, side * 0.39, towerH - 0.42, 0.68, 0.05, 0.42, 0.24);
    }
    this.addMesh(group, this.sharedCone, this.mats.roofSlate, 0, towerH + 1.02, 0.68, 0.58, 2.02, 0.58);
    this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, towerH + 2.16, 0.68, 0.026, 0.42, 0.026);
    this.addMesh(group, this.sharedBox, this.mats.goldMetal, 0, towerH + 2.24, 0.68, 0.22, 0.032, 0.032);

    this.addMesh(group, this.sharedBox, this.mats.timber, 0, 0.38, 1.08, 0.34, 0.68, 0.06);
    this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, 1.24, 1.07, 0.2, 0.06, 0.2, Math.PI / 2, 0, 0);
    this.addMesh(group, this.sharedCyl, this.mats.windowGlow, 0, 1.24, 1.09, 0.15, 0.06, 0.15, Math.PI / 2, 0, 0);

    // Draped ivy breaking up church nave corner
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0.64, 0.55, -0.45, 0.75, 0.95, 1, 0, Math.PI / 2, 0, false);

    for (const sz of [-0.28, -0.68]) {
      this.addMullionedWindow(group, -0.62, 0.86, sz, 0.22, 0.42, 'x-');
      this.addMullionedWindow(group, 0.62, 0.86, sz, 0.22, 0.42, 'x+');
    }
  }

  private buildVillageWindmill(group: THREE.Group, desc: BuildingDescriptor): void {
    this.addContactAO(group, 2.15, 2.15);
    const plinthDepth = Math.max(0.68, desc.retainingDrop + 0.58);
    this.addMesh(group, this.sharedCyl, this.mats.limestoneDark, 0, -plinthDepth * 0.5 + 0.1, 0, 0.78, plinthDepth, 0.78);

    this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, 0.38, 0, 0.72, 0.76, 0.72);
    const towerGeo = new THREE.CylinderGeometry(0.44, 0.68, 2.05, 10);
    const towerMesh = new THREE.Mesh(towerGeo, this.mats.plaster);
    towerMesh.position.set(0, 1.68, 0);
    towerMesh.castShadow = true;
    towerMesh.receiveShadow = true;
    group.add(towerMesh);

    this.addMesh(group, this.sharedCyl, this.mats.timber, 0, 2.66, 0, 0.49, 0.1, 0.49);
    this.addMesh(group, this.sharedCone, this.mats.roofBurgundy, 0, 3.04, 0, 0.56, 0.76, 0.56);
    this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, 3.48, 0, 0.03, 0.24, 0.03);

    this.addMesh(group, this.sharedBox, this.mats.timber, 0, 0.34, 0.7, 0.3, 0.58, 0.06);
    this.addMullionedWindow(group, 0, 1.35, 0.56, 0.22, 0.26, 'z+');
    this.addMullionedWindow(group, 0.54, 1.65, 0, 0.22, 0.26, 'x+');
    this.addMesh(group, this.sharedCyl, this.mats.cedar, 0.48, 0.18, 0.58, 0.11, 0.28, 0.11);
    this.addMesh(group, this.sharedDodeca, this.mats.sailCanvas, -0.44, 0.16, 0.58, 0.16, 0.22, 0.14);

    const hub = new THREE.Group();
    hub.position.set(0, 2.52, 0.56);
    this.addMesh(hub, this.sharedCyl, this.mats.timber, 0, 0, -0.08, 0.09, 0.36, 0.09, Math.PI / 2, 0, 0);

    for (let i = 0; i < 4; i++) {
      const bladePivot = new THREE.Group();
      bladePivot.rotation.z = (i * Math.PI) / 2 + 0.35;
      this.addMesh(bladePivot, this.sharedBox, this.mats.timber, 0, 0.78, 0.02, 0.055, 1.54, 0.045);
      this.addMesh(bladePivot, this.sharedBox, this.mats.sailCanvas, 0.14, 0.92, 0.01, 0.26, 1.12, 0.02, 0, 0.14, 0);
      for (const ry of [0.46, 0.78, 1.1, 1.4]) {
        this.addMesh(bladePivot, this.sharedBox, this.mats.cedar, 0.14, ry, 0.025, 0.28, 0.03, 0.025);
      }
      hub.add(bladePivot);
    }

    group.add(hub);
    group.userData.windmillBlades = hub;
  }

  // Authentic European Fachwerk (half-timbered) house with tall stone plinth, 3D protruding dark timber cross-beams,
  // dark underside eave AO, recessed mullioned windows, and waterfront wooden pilings when next to water!
  private buildTudorHouse(group: THREE.Group, desc: BuildingDescriptor): void {
    const w = desc.kind === 'tudor_tavern' ? 1.44 : 1.18 + (desc.seed - 0.5) * 0.16;
    const d = desc.kind === 'tudor_tavern' ? 1.26 : 1.08 + (((desc.seed * 7) % 1) - 0.5) * 0.14;
    const f1H = 0.84; // Tall weathered stone masonry foundation ground floor!
    const f2H = desc.stories >= 3 ? 0.80 : 0.72;
    const f3H = desc.stories >= 3 ? 0.66 : 0;
    const isSeaside = desc.wallMask === 1 || desc.hasBanner;

    this.addContactAO(group, w + 0.82, d + 0.82);
    const plinthDepth = Math.max(0.88, desc.retainingDrop + 0.72);
    // Heavy weathered stone foundation plinth + projecting stone water-table ledge
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, -plinthDepth * 0.5 + 0.14, 0, w + 0.14, plinthDepth, d + 0.14);
    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, f1H * 0.5, 0, w + 0.02, f1H, d + 0.02);
    // Stone corner quoins & horizontal masonry cap
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, f1H - 0.03, 0, w + 0.08, 0.08, d + 0.08);

    // Seaside houses sprout overhanging wooden docks & tall wooden pilings reaching deep into the water!
    if (isSeaside) {
      this.addMesh(group, this.sharedBox, this.mats.cedar, 0, 0.18, d * 0.5 + 0.34, w + 0.18, 0.09, 0.72);
      for (const px of [-w * 0.48, 0, w * 0.48]) {
        this.addMesh(group, this.sharedCyl, this.mats.timber, px, -0.68, d * 0.5 + 0.60, 0.06, 1.82, 0.06);
        this.addMesh(group, this.sharedCyl, this.mats.timber, px, -0.68, d * 0.5 + 0.14, 0.055, 1.82, 0.055);
      }
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, -0.22, d * 0.5 + 0.60, w * 0.96, 0.05, 0.05, 0, 0, 0.24);
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, -0.22, d * 0.5 + 0.60, w * 0.96, 0.05, 0.05, 0, 0, -0.24);
    }

    // Overhanging (jettied) cream plaster upper story + 3D dark-brown corbel brackets beneath the overhang!
    const jw = w + 0.18;
    const jd = d + 0.18;
    this.addMesh(group, this.sharedBox, this.mats.plaster, 0, f1H + f2H * 0.5, 0, jw, f2H, jd);

    // Dark soffit AO & protruding timber corbels under the jettied overhang
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, f1H + 0.01, 0, jw + 0.08, 0.09, jd + 0.08);
    for (const cx of [-jw * 0.42, 0, jw * 0.42]) {
      this.addMesh(group, this.sharedBox, this.mats.timber, cx, f1H - 0.09, jd * 0.5 - 0.03, 0.075, 0.16, 0.12, 0.35, 0, 0);
      this.addMesh(group, this.sharedBox, this.mats.timber, cx, f1H - 0.09, -jd * 0.5 + 0.03, 0.075, 0.16, 0.12, -0.35, 0, 0);
    }

    // Authentic 3D protruding Fachwerk (half-timbered) cross-beams on ALL 4 walls!
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, f1H + f2H, 0, jw + 0.08, 0.085, jd + 0.08);
    // Horizontal mid-rail beam around all 4 faces
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, f1H + f2H * 0.36, 0, jw + 0.065, 0.055, jd + 0.065);

    // Thick vertical corner & central studs
    for (const sx of [-jw * 0.5, 0, jw * 0.5]) {
      for (const sz of [-jd * 0.5, jd * 0.5]) {
        this.addMesh(group, this.sharedBox, this.mats.timber, sx, f1H + f2H * 0.5, sz, 0.08, f2H + 0.02, 0.08);
      }
    }
    for (const sx of [-jw * 0.5, jw * 0.5]) {
      this.addMesh(group, this.sharedBox, this.mats.timber, sx, f1H + f2H * 0.5, 0, 0.08, f2H + 0.02, 0.08);
    }
    // Protruding diagonal Fachwerk X/V cross-braces on front, back, left & right walls!
    for (const sz of [-jd * 0.5 - 0.012, jd * 0.5 + 0.012]) {
      this.addMesh(group, this.sharedBox, this.mats.timber, -jw * 0.25, f1H + f2H * 0.5, sz, 0.062, f2H * 0.96, 0.062, 0, 0, 0.56);
      this.addMesh(group, this.sharedBox, this.mats.timber, jw * 0.25, f1H + f2H * 0.5, sz, 0.062, f2H * 0.96, 0.062, 0, 0, -0.56);
    }
    for (const sx of [-jw * 0.5 - 0.012, jw * 0.5 + 0.012]) {
      this.addMesh(group, this.sharedBox, this.mats.timber, sx, f1H + f2H * 0.5, -jd * 0.25, 0.062, f2H * 0.96, 0.062, 0.56, 0, 0);
      this.addMesh(group, this.sharedBox, this.mats.timber, sx, f1H + f2H * 0.5, jd * 0.25, 0.062, f2H * 0.96, 0.062, -0.56, 0, 0);
    }

    let roofY = f1H + f2H;
    let roofW = jw + 0.34;
    let roofD = jd + 0.32;
    if (f3H > 0) {
      const tw = jw + 0.08;
      const td = jd + 0.08;
      this.addMesh(group, this.sharedBox, this.mats.plaster, 0, roofY + f3H * 0.5, 0, tw, f3H, td);
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, roofY + f3H, 0, tw + 0.07, 0.08, td + 0.07);
      for (const sx of [-tw * 0.5, 0, tw * 0.5]) {
        for (const sz of [-td * 0.5, td * 0.5]) {
          this.addMesh(group, this.sharedBox, this.mats.timber, sx, roofY + f3H * 0.5, sz, 0.075, f3H, 0.075);
        }
      }
      for (const sz of [-td * 0.5 - 0.01, td * 0.5 + 0.01]) {
        this.addMesh(group, this.sharedBox, this.mats.timber, -tw * 0.26, roofY + f3H * 0.5, sz, 0.056, f3H * 0.92, 0.056, 0, 0, 0.52);
        this.addMesh(group, this.sharedBox, this.mats.timber, tw * 0.26, roofY + f3H * 0.5, sz, 0.056, f3H * 0.92, 0.056, 0, 0, -0.52);
      }
      roofY += f3H;
      roofW = tw + 0.34;
      roofD = td + 0.32;
    }

    const roofMat = this.getRoofMat(desc.roofTone);
    const roofH = 0.94 + desc.seed * 0.28;
    const ridgeFlip = desc.seed > 0.55;
    // Dark recessed underside roof eave / soffit AO strip so every roof overhang casts crisp grounded depth!
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, roofY + 0.01, 0, roofW - 0.04, 0.07, roofD - 0.04);
    if (ridgeFlip) {
      this.addMesh(group, this.gableRoofGeo, roofMat, 0, roofY + 0.02, 0, roofD, roofH, roofW, 0, Math.PI / 2, 0);
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, roofY + roofH + 0.02, 0, roofW + 0.08, 0.09, 0.1);
    } else {
      this.addMesh(group, this.gableRoofGeo, roofMat, 0, roofY + 0.02, 0, roofW, roofH, roofD);
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, roofY + roofH + 0.02, 0, 0.1, 0.09, roofD + 0.08);
    }

    if (desc.stories >= 2 && desc.seed > 0.35) {
      this.addMesh(group, this.sharedBox, this.mats.plaster, 0.22, roofY + 0.30, roofD * 0.28, 0.36, 0.36, 0.38);
      this.addMesh(group, this.gableRoofGeo, roofMat, 0.22, roofY + 0.47, roofD * 0.28, 0.44, 0.26, 0.48);
      this.addMullionedWindow(group, 0.22, roofY + 0.30, roofD * 0.47, 0.20, 0.22, 'z+');
    }

    if (desc.hasChimney) {
      this.addMesh(group, this.sharedBox, this.mats.limestoneDark, -roofW * 0.26, roofY + roofH * 0.65, -roofD * 0.16, 0.24, 0.84, 0.24);
      this.addMesh(group, this.sharedBox, this.mats.timber, -roofW * 0.26, roofY + roofH * 0.65 + 0.44, -roofD * 0.16, 0.30, 0.08, 0.30);
    }

    // Timber entry door + overhanging shingle porch canopy
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, 0.32, d * 0.5 + 0.03, 0.32, 0.60, 0.07);
    this.addMesh(group, this.sharedBox, this.mats.cedar, 0, 0.66, d * 0.5 + 0.14, 0.48, 0.07, 0.26, 0.26, 0, 0);

    for (const wx of [-jw * 0.26, jw * 0.26]) {
      this.addMullionedWindow(group, wx, f1H + f2H * 0.54, jd * 0.5, 0.26, 0.30, 'z+');
      this.addMullionedWindow(group, wx, f1H + f2H * 0.54, -jd * 0.5, 0.26, 0.30, 'z-');
      this.addMesh(group, this.sharedBox, this.mats.cedar, wx, f1H + f2H * 0.33, jd * 0.5 + 0.08, 0.30, 0.08, 0.11);
      this.addMesh(group, this.sharedBox, this.mats.mossCap, wx, f1H + f2H * 0.39, jd * 0.5 + 0.08, 0.26, 0.06, 0.09);
    }

    if (f3H > 0) {
      this.addMullionedWindow(group, 0, f1H + f2H + f3H * 0.5, (jd + 0.08) * 0.5, 0.28, 0.30, 'z+');
    }

    // Thick cascading dark-green ivy climbing the stone foundation corner
    if (desc.seed > 0.42) {
      this.addMesh(group, this.sharedPlane, this.mats.ivySheet, w * 0.54, 0.42, 0.10, 0.72, 0.92, 1, 0, Math.PI / 2, 0, false);
    }

    if (desc.hasSign) {
      this.addMesh(group, this.sharedBox, this.mats.timber, jw * 0.38, f1H + 0.14, jd * 0.5 + 0.22, 0.045, 0.045, 0.38);
      this.addMesh(group, this.sharedCyl, this.mats.goldMetal, jw * 0.38, f1H - 0.04, jd * 0.5 + 0.30, 0.15, 0.04, 0.15, Math.PI / 2, 0, 0);
    }

    // ~46% of village cottages & taverns twinkle with ambient Christmas fairy lights at night!
    if (desc.seed < 0.46 || desc.kind === 'tudor_tavern') {
      this.addChristmasStringLights(group, roofW * 0.5, roofD * 0.5, roofY + 0.02, roofH, ridgeFlip, desc.seed);
    }
  }

  // Tall shared stone cliff retaining wall with recessed dark vaulted stone viaduct arches & dense vertical ivy curtains!
  private addRetainingVault(group: THREE.Group, width: number, depth: number, drop: number): void {
    this.addContactAO(group, width + 0.9, depth + 0.9);
    const skirtH = Math.max(1.38, drop + 1.15);
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, -skirtH * 0.5 + 0.06, 0, width, skirtH, depth);

    // Recessed shadowed stone viaduct archway niches + protruding stone buttress piers on all 4 sides!
    const archH = Math.min(skirtH * 0.72, 1.05);
    const archW = width * 0.48;
    const archD = depth * 0.48;
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0, -archH * 0.52 - 0.14, depth * 0.505, archW, archH, 0.06, 0, 0, 0, false);
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0, -archH * 0.52 - 0.14, -depth * 0.505, archW, archH, 0.06, 0, 0, 0, false);
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, width * 0.505, -archH * 0.52 - 0.14, 0, 0.06, archH, archD, 0, 0, 0, false);
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, -width * 0.505, -archH * 0.52 - 0.14, 0, 0.06, archH, archD, 0, 0, 0, false);

    // Heavy stone viaduct buttress piers framing each archway
    for (const sx of [-width * 0.44, width * 0.44]) {
      this.addMesh(group, this.sharedBox, this.mats.limestone, sx, -skirtH * 0.48, depth * 0.54, 0.28, skirtH * 0.96, 0.22);
      this.addMesh(group, this.sharedBox, this.mats.limestone, sx, -skirtH * 0.48, -depth * 0.54, 0.28, skirtH * 0.96, 0.22);
    }
    for (const sz of [-depth * 0.44, depth * 0.44]) {
      this.addMesh(group, this.sharedBox, this.mats.limestone, width * 0.54, -skirtH * 0.48, sz, 0.22, skirtH * 0.96, 0.28);
      this.addMesh(group, this.sharedBox, this.mats.limestone, -width * 0.54, -skirtH * 0.48, sz, 0.22, skirtH * 0.96, 0.28);
    }
    // Projecting stone cornice molding ledge topping the viaduct arches
    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, -0.02, 0, width + 0.24, 0.22, depth + 0.24);

    // Thick lush vertical curtains of dark-green hanging ivy cascading down the stone masonry!
    const ivyH = Math.min(skirtH * 0.96, 1.72);
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0, -ivyH * 0.36, depth * 0.65, width * 1.14, ivyH, 1, 0, 0, 0, false);
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0, -ivyH * 0.36, -depth * 0.65, width * 1.14, ivyH, 1, 0, Math.PI, 0, false);
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, width * 0.65, -ivyH * 0.36, 0, depth * 1.14, ivyH, 1, 0, Math.PI / 2, 0, false);
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, -width * 0.65, -ivyH * 0.36, 0, depth * 1.14, ivyH, 1, 0, -Math.PI / 2, 0, false);
  }

  private buildCastleWall(group: THREE.Group, desc: BuildingDescriptor): void {
    const wallH = 1.78;
    const wallThick = 0.78;
    const span = CELL_SIZE + 0.10;

    this.addRetainingVault(group, CELL_SIZE * 1.06, CELL_SIZE * 1.06, desc.retainingDrop);

    if (desc.kind === 'castle_gate') {
      this.addMesh(group, this.sharedBox, this.mats.limestone, -0.52, wallH * 0.55, 0, 0.50, wallH * 1.12, 1.02);
      this.addMesh(group, this.sharedBox, this.mats.limestone, 0.52, wallH * 0.55, 0, 0.50, wallH * 1.12, 1.02);
      this.addMesh(group, this.sharedBox, this.mats.limestone, 0, wallH * 0.96, 0, 1.56, 0.68, 1.08);
      // Recessed dark arch interior shadow under gatehouse
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, wallH * 0.62, 0, 0.56, 0.14, 1.04);
      for (let mx = -0.62; mx <= 0.63; mx += 0.31) {
        this.addMesh(group, this.sharedBox, this.mats.limestone, mx, wallH * 1.34, 0.46, 0.18, 0.24, 0.18);
        this.addMesh(group, this.sharedBox, this.mats.limestone, mx, wallH * 1.34, -0.46, 0.18, 0.24, 0.18);
      }
      this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0.58, 0.88, 0.54, 0.72, 1.35, 1, 0, 0, 0, false);
      return;
    }

    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, wallH * 0.5, 0, wallThick + 0.14, wallH, wallThick + 0.14);

    group.rotation.y = 0;
    const halfSpan = span * 0.5;
    const mask = desc.wallMask;
    const dirs: [number, number, number][] = [
      [1, 0, -1],
      [2, 1, 0],
      [4, 0, 1],
      [8, -1, 0],
    ];

    for (const [bit, dx, dz] of dirs) {
      if ((mask & bit) === 0) continue;
      const sx = dx !== 0 ? halfSpan : wallThick;
      const sz = dz !== 0 ? halfSpan : wallThick;
      this.addMesh(group, this.sharedBox, this.mats.limestone, dx * halfSpan * 0.5, wallH * 0.5, dz * halfSpan * 0.5, sx, wallH, sz);
      // Recessed stone machicolation cornice shadow band beneath battlements
      this.addMesh(group, this.sharedBox, this.mats.limestoneDark, dx * halfSpan * 0.5, wallH - 0.10, dz * halfSpan * 0.5, sx + 0.08, 0.14, sz + 0.08);
      this.addMesh(group, this.sharedBox, this.mats.limestone, dx * halfSpan * 0.55 + (dz !== 0 ? 0.26 : 0), wallH + 0.14, dz * halfSpan * 0.55 + (dx !== 0 ? 0.26 : 0), 0.22, 0.26, 0.22);
      this.addMesh(group, this.sharedBox, this.mats.limestone, dx * halfSpan * 0.55 - (dz !== 0 ? 0.26 : 0), wallH + 0.14, dz * halfSpan * 0.55 - (dx !== 0 ? 0.26 : 0), 0.22, 0.26, 0.22);
    }

    for (const ox of [-0.28, 0.28]) {
      for (const oz of [-0.28, 0.28]) {
        this.addMesh(group, this.sharedBox, this.mats.limestone, ox, wallH + 0.14, oz, 0.20, 0.26, 0.20);
      }
    }

    // Thick cascading ivy curtains draping down both sides of curtain wall
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0, wallH * 0.56, wallThick * 0.58, 1.05, 1.38, 1, 0, 0, 0, false);
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0, wallH * 0.56, -wallThick * 0.58, 1.05, 1.38, 1, 0, Math.PI, 0, false);
  }

  // Tall, slender, varied fairytale spire tower (no more fat repetitive stubby cylinders!)
  private buildCastleTower(group: THREE.Group, desc: BuildingDescriptor): void {
    const radius = 0.44 + desc.seed * 0.08;
    const towerH = 3.25 + desc.seed * 0.90;

    this.addRetainingVault(group, CELL_SIZE * 1.06, CELL_SIZE * 1.06, desc.retainingDrop);

    // Square weathered stone base turret transitioning into slender cylindrical upper spire!
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, 0.62, 0, 1.12, 1.24, 1.12);
    this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, towerH * 0.52, 0, radius, towerH, radius);
    // Projecting upper gallery corbel ring + dark shadow underside
    this.addMesh(group, this.sharedCyl, this.mats.timber, 0, towerH - 0.16, 0, radius + 0.10, 0.08, radius + 0.10);
    this.addMesh(group, this.sharedCyl, this.mats.limestoneDark, 0, towerH - 0.04, 0, radius + 0.12, 0.22, radius + 0.12);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.addMesh(
        group,
        this.sharedBox,
        this.mats.limestone,
        Math.cos(a) * (radius + 0.05),
        towerH + 0.16,
        Math.sin(a) * (radius + 0.05),
        0.16,
        0.24,
        0.16,
        0,
        -a,
        0
      );
    }

    // Tall slender muted weathered spire cone (slate blue / weathered mauve / dusty terracotta)
    const spireMat = this.getRoofMat(desc.roofTone);
    const spireH = 1.85 + desc.seed * 0.45;
    this.addMesh(group, this.sharedCone, spireMat, 0, towerH + spireH * 0.5 + 0.04, 0, radius + 0.18, spireH, radius + 0.18);
    this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, towerH + spireH + 0.22, 0, 0.032, 0.42, 0.032);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this.addMesh(
        group,
        this.sharedBox,
        this.mats.windowGlow,
        Math.cos(a) * (radius + 0.015),
        towerH * 0.72,
        Math.sin(a) * (radius + 0.015),
        0.12,
        0.38,
        0.07,
        0,
        -a + Math.PI / 2,
        0
      );
    }

    // Lush trailing dark-green ivy climbing up the stone tower base
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, radius + 0.08, 1.15, 0, 0.96, 1.85, 1, 0, Math.PI / 2, 0, false);
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0, 0.95, -radius - 0.08, 0.88, 1.55, 1, 0, Math.PI, 0, false);

    if (desc.hasBanner) {
      this.addMesh(group, this.sharedBox, this.mats.bannerGold, 0, towerH * 0.62, radius + 0.10, 0.22, 1.05, 0.03, 0, 0, 0, false);
    }
  }

  // Unified terraced stone castle keep halls & vaulted wings fusing across adjacent castle tiles!
  private buildPalacePiece(group: THREE.Group, desc: BuildingDescriptor): void {
    const isKeep = desc.kind === 'palace_keep';
    const w = CELL_SIZE * 1.12; // Slightly overlaps adjacent tile so castles fuse into unified massing!
    const d = CELL_SIZE * 1.12;
    const h = isKeep ? 2.45 + desc.seed * 0.42 : 1.85 + desc.seed * 0.30;

    this.addRetainingVault(group, w + 0.06, d + 0.06, desc.retainingDrop);

    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, h * 0.5, 0, w, h, d);
    // Horizontal stone stringcourses & corner stone buttress pilasters
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, h * 0.52, 0, w + 0.08, 0.10, d + 0.08);
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, h - 0.04, 0, w + 0.12, 0.14, d + 0.12);
    // Dark roof eave shadow cornice under overhanging castle roof
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, h + 0.02, 0, w + 0.16, 0.08, d + 0.16);

    for (const off of [-0.38, 0.38]) {
      this.addMullionedWindow(group, off, h * 0.72, d * 0.5, 0.24, 0.48, 'z+');
      this.addMullionedWindow(group, off, h * 0.72, -d * 0.5, 0.24, 0.48, 'z-');
      this.addMullionedWindow(group, w * 0.5, h * 0.72, off, 0.24, 0.48, 'x+');
      this.addMullionedWindow(group, -w * 0.5, h * 0.72, off, 0.24, 0.48, 'x-');
    }

    const roofMat = this.getRoofMat(desc.roofTone);
    const roofH = isKeep ? 1.32 : 0.98;
    // Broad pitched European castle keep roof (gable hall + cross-gable dormer!)
    this.addMesh(group, this.gableRoofGeo, roofMat, 0, h + 0.03, 0, w + 0.26, roofH, d + 0.24);
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, h + roofH + 0.03, 0, 0.10, 0.09, d + 0.28);

    if (isKeep) {
      this.addMesh(group, this.gableRoofGeo, roofMat, 0, h + 0.03, 0, d + 0.20, roofH * 0.88, w * 0.74, 0, Math.PI / 2, 0);
      this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, h + roofH + 0.16, 0, 0.038, 0.38, 0.038);

      // Only occasional tall slender corner pinnacle turret on grand keep
      if (desc.seed > 0.48) {
        const tx = w * 0.44;
        const tz = d * 0.44;
        this.addMesh(group, this.sharedCyl, this.mats.limestone, tx, h * 0.68, tz, 0.28, h * 1.25, 0.28);
        this.addMesh(group, this.sharedCone, this.mats.roofSlate, tx, h * 1.32 + 0.62, tz, 0.34, 1.24, 0.34);
        this.addMesh(group, this.sharedCyl, this.mats.goldMetal, tx, h * 1.32 + 1.32, tz, 0.026, 0.26, 0.026);
      }
    }

    // Thick cascading vertical ivy curtains draping down palace stonework
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, w * 0.54, h * 0.36, -0.22, 0.96, 1.48, 1, 0, Math.PI / 2, 0, false);
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, -0.20, h * 0.32, d * 0.54, 0.92, 1.38, 1, 0, 0, 0, false);

    if (desc.hasBanner) {
      this.addMesh(group, this.sharedBox, this.mats.bannerGold, 0, h * 0.60, d * 0.5 + 0.07, 0.26, 1.12, 0.03, 0, 0, 0, false);
    }
  }

  // ==================== ARCHED BRIDGES & HARBOR PIERS ====================

  public createBridgeMesh(desc: BridgeDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y, desc.z);
    if (desc.axis === 'z') {
      group.rotation.y = Math.PI / 2;
    }

    const totalLen = (desc.span + 0.95) * CELL_SIZE;
    const width = 1.1;
    const archPeak = Math.min(2.15, 1.42 + desc.span * 0.15);
    const segments = Math.max(10, desc.span * 5);
    const deckMat = desc.isStone ? this.mats.limestone : this.mats.cedar;
    const railMat = desc.isStone ? this.mats.limestoneDark : this.mats.timber;

    for (const endSign of [-1, 1]) {
      const ax = endSign * (totalLen * 0.47);
      this.addMesh(group, this.sharedBox, this.mats.limestoneDark, ax, -0.25, 0, 0.65, 0.95, width + 0.22);
    }

    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const tm = (t0 + t1) * 0.5;
      const x0 = (t0 - 0.5) * totalLen;
      const x1 = (t1 - 0.5) * totalLen;
      const y0 = Math.sin(t0 * Math.PI) * archPeak;
      const y1 = Math.sin(t1 * Math.PI) * archPeak;
      const ym = (y0 + y1) * 0.5;
      const xm = (x0 + x1) * 0.5;
      const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.04;
      const pitch = Math.atan2(y1 - y0, x1 - x0);

      this.addMesh(group, this.sharedBox, deckMat, xm, ym, 0, segLen, 0.15, width, 0, 0, pitch);

      for (const side of [-1, 1]) {
        const rz = side * (width * 0.5 - 0.05);
        this.addMesh(group, this.sharedBox, railMat, xm, ym - 0.09, rz, segLen + 0.04, 0.12, 0.09, 0, 0, pitch);
        this.addMesh(group, this.sharedBox, railMat, xm, ym + 0.36, rz, segLen + 0.03, 0.075, 0.075, 0, 0, pitch);
        if (i % 2 === 0 || i === segments - 1) {
          this.addMesh(group, this.sharedBox, railMat, xm, ym + 0.18, rz, 0.075, 0.36, 0.075);
        }
      }

      if ((tm > 0.13 && tm < 0.23) || (tm > 0.77 && tm < 0.87)) {
        for (const side of [-1, 1]) {
          const pilingH = ym + 1.45;
          this.addMesh(group, this.sharedCyl, railMat, xm, ym - pilingH * 0.5, side * (width * 0.42), 0.085, pilingH, 0.085);
        }
      }
    }

    this.optimizeStaticGroup(group);
    return group;
  }

  public createPierMesh(desc: PierDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y, desc.z);
    group.rotation.y = Math.atan2(desc.dirX, desc.dirZ);

    const len = desc.length;
    const width = 1.14;

    // Weathered timber plank deck + dark side stringer beams
    this.addMesh(group, this.sharedBox, this.mats.cedar, 0, 0, len * 0.35, width, 0.11, len);
    this.addMesh(group, this.sharedBox, this.mats.timber, -width * 0.49, -0.04, len * 0.35, 0.07, 0.14, len);
    this.addMesh(group, this.sharedBox, this.mats.timber, width * 0.49, -0.04, len * 0.35, 0.07, 0.14, len);

    // Tall wooden pilings reaching deep down into the water + bollard caps rising above deck!
    for (const lz of [-len * 0.05, len * 0.35, len * 0.78]) {
      for (const sx of [-width * 0.45, width * 0.45]) {
        this.addMesh(group, this.sharedCyl, this.mats.timber, sx, -0.72, lz, 0.072, 1.92, 0.072);
      }
      // Underwater cross-brace beam tying pilings visually
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, -0.35, lz, width * 0.92, 0.055, 0.055);
    }

    this.addMesh(group, this.sharedBox, this.mats.driftwood, -0.26, 0.18, len * 0.55, 0.24, 0.24, 0.24);
    this.addMesh(group, this.sharedBox, this.mats.cedar, -0.22, 0.37, len * 0.52, 0.18, 0.16, 0.18, 0, 0.4, 0);
    this.addMesh(group, this.sharedCyl, this.mats.driftwood, 0.25, 0.18, len * 0.68, 0.11, 0.26, 0.11);

    this.addMesh(group, this.sharedCyl, this.mats.timber, 0.36, 0.44, len * 0.8, 0.036, 0.82, 0.036);
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0.36, 0.84, len * 0.8, 0.1, 0.13, 0.1, 0, 0, 0, false);

    this.optimizeStaticGroup(group);
    return group;
  }

  // ==================== CRISP HIGH-CONTRAST PAINTERLY TREES (TALL SPRUCE PINES, SCALLOPED OAKS, SMALL CHERRY ACCENTS) ====================

  public createTreeMesh(desc: TreeDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y - 0.06, desc.z);
    group.rotation.y = desc.rotation;
    const s = desc.scale;
    const variantIdx = desc.seed > 0.5 ? 1 : 0;

    if (desc.kind === 'pine') {
      this.addContactAO(group, 1.85 * s, 1.85 * s, 0.09);
      // Tall, slender deep-spruce pine with clearly visible dark-brown trunk anchoring the bright meadow!
      this.addMesh(group, this.sharedCyl, this.mats.bark, 0, 1.45 * s, 0, 0.075 * s, 2.95 * s, 0.075 * s);
      const canopy = new THREE.Mesh(this.pineCloudGeos[variantIdx], this.mats.pineCanopy);
      canopy.scale.set(s * 1.05, s * 1.18, s * 1.05);
      canopy.castShadow = true;
      canopy.receiveShadow = false;
      group.add(canopy);

      // Companion smaller coastal spruce sapling
      const ox = (desc.seed - 0.5) * 0.68 + 0.34;
      const oz = (((desc.seed * 13) % 1) - 0.5) * 0.68 - 0.24;
      this.addMesh(group, this.sharedCyl, this.mats.bark, ox, 0.92 * s, oz, 0.052 * s, 1.88 * s, 0.052 * s);
      const sideCanopy = new THREE.Mesh(this.pineCloudGeos[1 - variantIdx], this.mats.pineCanopy);
      sideCanopy.position.set(ox, 0, oz);
      sideCanopy.rotation.y = 1.9;
      sideCanopy.scale.set(s * 0.68, s * 0.78, s * 0.68);
      sideCanopy.castShadow = true;
      sideCanopy.receiveShadow = false;
      group.add(sideCanopy);
    } else if (desc.kind === 'pink') {
      // Compact, delicate scattered pink cherry-blossom accent tree (never a giant cotton-candy blob!)
      const ps = s * 0.72;
      this.addContactAO(group, 1.55 * ps, 1.55 * ps, 0.09);
      this.addMesh(group, this.sharedCyl, this.mats.bark, 0, 0.62 * ps, 0, 0.085 * ps, 1.28 * ps, 0.095 * ps, 0, 0, 0.08);
      this.addMesh(group, this.sharedCyl, this.mats.bark, 0.16 * ps, 0.96 * ps, 0.05 * ps, 0.045 * ps, 0.56 * ps, 0.045 * ps, 0.12, 0, -0.46);
      this.addMesh(group, this.sharedCyl, this.mats.bark, -0.15 * ps, 0.92 * ps, -0.05 * ps, 0.045 * ps, 0.54 * ps, 0.045 * ps, -0.1, 0, 0.44);

      const canopy = new THREE.Mesh(this.broadleafCloudGeos[variantIdx], this.mats.pinkCanopy);
      canopy.scale.set(ps * 0.96, ps * 0.94, ps * 0.96);
      canopy.castShadow = true;
      canopy.receiveShadow = false;
      group.add(canopy);
    } else {
      this.addContactAO(group, 2.25 * s, 2.25 * s, 0.09);
      this.addMesh(group, this.sharedCyl, this.mats.bark, 0, 0.66 * s, 0, 0.11 * s, 1.38 * s, 0.12 * s, 0, 0, 0.03);
      this.addMesh(group, this.sharedCyl, this.mats.bark, 0.20 * s, 1.04 * s, 0.06 * s, 0.058 * s, 0.64 * s, 0.058 * s, 0.14, 0, -0.48);
      this.addMesh(group, this.sharedCyl, this.mats.bark, -0.18 * s, 1.00 * s, -0.05 * s, 0.058 * s, 0.60 * s, 0.058 * s, -0.12, 0, 0.45);

      const canopy = new THREE.Mesh(this.broadleafCloudGeos[variantIdx], this.mats.oakCanopy);
      canopy.scale.set(s * 1.12, s * 1.06, s * 1.12);
      canopy.castShadow = true;
      canopy.receiveShadow = false;
      group.add(canopy);
    }

    return group;
  }

  // ==================== MOSSY BOULDERS & GARDEN PROPS (WATERFALLS REMOVED) ====================

  public createRockMesh(desc: RockDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y - 0.1, desc.z);
    group.rotation.y = desc.rotation;
    const s = desc.scale;

    this.addContactAO(group, 1.55 * s, 1.45 * s, 0.13);
    this.addMesh(group, this.sharedDodeca, this.mats.rockMat, 0, 0.26 * s, 0, 0.62 * s, 0.38 * s, 0.54 * s, 0.2, 0.5, 0.1);
    this.addMesh(group, this.sharedDodeca, this.mats.mossCap, 0.02 * s, 0.44 * s, 0, 0.46 * s, 0.14 * s, 0.42 * s);
    this.addMesh(group, this.sharedDodeca, this.mats.rockMat, 0.46 * s, 0.16 * s, 0.26 * s, 0.36 * s, 0.24 * s, 0.32 * s, 0.5, 1.2, 0);
    this.addMesh(group, this.sharedDodeca, this.mats.rockMat, -0.38 * s, 0.15 * s, -0.22 * s, 0.28 * s, 0.2 * s, 0.26 * s, 0.1, 2.4, 0.2);

    this.optimizeStaticGroup(group);
    return group;
  }

  public createWaterfallMesh(_desc: WaterfallDescriptor): THREE.Group {
    // Waterfalls removed per user request
    return new THREE.Group();
  }

  public createPropMesh(desc: PropDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y, desc.z);
    group.rotation.y = desc.rotation;

    if (desc.kind === 'gazebo') {
      this.addContactAO(group, 1.9, 1.9);
      const hex = new THREE.CylinderGeometry(0.68, 0.72, 0.14, 6);
      this.addMesh(group, hex, this.mats.limestone, 0, 0.06, 0, 1, 1, 1);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this.addMesh(group, this.sharedCyl, this.mats.cedar, Math.cos(a) * 0.56, 0.56, Math.sin(a) * 0.56, 0.045, 0.92, 0.045);
      }
      const roof = new THREE.ConeGeometry(0.84, 0.58, 6);
      this.addMesh(group, roof, this.mats.roofTerracotta, 0, 1.3, 0, 1, 1, 1);
      this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, 1.65, 0, 0.03, 0.2, 0.03);
    } else if (desc.kind === 'fountain') {
      this.addContactAO(group, 1.95, 1.95);
      this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, 0.18, 0, 0.78, 0.36, 0.78);
      this.addMesh(group, this.sharedCyl, this.mats.waterBasin, 0, 0.34, 0, 0.66, 0.08, 0.66, 0, 0, 0, false);
      this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, 0.62, 0, 0.18, 0.62, 0.18);
      this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, 0.88, 0, 0.42, 0.14, 0.42);
      this.addMesh(group, this.sharedCyl, this.mats.waterBasin, 0, 0.94, 0, 0.34, 0.06, 0.34, 0, 0, 0, false);
      this.addMesh(group, this.sharedCyl, this.mats.limestoneDark, 0, 1.12, 0, 0.1, 0.32, 0.1);
    } else {
      // Painterly 16-card flowering shrub cloud + pastel blooms
      this.addContactAO(group, 1.35, 1.35);
      const bush = new THREE.Mesh(this.bushCloudGeo, this.mats.oakCanopy);
      bush.castShadow = true;
      bush.receiveShadow = false;
      group.add(bush);
      this.addMesh(group, this.sharedDodeca, this.mats.flowerRed, -0.22, 0.44, 0.14, 0.085, 0.075, 0.085, 0, 0, 0, false);
      this.addMesh(group, this.sharedDodeca, this.mats.flowerGold, 0.24, 0.4, -0.12, 0.085, 0.075, 0.085, 0, 0, 0, false);
      this.addMesh(group, this.sharedDodeca, this.mats.flowerLilac, 0.02, 0.38, 0.24, 0.085, 0.075, 0.085, 0, 0, 0, false);
    }

    if (desc.kind === 'gazebo') {
      // Mark single-mesh custom geometries as owned so they dispose cleanly on removal
      for (const c of group.children) {
        if (c instanceof THREE.Mesh && !this.sharedGeoSet.has(c.geometry)) {
          c.userData.ownedGeometry = true;
        }
      }
    }
    this.optimizeStaticGroup(group);
    return group;
  }

  public dispose(): void {
    this.sharedBox.dispose();
    this.sharedCyl.dispose();
    this.sharedCone.dispose();
    this.sharedPlane.dispose();
    this.sharedDodeca.dispose();
    this.gableRoofGeo.dispose();
    this.hipRoofGeo.dispose();
    this.broadleafCloudGeos.forEach((g) => g.dispose());
    this.pineCloudGeos.forEach((g) => g.dispose());
    this.bushCloudGeo.dispose();
    this.christmasLightsMat.dispose();
    this.mats.dispose();
  }
}
