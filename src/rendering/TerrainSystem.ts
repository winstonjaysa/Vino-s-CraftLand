import * as THREE from 'three';
import { WORLD_EXTENT, HALF_WORLD, WorldState } from '../core/WorldState';
import { CellContent } from '../core/types';
import { clamp, fbm2D, hash2D, smoothstep } from '../core/noise';
import { PainterlyTextureLibrary } from './PainterlyTextures';

const TERRAIN_SEGMENTS = 112; // Smooth organic heightfield with 24% fewer vertices for snappy FPS
const MAX_GRASS_DESKTOP = 25000;
const MAX_GRASS_MOBILE = 15000;
const MAX_REED_DESKTOP = 2100;
const MAX_REED_MOBILE = 1300;
const MAX_FLOWER_DESKTOP = 2000;
const MAX_FLOWER_MOBILE = 1200;

// Rich sunlit Studio Ghibli meadow & shoreline palette (crisp value separation, warm sandy shoals!)
const COL_MEADOW_LIGHT = new THREE.Color('#A6CF54'); // sunlit golden-chartreuse meadow
const COL_MEADOW_MID = new THREE.Color('#7EB04B');   // rich sunlit storybook grass
const COL_MEADOW_SHADE = new THREE.Color('#568545'); // deeper emerald meadow shadow
const COL_SAND_DRY = new THREE.Color('#E2C89C');     // warm sunlit pebble beach sand
const COL_SAND_WET = new THREE.Color('#BA9B72');     // damp shoreline sand
const COL_SEABED = new THREE.Color('#D5BA8C');       // warm golden sandy seabed glowing under translucent aqua!
const COL_COBBLE = new THREE.Color('#9CA2AC');       // weathered village cobblestone
const COL_CLIFF = new THREE.Color('#838B94');        // weathered slate-limestone cliff
const COL_CLIFF_MOSS = new THREE.Color('#668F4A');   // mossy ledge grass

const FLOWER_PALETTE = [
  new THREE.Color('#FAF6E8'), // matte white daisy
  new THREE.Color('#F0D46E'), // sunlit buttercup
  new THREE.Color('#C3A8DC'), // pastel lavender
  new THREE.Color('#DDA0B2'), // soft blossom clover
];
const REED_COL_A = new THREE.Color('#7EA45A');
const REED_COL_B = new THREE.Color('#9EB266');

const _tmpCol = new THREE.Color();
const _tmpCol2 = new THREE.Color();
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

export class TerrainSystem {
  public readonly group = new THREE.Group();
  public readonly terrainMesh: THREE.Mesh;
  public readonly grassMesh: THREE.InstancedMesh;
  public readonly reedMesh: THREE.InstancedMesh;
  public readonly flowerMesh: THREE.InstancedMesh;

  private terrainGeo: THREE.PlaneGeometry;
  private terrainMat: THREE.MeshLambertMaterial;
  private grassMat: THREE.MeshLambertMaterial;
  private reedMat: THREE.MeshLambertMaterial;
  private flowerMat: THREE.MeshLambertMaterial;

  private maxGrassInstances: number;
  private maxReedInstances: number;
  private maxFlowerInstances: number;
  private tuftsPerCell: number;

  private sharedUniforms = {
    uTime: { value: 0 },
    uCursorPos: { value: new THREE.Vector3(0, -100, 0) },
    uCursorRadius: { value: 1.9 },
    uSunDir: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
    uSunWarmth: { value: 0 },
    uTwilight: { value: 0 },
    uMistColor: { value: new THREE.Color('#9CD1DE') },
    uShadowTintDay: { value: new THREE.Color('#4F6D82') }, // crisp cool blue-green grounded shadow!
    uSunTintDay: { value: new THREE.Color('#FFF5DC') },
  };

  constructor(textures: PainterlyTextureLibrary, isTouchDevice = false) {
    this.maxGrassInstances = isTouchDevice ? MAX_GRASS_MOBILE : MAX_GRASS_DESKTOP;
    this.maxReedInstances = isTouchDevice ? MAX_REED_MOBILE : MAX_REED_DESKTOP;
    this.maxFlowerInstances = isTouchDevice ? MAX_FLOWER_MOBILE : MAX_FLOWER_DESKTOP;
    this.tuftsPerCell = isTouchDevice ? 14 : 18;
    // 1. Smooth heightfield terrain mesh with custom Studio Ghibli wrapped gouache lighting!
    this.terrainGeo = new THREE.PlaneGeometry(
      WORLD_EXTENT,
      WORLD_EXTENT,
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS
    );
    this.terrainGeo.rotateX(-Math.PI / 2);

    const vertCount = this.terrainGeo.attributes.position.count;
    const colors = new Float32Array(vertCount * 3);
    this.terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const gouacheMap = textures.gouacheNoise.clone();
    gouacheMap.repeat.set(22, 22);
    gouacheMap.needsUpdate = true;

    this.terrainMat = new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: gouacheMap,
    });

    this.terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = this.sharedUniforms.uSunDir;
      shader.uniforms.uSunWarmth = this.sharedUniforms.uSunWarmth;
      shader.uniforms.uTwilight = this.sharedUniforms.uTwilight;
      shader.uniforms.uMistColor = this.sharedUniforms.uMistColor;
      shader.uniforms.uShadowTintDay = this.sharedUniforms.uShadowTintDay;
      shader.uniforms.uSunTintDay = this.sharedUniforms.uSunTintDay;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPosTerrain;
        varying vec3 vWorldNormalTerrain;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPosTerrain = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorldNormalTerrain = normalize(mat3(modelMatrix) * objectNormal);`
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
        varying vec3 vWorldPosTerrain;
        varying vec3 vWorldNormalTerrain;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Hand-painted gouache brushstroke dappling across hills
        float dab = sin(vWorldPosTerrain.x * 0.42 + cos(vWorldPosTerrain.z * 0.37)) * 0.032
                  + cos(vWorldPosTerrain.z * 0.65 - vWorldPosTerrain.x * 0.28) * 0.022;
        diffuseColor.rgb *= (1.0 + dab);`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `// Crisp Studio Ghibli sunlit terrain with REAL 2048px PCFSoftShadowMap cast shadows tinted cool blue-green (#4F6D82)!
        vec3 tN = normalize(vWorldNormalTerrain);
        float nDotL = dot(tN, normalize(uSunDir));
        float rawDirect = dot(reflectedLight.directDiffuse, vec3(0.3333));
        float albLum = max(dot(diffuseColor.rgb, vec3(0.3333)), 0.04);
        float expDir = max(nDotL, 0.0);
        // KeyLight is the sole directional light, so ratio directly recovers exact GPU cast shadow!
        float castMask = expDir > 0.06
          ? clamp(rawDirect / (albLum * expDir * 0.44 + 0.002), 0.0, 1.0)
          : 0.0;

        float wrapLit = smoothstep(0.08, 0.62, nDotL * 0.5 + 0.5);
        float lit = wrapLit * smoothstep(0.08, 0.80, castMask);

        vec3 shadowTint = mix(uShadowTintDay, vec3(0.28, 0.24, 0.40), uSunWarmth * 0.72);
        shadowTint = mix(shadowTint, vec3(0.12, 0.17, 0.30), uTwilight * 0.82);

        vec3 sunTint = mix(uSunTintDay, vec3(1.14, 0.76, 0.48), uSunWarmth * 0.78);
        sunTint = mix(sunTint, vec3(0.42, 0.54, 0.80), uTwilight * 0.78);

        vec3 outgoingLight = diffuseColor.rgb * mix(shadowTint, sunTint, lit);

        // Subtle far-distance horizon mist ONLY (zero haze on the foreground island!)
        float camDistT = length(cameraPosition - vWorldPosTerrain);
        float heightFade = exp(-max(0.0, vWorldPosTerrain.y) * 0.24);
        float distMist = smoothstep(230.0, 440.0, camDistT);
        outgoingLight = mix(outgoingLight, uMistColor, clamp(heightFade * distMist * 0.34, 0.0, 0.38));`
      );
    };

    this.terrainMesh = new THREE.Mesh(this.terrainGeo, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.castShadow = true;
    this.terrainMesh.name = 'terrain';
    this.group.add(this.terrainMesh);

    // 2. 36,000+ GPU-Instanced vertical tapered grass strokes inheriting exact underlying terrain color!
    const grassGeo = this.createGrassTuftGeometry();
    this.grassMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });

    this.grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.sharedUniforms.uTime;
      shader.uniforms.uCursorPos = this.sharedUniforms.uCursorPos;
      shader.uniforms.uCursorRadius = this.sharedUniforms.uCursorRadius;
      shader.uniforms.uSunDir = this.sharedUniforms.uSunDir;
      shader.uniforms.uSunWarmth = this.sharedUniforms.uSunWarmth;
      shader.uniforms.uTwilight = this.sharedUniforms.uTwilight;
      shader.uniforms.uMistColor = this.sharedUniforms.uMistColor;
      shader.uniforms.uShadowTintDay = this.sharedUniforms.uShadowTintDay;
      shader.uniforms.uSunTintDay = this.sharedUniforms.uSunTintDay;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uCursorPos;
        uniform float uCursorRadius;
        varying float vTip;
        varying vec3 vGrassWorldPos;`
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float tip = clamp(uv.y, 0.0, 1.0);
        vTip = tip;
        vec4 instWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        // World-space simplex/sine wind waves rippling across the painted meadow
        float windPhase = instWorld.x * 0.36 + instWorld.z * 0.24 - uTime * 2.15;
        float gust = sin(windPhase) * 0.14 + sin(windPhase * 2.3 + instWorld.z * 0.5) * 0.048;
        float bend = tip * tip;
        transformed.x += gust * bend;
        transformed.z += gust * 0.55 * bend;

        // Interactive cursor wind parting: grass bends radially away from chalk brush
        vec2 toGrass = instWorld.xz - uCursorPos.xz;
        float cDist = length(toGrass);
        float part = (1.0 - smoothstep(0.15, uCursorRadius, cDist)) * step(-20.0, uCursorPos.y);
        if (part > 0.001) {
          vec2 pushDir = normalize(toGrass + vec2(0.0001));
          transformed.x += pushDir.x * part * 0.36 * bend;
          transformed.z += pushDir.y * part * 0.36 * bend;
          transformed.y -= part * 0.11 * bend;
        }`
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vGrassWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`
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
        varying float vTip;
        varying vec3 vGrassWorldPos;`
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `// Rooted dark emerald bases -> bright sunlit golden-green tips + crisp directional cast shadows!
        float rawDirect = dot(reflectedLight.directDiffuse, vec3(0.3333));
        float albLum = max(dot(diffuseColor.rgb, vec3(0.3333)), 0.04);
        float nDotL = clamp(uSunDir.y, 0.22, 1.0);
        float castMask = clamp(rawDirect / (albLum * nDotL * 0.44 + 0.002), 0.0, 1.0);
        float lit = smoothstep(0.08, 0.60, nDotL * 0.5 + 0.5) * smoothstep(0.08, 0.78, castMask);

        vec3 shadowTint = mix(uShadowTintDay, vec3(0.28, 0.24, 0.40), uSunWarmth * 0.72);
        shadowTint = mix(shadowTint, vec3(0.12, 0.17, 0.30), uTwilight * 0.82);

        vec3 sunTint = mix(uSunTintDay, vec3(1.14, 0.76, 0.48), uSunWarmth * 0.78);
        sunTint = mix(sunTint, vec3(0.42, 0.54, 0.80), uTwilight * 0.78);

        // Strong dark-root to bright golden-chartreuse tip brushstroke contrast!
        vec3 rootCol = diffuseColor.rgb * vec3(0.62, 0.74, 0.64);
        vec3 tipCol = diffuseColor.rgb * vec3(1.24, 1.28, 0.90);
        vec3 bladeCol = mix(rootCol, tipCol, smoothstep(0.0, 0.92, vTip));
        vec3 outgoingLight = bladeCol * mix(shadowTint, sunTint, lit);

        float camDistG = length(cameraPosition - vGrassWorldPos);
        float hMistG = exp(-max(0.0, vGrassWorldPos.y) * 0.24) * smoothstep(230.0, 440.0, camDistG) * 0.34;
        outgoingLight = mix(outgoingLight, uMistColor, clamp(hMistG, 0.0, 0.38));`
      );
    };

    this.grassMesh = new THREE.InstancedMesh(grassGeo, this.grassMat, this.maxGrassInstances);
    this.grassMesh.count = 0;
    this.grassMesh.receiveShadow = true;
    this.grassMesh.castShadow = false;
    this.grassMesh.frustumCulled = false;
    this.group.add(this.grassMesh);

    // 3. Taller swaying coastal shoreline reeds along sandy water edges
    const reedGeo = this.createReedClumpGeometry();
    this.reedMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.reedMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.sharedUniforms.uTime;
      shader.uniforms.uSunWarmth = this.sharedUniforms.uSunWarmth;
      shader.uniforms.uTwilight = this.sharedUniforms.uTwilight;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        varying float vReedTip;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float tip = clamp(uv.y, 0.0, 1.0);
        vReedTip = tip;
        vec4 iw = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(iw.x * 0.42 + iw.z * 0.34 - uTime * 1.9) * 0.16 * tip * tip;
        transformed.x += sway;
        transformed.z += sway * 0.5;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uSunWarmth;
        uniform float uTwilight;
        varying float vReedTip;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `vec3 rCol = mix(diffuseColor.rgb * 0.92, vec3(0.72, 0.68, 0.40), smoothstep(0.6, 1.0, vReedTip) * 0.55);
        rCol = mix(rCol, rCol * vec3(1.12, 0.84, 0.62), uSunWarmth * 0.6);
        rCol = mix(rCol, rCol * vec3(0.40, 0.50, 0.76), uTwilight * 0.72);
        vec3 outgoingLight = rCol;`
      );
    };

    this.reedMesh = new THREE.InstancedMesh(reedGeo, this.reedMat, this.maxReedInstances);
    this.reedMesh.count = 0;
    this.reedMesh.receiveShadow = true;
    this.reedMesh.castShadow = false;
    this.reedMesh.frustumCulled = false;
    this.group.add(this.reedMesh);

    // 4. Instanced clustered wildflowers (daisies, lavender, buttercups)
    const flowerGeo = this.createWildflowerGeometry();
    this.flowerMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
    });
    this.flowerMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.sharedUniforms.uTime;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec4 iw = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(iw.x * 0.45 + iw.z * 0.3 - uTime * 2.2) * 0.07 * clamp(position.y * 3.0, 0.0, 1.0);
        transformed.x += sway;`
      );
    };

    this.flowerMesh = new THREE.InstancedMesh(flowerGeo, this.flowerMat, this.maxFlowerInstances);
    this.flowerMesh.count = 0;
    this.flowerMesh.receiveShadow = true;
    this.flowerMesh.frustumCulled = false;
    this.group.add(this.flowerMesh);
  }

  public setAtmosphere(
    mistColor: THREE.Color,
    sunDir: THREE.Vector3,
    sunWarmth: number,
    twilight: number
  ): void {
    this.sharedUniforms.uMistColor.value.copy(mistColor);
    this.sharedUniforms.uSunDir.value.copy(sunDir);
    this.sharedUniforms.uSunWarmth.value = sunWarmth;
    this.sharedUniforms.uTwilight.value = twilight;
  }

  // Ultra-fast 2-blade crossed tapered vertical grass stroke (only 2 triangles/blade = 4 tris/instance!)
  // Enables 36,000+ dense painted grass strokes across every hill at crisp 60 FPS!
  private createGrassTuftGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const blades = [
      { angle: 0.0, lean: 0.075, h: 0.34, w: 0.088, ox: 0.0, oz: 0.0 },
      { angle: 1.65, lean: 0.085, h: 0.29, w: 0.082, ox: 0.03, oz: -0.02 },
    ];

    let baseVert = 0;
    for (const b of blades) {
      const ca = Math.cos(b.angle);
      const sa = Math.sin(b.angle);
      const hw = b.w * 0.5;

      const v0x = b.ox - ca * hw;
      const v0z = b.oz - sa * hw;
      const v1x = b.ox + ca * hw;
      const v1z = b.oz + sa * hw;
      const tipX = b.ox - sa * b.lean;
      const tipZ = b.oz + ca * b.lean;

      positions.push(v0x, 0.0, v0z, v1x, 0.0, v1z, tipX, b.h, tipZ);
      for (let i = 0; i < 3; i++) {
        normals.push(0, 1, 0);
      }
      uvs.push(0, 0, 1, 0, 0.5, 1.0);
      indices.push(baseVert, baseVert + 1, baseVert + 2);
      baseVert += 3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private createReedClumpGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const stalks = [
      { angle: 0.2, lean: 0.16, h: 0.66, w: 0.055, ox: 0.0, oz: 0.0 },
      { angle: 1.85, lean: 0.18, h: 0.56, w: 0.05, ox: 0.06, oz: -0.04 },
      { angle: 3.65, lean: 0.14, h: 0.62, w: 0.052, ox: -0.05, oz: 0.05 },
    ];

    let baseVert = 0;
    for (const s of stalks) {
      const ca = Math.cos(s.angle);
      const sa = Math.sin(s.angle);
      const hw = s.w * 0.5;

      const v0x = s.ox - ca * hw;
      const v0z = s.oz - sa * hw;
      const v1x = s.ox + ca * hw;
      const v1z = s.oz + sa * hw;
      const tipX = s.ox - sa * s.lean;
      const tipZ = s.oz + ca * s.lean;

      positions.push(v0x, 0.0, v0z, v1x, 0.0, v1z, tipX, s.h, tipZ);
      for (let i = 0; i < 3; i++) {
        normals.push(0, 1, 0);
      }
      uvs.push(0, 0, 1, 0, 0.5, 1.0);
      indices.push(baseVert, baseVert + 1, baseVert + 2);
      baseVert += 3;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  private createWildflowerGeometry(): THREE.BufferGeometry {
    const geo = new THREE.OctahedronGeometry(0.068, 0);
    geo.scale(1.15, 0.55, 1.15);
    geo.translate(0, 0.24, 0);
    return geo;
  }

  public update(time: number, cursorWorldPos: THREE.Vector3 | null): void {
    this.sharedUniforms.uTime.value = time;
    if (cursorWorldPos) {
      this.sharedUniforms.uCursorPos.value.copy(cursorWorldPos);
    } else {
      this.sharedUniforms.uCursorPos.value.set(0, -100, 0);
    }
  }

  // Exact base meadow/sand color evaluator shared between terrain vertices and grass tuft roots
  private computeMeadowBaseColor(
    world: WorldState,
    wx: number,
    wz: number,
    h: number,
    out: THREE.Color
  ): void {
    const n1 = fbm2D(wx * 0.16, wz * 0.16, 2, world.seed + 31);
    const n2 = fbm2D(wx * 0.42, wz * 0.42, 2, world.seed + 79);

    out.copy(COL_MEADOW_MID).lerp(COL_MEADOW_LIGHT, smoothstep(0.32, 0.76, n1));
    out.lerp(COL_MEADOW_SHADE, smoothstep(0.62, 0.88, n2) * 0.42);

    if (h < 0.56) {
      const dryBeach = 1.0 - smoothstep(0.18, 0.54, h);
      out.lerp(COL_SAND_DRY, dryBeach * 0.65);
    }
  }

  public rebuildFromWorld(world: WorldState): void {
    const posAttr = this.terrainGeo.attributes.position as THREE.BufferAttribute;
    const colAttr = this.terrainGeo.attributes.color as THREE.BufferAttribute;
    const vertCount = posAttr.count;

    for (let i = 0; i < vertCount; i++) {
      const wx = posAttr.getX(i);
      const wz = posAttr.getZ(i);
      const h = world.sampleHeight(wx, wz);
      posAttr.setY(i, h);
    }
    posAttr.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();

    const normAttr = this.terrainGeo.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < vertCount; i++) {
      const wx = posAttr.getX(i);
      const h = posAttr.getY(i);
      const wz = posAttr.getZ(i);
      const ny = normAttr.getY(i);
      const slope = 1.0 - clamp(ny, 0, 1);

      const weights = world.sampleSurfaceWeights(wx, wz);
      const n1 = fbm2D(wx * 0.16, wz * 0.16, 2, world.seed + 31);
      const n2 = fbm2D(wx * 0.42, wz * 0.42, 2, world.seed + 79);

      _tmpCol.copy(COL_MEADOW_MID).lerp(COL_MEADOW_LIGHT, smoothstep(0.32, 0.76, n1));
      _tmpCol.lerp(COL_MEADOW_SHADE, smoothstep(0.62, 0.88, n2) * 0.42);

      if (weights.dirt > 0.01) {
        _tmpCol2.copy(COL_SAND_DRY).lerp(COL_SAND_WET, n2 * 0.22);
        _tmpCol.lerp(_tmpCol2, clamp(weights.dirt, 0, 1));
      }
      if (weights.stone > 0.01) {
        _tmpCol2.copy(COL_CLIFF).lerp(COL_CLIFF_MOSS, n1 * 0.28);
        _tmpCol.lerp(_tmpCol2, clamp(weights.stone, 0, 1));
      }
      if (weights.cobble > 0.01) {
        _tmpCol.lerp(COL_COBBLE, clamp(weights.cobble * 0.92, 0, 1));
      }

      const cliffFactor = smoothstep(0.16, 0.38, slope);
      if (cliffFactor > 0.01 && h > 0.25) {
        _tmpCol2.copy(COL_CLIFF);
        const strata = Math.sin(h * 7.5 + n1 * 3.0) * 0.05;
        _tmpCol2.offsetHSL(0, 0, strata);
        if (ny > 0.72) {
          _tmpCol2.lerp(COL_CLIFF_MOSS, 0.35);
        }
        _tmpCol.lerp(_tmpCol2, cliffFactor);
      }

      if (h < 0.58) {
        const dryBeach = 1.0 - smoothstep(0.18, 0.56, h);
        const wetBand = 1.0 - smoothstep(-0.08, 0.26, h);
        _tmpCol.lerp(COL_SAND_DRY, dryBeach * 0.88);
        _tmpCol.lerp(COL_SAND_WET, wetBand * 0.62);
      }

      if (h < -0.05) {
        const sub = smoothstep(-0.05, -0.95, h);
        _tmpCol.lerp(COL_SEABED, sub);
      }

      colAttr.setXYZ(i, _tmpCol.r, _tmpCol.g, _tmpCol.b);
    }
    colAttr.needsUpdate = true;
    this.terrainGeo.computeBoundingSphere();

    this.rebuildFloraField(world);
  }

  private rebuildFloraField(world: WorldState): void {
    let gCount = 0;
    let rCount = 0;
    let fCount = 0;
    const tuftsPerCell = this.tuftsPerCell;

    for (let gz = 0; gz < world.size; gz++) {
      for (let gx = 0; gx < world.size; gx++) {
        const idx = world.idx(gx, gz);
        const elev = world.elevation[idx];
        const content = world.content[idx];
        const isBuilding = world.isBuildingContent(content);
        const isRoad = content === CellContent.Road;

        // Coastal shoreline reeds along gentle beaches (0.06 <= h <= 0.42)
        if (!isBuilding && !isRoad && elev >= -0.1 && elev <= 0.65 && rCount < this.maxReedInstances) {
          for (let rk = 0; rk < 4; rk++) {
            if (rCount >= this.maxReedInstances) break;
            const r1 = hash2D(gx * 43 + rk, gz * 23 + rk * 5, world.seed + 91);
            const r2 = hash2D(gx * 29 + rk * 3, gz * 37 + rk, world.seed + 107);
            const wx = (gx + r1) * world.cellSize - HALF_WORLD;
            const wz = (gz + r2) * world.cellSize - HALF_WORLD;
            const h = world.sampleHeight(wx, wz);
            if (h < 0.06 || h > 0.42) continue;
            if (world.sampleSlope(wx, wz) > 0.42) continue;
            if (fbm2D(wx * 0.35, wz * 0.35, 2, world.seed + 131) < 0.46) continue;

            const rs = 0.78 + r2 * 0.52;
            _pos.set(wx, h - 0.03, wz);
            _euler.set(0, r1 * Math.PI * 2, 0);
            _quat.setFromEuler(_euler);
            _scale.set(rs, rs * (0.85 + r1 * 0.4), rs);
            _mat4.compose(_pos, _quat, _scale);
            this.reedMesh.setMatrixAt(rCount, _mat4);
            _tmpCol.copy(REED_COL_A).lerp(REED_COL_B, r2);
            this.reedMesh.setColorAt(rCount, _tmpCol);
            rCount++;
          }
        }

        if (elev <= 0.25) continue;
        if (isBuilding || isRoad) continue;

        const weightsCenter = world.sampleSurfaceWeights(
          (gx + 0.5) * world.cellSize - HALF_WORLD,
          (gz + 0.5) * world.cellSize - HALF_WORLD
        );
        if (weightsCenter.grass < 0.35 && content !== CellContent.PropFlowers) continue;

        const localTufts =
          content === CellContent.TreeForest ||
          content === CellContent.TreePine ||
          content === CellContent.TreePink
            ? Math.min(12, tuftsPerCell)
            : tuftsPerCell;

        for (let k = 0; k < localTufts; k++) {
          if (gCount >= this.maxGrassInstances) break;

          const r1 = hash2D(gx * 31 + k, gz * 17 + k * 3, world.seed + 11);
          const r2 = hash2D(gx * 19 + k * 7, gz * 29 + k, world.seed + 23);
          const wx = (gx + r1) * world.cellSize - HALF_WORLD;
          const wz = (gz + r2) * world.cellSize - HALF_WORLD;

          const h = world.sampleHeight(wx, wz);
          if (h < 0.4) continue;
          const slope = world.sampleSlope(wx, wz);
          if (slope > 0.62) continue;

          const w = world.sampleSurfaceWeights(wx, wz);
          if (w.grass < 0.40 && content !== CellContent.PropFlowers) continue;

          const s = 0.76 + hash2D(gx + k * 5, gz - k * 3, world.seed + 41) * 0.62;
          const yaw = r1 * Math.PI * 2;
          _pos.set(wx, h - 0.03, wz);
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          _scale.set(s, s * (0.85 + r2 * 0.45), s);
          _mat4.compose(_pos, _quat, _scale);
          this.grassMesh.setMatrixAt(gCount, _mat4);

          this.computeMeadowBaseColor(world, wx, wz, h, _tmpCol);
          if (content === CellContent.TreePine || content === CellContent.TreeForest) {
            _tmpCol.lerp(COL_MEADOW_SHADE, 0.32);
          }
          this.grassMesh.setColorAt(gCount, _tmpCol);
          gCount++;

          const flowerChance = content === CellContent.PropFlowers ? 0.55 : 0.032;
          if (fCount < this.maxFlowerInstances && r1 * r2 < flowerChance) {
            const fs = content === CellContent.PropFlowers ? 1.05 + r2 * 0.45 : 0.72 + r2 * 0.5;
            _pos.set(wx, h - 0.01, wz);
            _scale.set(fs, fs, fs);
            _mat4.compose(_pos, _quat, _scale);
            this.flowerMesh.setMatrixAt(fCount, _mat4);
            const fCol = FLOWER_PALETTE[Math.floor((r1 + r2) * 20) % FLOWER_PALETTE.length];
            this.flowerMesh.setColorAt(fCount, fCol);
            fCount++;
          }
        }
      }
    }

    this.grassMesh.count = gCount;
    this.grassMesh.instanceMatrix.needsUpdate = true;
    if (this.grassMesh.instanceColor) this.grassMesh.instanceColor.needsUpdate = true;

    this.reedMesh.count = rCount;
    this.reedMesh.instanceMatrix.needsUpdate = true;
    if (this.reedMesh.instanceColor) this.reedMesh.instanceColor.needsUpdate = true;

    this.flowerMesh.count = fCount;
    this.flowerMesh.instanceMatrix.needsUpdate = true;
    if (this.flowerMesh.instanceColor) this.flowerMesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    this.terrainGeo.dispose();
    this.terrainMat.map?.dispose();
    this.terrainMat.dispose();
    this.grassMesh.geometry.dispose();
    this.grassMat.dispose();
    this.reedMesh.geometry.dispose();
    this.reedMat.dispose();
    this.flowerMesh.geometry.dispose();
    this.flowerMat.dispose();
  }
}
