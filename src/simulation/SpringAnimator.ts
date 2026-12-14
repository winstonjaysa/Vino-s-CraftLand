import * as THREE from 'three';

export type SpringPreset = 'building' | 'tree' | 'rock' | 'bridge';

interface SpringNode {
  id: string;
  object: THREE.Object3D;
  gx: number;
  gz: number;
  baseY: number;
  baseRotY: number;
  preset: SpringPreset;
  // Volume-preserving vertical scale spring
  scaleY: number;
  velY: number;
  // Wobble tilt around local X/Z
  tiltX: number;
  velTiltX: number;
  tiltZ: number;
  velTiltZ: number;
  // Stiffness & damping
  k: number;
  c: number;
  // Delayed neighbor shake wave
  delay: number;
  pendingTiltX: number;
  pendingTiltZ: number;
  pendingPopY: number;
  // Continuous subtle tree wind phase
  windPhase: number;
}

export class SpringAnimator {
  private nodes = new Map<string, SpringNode>();
  private accumulator = 0;
  private readonly fixedStep = 1 / 120;

  public register(
    id: string,
    object: THREE.Object3D,
    gx: number,
    gz: number,
    preset: SpringPreset,
    animatePopIn: boolean
  ): void {
    const isTree = preset === 'tree';
    const k = isTree ? 280 : preset === 'rock' ? 250 : 320;
    const c = isTree ? 14 : preset === 'rock' ? 16 : 17;

    const node: SpringNode = {
      id,
      object,
      gx,
      gz,
      baseY: object.position.y,
      baseRotY: object.rotation.y,
      preset,
      scaleY: animatePopIn ? 0.06 : 1.0,
      velY: animatePopIn ? (isTree ? 8.2 : 9.6) : 0,
      tiltX: animatePopIn && isTree ? (Math.random() - 0.5) * 0.2 : 0,
      velTiltX: animatePopIn && isTree ? (Math.random() - 0.5) * 2.2 : 0,
      tiltZ: animatePopIn && isTree ? (Math.random() - 0.5) * 0.2 : 0,
      velTiltZ: animatePopIn && isTree ? (Math.random() - 0.5) * 2.2 : 0,
      k,
      c,
      delay: 0,
      pendingTiltX: 0,
      pendingTiltZ: 0,
      pendingPopY: 0,
      windPhase: (gx * 0.73 + gz * 1.19) % (Math.PI * 2),
    };

    if (animatePopIn) {
      object.scale.set(1.18, 0.06, 1.18);
    }
    this.nodes.set(id, node);
  }

  public unregister(id: string): void {
    this.nodes.delete(id);
  }

  public clear(): void {
    this.nodes.clear();
  }

  // Trigger a fresh architectural morph pop-in on an existing upgraded asset
  public pulseAsset(id: string, strength = 1.0): void {
    const node = this.nodes.get(id);
    if (!node) return;
    node.velY += 5.4 * strength;
    node.velTiltX += (Math.random() - 0.5) * 1.4 * strength;
    node.velTiltZ += (Math.random() - 0.5) * 1.4 * strength;
  }

  // Propagate physical neighbor shake ripple outward across a 2.8-tile radius with distance delay
  public triggerNeighborShake(epicenterGx: number, epicenterGz: number, strength = 1.0): void {
    const maxRadius = 2.85;
    for (const node of this.nodes.values()) {
      const dx = node.gx - epicenterGx;
      const dz = node.gz - epicenterGz;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.05 || dist > maxRadius) continue;

      const atten = Math.exp(-dist * 0.68) * strength;
      const dirX = dx / dist;
      const dirZ = dz / dist;

      // Tilt away from the painted epicenter + micro bounce
      node.delay = dist * 0.035;
      node.pendingTiltX = dirZ * 0.085 * atten;
      node.pendingTiltZ = -dirX * 0.085 * atten;
      node.pendingPopY = 2.6 * atten;
    }
  }

  public update(dt: number, elapsedTime: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.accumulator += clampedDt;

    while (this.accumulator >= this.fixedStep) {
      this.stepPhysics(this.fixedStep);
      this.accumulator -= this.fixedStep;
    }

    // Apply transforms & subtle ambient tree wind sway
    for (const node of this.nodes.values()) {
      const sy = Math.max(0.05, node.scaleY);
      // Volume-preserving squash-and-stretch
      const invSqrt = 1.0 / Math.sqrt(sy);
      const sxz = 1.0 + (invSqrt - 1.0) * 0.55;
      node.object.scale.set(sxz, sy, sxz);

      let windX = 0;
      let windZ = 0;
      if (node.preset === 'tree') {
        const w = Math.sin(elapsedTime * 1.55 + node.windPhase) * 0.024
                + Math.sin(elapsedTime * 2.9 + node.windPhase * 1.7) * 0.008;
        windX = w * 0.65;
        windZ = w;
      }

      node.object.rotation.set(node.tiltX + windX, node.baseRotY, node.tiltZ + windZ);
    }
  }

  private stepPhysics(h: number): void {
    for (const node of this.nodes.values()) {
      if (node.delay > 0) {
        node.delay -= h;
        if (node.delay <= 0) {
          node.velTiltX += node.pendingTiltX * 14.0;
          node.velTiltZ += node.pendingTiltZ * 14.0;
          node.velY += node.pendingPopY;
          node.pendingTiltX = 0;
          node.pendingTiltZ = 0;
          node.pendingPopY = 0;
        }
      }

      // Vertical squash-and-stretch spring
      const accY = -node.k * (node.scaleY - 1.0) - node.c * node.velY;
      node.velY += accY * h;
      node.scaleY += node.velY * h;

      // Angular tilt springs
      const tk = node.k * 0.58;
      const tc = node.c * 0.55;
      const accTx = -tk * node.tiltX - tc * node.velTiltX;
      node.velTiltX += accTx * h;
      node.tiltX += node.velTiltX * h;

      const accTz = -tk * node.tiltZ - tc * node.velTiltZ;
      node.velTiltZ += accTz * h;
      node.tiltZ += node.velTiltZ * h;
    }
  }
}
