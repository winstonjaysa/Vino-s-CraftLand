import * as THREE from 'three';
import { CELL_SIZE, WorldState } from '../core/WorldState';

const SAMPLES_PER_SIDE = 12;
const TOTAL_SEGMENTS = SAMPLES_PER_SIDE * 4;

// Hand-drawn luminous white chalk cursor that drapes smoothly over 3D hills/cliffs
// and morphs from a sharp isometric diamond into a soft rounded chalk oval on press!
export class ChalkCursor {
  public readonly group = new THREE.Group();
  private coreRibbon: THREE.Mesh;
  private haloRibbon: THREE.Mesh;
  private coreGeo: THREE.BufferGeometry;
  private haloGeo: THREE.BufferGeometry;
  private coreMat: THREE.MeshBasicMaterial;
  private haloMat: THREE.MeshBasicMaterial;

  private roundness = 0; // 0 = sharp square/diamond, 1 = rounded chalk oval
  private targetRoundness = 0;
  private pulseScale = 1.0;
  private visible = false;
  private currentX = 0;
  private currentZ = 0;

  private outerRingPts: THREE.Vector3[] = [];

  constructor() {
    for (let i = 0; i <= TOTAL_SEGMENTS; i++) {
      this.outerRingPts.push(new THREE.Vector3());
    }

    this.coreGeo = this.createRibbonGeometry(TOTAL_SEGMENTS);
    this.haloGeo = this.createRibbonGeometry(TOTAL_SEGMENTS);

    this.coreMat = new THREE.MeshBasicMaterial({
      color: 0xf6f3eb,
      transparent: true,
      opacity: 0.9,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.haloMat = new THREE.MeshBasicMaterial({
      color: 0xe6eff2,
      transparent: true,
      opacity: 0.2,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.coreRibbon = new THREE.Mesh(this.coreGeo, this.coreMat);
    this.coreRibbon.renderOrder = 10;
    this.coreRibbon.frustumCulled = false;

    this.haloRibbon = new THREE.Mesh(this.haloGeo, this.haloMat);
    this.haloRibbon.renderOrder = 9;
    this.haloRibbon.frustumCulled = false;

    this.group.add(this.haloRibbon, this.coreRibbon);
    this.group.visible = false;
  }

  private createRibbonGeometry(segs: number): THREE.BufferGeometry {
    const vertCount = (segs + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let i = 0; i < segs; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setIndex(indices);
    return geo;
  }

  public setState(visible: boolean, worldX: number, worldZ: number, isPressed: boolean, isEraser: boolean): void {
    this.visible = visible;
    this.group.visible = visible;
    this.currentX = worldX;
    this.currentZ = worldZ;
    this.targetRoundness = isPressed ? 1.0 : 0.0;
    this.coreMat.color.setHex(isEraser ? 0xffd1d8 : 0xffffff);
    this.haloMat.color.setHex(isEraser ? 0xff9eae : 0xdcf8ff);
  }

  public update(dt: number, elapsedTime: number, world: WorldState): void {
    if (!this.visible) return;

    // Fast snappy 90ms morph between diamond and rounded chalk oval
    const alpha = 1 - Math.exp(-dt * 24);
    this.roundness += (this.targetRoundness - this.roundness) * alpha;
    const targetPulse = this.targetRoundness > 0.5 ? 1.07 + Math.sin(elapsedTime * 10.0) * 0.025 : 1.0;
    this.pulseScale += (targetPulse - this.pulseScale) * alpha;

    // 4 Hz stepped hand-drawn chalk micro-jitter
    const jitterTick = Math.floor(elapsedTime * 4.0);
    const half = CELL_SIZE * 0.52 * this.pulseScale;
    const cornerR = half * 0.88 * this.roundness;
    const innerBox = Math.max(0.001, half - cornerR);

    // Build perimeter path blending a crisp square into a rounded oval
    for (let i = 0; i <= TOTAL_SEGMENTS; i++) {
      const frac = (i % TOTAL_SEGMENTS) / TOTAL_SEGMENTS;
      const side = Math.floor(frac * 4);
      const localT = (frac * 4) - side;

      let sx = 0;
      let sz = 0;
      if (side === 0) {
        sx = -half + localT * 2 * half;
        sz = -half;
      } else if (side === 1) {
        sx = half;
        sz = -half + localT * 2 * half;
      } else if (side === 2) {
        sx = half - localT * 2 * half;
        sz = half;
      } else {
        sx = -half;
        sz = half - localT * 2 * half;
      }

      // Project onto rounded square SDF contour smoothly
      const cx = Math.max(-innerBox, Math.min(innerBox, sx));
      const cz = Math.max(-innerBox, Math.min(innerBox, sz));
      const rx = sx - cx;
      const rz = sz - cz;
      const rLen = Math.hypot(rx, rz);
      let px = sx;
      let pz = sz;
      if (rLen > 0.0001 && cornerR > 0.001) {
        px = cx + (rx / rLen) * cornerR;
        pz = cz + (rz / rLen) * cornerR;
      }

      // Subtle chalk hand-drawn imperfection
      const jHash = Math.sin(i * 12.9898 + jitterTick * 78.233) * 43758.5453;
      const jFrac = (jHash - Math.floor(jHash)) - 0.5;
      const jitterAmt = 0.018;
      px += jFrac * jitterAmt;
      pz -= jFrac * jitterAmt;

      const wx = this.currentX + px;
      const wz = this.currentZ + pz;
      const wy = Math.max(0.06, world.sampleHeight(wx, wz) + 0.085);
      this.outerRingPts[i].set(wx, wy, wz);
    }

    this.writeRibbon(this.coreGeo, 0.048);
    this.writeRibbon(this.haloGeo, 0.135);
  }

  private writeRibbon(geo: THREE.BufferGeometry, halfWidth: number): void {
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= TOTAL_SEGMENTS; i++) {
      const p = this.outerRingPts[i];
      const dx = p.x - this.currentX;
      const dz = p.z - this.currentZ;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len;
      const nz = dz / len;

      const vIdx = i * 2;
      pos.setXYZ(vIdx, p.x - nx * halfWidth, p.y, p.z - nz * halfWidth);
      pos.setXYZ(vIdx + 1, p.x + nx * halfWidth, p.y, p.z + nz * halfWidth);
    }
    pos.needsUpdate = true;
  }

  public dispose(): void {
    this.coreGeo.dispose();
    this.haloGeo.dispose();
    this.coreMat.dispose();
    this.haloMat.dispose();
  }
}
