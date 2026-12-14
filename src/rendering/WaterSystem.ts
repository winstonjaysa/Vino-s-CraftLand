import * as THREE from 'three';
import { WORLD_EXTENT, WorldState } from '../core/WorldState';

const SDF_TEX_SIZE = 160;
const MAX_RIPPLES = 8;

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

    // 1x1 fallback reflection pixel (soft sky aqua) used when running software GL
    this.fallbackReflectTex = new THREE.DataTexture(
      new Uint8Array([168, 213, 220, 255]),
      1,
      1,
      THREE.RGBAFormat
    );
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
        // Translucent coastal storybook palette: pale aqua shallow -> coastal cerulean/teal deep
        uDeepColor: { value: new THREE.Color('#3C8FA8') },
        uMidColor: { value: new THREE.Color('#57B4C4') },
        uShallowColor: { value: new THREE.Color('#9BE0DF') },
        uFoamColor: { value: new THREE.Color('#EEF9FA') },
        uGlintColor: { value: new THREE.Color('#FFFDF6') },
        uFogColor: { value: new THREE.Color('#A8D5DC') },
        uFogNear: { value: 112.0 },
        uFogFar: { value: 268.0 },
        uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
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

        // Delicate high-frequency sun-glint sparkles
        float starGlints(vec2 wp, float t) {
          vec2 cellUv = wp * 0.78;
          vec2 cellId = floor(cellUv);
          vec2 cellF = fract(cellUv) - 0.5;
          float rnd = hash21(cellId);
          vec2 jitter = (vec2(hash21(cellId + 3.1), hash21(cellId + 9.7)) - 0.5) * 0.56;
          float d = length(cellF - jitter);
          float twinkle = sin(t * (1.8 + rnd * 2.4) + rnd * 28.0) * 0.5 + 0.5;
          twinkle = pow(twinkle, 6.0);
          float dotMask = smoothstep(0.056, 0.010, d) * step(0.54, rnd);
          return dotMask * twinkle;
        }

        void main() {
          vec2 worldUv = (vWorldPos.xz / uWorldExtent) + 0.5;
          float insideBounds = step(0.0, worldUv.x) * step(worldUv.x, 1.0)
                             * step(0.0, worldUv.y) * step(worldUv.y, 1.0);

          vec4 sdfSample = mix(vec4(1.0, 1.0, 0.0, 1.0), texture2D(uSdfMap, clamp(worldUv, 0.002, 0.998)), insideBounds);
          float shoreDist = sdfSample.r;
          float waterDepth = sdfSample.g;

          // Dual scrolling ripple fields for water surface & planar mirror distortion
          vec2 p1 = vWorldPos.xz * vec2(0.22, 0.34) + vec2(uTime * 0.15, uTime * 0.09);
          vec2 p2 = vWorldPos.xz * vec2(0.38, 0.23) + vec2(-uTime * 0.12, uTime * 0.13);
          float w1 = fbm(p1);
          float w2 = fbm(p2);
          float waveBlend = (w1 + w2) * 0.5;

          // Beer-Lambert exponential depth color absorption (pale translucent aqua -> cerulean teal)
          float depthExp = 1.0 - exp(-waterDepth * 3.1);
          vec3 col = mix(uShallowColor, uMidColor, smoothstep(0.04, 0.48, depthExp));
          col = mix(col, uDeepColor, smoothstep(0.38, 0.96, depthExp));

          // Subtle painterly water shimmer strokes
          float paintStroke = smoothstep(0.52, 0.82, waveBlend);
          col += vec3(0.04, 0.065, 0.07) * paintStroke * (1.0 - uTwilight * 0.5);

          // Planar Mirror Reflections distorted horizontally by dual ripples & blended via Fresnel
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 rippleN = normalize(vec3((w1 - 0.5) * 0.16, 1.0, (w2 - 0.5) * 0.16));
          float fresnel = clamp(0.16 + 0.72 * pow(1.0 - max(dot(rippleN, viewDir), 0.0), 2.8), 0.0, 0.82);

          if (uReflectEnabled > 0.5 && vReflectCoord.w > 0.001) {
            vec2 reflUv = (vReflectCoord.xy / vReflectCoord.w) * 0.5 + 0.5;
            // Horizontal ripple wave shimmer matching fairytale lakeside mirror reflections
            float hRipple = (w1 - 0.5) * 0.016 + sin(vWorldPos.z * 3.4 + uTime * 2.1 + w2 * 3.0) * 0.0042;
            float vRipple = (w2 - 0.5) * 0.007;
            vec2 distUv = clamp(reflUv + vec2(hRipple, vRipple), vec2(0.004), vec2(0.996));

            // RenderTarget holds linear color -> convert gently to display space
            vec3 reflSample = texture2D(uReflectMap, distUv).rgb;
            vec3 reflSrgb = pow(max(reflSample, vec3(0.0)), vec3(1.0 / 2.2));

            // Fade reflections gracefully near edges of screen and far horizon
            float edgeFade = smoothstep(0.0, 0.07, reflUv.x) * smoothstep(1.0, 0.93, reflUv.x)
                           * smoothstep(0.0, 0.07, reflUv.y) * smoothstep(1.0, 0.93, reflUv.y);
            float distFade = 1.0 - smoothstep(75.0, 190.0, vCamDist);
            // Slightly clearer mirror near coves & piers so cottages/trees/boats reflect crisply
            float coveBoost = mix(0.46, 0.62, insideBounds * (1.0 - smoothstep(0.08, 0.75, waterDepth)));
            float reflFactor = clamp(fresnel * coveBoost * edgeFade * distFade, 0.0, 0.58);
            col = mix(col, reflSrgb, reflFactor);
          }

          // Subtle grounded contact tint right next to cliffs/quays
          float shoreShadow = (1.0 - smoothstep(0.02, 0.18, shoreDist)) * insideBounds;
          col *= (1.0 - shoreShadow * 0.09);

          // Gentle golden-hour sun path sparkle
          vec3 halfV = normalize(uSunDir + viewDir);
          float spec = pow(max(dot(rippleN, halfV), 0.0), 54.0);
          col += mix(vec3(0.86, 0.95, 0.98), vec3(0.98, 0.76, 0.48), uSunWarmth) * spec * (0.14 + 0.30 * uSunWarmth);

          // Thin, delicate animated concentric shoreline ripples driven by shoreDist
          float curl = (fbm(vWorldPos.xz * 0.78 + vec2(uTime * 0.18, -uTime * 0.14)) - 0.5) * 0.065;
          float dRing = shoreDist + curl;

          float innerCollar = (1.0 - smoothstep(0.0, 0.036, shoreDist)) * insideBounds;
          float ringWave = sin(dRing * 48.0 - uTime * 2.1);
          float ringMask = smoothstep(0.80, 0.95, ringWave)
                         * (1.0 - smoothstep(0.03, 0.34, shoreDist))
                         * smoothstep(0.012, 0.042, shoreDist)
                         * insideBounds;
          float breakNoise = smoothstep(0.28, 0.66, vnoise(vWorldPos.xz * 1.05 + vec2(uTime * 0.12)));
          float totalFoam = clamp(innerCollar * 0.68 + ringMask * breakNoise * 0.54, 0.0, 0.80);

          // Expanding circular splash ripple when new islands rise
          float splashFoam = 0.0;
          for (int i = 0; i < 8; i++) {
            vec4 r = uRipples[i];
            float age = uTime - r.z;
            if (age > 0.0 && age < 1.3 && r.w > 0.5) {
              float radius = age * 4.2;
              float dist = length(vWorldPos.xz - r.xy);
              float ring = exp(-pow((dist - radius) * 4.2, 2.0));
              float fade = 1.0 - smoothstep(0.18, 1.3, age);
              splashFoam += ring * fade;
            }
          }
          totalFoam = clamp(totalFoam + splashFoam * 0.72, 0.0, 0.88);
          col = mix(col, uFoamColor, totalFoam);

          // High-frequency sparkling sun-glint specks
          float glint1 = starGlints(vWorldPos.xz, uTime);
          float glint2 = starGlints(vWorldPos.xz * 1.48 + vec2(31.7, -19.3), uTime * 1.15);
          float glints = clamp((glint1 + glint2 * 0.65) * (1.0 - totalFoam * 0.8), 0.0, 1.0);
          glints *= (1.0 - smoothstep(68.0, 165.0, vCamDist));
          col = mix(col, uGlintColor, glints * (0.64 - uTwilight * 0.3));

          // Clear translucent shallow water (submerged sandbars & stones clearly visible!) -> richer deep water
          float alpha = mix(0.40, 0.94, smoothstep(0.01, 0.42, waterDepth));
          alpha = max(alpha, totalFoam * 0.88);

          // Milky horizon distance mist matching terrain exponential height mist
          float fogFactor = smoothstep(uFogNear, uFogFar, vCamDist);
          col = mix(col, uFogColor, fogFactor);
          alpha = mix(alpha, 1.0, fogFactor);

          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    const geo = new THREE.PlaneGeometry(WORLD_EXTENT * 4.8, WORLD_EXTENT * 4.8, 1, 1);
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

    // Fairytale translucent aqua -> cerulean teal (never harsh midnight navy)
    deep.set('#3C8FA8');
    mid.set('#57B4C4');
    shallow.set('#9BE0DF');

    if (sunWarmth > 0.01) {
      deep.lerp(new THREE.Color('#3B738F'), sunWarmth * 0.55);
      mid.lerp(new THREE.Color('#6DA2B0'), sunWarmth * 0.48);
      shallow.lerp(new THREE.Color('#C4D6C8'), sunWarmth * 0.42);
    }
    if (twilight > 0.01) {
      deep.lerp(new THREE.Color('#23415F'), twilight * 0.72);
      mid.lerp(new THREE.Color('#345F80'), twilight * 0.68);
      shallow.lerp(new THREE.Color('#4F7F91'), twilight * 0.62);
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.sdfTexture.dispose();
    this.fallbackReflectTex.dispose();
  }
}
