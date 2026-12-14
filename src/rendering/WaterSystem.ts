import * as THREE from 'three';
import { WORLD_EXTENT, WorldState } from '../core/WorldState';

const SDF_TEX_SIZE = 160;
const MAX_RIPPLES = 8;

// Pre-allocated color constants so WaterSystem.update() creates zero GC objects per frame
const COL_SUNSET_DEEP = new THREE.Color('#4B859D');
const COL_SUNSET_MID = new THREE.Color('#80B5BE');
const COL_SUNSET_SHALLOW = new THREE.Color('#D4DFCA');
const COL_NIGHT_DEEP = new THREE.Color('#152E4A');
const COL_NIGHT_MID = new THREE.Color('#234668');
const COL_NIGHT_SHALLOW = new THREE.Color('#39677E');

interface SplashRipple {
  x: number;
  z: number;
  startTime: number;
  active: boolean;
}

export class WaterSystem {
  public readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private sdfTexture: THREE.DataTexture;
  private sdfData: Uint8Array;
  private fallbackReflectTex: THREE.DataTexture;
  private ripples: SplashRipple[] = [];
  private rippleUniformArray: THREE.Vector4[] = [];
  private currentTime = 0;

  constructor() {
    this.sdfData = new Uint8Array(SDF_TEX_SIZE * SDF_TEX_SIZE * 4);
    for (let i = 0; i < SDF_TEX_SIZE * SDF_TEX_SIZE; i++) {
      this.sdfData[i * 4 + 0] = 255;
      this.sdfData[i * 4 + 1] = 255;
      this.sdfData[i * 4 + 2] = 0;
      this.sdfData[i * 4 + 3] = 255;
    }

    this.sdfTexture = new THREE.DataTexture(
      this.sdfData,
      SDF_TEX_SIZE,
      SDF_TEX_SIZE,
      THREE.RGBAFormat
    );
    this.sdfTexture.minFilter = THREE.LinearFilter;
    this.sdfTexture.magFilter = THREE.LinearFilter;
    this.sdfTexture.wrapS = THREE.ClampToEdgeWrapping;
    this.sdfTexture.wrapT = THREE.ClampToEdgeWrapping;
    this.sdfTexture.needsUpdate = true;

    this.fallbackReflectTex = new THREE.DataTexture(
      new Uint8Array([185, 221, 224, 255]),
      1,
      1,
      THREE.RGBAFormat
    );
    this.fallbackReflectTex.colorSpace = THREE.SRGBColorSpace;
    this.fallbackReflectTex.needsUpdate = true;

    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.ripples.push({ x: 0, z: 0, startTime: -99, active: false });
      this.rippleUniformArray.push(new THREE.Vector4(0, 0, -99, 0));
    }

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uWorldExtent: { value: WORLD_EXTENT },
        uSdfMap: { value: this.sdfTexture },
        uReflectMap: { value: this.fallbackReflectTex },
        uReflectMatrix: { value: new THREE.Matrix4() },
        uReflectEnabled: { value: 0.0 },
        // Rich sunlit coastal cerulean-teal palette: #2F809E deep -> #4FA6BA mid -> translucent #94DAD4 shallow!
        uDeepColor: { value: new THREE.Color('#2F809E') },
        uMidColor: { value: new THREE.Color('#4FA6BA') },
        uShallowColor: { value: new THREE.Color('#94DAD4') },
        uFoamColor: { value: new THREE.Color('#F4FEFF') },
        uGlintColor: { value: new THREE.Color('#FFFDF2') },
        uFogColor: { value: new THREE.Color('#9CD1DE') },
        uFogNear: { value: 290.0 },
        uFogFar: { value: 620.0 },
        uSunDir: { value: new THREE.Vector3(0.55, 0.67, 0.42).normalize() },
        uSunWarmth: { value: 0.0 },
        uTwilight: { value: 0.0 },
        uRipples: { value: this.rippleUniformArray },
      },
      vertexShader: /* glsl */ `
        uniform mat4 uReflectMatrix;
        varying vec3 vWorldPos;
        varying float vCamDist;
        varying vec4 vReflectCoord;

        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vReflectCoord = uReflectMatrix * wp;
          vec4 mv = viewMatrix * wp;
          vCamDist = -mv.z;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uWorldExtent;
        uniform sampler2D uSdfMap;
        uniform sampler2D uReflectMap;
        uniform float uReflectEnabled;
        uniform vec3 uDeepColor;
        uniform vec3 uMidColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFoamColor;
        uniform vec3 uGlintColor;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        uniform vec3 uSunDir;
        uniform float uSunWarmth;
        uniform float uTwilight;
        uniform vec4 uRipples[8];

        varying vec3 vWorldPos;
        varying float vCamDist;
        varying vec4 vReflectCoord;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          v += 0.55 * vnoise(p);
          v += 0.30 * vnoise(p * 2.05 + vec2(17.1, 9.2));
          v += 0.15 * vnoise(p * 4.15 - vec2(4.7, 13.8));
          return v;
        }

        float starGlints(vec2 wp, float t) {
          vec2 cellUv = wp * 0.92;
          vec2 cellId = floor(cellUv);
          vec2 cellF = fract(cellUv) - 0.5;
          float rnd = hash21(cellId);
          vec2 jitter = (vec2(hash21(cellId + 3.1), hash21(cellId + 9.7)) - 0.5) * 0.58;
          float d = length(cellF - jitter);
          float twinkle = sin(t * (2.0 + rnd * 2.6) + rnd * 28.0) * 0.5 + 0.5;
          twinkle = pow(twinkle, 6.0);
          float dotMask = smoothstep(0.056, 0.010, d) * step(0.46, rnd);
          return dotMask * twinkle;
        }

        // Delicate twinkling star reflections gently rippling across the dark night sea
        vec3 nightStarReflection(vec2 wp, float t, float w1, float w2) {
          vec2 rippleUv = wp * 0.34 + vec2((w1 - 0.5) * 0.24, (w2 - 0.5) * 0.14);
          vec2 cellId = floor(rippleUv);
          vec2 cellF = fract(rippleUv) - 0.5;
          float rnd = hash21(cellId + vec2(11.3, 47.9));
          vec2 jitter = (vec2(hash21(cellId + 5.7), hash21(cellId + 19.3)) - 0.5) * 0.62;
          vec2 diff = cellF - jitter;
          // Stretch slightly horizontally as water ripples elongate reflected starlight
          float d = length(vec2(diff.x * 0.68, diff.y * 1.65));
          float core = smoothstep(0.068, 0.008, d) * step(0.56, rnd);
          float softHalo = smoothstep(0.16, 0.02, d) * step(0.76, rnd) * 0.32;
          float twinkle = 0.45 + 0.55 * sin(t * (1.7 + rnd * 2.3) + rnd * 41.0);
          float waveShimmer = 0.65 + 0.35 * sin(wp.x * 2.6 + wp.y * 3.1 + t * 2.4);
          // Subtle warm-white and cool-ice star hues
          vec3 starHue = mix(vec3(0.78, 0.89, 1.0), vec3(1.0, 0.94, 0.80), hash21(cellId + 29.1));
          return starHue * (core + softHalo) * twinkle * waveShimmer;
        }

        void main() {
          vec2 worldUv = (vWorldPos.xz / uWorldExtent) + 0.5;
          float insideBounds = step(0.0, worldUv.x) * step(worldUv.x, 1.0)
                             * step(0.0, worldUv.y) * step(worldUv.y, 1.0);

          vec4 sdfSample = mix(vec4(1.0, 1.0, 0.0, 1.0), texture2D(uSdfMap, clamp(worldUv, 0.002, 0.998)), insideBounds);
          float shoreDist = sdfSample.r;
          float waterDepth = sdfSample.g;

          // Dual scrolling ripple fields for subtle water surface undulation & horizontal mirror distortion
          vec2 p1 = vWorldPos.xz * vec2(0.26, 0.42) + vec2(uTime * 0.16, uTime * 0.09);
          vec2 p2 = vWorldPos.xz * vec2(0.44, 0.25) + vec2(-uTime * 0.13, uTime * 0.14);
          float w1 = fbm(p1);
          float w2 = fbm(p2);
          float waveBlend = (w1 + w2) * 0.5;

          // Beer-Lambert depth absorption: translucent mint-aqua #94DAD4 -> mid #4FA6BA -> rich cerulean #2F809E
          float depthExp = 1.0 - exp(-waterDepth * 3.1);
          vec3 col = mix(uShallowColor, uMidColor, smoothstep(0.04, 0.44, depthExp));
          col = mix(col, uDeepColor, smoothstep(0.36, 0.92, depthExp));

          // Subtle painterly wave highlights across deep cerulean water
          float paintStroke = smoothstep(0.54, 0.84, waveBlend);
          col += vec3(0.025, 0.052, 0.062) * paintStroke * (1.0 - uTwilight * 0.5);

          // Crisp Planar Mirror Reflections (clearly visible 0.45–0.56 opacity with horizontal wavy sine-ripple distortion!)
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 rippleN = normalize(vec3((w1 - 0.5) * 0.16, 1.0, (w2 - 0.5) * 0.16));
          float fresnel = clamp(0.32 + 0.58 * pow(1.0 - max(dot(rippleN, viewDir), 0.0), 2.1), 0.0, 0.92);

          if (uReflectEnabled > 0.5 && vReflectCoord.w > 0.001) {
            vec2 reflUv = (vReflectCoord.xy / vReflectCoord.w) * 0.5 + 0.5;
            // Distinct horizontal wavy sine-ripples matching 0:12, 0:24, 0:28, 0:36 in the video!
            float sineWave = sin(vWorldPos.z * 5.6 + uTime * 2.6 + w2 * 3.8) * 0.0075
                           + sin(vWorldPos.z * 11.2 - uTime * 3.4 + vWorldPos.x * 1.8) * 0.0032;
            float hRipple = (w1 - 0.5) * 0.013 + sineWave;
            float vRipple = (w2 - 0.5) * 0.004;
            vec2 distUv = clamp(reflUv + vec2(hRipple, vRipple), vec2(0.004), vec2(0.996));

            vec3 reflSample = texture2D(uReflectMap, distUv).rgb;

            float edgeFade = smoothstep(0.0, 0.05, reflUv.x) * smoothstep(1.0, 0.95, reflUv.x)
                           * smoothstep(0.0, 0.05, reflUv.y) * smoothstep(1.0, 0.95, reflUv.y);
            float distFade = 1.0 - smoothstep(190.0, 360.0, vCamDist);
            // Only blend strongly where an actual structure/tree/boat/island is reflected (not just empty sky mist!)
            float skyDiff = clamp(length(reflSample - uFogColor) * 3.6, 0.0, 1.0);
            float objectRefl = mix(0.20, 0.56, skyDiff);
            float reflFactor = clamp(mix(0.42, 0.58, fresnel) * objectRefl * 1.45 * edgeFade * distFade, 0.0, 0.58);
            col = mix(col, reflSample, reflFactor);
          }

          // Gentle sunlit specular shimmer + silver-blue moonlight path at night
          vec3 halfV = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(rippleN, halfV), 0.0), 56.0);
          col += mix(vec3(0.88, 0.98, 1.0), vec3(1.0, 0.78, 0.48), uSunWarmth) * spec * (0.14 + 0.30 * uSunWarmth) * (1.0 - uTwilight * 0.65);
          if (uTwilight > 0.05) {
            float moonSpec = pow(max(dot(rippleN, halfV), 0.0), 34.0);
            col += vec3(0.72, 0.86, 1.0) * moonSpec * uTwilight * 0.36;
          }

          // Crisp thin animated white shoreline surf lines driven by shoreDist
          float curl = (fbm(vWorldPos.xz * 0.85 + vec2(uTime * 0.20, -uTime * 0.16)) - 0.5) * 0.045;
          float dRing = shoreDist + curl;

          float innerCollar = (1.0 - smoothstep(0.0, 0.026, shoreDist)) * insideBounds;
          float ringWave = sin(dRing * 58.0 - uTime * 2.3);
          float ringMask = smoothstep(0.84, 0.95, ringWave)
                         * (1.0 - smoothstep(0.02, 0.28, shoreDist))
                         * smoothstep(0.010, 0.032, shoreDist)
                         * insideBounds;
          float breakNoise = smoothstep(0.24, 0.62, vnoise(vWorldPos.xz * 1.15 + vec2(uTime * 0.14)));
          float totalFoam = clamp(innerCollar * 0.76 + ringMask * breakNoise * 0.64, 0.0, 0.88);

          float splashFoam = 0.0;
          for (int i = 0; i < 8; i++) {
            vec4 r = uRipples[i];
            float age = uTime - r.z;
            if (age > 0.0 && age < 1.3 && r.w > 0.5) {
              float radius = age * 4.2;
              float dist = length(vWorldPos.xz - r.xy);
              float ring = exp(-pow((dist - radius) * 4.4, 2.0));
              float fade = 1.0 - smoothstep(0.18, 1.3, age);
              splashFoam += ring * fade;
            }
          }
          totalFoam = clamp(totalFoam + splashFoam * 0.78, 0.0, 0.92);
          vec3 foamCol = mix(uFoamColor, vec3(0.54, 0.68, 0.82), uTwilight * 0.52);
          col = mix(col, foamCol, totalFoam);

          // Crisp twinkling sunlit water sparkles in day + subtle rippling star reflections at night!
          float glint1 = starGlints(vWorldPos.xz, uTime);
          float glint2 = starGlints(vWorldPos.xz * 1.52 + vec2(31.7, -19.3), uTime * 1.18);
          float glints = clamp((glint1 + glint2 * 0.7) * (1.0 - totalFoam * 0.85), 0.0, 1.0);
          glints *= (1.0 - smoothstep(180.0, 340.0, vCamDist));
          col = mix(col, uGlintColor, glints * (0.82 * (1.0 - uTwilight * 0.65)));

          if (uTwilight > 0.12) {
            float nightFactor = smoothstep(0.12, 0.78, uTwilight) * (1.0 - totalFoam * 0.9) * (1.0 - smoothstep(190.0, 360.0, vCamDist));
            vec3 starsA = nightStarReflection(vWorldPos.xz, uTime, w1, w2);
            vec3 starsB = nightStarReflection(vWorldPos.xz * 1.75 + vec2(23.1, -17.4), uTime * 1.25, w2, w1) * 0.65;
            col += (starsA + starsB) * nightFactor * 0.72;
          }

          // Genuinely translucent shallow water so submerged warm golden sandbars show through clearly!
          float alpha = mix(0.28, 0.95, smoothstep(0.008, 0.46, waterDepth));
          alpha = max(alpha, totalFoam * 0.92);

          // Subtle far-horizon aqua haze only way out at the distant sea edge (ZERO haze on the island!)
          float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
          col = mix(col, uFogColor, fogFactor);
          alpha = mix(alpha, 1.0, fogFactor);

          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    const geo = new THREE.PlaneGeometry(WORLD_EXTENT * 6.5, WORLD_EXTENT * 6.5, 1, 1);
    geo.rotateX(-Math.PI / 2);

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = 0.0;
    this.mesh.renderOrder = 2;
    this.mesh.name = 'ocean';
  }

  public setReflectionTexture(tex: THREE.Texture | null): void {
    this.material.uniforms.uReflectMap.value = tex ?? this.fallbackReflectTex;
    this.material.uniforms.uReflectEnabled.value = tex ? 1.0 : 0.0;
  }

  public setReflectionMatrix(mat: THREE.Matrix4): void {
    (this.material.uniforms.uReflectMatrix.value as THREE.Matrix4).copy(mat);
  }

  public updateShorelineSDF(world: WorldState): void {
    const newData = world.buildWaterDataTexture(SDF_TEX_SIZE);
    this.sdfData.set(newData);
    this.sdfTexture.needsUpdate = true;
  }

  public emitSplashRipple(worldX: number, worldZ: number): void {
    let slot = 0;
    let oldestTime = Infinity;
    for (let i = 0; i < MAX_RIPPLES; i++) {
      if (!this.ripples[i].active || this.currentTime - this.ripples[i].startTime > 1.3) {
        slot = i;
        break;
      }
      if (this.ripples[i].startTime < oldestTime) {
        oldestTime = this.ripples[i].startTime;
        slot = i;
      }
    }
    this.ripples[slot] = { x: worldX, z: worldZ, startTime: this.currentTime, active: true };
    this.rippleUniformArray[slot].set(worldX, worldZ, this.currentTime, 1);
  }

  public update(
    time: number,
    fogColor: THREE.Color,
    sunDir: THREE.Vector3,
    sunWarmth: number,
    twilight: number
  ): void {
    this.currentTime = time;
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uFogColor.value.copy(fogColor);
    this.material.uniforms.uSunDir.value.copy(sunDir);
    this.material.uniforms.uSunWarmth.value = sunWarmth;
    this.material.uniforms.uTwilight.value = twilight;

    const deep = this.material.uniforms.uDeepColor.value as THREE.Color;
    const mid = this.material.uniforms.uMidColor.value as THREE.Color;
    const shallow = this.material.uniforms.uShallowColor.value as THREE.Color;

    // Bright sunlit afternoon aquamarine palette matching video frames 0:00-0:38!
    deep.set('#58A8BC');
    mid.set('#74C5CF');
    shallow.set('#98DFDC');

    if (sunWarmth > 0.01) {
      deep.lerp(COL_SUNSET_DEEP, sunWarmth * 0.55);
      mid.lerp(COL_SUNSET_MID, sunWarmth * 0.48);
      shallow.lerp(COL_SUNSET_SHALLOW, sunWarmth * 0.44);
    }
    if (twilight > 0.01) {
      deep.lerp(COL_NIGHT_DEEP, twilight * 0.84);
      mid.lerp(COL_NIGHT_MID, twilight * 0.80);
      shallow.lerp(COL_NIGHT_SHALLOW, twilight * 0.74);
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.sdfTexture.dispose();
    this.fallbackReflectTex.dispose();
  }
}
