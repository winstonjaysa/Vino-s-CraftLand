import * as THREE from 'three';
import { PainterlyTextureLibrary } from '../rendering/PainterlyTextures';
import { ArchitectureLayout } from '../core/types';

type ParticleKind = 'dust' | 'sparkle' | 'petal' | 'smoke' | 'mist' | 'firefly';

interface Particle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  r: number;
  g: number;
  b: number;
  phase: number;
}

const MAX_PARTICLES = 900;

export class ParticleSystem {
  public readonly points: THREE.Points;
  private particles: Particle[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;

  private chimneyPositions: THREE.Vector3[] = [];
  private pinkTreePositions: THREE.Vector3[] = [];
  private waterfallBases: THREE.Vector3[] = [];
  private lanternAnchors: THREE.Vector3[] = [];
  private emitTimer = 0;

  constructor(textures: PainterlyTextureLibrary) {
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    this.sizes = new Float32Array(MAX_PARTICLES);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        kind: 'dust',
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        life: 1,
        size: 0,
        r: 1,
        g: 1,
        b: 1,
        phase: Math.random() * Math.PI * 2,
      });
      this.positions[i * 3 + 1] = -999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));

    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      uniforms: {
        uMap: { value: textures.particleSoft },
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          vColor = color;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (185.0 / max(-mv.z, 1.0));
          vAlpha = aSize > 0.001 ? 1.0 : 0.0;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha < 0.01) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          if (tex.a < 0.03) discard;
          gl_FragColor = vec4(vColor, tex.a * 0.85);
        }
      `,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  public syncEmitters(layout: ArchitectureLayout): void {
    this.chimneyPositions = [];
    this.pinkTreePositions = [];
    this.waterfallBases = [];
    this.lanternAnchors = [];

    for (const b of layout.buildings) {
      if (b.hasChimney) {
        this.chimneyPositions.push(new THREE.Vector3(b.x, b.y + 1.55 + b.stories * 0.55, b.z));
      }
      if (
        b.kind === 'palace_keep' ||
        b.kind === 'palace_wing' ||
        b.kind === 'tudor_tavern' ||
        b.kind === 'tudor_tall'
      ) {
        this.lanternAnchors.push(new THREE.Vector3(b.x, b.y + 1.0, b.z));
      }
    }

    for (const t of layout.trees) {
      if (t.kind === 'pink') {
        this.pinkTreePositions.push(new THREE.Vector3(t.x, t.y + 1.65 * t.scale, t.z));
      }
    }

    for (const wf of layout.waterfalls) {
      this.waterfallBases.push(new THREE.Vector3(wf.bottomX, Math.max(0.12, wf.bottomY + 0.15), wf.bottomZ));
    }
  }

  private spawn(p: Partial<Particle> & { kind: ParticleKind; x: number; y: number; z: number }): void {
    let slot: Particle | null = null;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.particles[i].active) {
        slot = this.particles[i];
        break;
      }
    }
    if (!slot) {
      slot = this.particles[Math.floor(Math.random() * MAX_PARTICLES)];
    }

    slot.active = true;
    slot.kind = p.kind;
    slot.x = p.x;
    slot.y = p.y;
    slot.z = p.z;
    slot.vx = p.vx ?? 0;
    slot.vy = p.vy ?? 0.5;
    slot.vz = p.vz ?? 0;
    slot.age = 0;
    slot.life = p.life ?? 1.1;
    slot.size = p.size ?? 0.5;
    slot.r = p.r ?? 1;
    slot.g = p.g ?? 1;
    slot.b = p.b ?? 1;
    slot.phase = Math.random() * Math.PI * 2;
  }

  // Radial cream-white construction dust puffs + floating golden-white sparkle motes
  public emitPlacementBurst(x: number, y: number, z: number, isWaterSplash = false): void {
    const dustCount = isWaterSplash ? 12 : 9;
    for (let i = 0; i < dustCount; i++) {
      const a = (i / dustCount) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 0.8 + Math.random() * 1.3;
      this.spawn({
        kind: 'dust',
        x: x + Math.cos(a) * 0.25,
        y: y + 0.18 + Math.random() * 0.2,
        z: z + Math.sin(a) * 0.25,
        vx: Math.cos(a) * spd,
        vy: isWaterSplash ? 1.4 + Math.random() * 1.1 : 0.65 + Math.random() * 0.75,
        vz: Math.sin(a) * spd,
        life: 0.7 + Math.random() * 0.45,
        size: isWaterSplash ? 0.55 + Math.random() * 0.35 : 0.7 + Math.random() * 0.4,
        r: isWaterSplash ? 0.9 : 0.98,
        g: isWaterSplash ? 0.98 : 0.96,
        b: isWaterSplash ? 1.0 : 0.9,
      });
    }

    // Floating golden-white fairytale sparkle motes
    const sparkleCount = isWaterSplash ? 6 : 10;
    for (let i = 0; i < sparkleCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 0.2 + Math.random() * 0.85;
      this.spawn({
        kind: 'sparkle',
        x: x + Math.cos(a) * rad,
        y: y + 0.35 + Math.random() * 0.85,
        z: z + Math.sin(a) * rad,
        vx: (Math.random() - 0.5) * 0.35,
        vy: 0.55 + Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 0.35,
        life: 1.0 + Math.random() * 0.65,
        size: 0.22 + Math.random() * 0.16,
        r: 1.0,
        g: 0.93,
        b: 0.64,
      });
    }
  }

  public update(dt: number, elapsedTime: number, nightGlow: number): void {
    this.emitTimer += dt;

    // Periodic ambient emitters: chimney smoke, pink sakura petals, waterfall mist, dusk fireflies
    if (this.emitTimer >= 0.12) {
      this.emitTimer = 0;

      // Chimney smoke wisps
      if (this.chimneyPositions.length > 0 && Math.random() < 0.7) {
        const c = this.chimneyPositions[Math.floor(Math.random() * this.chimneyPositions.length)];
        this.spawn({
          kind: 'smoke',
          x: c.x + (Math.random() - 0.5) * 0.15,
          y: c.y,
          z: c.z + (Math.random() - 0.5) * 0.15,
          vx: 0.22 + Math.random() * 0.15,
          vy: 0.55 + Math.random() * 0.25,
          vz: 0.12 + Math.random() * 0.1,
          life: 2.3 + Math.random() * 0.9,
          size: 0.42 + Math.random() * 0.25,
          r: 0.95,
          g: 0.96,
          b: 0.97,
        });
      }

      // Drifting cherry blossom petals
      if (this.pinkTreePositions.length > 0 && Math.random() < 0.85) {
        const t = this.pinkTreePositions[Math.floor(Math.random() * this.pinkTreePositions.length)];
        this.spawn({
          kind: 'petal',
          x: t.x + (Math.random() - 0.5) * 1.1,
          y: t.y + (Math.random() - 0.5) * 0.4,
          z: t.z + (Math.random() - 0.5) * 1.1,
          vx: 0.42 + Math.random() * 0.25,
          vy: -0.28 - Math.random() * 0.15,
          vz: 0.22 + Math.random() * 0.2,
          life: 3.4 + Math.random() * 1.4,
          size: 0.2 + Math.random() * 0.09,
          r: 0.86,
          g: 0.56,
          b: 0.65,
        });
      }

      // Billowing waterfall plunge mist puffs
      for (const wf of this.waterfallBases) {
        this.spawn({
          kind: 'mist',
          x: wf.x + (Math.random() - 0.5) * 0.65,
          y: wf.y,
          z: wf.z + (Math.random() - 0.5) * 0.65,
          vx: (Math.random() - 0.5) * 0.45,
          vy: 0.45 + Math.random() * 0.35,
          vz: (Math.random() - 0.5) * 0.45,
          life: 1.2 + Math.random() * 0.5,
          size: 0.72 + Math.random() * 0.45,
          r: 0.92,
          g: 0.98,
          b: 1.0,
        });
      }

      // Golden sunset & twilight fairy lanterns / fireflies around castles & taverns
      if (nightGlow > 0.25 && this.lanternAnchors.length > 0) {
        const count = Math.min(3, Math.ceil(nightGlow * 3));
        for (let k = 0; k < count; k++) {
          const anchor = this.lanternAnchors[Math.floor(Math.random() * this.lanternAnchors.length)];
          const a = Math.random() * Math.PI * 2;
          const r = 0.7 + Math.random() * 1.8;
          this.spawn({
            kind: 'firefly',
            x: anchor.x + Math.cos(a) * r,
            y: anchor.y + Math.random() * 1.2,
            z: anchor.z + Math.sin(a) * r,
            vx: (Math.random() - 0.5) * 0.35,
            vy: 0.15 + Math.random() * 0.22,
            vz: (Math.random() - 0.5) * 0.35,
            life: 2.0 + Math.random() * 1.5,
            size: 0.28 + Math.random() * 0.15,
            r: 1.0,
            g: 0.84,
            b: 0.38,
          });
        }
      }
    }

    // Integrate active particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      const i3 = i * 3;
      if (!p.active) {
        this.sizes[i] = 0;
        continue;
      }

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.sizes[i] = 0;
        this.positions[i3 + 1] = -999;
        continue;
      }

      const t = p.age / p.life;
      if (p.kind === 'dust') {
        p.vx *= 1 - dt * 2.6;
        p.vz *= 1 - dt * 2.6;
        p.vy -= dt * 1.1;
      } else if (p.kind === 'petal') {
        p.x += Math.sin(elapsedTime * 2.4 + p.phase) * 0.28 * dt;
        p.z += Math.cos(elapsedTime * 1.9 + p.phase) * 0.22 * dt;
      } else if (p.kind === 'firefly') {
        p.x += Math.sin(elapsedTime * 3.0 + p.phase) * 0.35 * dt;
        p.y += Math.cos(elapsedTime * 2.3 + p.phase) * 0.2 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      // Fade curve
      let env = Math.sin(t * Math.PI);
      if (p.kind === 'dust' || p.kind === 'mist') {
        env = (1 - t) * (0.65 + t * 0.7);
      } else if (p.kind === 'firefly') {
        env *= 0.6 + 0.4 * Math.sin(elapsedTime * 8.0 + p.phase);
      }

      this.positions[i3 + 0] = p.x;
      this.positions[i3 + 1] = p.y;
      this.positions[i3 + 2] = p.z;
      this.colors[i3 + 0] = p.r;
      this.colors[i3 + 1] = p.g;
      this.colors[i3 + 2] = p.b;
      this.sizes[i] = p.size * Math.max(0.0, env);
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
