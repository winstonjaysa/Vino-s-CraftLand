import * as THREE from 'three';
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

export interface MaterialPalette {
  plaster: THREE.MeshStandardMaterial;
  timber: THREE.MeshStandardMaterial;
  driftwood: THREE.MeshStandardMaterial;
  cedar: THREE.MeshStandardMaterial;
  limestone: THREE.MeshStandardMaterial;
  limestoneDark: THREE.MeshStandardMaterial;
  roofSlate: THREE.MeshStandardMaterial;
  roofBurgundy: THREE.MeshStandardMaterial;
  roofTerracotta: THREE.MeshStandardMaterial;
  roofMossy: THREE.MeshStandardMaterial;
  windowGlow: THREE.MeshStandardMaterial;
  bannerGold: THREE.MeshStandardMaterial;
  goldMetal: THREE.MeshStandardMaterial;
  ivySheet: THREE.MeshStandardMaterial;
  ivyGreen: THREE.MeshStandardMaterial;
  ivyLight: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  pineCardDark: THREE.MeshStandardMaterial;
  pineCardMid: THREE.MeshStandardMaterial;
  pineCardLight: THREE.MeshStandardMaterial;
  oakCardDark: THREE.MeshStandardMaterial;
  oakCardMid: THREE.MeshStandardMaterial;
  oakCardLight: THREE.MeshStandardMaterial;
  pinkCardDark: THREE.MeshStandardMaterial;
  pinkCardMid: THREE.MeshStandardMaterial;
  pinkCardLight: THREE.MeshStandardMaterial;
  rockMat: THREE.MeshStandardMaterial;
  mossCap: THREE.MeshStandardMaterial;
  waterBasin: THREE.MeshStandardMaterial;
  waterfallMat: THREE.ShaderMaterial;
  flowerRed: THREE.MeshStandardMaterial;
  flowerGold: THREE.MeshStandardMaterial;
  flowerLilac: THREE.MeshStandardMaterial;
  sailCanvas: THREE.MeshStandardMaterial;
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
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.08, size * 0.5, size * 0.5, size * 0.49);
    // Cool desaturated slate-blue contact AO (never muddy black!)
    grad.addColorStop(0.0, 'rgba(48, 66, 92, 0.52)');
    grad.addColorStop(0.52, 'rgba(54, 73, 98, 0.28)');
    grad.addColorStop(0.82, 'rgba(62, 82, 108, 0.08)');
    grad.addColorStop(1.0, 'rgba(62, 82, 108, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makePainterlyMat(
  params: THREE.MeshStandardMaterialParameters,
  enableBannerWave = false,
  isFoliage = false
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    roughness: 0.94,
    metalness: 0.0,
    ...params,
  });

  if (enableBannerWave) {
    mat.userData.uTime = { value: 0 };
  }

  mat.onBeforeCompile = (shader) => {
    if (enableBannerWave) {
      shader.uniforms.uTime = mat.userData.uTime;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;`
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float hang = clamp(-position.y + 0.5, 0.0, 1.2);
        transformed.z += sin(uTime * 4.2 + position.y * 5.5) * 0.055 * hang;
        transformed.x += cos(uTime * 3.1 + position.y * 4.0) * 0.025 * hang;`
      );
    }

    // Lift darkest shadow troughs gently into desaturated cool slate-blue/periwinkle (#5A6D85)
    // and add soft subsurface foliage wrap so canopies feel like fluffy painted clouds (zero pure black!)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `${
        isFoliage
          ? `float fLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
             vec3 canopyBounce = vec3(0.35, 0.44, 0.54);
             gl_FragColor.rgb = mix(gl_FragColor.rgb + canopyBounce * 0.085, gl_FragColor.rgb, smoothstep(0.08, 0.45, fLum));`
          : `float sLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
             vec3 slateLift = vec3(0.35, 0.43, 0.52);
             gl_FragColor.rgb = mix(gl_FragColor.rgb + slateLift * 0.07, gl_FragColor.rgb, smoothstep(0.06, 0.36, sLum));`
      }
      #include <dithering_fragment>`
    );
  };
  return mat;
}

export class ProceduralAssetFactory {
  public readonly mats: MaterialPalette;
  private sharedBox = new THREE.BoxGeometry(1, 1, 1);
  private sharedCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
  private sharedCone = new THREE.ConeGeometry(1, 1, 12);
  private sharedPlane = new THREE.PlaneGeometry(1, 1);
  private sharedDodeca = new THREE.DodecahedronGeometry(1, 1);

  private gableRoofGeo: THREE.BufferGeometry;
  private hipRoofGeo: THREE.BufferGeometry;
  private crossedCardGeo: THREE.BufferGeometry;

  constructor(textures: PainterlyTextureLibrary) {
    this.gableRoofGeo = this.createGableRoofGeometry();
    this.hipRoofGeo = this.createHipRoofGeometry();
    this.crossedCardGeo = this.createCrossedCardGeometry();

    const waterfallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec2 uvA = vec2(vUv.x * 5.0, vUv.y * 2.8 + uTime * 2.6);
          vec2 uvB = vec2(vUv.x * 9.0, vUv.y * 4.5 + uTime * 3.8);
          float streakA = noise(uvA);
          float streakB = noise(uvB);
          float foam = smoothstep(0.45, 0.8, streakA * 0.65 + streakB * 0.45);

          float lipFoam = smoothstep(0.84, 1.0, vUv.y) + smoothstep(0.16, 0.0, vUv.y);
          float edgeFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);

          vec3 waterCol = mix(vec3(0.38, 0.74, 0.80), vec3(0.88, 0.96, 0.98), clamp(foam + lipFoam * 0.7, 0.0, 1.0));
          float alpha = clamp((0.64 + foam * 0.28 + lipFoam * 0.25) * edgeFade, 0.0, 0.92);
          gl_FragColor = vec4(waterCol, alpha);
        }
      `,
    });

    this.mats = {
      plaster: makePainterlyMat({ map: textures.plasterWall, color: '#ECE6D7', roughness: 0.95 }),
      timber: makePainterlyMat({ color: '#3B2E25', roughness: 0.94 }),
      driftwood: makePainterlyMat({ map: textures.woodPlanks, color: '#7F6E5F', roughness: 0.95 }),
      cedar: makePainterlyMat({ map: textures.woodPlanks, color: '#9D7554', roughness: 0.92 }),
      limestone: makePainterlyMat({ map: textures.stoneMasonry, color: '#D8CFC0', roughness: 0.94 }),
      limestoneDark: makePainterlyMat({ map: textures.stoneMasonry, color: '#A59D90', roughness: 0.96 }),
      roofSlate: makePainterlyMat({ map: textures.roofSlate, color: '#586D84', roughness: 0.88 }),
      roofBurgundy: makePainterlyMat({ map: textures.roofBurgundy, color: '#95534C', roughness: 0.9 }),
      roofTerracotta: makePainterlyMat({ map: textures.roofTerracotta, color: '#B47168', roughness: 0.88 }),
      roofMossy: makePainterlyMat({ map: textures.roofMossy, color: '#55695F', roughness: 0.94 }),
      // Dark leaded panes in daylight (ZERO daytime glow!), glowing warm amber ONLY at sunset/twilight
      windowGlow: makePainterlyMat({
        color: '#2F3D4B',
        emissive: new THREE.Color('#FFBC4C'),
        emissiveIntensity: 0.0,
        roughness: 0.35,
        metalness: 0.1,
      }),
      bannerGold: makePainterlyMat(
        { color: '#DEB23B', roughness: 0.85, side: THREE.DoubleSide },
        true
      ),
      goldMetal: makePainterlyMat({ color: '#D6A83E', roughness: 0.36, metalness: 0.65 }),
      ivySheet: makePainterlyMat(
        {
          map: textures.ivyCurtain,
          color: '#4B7D3C',
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.94,
        },
        false,
        true
      ),
      ivyGreen: makePainterlyMat(
        { map: textures.leafCluster, color: '#45763A', alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95 },
        false,
        true
      ),
      ivyLight: makePainterlyMat(
        { map: textures.leafCluster, color: '#619647', alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.95 },
        false,
        true
      ),
      bark: makePainterlyMat({ color: '#5D4230', roughness: 0.96 }),
      // Hand-painted feathery conifer boughs (coastal pine-teal palette from video)
      pineCardDark: makePainterlyMat(
        {
          map: textures.pineBough,
          color: '#2B5653',
          alphaTest: 0.38,
          side: THREE.DoubleSide,
          roughness: 0.96,
        },
        false,
        true
      ),
      pineCardMid: makePainterlyMat(
        {
          map: textures.pineBough,
          color: '#3B6F68',
          alphaTest: 0.38,
          side: THREE.DoubleSide,
          roughness: 0.95,
        },
        false,
        true
      ),
      pineCardLight: makePainterlyMat(
        {
          map: textures.pineBough,
          color: '#51877B',
          alphaTest: 0.38,
          side: THREE.DoubleSide,
          roughness: 0.94,
        },
        false,
        true
      ),
      // Hand-painted billowing oak leaf-cluster cards
      oakCardDark: makePainterlyMat(
        {
          map: textures.leafCluster,
          color: '#447448',
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.96,
        },
        false,
        true
      ),
      oakCardMid: makePainterlyMat(
        {
          map: textures.leafCluster,
          color: '#669B4F',
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.95,
        },
        false,
        true
      ),
      oakCardLight: makePainterlyMat(
        {
          map: textures.leafCluster,
          color: '#8BB95C',
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.94,
        },
        false,
        true
      ),
      // Soft matte watercolor cherry-blossom petals (zero glow!)
      pinkCardDark: makePainterlyMat(
        {
          map: textures.leafCluster,
          color: '#A16578',
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.96,
        },
        false,
        true
      ),
      pinkCardMid: makePainterlyMat(
        {
          map: textures.leafCluster,
          color: '#C08094',
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.95,
        },
        false,
        true
      ),
      pinkCardLight: makePainterlyMat(
        {
          map: textures.leafCluster,
          color: '#D598AA',
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.94,
        },
        false,
        true
      ),
      rockMat: makePainterlyMat({ map: textures.stoneMasonry, color: '#838A8F', roughness: 0.95 }),
      mossCap: makePainterlyMat({ map: textures.gouacheNoise, color: '#658F4B', roughness: 0.95 }),
      waterBasin: makePainterlyMat({
        color: '#69C6CE',
        roughness: 0.25,
        metalness: 0.05,
        transparent: true,
        opacity: 0.86,
      }),
      waterfallMat,
      flowerRed: makePainterlyMat({ color: '#BC5A64', roughness: 0.92 }),
      flowerGold: makePainterlyMat({ color: '#D4AC45', roughness: 0.92 }),
      flowerLilac: makePainterlyMat({ color: '#9D7BC0', roughness: 0.92 }),
      sailCanvas: makePainterlyMat({ map: textures.plasterWall, color: '#F1EAD8', roughness: 0.92, side: THREE.DoubleSide }),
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
  }

  public update(time: number, nightGlowIntensity: number): void {
    this.mats.waterfallMat.uniforms.uTime.value = time;
    if (this.mats.bannerGold.userData.uTime) {
      this.mats.bannerGold.userData.uTime.value = time;
    }
    // Strictly ZERO glow during morning/midday; soft warm candlelit glow at sunset & twilight!
    this.mats.windowGlow.emissiveIntensity = nightGlowIntensity * 1.45;
    this.mats.windowGlow.color.set(nightGlowIntensity > 0.35 ? '#EBC77A' : '#2F3D4B');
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

  // Three intersecting angled planes with SPHERICAL NORMAL TRANSFER pointing outward from canopy center
  // so every bush, oak, sakura, and pine shades like a soft, fluffy painted cloud instead of flat quads!
  private createCrossedCardGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const planes = [
      { ry: 0, rx: 0.25 },
      { ry: Math.PI / 3, rx: -0.22 },
      { ry: (Math.PI * 2) / 3, rx: 0.18 },
    ];

    const v = new THREE.Vector3();
    const n = new THREE.Vector3();
    const e = new THREE.Euler();

    let offset = 0;
    for (const p of planes) {
      e.set(p.rx, p.ry, 0);
      const corners: [number, number, number, number][] = [
        [-0.5, -0.5, 0, 0],
        [0.5, -0.5, 1, 0],
        [0.5, 0.5, 1, 1],
        [-0.5, 0.5, 0, 1],
      ];
      for (const [cx, cy, u, uv] of corners) {
        v.set(cx, cy, 0).applyEuler(e);
        positions.push(v.x, v.y, v.z);
        // Spherical normal transfer outward from slightly lowered canopy center (0, -0.28, 0)
        n.set(v.x, v.y + 0.36, v.z).normalize();
        normals.push(n.x, n.y, n.z);
        uvs.push(u, uv);
      }
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
      offset += 4;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  // Soft cool slate-blue contact ambient occlusion grounded under buildings, trees, and rocks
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

  private getRoofMat(tone: number): THREE.MeshStandardMaterial {
    if (tone === 0) return this.mats.roofSlate;
    if (tone === 1) return this.mats.roofBurgundy;
    if (tone === 2) return this.mats.roofTerracotta;
    return this.mats.roofMossy;
  }

  // ==================== BUILDINGS (TIERS 1-4) ====================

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

    return group;
  }

  private buildCoastalShack(group: THREE.Group, desc: BuildingDescriptor): void {
    const isStilt = desc.kind === 'stilt_shack';
    const deckY = isStilt ? 0.34 : 0.08;

    if (isStilt) {
      // Stone harbor quay retaining base + sturdy timber pilings
      this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, -0.34, -0.18, 1.24, 0.78, 1.06);
      for (const sx of [-0.48, 0.48]) {
        for (const sz of [-0.44, 0.44]) {
          this.addMesh(group, this.sharedCyl, this.mats.timber, sx, deckY - 0.56, sz, 0.055, 1.28, 0.055);
        }
      }
      // Diagonal driftwood cross-brace under stilts
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, deckY - 0.32, 0.44, 1.05, 0.045, 0.045, 0, 0, 0.35);
      this.addMesh(group, this.sharedBox, this.mats.cedar, 0, deckY, 0.14, 1.22, 0.09, 1.36);
      // Little wooden steps leading off porch
      this.addMesh(group, this.sharedBox, this.mats.cedar, 0.12, deckY - 0.14, 0.86, 0.36, 0.07, 0.18);
      this.addMesh(group, this.sharedBox, this.mats.cedar, 0.12, deckY - 0.28, 1.0, 0.36, 0.07, 0.18);
      // Waterfront harbor lantern post on porch corner
      this.addMesh(group, this.sharedCyl, this.mats.timber, 0.52, deckY + 0.42, 0.72, 0.032, 0.82, 0.032);
      this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0.52, deckY + 0.82, 0.72, 0.1, 0.12, 0.1, 0, 0, 0, false);
    } else {
      this.addContactAO(group, 1.75, 1.68);
      this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, -0.15, 0, 1.14, 0.45, 1.08);
    }

    const bodyH = 0.74;
    this.addMesh(group, this.sharedBox, this.mats.driftwood, 0, deckY + bodyH * 0.5, -0.05, 0.98, bodyH, 0.9);

    for (const sx of [-0.49, 0.49]) {
      for (const sz of [-0.49, 0.39]) {
        this.addMesh(group, this.sharedBox, this.mats.timber, sx, deckY + bodyH * 0.5, sz, 0.07, bodyH + 0.05, 0.07);
      }
    }

    // Steep mossy shingle roof + timber ridge beam
    this.addMesh(group, this.gableRoofGeo, this.mats.roofMossy, 0, deckY + bodyH - 0.02, -0.05, 1.22, 0.64, 1.12);
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, deckY + bodyH + 0.62, -0.05, 0.08, 0.08, 1.18);

    // Door, window frame & shutters
    this.addMesh(group, this.sharedBox, this.mats.timber, -0.06, deckY + 0.28, 0.41, 0.26, 0.5, 0.05);
    this.addMesh(group, this.sharedBox, this.mats.timber, 0.3, deckY + 0.44, 0.405, 0.24, 0.24, 0.04);
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0.3, deckY + 0.44, 0.42, 0.17, 0.17, 0.04);

    // Cozy stacked barrels & crate on deck
    this.addMesh(group, this.sharedCyl, this.mats.cedar, -0.38, deckY + 0.16, 0.56, 0.11, 0.26, 0.11);
    this.addMesh(group, this.sharedBox, this.mats.driftwood, -0.2, deckY + 0.15, 0.62, 0.2, 0.2, 0.2);
  }

  // Emergent Storybook Village Church with Belfry Spire (auto-evolves when ringed by roads!)
  private buildVillageChurch(group: THREE.Group, desc: BuildingDescriptor): void {
    this.addContactAO(group, 2.25, 2.55);
    const plinthDepth = Math.max(0.7, desc.retainingDrop + 0.6);
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, -plinthDepth * 0.5 + 0.1, 0, 1.38, plinthDepth, 1.88);

    // Main stone-and-plaster nave
    const naveH = 1.28;
    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, 0.34, -0.08, 1.24, 0.68, 1.66);
    this.addMesh(group, this.sharedBox, this.mats.plaster, 0, 0.68 + (naveH - 0.68) * 0.5, -0.08, 1.22, naveH - 0.68, 1.64);
    // Stone side buttresses
    for (const sx of [-0.66, 0.66]) {
      for (const sz of [-0.52, 0.16]) {
        this.addMesh(group, this.sharedBox, this.mats.limestone, sx, 0.54, sz, 0.14, 1.08, 0.18);
      }
    }

    // Steep slate pitched nave roof + timber ridge
    this.addMesh(group, this.gableRoofGeo, this.mats.roofSlate, 0, naveH - 0.02, -0.08, 1.46, 0.96, 1.84);
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, naveH + 0.94, -0.08, 0.08, 0.08, 1.86);

    // Tall front bell tower & slender fairy-tale spire
    const towerH = 2.48;
    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, towerH * 0.5, 0.68, 0.78, towerH, 0.78);
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, towerH - 0.05, 0.68, 0.88, 0.14, 0.88);
    // Louvered belfry arches on all 4 sides
    for (const side of [-1, 1]) {
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, towerH - 0.42, 0.68 + side * 0.39, 0.24, 0.42, 0.05);
      this.addMesh(group, this.sharedBox, this.mats.timber, side * 0.39, towerH - 0.42, 0.68, 0.05, 0.42, 0.24);
    }
    // Tall slender slate spire + golden cross finial
    this.addMesh(group, this.sharedCone, this.mats.roofSlate, 0, towerH + 1.02, 0.68, 0.58, 2.02, 0.58);
    this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, towerH + 2.16, 0.68, 0.026, 0.42, 0.026);
    this.addMesh(group, this.sharedBox, this.mats.goldMetal, 0, towerH + 2.24, 0.68, 0.22, 0.032, 0.032);

    // Arched oak church doors & stained-glass rose window
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, 0.38, 1.08, 0.34, 0.68, 0.06);
    this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, 1.24, 1.07, 0.2, 0.06, 0.2, Math.PI / 2, 0, 0);
    this.addMesh(group, this.sharedCyl, this.mats.windowGlow, 0, 1.24, 1.09, 0.15, 0.06, 0.15, Math.PI / 2, 0, 0);

    // Tall lancet nave windows
    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-0.28, -0.68]) {
        this.addMesh(group, this.sharedBox, this.mats.timber, sx, 0.86, sz, 0.05, 0.42, 0.2);
        this.addMesh(group, this.sharedBox, this.mats.windowGlow, sx + Math.sign(sx) * 0.015, 0.86, sz, 0.04, 0.34, 0.14);
      }
    }
  }

  // Emergent Countryside Windmill with Gently Rotating Canvas Sails (auto-evolves in open meadow!)
  private buildVillageWindmill(group: THREE.Group, desc: BuildingDescriptor): void {
    this.addContactAO(group, 2.15, 2.15);
    const plinthDepth = Math.max(0.68, desc.retainingDrop + 0.58);
    this.addMesh(group, this.sharedCyl, this.mats.limestoneDark, 0, -plinthDepth * 0.5 + 0.1, 0, 0.78, plinthDepth, 0.78);

    // Stone base ring & tapered cream-plaster mill tower
    this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, 0.38, 0, 0.72, 0.76, 0.72);
    const towerGeo = new THREE.CylinderGeometry(0.44, 0.68, 2.05, 10);
    const towerMesh = new THREE.Mesh(towerGeo, this.mats.plaster);
    towerMesh.position.set(0, 1.68, 0);
    towerMesh.castShadow = true;
    towerMesh.receiveShadow = true;
    group.add(towerMesh);

    // Timber collar & rounded cedar/burgundy mill cap
    this.addMesh(group, this.sharedCyl, this.mats.timber, 0, 2.66, 0, 0.49, 0.1, 0.49);
    this.addMesh(group, this.sharedCone, this.mats.roofBurgundy, 0, 3.04, 0, 0.56, 0.76, 0.56);
    this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, 3.48, 0, 0.03, 0.24, 0.03);

    // Door, warm leaded windows, grain sacks & barrel
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, 0.34, 0.7, 0.3, 0.58, 0.06);
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0, 1.35, 0.57, 0.18, 0.24, 0.05);
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0.55, 1.65, 0, 0.05, 0.24, 0.18);
    this.addMesh(group, this.sharedCyl, this.mats.cedar, 0.48, 0.18, 0.58, 0.11, 0.28, 0.11);
    this.addMesh(group, this.sharedDodeca, this.mats.sailCanvas, -0.44, 0.16, 0.58, 0.16, 0.22, 0.14);

    // Rotating 4-blade timber-and-canvas lattice sail hub
    const hub = new THREE.Group();
    hub.position.set(0, 2.52, 0.56);
    this.addMesh(hub, this.sharedCyl, this.mats.timber, 0, 0, -0.08, 0.09, 0.36, 0.09, Math.PI / 2, 0, 0);

    for (let i = 0; i < 4; i++) {
      const bladePivot = new THREE.Group();
      bladePivot.rotation.z = (i * Math.PI) / 2 + 0.35;
      // Main wooden spar
      this.addMesh(bladePivot, this.sharedBox, this.mats.timber, 0, 0.78, 0.02, 0.055, 1.54, 0.045);
      // Cream canvas sail sheet offset slightly along spar
      this.addMesh(bladePivot, this.sharedBox, this.mats.sailCanvas, 0.14, 0.92, 0.01, 0.26, 1.12, 0.02, 0, 0.14, 0);
      // Cross wooden lattice ribs
      for (const ry of [0.46, 0.78, 1.1, 1.4]) {
        this.addMesh(bladePivot, this.sharedBox, this.mats.cedar, 0.14, ry, 0.025, 0.28, 0.03, 0.025);
      }
      hub.add(bladePivot);
    }

    group.add(hub);
    group.userData.windmillBlades = hub;
  }

  private buildTudorHouse(group: THREE.Group, desc: BuildingDescriptor): void {
    const w = desc.kind === 'tudor_tavern' ? 1.4 : 1.14 + (desc.seed - 0.5) * 0.18;
    const d = desc.kind === 'tudor_tavern' ? 1.24 : 1.06 + (((desc.seed * 7) % 1) - 0.5) * 0.16;
    const f1H = 0.72;
    const f2H = desc.stories >= 3 ? 0.78 : 0.68;
    const f3H = desc.stories >= 3 ? 0.64 : 0;

    // Grounded contact AO + stone foundation plinth
    this.addContactAO(group, w + 0.72, d + 0.72);
    const plinthDepth = Math.max(0.68, desc.retainingDrop + 0.58);
    this.addMesh(
      group,
      this.sharedBox,
      this.mats.limestoneDark,
      0,
      -plinthDepth * 0.5 + 0.12,
      0,
      w + 0.08,
      plinthDepth,
      d + 0.08
    );

    // Stone ground floor + corner stone quoins
    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, f1H * 0.5, 0, w, f1H, d);

    // Jettied cream-plaster upper story with timber corbel brackets
    const jw = w + 0.14;
    const jd = d + 0.14;
    this.addMesh(group, this.sharedBox, this.mats.plaster, 0, f1H + f2H * 0.5, 0, jw, f2H, jd);

    // Dark oak horizontal sill & fascia beams
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, f1H + 0.02, 0, jw + 0.05, 0.075, jd + 0.05);
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, f1H + f2H, 0, jw + 0.05, 0.075, jd + 0.05);

    // Vertical & diagonal half-timber Tudor framing on front and back
    for (const sx of [-jw * 0.5, 0, jw * 0.5]) {
      for (const sz of [-jd * 0.5, jd * 0.5]) {
        this.addMesh(group, this.sharedBox, this.mats.timber, sx, f1H + f2H * 0.5, sz, 0.065, f2H, 0.065);
      }
    }
    for (const sz of [-jd * 0.5, jd * 0.5]) {
      this.addMesh(group, this.sharedBox, this.mats.timber, -jw * 0.25, f1H + f2H * 0.5, sz, 0.05, f2H * 0.95, 0.05, 0, 0, 0.55);
      this.addMesh(group, this.sharedBox, this.mats.timber, jw * 0.25, f1H + f2H * 0.5, sz, 0.05, f2H * 0.95, 0.05, 0, 0, -0.55);
    }
    for (const sx of [-jw * 0.5, jw * 0.5]) {
      this.addMesh(group, this.sharedBox, this.mats.timber, sx, f1H + f2H * 0.5, 0, 0.065, f2H, 0.065);
    }

    let roofY = f1H + f2H;
    let roofW = jw + 0.28;
    let roofD = jd + 0.26;
    if (f3H > 0) {
      const tw = jw + 0.06;
      const td = jd + 0.06;
      this.addMesh(group, this.sharedBox, this.mats.plaster, 0, roofY + f3H * 0.5, 0, tw, f3H, td);
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, roofY + f3H, 0, tw + 0.05, 0.07, td + 0.05);
      for (const sx of [-tw * 0.5, tw * 0.5]) {
        for (const sz of [-td * 0.5, td * 0.5]) {
          this.addMesh(group, this.sharedBox, this.mats.timber, sx, roofY + f3H * 0.5, sz, 0.065, f3H, 0.065);
        }
      }
      roofY += f3H;
      roofW = tw + 0.28;
      roofD = td + 0.26;
    }

    // Steep gabled roof + ridge beam
    const roofMat = this.getRoofMat(desc.roofTone);
    const roofH = 0.88 + desc.seed * 0.28;
    const ridgeFlip = desc.seed > 0.55;
    if (ridgeFlip) {
      this.addMesh(group, this.gableRoofGeo, roofMat, 0, roofY - 0.02, 0, roofD, roofH, roofW, 0, Math.PI / 2, 0);
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, roofY + roofH, 0, roofW + 0.08, 0.08, 0.09);
    } else {
      this.addMesh(group, this.gableRoofGeo, roofMat, 0, roofY - 0.02, 0, roofW, roofH, roofD);
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, roofY + roofH, 0, 0.09, 0.08, roofD + 0.08);
    }

    // Roof dormer
    if (desc.stories >= 2 && desc.seed > 0.35) {
      this.addMesh(group, this.sharedBox, this.mats.plaster, 0.2, roofY + 0.28, roofD * 0.28, 0.34, 0.34, 0.36);
      this.addMesh(group, this.gableRoofGeo, roofMat, 0.2, roofY + 0.44, roofD * 0.28, 0.4, 0.24, 0.44);
      this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0.2, roofY + 0.28, roofD * 0.47, 0.16, 0.18, 0.04);
    }

    // Stone chimney with cap
    if (desc.hasChimney) {
      this.addMesh(
        group,
        this.sharedBox,
        this.mats.limestoneDark,
        -roofW * 0.26,
        roofY + roofH * 0.65,
        -roofD * 0.16,
        0.22,
        0.78,
        0.22
      );
      this.addMesh(
        group,
        this.sharedBox,
        this.mats.timber,
        -roofW * 0.26,
        roofY + roofH * 0.65 + 0.41,
        -roofD * 0.16,
        0.28,
        0.07,
        0.28
      );
    }

    // Entrance door with timber porch canopy + framed windows + flower boxes
    this.addMesh(group, this.sharedBox, this.mats.timber, 0, 0.28, d * 0.5 + 0.02, 0.28, 0.54, 0.06);
    this.addMesh(group, this.sharedBox, this.mats.cedar, 0, 0.58, d * 0.5 + 0.12, 0.42, 0.06, 0.22, 0.25, 0, 0);

    for (const wx of [-jw * 0.26, jw * 0.26]) {
      // Timber window frame + leaded glass pane
      this.addMesh(group, this.sharedBox, this.mats.timber, wx, f1H + f2H * 0.52, jd * 0.5 + 0.015, 0.26, 0.29, 0.04);
      this.addMesh(group, this.sharedBox, this.mats.windowGlow, wx, f1H + f2H * 0.52, jd * 0.5 + 0.03, 0.19, 0.22, 0.04);
      this.addMesh(group, this.sharedBox, this.mats.timber, wx, f1H + f2H * 0.52, -jd * 0.5 - 0.015, 0.26, 0.29, 0.04);
      this.addMesh(group, this.sharedBox, this.mats.windowGlow, wx, f1H + f2H * 0.52, -jd * 0.5 - 0.03, 0.19, 0.22, 0.04);
      // Flower box under window
      this.addMesh(group, this.sharedBox, this.mats.cedar, wx, f1H + f2H * 0.33, jd * 0.5 + 0.07, 0.28, 0.07, 0.1);
      this.addMesh(group, this.sharedBox, this.mats.mossCap, wx, f1H + f2H * 0.38, jd * 0.5 + 0.07, 0.24, 0.06, 0.08);
    }

    if (f3H > 0) {
      this.addMesh(group, this.sharedBox, this.mats.timber, 0, f1H + f2H + f3H * 0.5, (jd + 0.06) * 0.5 + 0.015, 0.28, 0.29, 0.04);
      this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0, f1H + f2H + f3H * 0.5, (jd + 0.06) * 0.5 + 0.03, 0.21, 0.22, 0.04);
    }

    // Hanging golden tavern sign
    if (desc.hasSign) {
      this.addMesh(group, this.sharedBox, this.mats.timber, jw * 0.36, f1H + 0.12, jd * 0.5 + 0.2, 0.04, 0.04, 0.36);
      this.addMesh(
        group,
        this.sharedCyl,
        this.mats.goldMetal,
        jw * 0.36,
        f1H - 0.05,
        jd * 0.5 + 0.28,
        0.14,
        0.04,
        0.14,
        Math.PI / 2,
        0,
        0
      );
    }
  }

  // Vaulted stone arcade retaining wall draped with painted emerald ivy curtains!
  private addRetainingVault(group: THREE.Group, width: number, depth: number, drop: number): void {
    this.addContactAO(group, width + 0.72, depth + 0.72);
    const skirtH = Math.max(0.95, drop + 0.9);
    this.addMesh(
      group,
      this.sharedBox,
      this.mats.limestoneDark,
      0,
      -skirtH * 0.5 + 0.05,
      0,
      width,
      skirtH,
      depth
    );

    // Sculpted stone arcade piers & cascading painted ivy curtains
    if (drop > 0.55) {
      for (const sx of [-width * 0.42, 0, width * 0.42]) {
        this.addMesh(group, this.sharedBox, this.mats.limestone, sx, -skirtH * 0.48, depth * 0.53, 0.2, skirtH * 0.94, 0.18);
        this.addMesh(group, this.sharedBox, this.mats.limestone, sx, -skirtH * 0.48, -depth * 0.53, 0.2, skirtH * 0.94, 0.18);
      }
      // Stone arch lintel along top of retaining vault
      this.addMesh(group, this.sharedBox, this.mats.limestone, 0, -0.06, depth * 0.54, width + 0.12, 0.22, 0.18);
      this.addMesh(group, this.sharedBox, this.mats.limestone, 0, -0.06, -depth * 0.54, width + 0.12, 0.22, 0.18);

      // Trailing painted emerald ivy sheets cascading down all four rock faces!
      const ivyH = Math.min(skirtH * 0.95, 1.55);
      this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0, -ivyH * 0.42, depth * 0.64, width * 1.05, ivyH, 1, 0, 0, 0, false);
      this.addMesh(group, this.sharedPlane, this.mats.ivySheet, 0, -ivyH * 0.42, -depth * 0.64, width * 1.05, ivyH, 1, 0, Math.PI, 0, false);
      this.addMesh(group, this.sharedPlane, this.mats.ivySheet, width * 0.64, -ivyH * 0.42, 0, depth * 1.05, ivyH, 1, 0, Math.PI / 2, 0, false);
      this.addMesh(group, this.sharedPlane, this.mats.ivySheet, -width * 0.64, -ivyH * 0.42, 0, depth * 1.05, ivyH, 1, 0, -Math.PI / 2, 0, false);
    }
  }

  private buildCastleWall(group: THREE.Group, desc: BuildingDescriptor): void {
    const wallH = 1.68;
    const wallThick = 0.68;
    const span = CELL_SIZE + 0.06;

    this.addRetainingVault(group, 1.32, 1.32, desc.retainingDrop);

    if (desc.kind === 'castle_gate') {
      this.addMesh(group, this.sharedBox, this.mats.limestone, -0.52, wallH * 0.55, 0, 0.48, wallH * 1.1, 0.96);
      this.addMesh(group, this.sharedBox, this.mats.limestone, 0.52, wallH * 0.55, 0, 0.48, wallH * 1.1, 0.96);
      this.addMesh(group, this.sharedBox, this.mats.limestone, 0, wallH * 0.95, 0, 1.54, 0.66, 1.04);
      for (let mx = -0.62; mx <= 0.63; mx += 0.31) {
        this.addMesh(group, this.sharedBox, this.mats.limestone, mx, wallH * 1.32, 0.44, 0.18, 0.24, 0.18);
        this.addMesh(group, this.sharedBox, this.mats.limestone, mx, wallH * 1.32, -0.44, 0.18, 0.24, 0.18);
      }
      return;
    }

    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, wallH * 0.5, 0, wallThick + 0.12, wallH, wallThick + 0.12);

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
      this.addMesh(
        group,
        this.sharedBox,
        this.mats.limestone,
        dx * halfSpan * 0.55 + (dz !== 0 ? 0.24 : 0),
        wallH + 0.14,
        dz * halfSpan * 0.55 + (dx !== 0 ? 0.24 : 0),
        0.2,
        0.26,
        0.2
      );
      this.addMesh(
        group,
        this.sharedBox,
        this.mats.limestone,
        dx * halfSpan * 0.55 - (dz !== 0 ? 0.24 : 0),
        wallH + 0.14,
        dz * halfSpan * 0.55 - (dx !== 0 ? 0.24 : 0),
        0.2,
        0.26,
        0.2
      );
    }

    for (const ox of [-0.26, 0.26]) {
      for (const oz of [-0.26, 0.26]) {
        this.addMesh(group, this.sharedBox, this.mats.limestone, ox, wallH + 0.14, oz, 0.18, 0.25, 0.18);
      }
    }
  }

  private buildCastleTower(group: THREE.Group, desc: BuildingDescriptor): void {
    const radius = 0.62;
    const towerH = 2.65 + desc.seed * 0.55;

    this.addRetainingVault(group, 1.35, 1.35, desc.retainingDrop);

    this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, towerH * 0.5, 0, radius, towerH, radius);
    this.addMesh(group, this.sharedCyl, this.mats.limestoneDark, 0, towerH - 0.1, 0, radius + 0.1, 0.24, radius + 0.1);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.addMesh(
        group,
        this.sharedBox,
        this.mats.limestone,
        Math.cos(a) * (radius + 0.03),
        towerH + 0.14,
        Math.sin(a) * (radius + 0.03),
        0.2,
        0.28,
        0.2,
        0,
        -a,
        0
      );
    }

    if (desc.seed > 0.26) {
      const spireMat = desc.seed > 0.72 ? this.mats.roofSlate : this.mats.roofTerracotta;
      this.addMesh(group, this.sharedCone, spireMat, 0, towerH + 0.78, 0, radius + 0.15, 1.48, radius + 0.15);
      this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, towerH + 1.58, 0, 0.035, 0.34, 0.035);
    }

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this.addMesh(
        group,
        this.sharedBox,
        this.mats.windowGlow,
        Math.cos(a) * (radius + 0.015),
        towerH * 0.68,
        Math.sin(a) * (radius + 0.015),
        0.13,
        0.34,
        0.07,
        0,
        -a + Math.PI / 2,
        0
      );
    }

    // Painted trailing ivy clinging cleanly to tower masonry
    this.addMesh(group, this.sharedPlane, this.mats.ivySheet, radius + 0.04, 0.85, 0, 0.9, 1.45, 1, 0, Math.PI / 2, 0, false);

    if (desc.hasBanner) {
      this.addMesh(group, this.sharedBox, this.mats.bannerGold, 0, towerH * 0.65, radius + 0.08, 0.24, 0.95, 0.03, 0, 0, 0, false);
    }
  }

  private buildPalacePiece(group: THREE.Group, desc: BuildingDescriptor): void {
    const isKeep = desc.kind === 'palace_keep';
    const w = CELL_SIZE * 1.02;
    const d = CELL_SIZE * 1.02;
    const h = isKeep ? 2.55 + desc.seed * 0.45 : 1.95 + desc.seed * 0.3;

    this.addRetainingVault(group, w + 0.06, d + 0.06, desc.retainingDrop);

    this.addMesh(group, this.sharedBox, this.mats.limestone, 0, h * 0.5, 0, w, h, d);
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, h * 0.56, 0, w + 0.08, 0.1, d + 0.08);
    this.addMesh(group, this.sharedBox, this.mats.limestoneDark, 0, h - 0.04, 0, w + 0.1, 0.12, d + 0.1);

    for (const side of [-1, 1]) {
      for (const off of [-0.38, 0.38]) {
        this.addMesh(group, this.sharedBox, this.mats.windowGlow, off, h * 0.72, side * (d * 0.5 + 0.02), 0.2, 0.44, 0.05);
        this.addMesh(group, this.sharedBox, this.mats.windowGlow, side * (w * 0.5 + 0.02), h * 0.72, off, 0.05, 0.44, 0.2);
      }
    }

    const roofH = isKeep ? 1.28 : 0.96;
    this.addMesh(group, this.hipRoofGeo, this.mats.roofTerracotta, 0, h, 0, w + 0.18, roofH, d + 0.18);
    if (isKeep) {
      this.addMesh(group, this.gableRoofGeo, this.mats.roofTerracotta, 0, h, 0, w + 0.22, roofH * 0.92, d * 0.76);
      this.addMesh(group, this.sharedCyl, this.mats.goldMetal, 0, h + roofH + 0.12, 0, 0.04, 0.36, 0.04);

      const tx = w * 0.44;
      const tz = d * 0.44;
      this.addMesh(group, this.sharedCyl, this.mats.limestone, tx, h * 0.62, tz, 0.32, h * 1.15, 0.32);
      this.addMesh(group, this.sharedCone, this.mats.roofTerracotta, tx, h * 1.2 + 0.48, tz, 0.38, 0.96, 0.38);
      this.addMesh(group, this.sharedCyl, this.mats.goldMetal, tx, h * 1.2 + 1.04, tz, 0.03, 0.24, 0.03);
    }

    if (desc.hasBanner) {
      this.addMesh(group, this.sharedBox, this.mats.bannerGold, 0, h * 0.62, d * 0.5 + 0.06, 0.26, 1.08, 0.03, 0, 0, 0, false);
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

    // Grounded stone/timber shore abutments at both ends so bridges anchor solidly into small islands!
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

      // Curved deck plank / stone voussoir
      this.addMesh(group, this.sharedBox, deckMat, xm, ym, 0, segLen, 0.15, width, 0, 0, pitch);

      // Bowed side stringer beam + curved handrails + balusters
      for (const side of [-1, 1]) {
        const rz = side * (width * 0.5 - 0.05);
        this.addMesh(group, this.sharedBox, railMat, xm, ym - 0.09, rz, segLen + 0.04, 0.12, 0.09, 0, 0, pitch);
        this.addMesh(group, this.sharedBox, railMat, xm, ym + 0.36, rz, segLen + 0.03, 0.075, 0.075, 0, 0, pitch);
        if (i % 2 === 0 || i === segments - 1) {
          this.addMesh(group, this.sharedBox, railMat, xm, ym + 0.18, rz, 0.075, 0.36, 0.075);
        }
      }

      // Submerged timber pilings with cross-brace near ends (open central arch for sailboats!)
      if ((tm > 0.13 && tm < 0.23) || (tm > 0.77 && tm < 0.87)) {
        for (const side of [-1, 1]) {
          const pilingH = ym + 1.45;
          this.addMesh(
            group,
            this.sharedCyl,
            railMat,
            xm,
            ym - pilingH * 0.5,
            side * (width * 0.42),
            0.085,
            pilingH,
            0.085
          );
        }
      }
    }

    return group;
  }

  public createPierMesh(desc: PierDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y, desc.z);
    group.rotation.y = Math.atan2(desc.dirX, desc.dirZ);

    const len = desc.length;
    const width = 1.08;

    this.addMesh(group, this.sharedBox, this.mats.cedar, 0, 0, len * 0.35, width, 0.1, len);

    for (const lz of [-len * 0.05, len * 0.35, len * 0.78]) {
      for (const sx of [-width * 0.44, width * 0.44]) {
        this.addMesh(group, this.sharedCyl, this.mats.timber, sx, -0.5, lz, 0.07, 1.38, 0.07);
      }
    }

    // Crates, barrel & mooring bollard
    this.addMesh(group, this.sharedBox, this.mats.driftwood, -0.26, 0.18, len * 0.55, 0.24, 0.24, 0.24);
    this.addMesh(group, this.sharedBox, this.mats.cedar, -0.22, 0.37, len * 0.52, 0.18, 0.16, 0.18, 0, 0.4, 0);
    this.addMesh(group, this.sharedCyl, this.mats.driftwood, 0.25, 0.18, len * 0.68, 0.11, 0.26, 0.11);

    // Harbor lantern post
    this.addMesh(group, this.sharedCyl, this.mats.timber, 0.34, 0.42, len * 0.8, 0.035, 0.78, 0.035);
    this.addMesh(group, this.sharedBox, this.mats.windowGlow, 0.34, 0.8, len * 0.8, 0.1, 0.13, 0.1, 0, 0, 0, false);

    return group;
  }

  // ==================== HAND-PAINTED ILLUSTRATED FLORA (NO CONES OR SPHERES!) ====================

  public createTreeMesh(desc: TreeDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y - 0.06, desc.z);
    group.rotation.y = desc.rotation;
    const s = desc.scale;

    if (desc.kind === 'pine') {
      this.addContactAO(group, 1.95 * s, 1.95 * s, 0.09);
      // Painterly multi-tree coastal spruce grove (hero tall conifer + smaller side sapling!)
      this.addPineTree(group, 0, 0, 0, s * 1.05, desc.seed);
      const ox = (desc.seed - 0.5) * 0.75;
      const oz = (((desc.seed * 13) % 1) - 0.5) * 0.75;
      this.addPineTree(group, ox + 0.36, 0, oz - 0.28, s * 0.68, desc.seed + 0.3);
    } else if (desc.kind === 'pink') {
      this.addContactAO(group, 2.05 * s, 2.05 * s, 0.09);
      this.addPaintedCanopyTree(
        group,
        s,
        this.mats.pinkCardDark,
        this.mats.pinkCardMid,
        this.mats.pinkCardLight,
        true
      );
    } else {
      this.addContactAO(group, 2.1 * s, 2.1 * s, 0.09);
      this.addPaintedCanopyTree(
        group,
        s,
        this.mats.oakCardDark,
        this.mats.oakCardMid,
        this.mats.oakCardLight,
        false
      );
    }

    return group;
  }

  private addPineTree(
    parent: THREE.Group,
    ox: number,
    oy: number,
    oz: number,
    s: number,
    seed: number
  ): void {
    // Slender tapering trunk
    this.addMesh(parent, this.sharedCyl, this.mats.bark, ox, oy + 0.9 * s, oz, 0.07 * s, 1.9 * s, 0.07 * s);

    // 4 stacked crossed feathery painted pine-bough clusters tapering into an atmospheric fairytale spire!
    const tiers: { y: number; w: number; h: number; mat: THREE.Material; rot: number }[] = [
      { y: 1.15, w: 1.55, h: 1.45, mat: this.mats.pineCardDark, rot: seed * 3.1 },
      { y: 1.85, w: 1.32, h: 1.32, mat: this.mats.pineCardMid, rot: seed * 3.1 + 0.8 },
      { y: 2.48, w: 1.02, h: 1.18, mat: this.mats.pineCardMid, rot: seed * 3.1 + 1.6 },
      { y: 3.02, w: 0.72, h: 0.98, mat: this.mats.pineCardLight, rot: seed * 3.1 + 2.4 },
    ];

    for (const t of tiers) {
      this.addMesh(
        parent,
        this.crossedCardGeo,
        t.mat,
        ox,
        oy + t.y * s,
        oz,
        t.w * s,
        t.h * s,
        t.w * s,
        0,
        t.rot,
        0
      );
    }
  }

  // Hand-painted billowing deciduous / sakura canopy assembled from crossed painterly leaf-cluster cards!
  private addPaintedCanopyTree(
    group: THREE.Group,
    s: number,
    matDark: THREE.Material,
    matMid: THREE.Material,
    matLight: THREE.Material,
    isSakura: boolean
  ): void {
    // Sculpted trunk + crooked storybook branches
    this.addMesh(group, this.sharedCyl, this.mats.bark, 0, 0.58 * s, 0, 0.1 * s, 1.2 * s, 0.12 * s, 0, 0, isSakura ? 0.08 : 0.03);
    this.addMesh(group, this.sharedCyl, this.mats.bark, 0.2 * s, 0.98 * s, 0.06 * s, 0.055 * s, 0.62 * s, 0.055 * s, 0.14, 0, -0.48);
    this.addMesh(group, this.sharedCyl, this.mats.bark, -0.18 * s, 0.94 * s, -0.05 * s, 0.055 * s, 0.58 * s, 0.055 * s, -0.12, 0, 0.45);

    // 7 volumetric painterly leaf-cluster cards arranged in a soft billowing gouache crown
    const puffs: [number, number, number, number, THREE.Material, number][] = [
      [0, 1.48, 0, 1.38, matMid, 0.2],
      [0.48, 1.32, 0.2, 1.05, matLight, 1.1],
      [-0.46, 1.34, -0.16, 1.08, matMid, 2.0],
      [0.18, 1.2, -0.44, 0.98, matDark, 2.8],
      [-0.22, 1.22, 0.42, 0.98, matDark, 0.7],
      [0.08, 1.84, 0.06, 0.98, matLight, 1.5],
      [-0.14, 1.66, -0.22, 0.92, matLight, 2.5],
    ];

    for (const [px, py, pz, pr, mat, ry] of puffs) {
      this.addMesh(
        group,
        this.crossedCardGeo,
        mat,
        px * s,
        py * s,
        pz * s,
        pr * s,
        pr * 0.88 * s,
        pr * s,
        0,
        ry,
        0
      );
    }
  }

  // ==================== ROCKS, WATERFALLS & PROPS ====================

  public createRockMesh(desc: RockDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y - 0.1, desc.z);
    group.rotation.y = desc.rotation;
    const s = desc.scale;

    if (desc.isSpring) {
      this.addMesh(group, this.sharedCyl, this.mats.waterBasin, 0, 0.14, 0, 0.66, 0.16, 0.66, 0, 0, 0, false);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this.addMesh(
          group,
          this.sharedDodeca,
          this.mats.rockMat,
          Math.cos(a) * 0.62,
          0.18 + (i % 2) * 0.08,
          Math.sin(a) * 0.62,
          0.32,
          0.26,
          0.28,
          i,
          a,
          0
        );
      }
    } else {
      this.addContactAO(group, 1.55 * s, 1.45 * s, 0.13);
      this.addMesh(group, this.sharedDodeca, this.mats.rockMat, 0, 0.26 * s, 0, 0.62 * s, 0.38 * s, 0.54 * s, 0.2, 0.5, 0.1);
      this.addMesh(group, this.sharedDodeca, this.mats.mossCap, 0.02 * s, 0.44 * s, 0, 0.46 * s, 0.14 * s, 0.42 * s);
      this.addMesh(group, this.sharedDodeca, this.mats.rockMat, 0.46 * s, 0.16 * s, 0.26 * s, 0.36 * s, 0.24 * s, 0.32 * s, 0.5, 1.2, 0);
      this.addMesh(group, this.sharedDodeca, this.mats.rockMat, -0.38 * s, 0.15 * s, -0.22 * s, 0.28 * s, 0.2 * s, 0.26 * s, 0.1, 2.4, 0.2);
    }

    return group;
  }

  public createWaterfallMesh(desc: WaterfallDescriptor): THREE.Group {
    const group = new THREE.Group();

    const dx = desc.bottomX - desc.topX;
    const dy = desc.bottomY - desc.topY;
    const dz = desc.bottomZ - desc.topZ;
    const horizDist = Math.hypot(dx, dz);

    const segs = 14;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const perpX = -desc.dirZ;
    const perpZ = desc.dirX;
    const hw = desc.width * 0.5;

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const easeH = Math.pow(t, 0.65);
      const easeY = t * t;
      const cx = desc.topX + desc.dirX * (horizDist * easeH);
      const cz = desc.topZ + desc.dirZ * (horizDist * easeH);
      const cy = desc.topY + dy * easeY;

      const spread = 1.0 + t * 0.35;
      positions.push(
        cx - perpX * hw * spread, cy, cz - perpZ * hw * spread,
        cx + perpX * hw * spread, cy, cz + perpZ * hw * spread
      );
      uvs.push(0, 1 - t, 1, 1 - t);

      if (i < segs) {
        const b = i * 2;
        indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const ribbon = new THREE.Mesh(geo, this.mats.waterfallMat);
    ribbon.renderOrder = 3;
    group.add(ribbon);

    const pool = new THREE.Mesh(new THREE.CircleGeometry(desc.width * 0.85, 16), this.mats.waterBasin);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(desc.bottomX, Math.max(0.05, desc.bottomY + 0.05), desc.bottomZ);
    group.add(pool);

    return group;
  }

  public createPropMesh(desc: PropDescriptor): THREE.Group {
    const group = new THREE.Group();
    group.position.set(desc.x, desc.y, desc.z);
    group.rotation.y = desc.rotation;

    if (desc.kind === 'gazebo') {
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
      this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, 0.18, 0, 0.78, 0.36, 0.78);
      this.addMesh(group, this.sharedCyl, this.mats.waterBasin, 0, 0.34, 0, 0.66, 0.08, 0.66, 0, 0, 0, false);
      this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, 0.62, 0, 0.18, 0.62, 0.18);
      this.addMesh(group, this.sharedCyl, this.mats.limestone, 0, 0.88, 0, 0.42, 0.14, 0.42);
      this.addMesh(group, this.sharedCyl, this.mats.waterBasin, 0, 0.94, 0, 0.34, 0.06, 0.34, 0, 0, 0, false);
      this.addMesh(group, this.sharedCyl, this.mats.limestoneDark, 0, 1.12, 0, 0.1, 0.32, 0.1);
    } else {
      // Painterly flowering shrub bush using crossed painted leaf cards + blooms
      this.addMesh(group, this.crossedCardGeo, this.mats.oakCardMid, -0.24, 0.32, 0.1, 0.72, 0.56, 0.72);
      this.addMesh(group, this.crossedCardGeo, this.mats.oakCardLight, 0.24, 0.28, -0.14, 0.64, 0.52, 0.64, 0, 1.1, 0);
      this.addMesh(group, this.sharedDodeca, this.mats.flowerRed, -0.22, 0.46, 0.14, 0.09, 0.08, 0.09);
      this.addMesh(group, this.sharedDodeca, this.mats.flowerGold, 0.24, 0.42, -0.12, 0.09, 0.08, 0.09);
      this.addMesh(group, this.sharedDodeca, this.mats.flowerLilac, 0.02, 0.38, 0.24, 0.09, 0.08, 0.09);
    }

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
    this.crossedCardGeo.dispose();
    this.mats.dispose();
  }
}
