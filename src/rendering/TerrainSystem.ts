import * as THREE from 'three';
import { WORLD_EXTENT, HALF_WORLD, WorldState } from '../core/WorldState';
import { CellContent } from '../core/types';
import { clamp, fbm2D, hash2D, smoothstep } from '../core/noise';
import { PainterlyTextureLibrary } from './PainterlyTextures';

const TERRAIN_SEGMENTS = 128; // 129x129 smooth vertices (~32k tris, fast rebuild & render)
const MAX_GRASS_INSTANCES = 16000;
const MAX_REED_INSTANCES = 2400;
const MAX_FLOWER_INSTANCES = 2200;

// Soft pastel storybook palette (zero harsh neon greens or muddy blacks)
const COL_MEADOW_LIGHT = new THREE.Color('#98BC5E');
const COL_MEADOW_MID = new THREE.Color('#7AA54E');
const COL_MEADOW_SHADE = new THREE.Color('#538356');
const COL_SAND_DRY = new THREE.Color('#DFC69E');
const COL_SAND_WET = new THREE.Color('#A78D6D');
const COL_SEABED = new THREE.Color('#95BFB7');
const COL_COBBLE = new THREE.Color('#969BA3');
const COL_CLIFF = new THREE.Color('#868D94');
const COL_CLIFF_MOSS = new THREE.Color('#6C9151');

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
  private terrainMat: THREE.MeshStandardMaterial;
  private grassMat: THREE.MeshStandardMaterial;
  private reedMat: THREE.MeshStandardMaterial;
  private flowerMat: THREE.MeshStandardMaterial;

  private terrainUniforms = {
    uMistColor: { value: new THREE.Color('#A8D5DC') },
  };

  private grassUniforms = {
    uTime: { value: 0 },
    uCursorPos: { value: new THREE.Vector3(0, -100, 0) },
    uCursorRadius: { value: 1.9 },
  };

  constructor(textures: PainterlyTextureLibrary) {
    // 1. High-resolution smooth heightfield terrain mesh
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

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: gouacheMap,
      roughness: 0.93,
      metalness: 0.0,
    });

    // Inject painterly gouache dappling, lifted slate-blue shadows, and exponential height mist!
    this.terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uMistColor = this.terrainUniforms.uMistColor;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWorldPosTerrain;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWorldPosTerrain = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uMistColor;
        varying vec3 vWorldPosTerrain;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Subtle hand-painted gouache color dappling across hills
        float dab = sin(vWorldPosTerrain.x * 0.42 + cos(vWorldPosTerrain.z * 0.37)) * 0.032
                  + cos(vWorldPosTerrain.z * 0.65 - vWorldPosTerrain.x * 0.28) * 0.022;
        diffuseColor.rgb *= (1.0 + dab);`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `// Lift darkest shadows into airy cool slate-blue/periwinkle (#5A6D85) — never black!
        float lum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
        vec3 slateShadow = vec3(0.35, 0.43, 0.52);
        gl_FragColor.rgb = mix(gl_FragColor.rgb + slateShadow * 0.075, gl_FragColor.rgb, smoothstep(0.08, 0.42, lum));

        // Exponential height-based atmospheric mist wrapping cliff bases and far coves
        float camDistT = length(cameraPosition - vWorldPosTerrain);
        float heightFade = exp(-max(0.0, vWorldPosTerrain.y) * 0.26);
        float distMist = smoothstep(32.0, 148.0, camDistT);
        float mistAmt = clamp(heightFade * distMist * 0.38, 0.0, 0.44);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uMistColor, mistAmt);
        #include <dithering_fragment>`
      );
    };

    this.terrainMesh = new THREE.Mesh(this.terrainGeo, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.castShadow = true;
    this.terrainMesh.name = 'terrain';
    this.group.add(this.terrainMesh);

    // 2. GPU-Instanced curved multi-blade grass tufts that seamlessly inherit terrain color at roots!
    const grassGeo = this.createGrassTuftGeometry();
    this.grassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    this.grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassUniforms.uTime;
      shader.uniforms.uCursorPos = this.grassUniforms.uCursorPos;
      shader.uniforms.uCursorRadius = this.grassUniforms.uCursorRadius;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uCursorPos;
        uniform float uCursorRadius;
        varying float vTip;`
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float tip = clamp(uv.y, 0.0, 1.0);
        vTip = tip;
        vec4 instWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        // World-space traveling wind waves across the meadow
        float windPhase = instWorld.x * 0.36 + instWorld.z * 0.24 - uTime * 2.05;
        float gust = sin(windPhase) * 0.13 + sin(windPhase * 2.3 + instWorld.z * 0.5) * 0.045;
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

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        varying float vTip;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Root inherits exact terrain color (zero seam!), tips brighten softly in warm sun
        diffuseColor.rgb *= mix(0.96, 1.13, vTip);`
      );
    };

    this.grassMesh = new THREE.InstancedMesh(grassGeo, this.grassMat, MAX_GRASS_INSTANCES);
    this.grassMesh.count = 0;
    this.grassMesh.receiveShadow = true;
    this.grassMesh.castShadow = false;
    this.grassMesh.frustumCulled = false;
    this.group.add(this.grassMesh);

    // 3. Taller swaying coastal shoreline reeds along sandy water edges
    const reedGeo = this.createReedClumpGeometry();
    this.reedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.93,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.reedMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassUniforms.uTime;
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
        varying float vReedTip;`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Olive-sage stems blending into warm sunlit wheat-gold tips
        diffuseColor.rgb = mix(diffuseColor.rgb * 0.85, vec3(0.76, 0.72, 0.46), smoothstep(0.62, 1.0, vReedTip) * 0.55);`
      );
    };

    this.reedMesh = new THREE.InstancedMesh(reedGeo, this.reedMat, MAX_REED_INSTANCES);
    this.reedMesh.count = 0;
    this.reedMesh.receiveShadow = true;
    this.reedMesh.castShadow = false;
    this.reedMesh.frustumCulled = false;
    this.group.add(this.reedMesh);

    // 4. Instanced clustered wildflowers (daisies, lavender, buttercups)
    const flowerGeo = this.createWildflowerGeometry();
    this.flowerMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.91,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    this.flowerMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.grassUniforms.uTime;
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

    this.flowerMesh = new THREE.InstancedMesh(flowerGeo, this.flowerMat, MAX_FLOWER_INSTANCES);
    this.flowerMesh.count = 0;
    this.flowerMesh.receiveShadow = true;
    this.flowerMesh.frustumCulled = false;
    this.group.add(this.flowerMesh);
  }

  public setMistColor(col: THREE.Color): void {
    this.terrainUniforms.uMistColor.value.copy(col);
  }

  // Three crossed tapered curved blades per grass tuft instance for lush velvety meadow density
  private createGrassTuftGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const blades = [
      { angle: 0.0, lean: 0.09, h: 0.37, w: 0.095, ox: 0.0, oz: 0.0 },
      { angle: 2.09, lean: 0.11, h: 0.32, w: 0.088, ox: 0.04, oz: -0.02 },
      { angle: 4.18, lean: 0.08, h: 0.29, w: 0.082, ox: -0.04, oz: 0.03 },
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

      const midLean = b.lean * 0.38;
      const v2x = b.ox - ca * hw * 0.65 - sa * midLean;
      const v2z = b.oz - sa * hw * 0.65 + ca * midLean;
      const v3x = b.ox + ca * hw * 0.65 - sa * midLean;
      const v3z = b.oz + sa * hw * 0.65 + ca * midLean;

      const tipX = b.ox - sa * b.lean;
      const tipZ = b.oz + ca * b.lean;

      positions.push(
        v0x, 0.0, v0z,
        v1x, 0.0, v1z,
        v2x, b.h * 0.52, v2z,
        v3x, b.h * 0.52, v3z,
        tipX, b.h, tipZ
      );

      for (let i = 0; i < 5; i++) {
        normals.push(0, 1, 0);
      }

      uvs.push(0, 0, 1, 0, 0.15, 0.52, 0.85, 0.52, 0.5, 1.0);

      indices.push(
        baseVert + 0, baseVert + 1, baseVert + 2,
        baseVert + 1, baseVert + 3, baseVert + 2,
        baseVert + 2, baseVert + 3, baseVert + 4
      );
      baseVert += 5;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  // Tall slender coastal reeds fanning gently near sandy shorelines
  private createReedClumpGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const stalks = [
      { angle: 0.2, lean: 0.16, h: 0.68, w: 0.055, ox: 0.0, oz: 0.0 },
      { angle: 1.75, lean: 0.19, h: 0.58, w: 0.05, ox: 0.06, oz: -0.04 },
      { angle: 3.3, lean: 0.14, h: 0.64, w: 0.052, ox: -0.05, oz: 0.05 },
      { angle: 4.85, lean: 0.17, h: 0.52, w: 0.048, ox: 0.03, oz: 0.06 },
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

      const midLean = s.lean * 0.36;
      const v2x = s.ox - ca * hw * 0.72 - sa * midLean;
      const v2z = s.oz - sa * hw * 0.72 + ca * midLean;
      const v3x = s.ox + ca * hw * 0.72 - sa * midLean;
      const v3z = s.oz + sa * hw * 0.72 + ca * midLean;

      const tipX = s.ox - sa * s.lean;
      const tipZ = s.oz + ca * s.lean;

      positions.push(
        v0x, 0.0, v0z,
        v1x, 0.0, v1z,
        v2x, s.h * 0.54, v2z,
        v3x, s.h * 0.54, v3z,
        tipX, s.h, tipZ
      );
      for (let i = 0; i < 5; i++) {
        normals.push(0, 1, 0);
      }
      uvs.push(0, 0, 1, 0, 0.2, 0.54, 0.8, 0.54, 0.5, 1.0);
      indices.push(
        baseVert + 0, baseVert + 1, baseVert + 2,
        baseVert + 1, baseVert + 3, baseVert + 2,
        baseVert + 2, baseVert + 3, baseVert + 4
      );
      baseVert += 5;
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
    this.grassUniforms.uTime.value = time;
    if (cursorWorldPos) {
      this.grassUniforms.uCursorPos.value.copy(cursorWorldPos);
    } else {
      this.grassUniforms.uCursorPos.value.set(0, -100, 0);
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
    out.lerp(COL_MEADOW_SHADE, smoothstep(0.62, 0.88, n2) * 0.45);

    if (h < 0.56) {
      const dryBeach = 1.0 - smoothstep(0.18, 0.54, h);
      out.lerp(COL_SAND_DRY, dryBeach * 0.65);
    }
  }

  public rebuildFromWorld(world: WorldState): void {
    const posAttr = this.terrainGeo.attributes.position as THREE.BufferAttribute;
    const colAttr = this.terrainGeo.attributes.color as THREE.BufferAttribute;
    const vertCount = posAttr.count;

    // 1. Update vertex heights
    for (let i = 0; i < vertCount; i++) {
      const wx = posAttr.getX(i);
      const wz = posAttr.getZ(i);
      const h = world.sampleHeight(wx, wz);
      posAttr.setY(i, h);
    }
    posAttr.needsUpdate = true;
    this.terrainGeo.computeVertexNormals();

    // 2. Compute painterly vertex colors using elevation, normal slope, shoreline wetness, and biome weights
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

      // Sunlit meadow grass blended with gentle painterly variation
      _tmpCol.copy(COL_MEADOW_MID).lerp(COL_MEADOW_LIGHT, smoothstep(0.32, 0.76, n1));
      _tmpCol.lerp(COL_MEADOW_SHADE, smoothstep(0.62, 0.88, n2) * 0.45);

      // Blend painted Dirt/Sand, Stone, and Cobblestone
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

      // Automatic steep cliff rock strata blending where slope is steep
      const cliffFactor = smoothstep(0.16, 0.38, slope);
      if (cliffFactor > 0.01 && h > 0.25) {
        _tmpCol2.copy(COL_CLIFF);
        const strata = Math.sin(h * 7.5 + n1 * 3.0) * 0.055;
        _tmpCol2.offsetHSL(0, 0, strata);
        if (ny > 0.72) {
          _tmpCol2.lerp(COL_CLIFF_MOSS, 0.35);
        }
        _tmpCol.lerp(_tmpCol2, cliffFactor);
      }

      // Automatic gentle coastal sandbar beach (0.0 <= h <= 0.56)
      if (h < 0.58) {
        const dryBeach = 1.0 - smoothstep(0.18, 0.56, h);
        const wetBand = 1.0 - smoothstep(-0.08, 0.26, h);
        _tmpCol.lerp(COL_SAND_DRY, dryBeach * 0.88);
        _tmpCol.lerp(COL_SAND_WET, wetBand * 0.65);
      }

      // Submerged sandy shoals visible right through translucent aqua shallow water!
      if (h < -0.05) {
        const sub = smoothstep(-0.05, -0.95, h);
        _tmpCol.lerp(COL_SEABED, sub);
      }

      colAttr.setXYZ(i, _tmpCol.r, _tmpCol.g, _tmpCol.b);
    }
    colAttr.needsUpdate = true;
    this.terrainGeo.computeBoundingSphere();

    // 3. Scatter terrain-blended grass tufts, coastal reeds, and wildflowers
    this.rebuildFloraField(world);
  }

  private rebuildFloraField(world: WorldState): void {
    let gCount = 0;
    let rCount = 0;
    let fCount = 0;
    const flowerPalette = [
      new THREE.Color('#F3EFE0'), // matte white daisy
      new THREE.Color('#E3C766'), // warm buttercup
      new THREE.Color('#B497CC'), // soft lavender
      new THREE.Color('#CE8B9E'), // muted pink clover
    ];

    const reedColA = new THREE.Color('#6D8E4E');
    const reedColB = new THREE.Color('#8FA058');

    const tuftsPerCell = 10;

    for (let gz = 0; gz < world.size; gz++) {
      for (let gx = 0; gx < world.size; gx++) {
        const idx = world.idx(gx, gz);
        const elev = world.elevation[idx];
        const content = world.content[idx];
        const isBuilding = world.isBuildingContent(content);
        const isRoad = content === CellContent.Road;

        // Coastal shoreline reeds along gentle shallow beaches (0.06 <= h <= 0.44)
        if (!isBuilding && !isRoad && elev >= -0.1 && elev <= 0.65 && rCount < MAX_REED_INSTANCES) {
          for (let rk = 0; rk < 4; rk++) {
            if (rCount >= MAX_REED_INSTANCES) break;
            const r1 = hash2D(gx * 43 + rk, gz * 23 + rk * 5, world.seed + 91);
            const r2 = hash2D(gx * 29 + rk * 3, gz * 37 + rk, world.seed + 107);
            const wx = (gx + r1) * world.cellSize - HALF_WORLD;
            const wz = (gz + r2) * world.cellSize - HALF_WORLD;
            const h = world.sampleHeight(wx, wz);
            if (h < 0.06 || h > 0.42) continue;
            if (world.sampleSlope(wx, wz) > 0.42) continue;
            // Cluster reeds organically in patches rather than uniform rings
            if (fbm2D(wx * 0.35, wz * 0.35, 2, world.seed + 131) < 0.46) continue;

            const rs = 0.78 + r2 * 0.52;
            _pos.set(wx, h - 0.03, wz);
            _euler.set(0, r1 * Math.PI * 2, 0);
            _quat.setFromEuler(_euler);
            _scale.set(rs, rs * (0.85 + r1 * 0.4), rs);
            _mat4.compose(_pos, _quat, _scale);
            this.reedMesh.setMatrixAt(rCount, _mat4);
            _tmpCol.copy(reedColA).lerp(reedColB, r2);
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
            ? 6
            : tuftsPerCell;

        for (let k = 0; k < localTufts; k++) {
          if (gCount >= MAX_GRASS_INSTANCES) break;

          const r1 = hash2D(gx * 31 + k, gz * 17 + k * 3, world.seed + 11);
          const r2 = hash2D(gx * 19 + k * 7, gz * 29 + k, world.seed + 23);
          const wx = (gx + r1) * world.cellSize - HALF_WORLD;
          const wz = (gz + r2) * world.cellSize - HALF_WORLD;

          const h = world.sampleHeight(wx, wz);
          if (h < 0.42) continue;
          const slope = world.sampleSlope(wx, wz);
          if (slope > 0.62) continue;

          const w = world.sampleSurfaceWeights(wx, wz);
          if (w.grass < 0.42 && content !== CellContent.PropFlowers) continue;

          const s = 0.74 + hash2D(gx + k * 5, gz - k * 3, world.seed + 41) * 0.64;
          const yaw = r1 * Math.PI * 2;
          _pos.set(wx, h - 0.03, wz);
          _euler.set(0, yaw, 0);
          _quat.setFromEuler(_euler);
          _scale.set(s, s * (0.85 + r2 * 0.45), s);
          _mat4.compose(_pos, _quat, _scale);
          this.grassMesh.setMatrixAt(gCount, _mat4);

          // Inherit exact underlying terrain meadow color so grass blade bases melt seamlessly into ground!
          this.computeMeadowBaseColor(world, wx, wz, h, _tmpCol);
          if (content === CellContent.TreePine || content === CellContent.TreeForest) {
            _tmpCol.lerp(COL_MEADOW_SHADE, 0.38);
          }
          this.grassMesh.setColorAt(gCount, _tmpCol);
          gCount++;

          // Scatter tiny clustered wildflowers
          const flowerChance = content === CellContent.PropFlowers ? 0.65 : 0.06;
          if (fCount < MAX_FLOWER_INSTANCES && r1 * r2 < flowerChance) {
            const fs = content === CellContent.PropFlowers ? 1.05 + r2 * 0.5 : 0.72 + r2 * 0.52;
            _pos.set(wx, h - 0.01, wz);
            _scale.set(fs, fs, fs);
            _mat4.compose(_pos, _quat, _scale);
            this.flowerMesh.setMatrixAt(fCount, _mat4);
            const fCol = flowerPalette[Math.floor((r1 + r2) * 20) % flowerPalette.length];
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
