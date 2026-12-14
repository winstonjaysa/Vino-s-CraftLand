import * as THREE from 'three';
import { WorldState, CELL_SIZE, HALF_WORLD } from '../core/WorldState';
import {
  ArchitectureLayout,
  BridgeDescriptor,
  CellContent,
  PierDescriptor,
} from '../core/types';
import { clamp } from '../core/noise';
import {
  AnimatedVillagerRig,
  KayKitCharacterLibrary,
  VillagerRole,
} from './KayKitCharacterLoader';
import {
  BoatModelLibrary,
  BoatPassengerSlot,
  BoatVariant,
} from './BoatModelLoader';
import {
  AnimatedDeerRig,
  DeerAnimState,
  DeerModelLibrary,
} from './DeerModelLoader';

interface Waypoint {
  x: number;
  z: number;
  gx?: number;
  gz?: number;
}

interface NavNode {
  key: string;
  gx: number;
  gz: number;
  x: number;
  z: number;
  isRoad: boolean;
  isBridge: boolean;
  isPier: boolean;
}

interface DeerAgent {
  group: THREE.Group;
  rig: AnimatedDeerRig | null;
  headGroup: THREE.Group | null;
  legs: THREE.Mesh[];
  x: number;
  z: number;
  yaw: number;
  path: Waypoint[];
  state: DeerAnimState;
  stateTimer: number;
  phase: number;
}

interface ButterflyAgent {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  anchorX: number;
  anchorZ: number;
  phase: number;
  speed: number;
  radius: number;
}

interface VillagerAgent {
  group: THREE.Group;
  rig: AnimatedVillagerRig | null;
  leftLeg: THREE.Group | null;
  rightLeg: THREE.Group | null;
  leftArm: THREE.Group | null;
  rightArm: THREE.Group | null;
  head: THREE.Group | null;
  x: number;
  z: number;
  yaw: number;
  path: Waypoint[];
  laneOffset: number;
  speed: number;
  phase: number;
  waitTimer: number;
  cheerTimer: number;
  idleAnim: 'idle' | 'wave' | 'interact';
  role: VillagerRole;
  colorIndex: number;
}

interface SailboatAgent {
  group: THREE.Group;
  hullContainer: THREE.Group;
  lanternGroup: THREE.Group;
  sailMesh: THREE.Mesh | null;
  wakeMesh: THREE.Mesh;
  wakeBaseScale: number;
  passengerContainer: THREE.Group;
  passengerRigs: AnimatedVillagerRig[];
  passengerSlots: BoatPassengerSlot[];
  variant: BoatVariant;
  hasDetailedHull: boolean;
  boatIndex: number;
  clearance: number;
  x: number;
  z: number;
  yaw: number;
  cruiseSpeed: number;
  turnBias: number;
  phase: number;
  stuckTimer: number;
}

interface SeabirdAgent {
  group: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  cx: number;
  cz: number;
  radius: number;
  altitude: number;
  angle: number;
  speed: number;
}

function cellKey(gx: number, gz: number): string {
  return `${gx},${gz}`;
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function steerAngle(current: number, target: number, maxDelta: number): number {
  const diff = wrapAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

function distToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const lenSq = vx * vx + vz * vz;
  const t = lenSq > 0.0001 ? clamp((wx * vx + wz * vz) / lenSq, 0, 1) : 0;
  const cx = ax + vx * t;
  const cz = az + vz * t;
  return Math.hypot(px - cx, pz - cz);
}

export class AgentsEngine {
  public readonly group = new THREE.Group();

  private deer: DeerAgent[] = [];
  private butterflies: ButterflyAgent[] = [];
  private villagers: VillagerAgent[] = [];
  private sailboats: SailboatAgent[] = [];
  private seabirds: SeabirdAgent[] = [];

  // Spatial navigation graphs & obstacle catalogs rebuilt on world edits
  private roadNodesMap = new Map<string, NavNode>();
  private roadGraph = new Map<string, string[]>();
  private roadNodeKeys: string[] = [];

  private meadowNodesMap = new Map<string, NavNode>();
  private meadowGraph = new Map<string, string[]>();
  private meadowNodeKeys: string[] = [];

  private activeBridges: BridgeDescriptor[] = [];
  private activePiers: PierDescriptor[] = [];
  private knownBuildingKeys = new Set<string>();

  private kayKit = new KayKitCharacterLibrary();
  private boatLib = new BoatModelLibrary();
  private deerLib = new DeerModelLibrary();
  private sharedMats: THREE.Material[] = [];

  private matDeerCoat: THREE.MeshStandardMaterial;
  private matDeerBelly: THREE.MeshStandardMaterial;
  private matAntler: THREE.MeshStandardMaterial;
  private matBoatHull: THREE.MeshStandardMaterial;
  private matBoatTrim: THREE.MeshStandardMaterial;
  private matBoatSail: THREE.MeshStandardMaterial;
  private matWake: THREE.MeshBasicMaterial;
  private matWhite: THREE.MeshStandardMaterial;
  private matSkin: THREE.MeshStandardMaterial;
  private matBoots: THREE.MeshStandardMaterial;
  private matStrawHat: THREE.MeshStandardMaterial;
  private matLinen: THREE.MeshStandardMaterial;
  private matHairBrown: THREE.MeshStandardMaterial;
  private matWoodProp: THREE.MeshStandardMaterial;
  private matBasket: THREE.MeshStandardMaterial;
  private matLanternBulb: THREE.MeshBasicMaterial;
  private matLanternHalo: THREE.SpriteMaterial;
  private lanternHaloTex: THREE.CanvasTexture;
  private sharedLanternBulbGeo = new THREE.SphereGeometry(0.055, 8, 8);
  private sharedLanternPostGeo = new THREE.CylinderGeometry(0.016, 0.02, 0.28, 6);
  private tunicMats: THREE.MeshStandardMaterial[];

  constructor(onAssetProgress?: (loaded: number, total: number, stage: string) => void) {
    this.matDeerCoat = new THREE.MeshStandardMaterial({ color: '#AD6B3B', roughness: 0.92 });
    this.matDeerBelly = new THREE.MeshStandardMaterial({ color: '#E8DAC2', roughness: 0.94 });
    this.matAntler = new THREE.MeshStandardMaterial({ color: '#533D2C', roughness: 0.94 });
    this.matBoatHull = new THREE.MeshStandardMaterial({ color: '#734B31', roughness: 0.92 });
    this.matBoatTrim = new THREE.MeshStandardMaterial({ color: '#9D7350', roughness: 0.9 });
    this.matBoatSail = new THREE.MeshStandardMaterial({
      color: '#EAE5D8',
      roughness: 0.88,
      side: THREE.DoubleSide,
    });
    this.matWake = new THREE.MeshBasicMaterial({
      color: '#D0ECF2',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.matWhite = new THREE.MeshStandardMaterial({
      color: '#E9E4D6',
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    this.matSkin = new THREE.MeshStandardMaterial({ color: '#E5BA96', roughness: 0.88 });
    this.matBoots = new THREE.MeshStandardMaterial({ color: '#3E2E24', roughness: 0.94 });
    this.matStrawHat = new THREE.MeshStandardMaterial({ color: '#D4B064', roughness: 0.92 });
    this.matLinen = new THREE.MeshStandardMaterial({ color: '#E9E3D3', roughness: 0.92 });
    this.matHairBrown = new THREE.MeshStandardMaterial({ color: '#543A28', roughness: 0.92 });
    this.matWoodProp = new THREE.MeshStandardMaterial({ color: '#6E4F37', roughness: 0.92 });
    this.matBasket = new THREE.MeshStandardMaterial({ color: '#B88D56', roughness: 0.92 });

    // Shared warm lantern bulb & soft additive halo for night boat illumination (reflected in the sea!)
    this.lanternHaloTex = this.createLanternGlowTexture();
    this.matLanternBulb = new THREE.MeshBasicMaterial({
      color: '#FFE79E',
      transparent: true,
      opacity: 0,
    });
    this.matLanternHalo = new THREE.SpriteMaterial({
      map: this.lanternHaloTex,
      color: '#FFCA6B',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.tunicMats = [
      new THREE.MeshStandardMaterial({ color: '#A94F45', roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ color: '#456E50', roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ color: '#C4903D', roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ color: '#425E7A', roughness: 0.92 }),
      new THREE.MeshStandardMaterial({ color: '#7A5471', roughness: 0.92 }),
    ];

    this.sharedMats.push(
      this.matDeerCoat,
      this.matDeerBelly,
      this.matAntler,
      this.matBoatHull,
      this.matBoatTrim,
      this.matBoatSail,
      this.matWake,
      this.matWhite,
      this.matSkin,
      this.matBoots,
      this.matStrawHat,
      this.matLinen,
      this.matHairBrown,
      this.matWoodProp,
      this.matBasket,
      this.matLanternBulb,
      this.matLanternHalo,
      ...this.tunicMats
    );

    for (let i = 0; i < 4; i++) {
      this.spawnSeabird(i);
    }

    let loadedCount = 0;
    const totalPacks = 3;
    const notifyDone = (stage: string) => {
      loadedCount++;
      onAssetProgress?.(loadedCount, totalPacks, stage);
    };

    this.kayKit.load().then((loaded) => {
      if (loaded) this.upgradeExistingAgentsToKayKit();
      notifyDone('Welcoming villagers to the harbor…');
    });

    this.boatLib.load().then((loaded) => {
      if (loaded) this.upgradeExistingBoatsToDetailedModels();
      notifyDone('Launching harbor boats & yachts…');
    });

    this.deerLib.load().then((loaded) => {
      if (loaded) this.upgradeExistingDeerToRiggedModel();
      notifyDone('Guiding forest deer to the meadows…');
    });
  }

  private createLanternGlowTexture(): THREE.CanvasTexture {
    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
      g.addColorStop(0.0, 'rgba(255, 250, 224, 1.0)');
      g.addColorStop(0.28, 'rgba(255, 214, 118, 0.72)');
      g.addColorStop(0.62, 'rgba(255, 168, 68, 0.22)');
      g.addColorStop(1.0, 'rgba(255, 145, 45, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  private populateBoatLanterns(lanternGroup: THREE.Group, variant: BoatVariant, detailed: boolean): void {
    while (lanternGroup.children.length > 0) {
      lanternGroup.remove(lanternGroup.children[0]);
    }

    const spots: [number, number, number, number][] =
      variant === 'yacht'
        ? detailed
          ? [
              [0, 0.72, 1.28, 0.85],   // Bow warm lantern
              [0, 1.18, 0.12, 1.05],   // Upper bridge cabin light
              [0.32, 0.74, -0.96, 0.78], // Starboard stern deck lamp
              [-0.32, 0.74, -0.96, 0.78], // Port stern deck lamp
            ]
          : [
              [0, 0.45, 0.52, 0.8],
              [0, 0.48, -0.45, 0.8],
            ]
        : detailed
          ? [
              [0, 0.56, 0.74, 0.82],   // Bow fishing lantern
              [0, 0.64, -0.62, 0.88],  // Stern hanging lantern
            ]
          : [
              [0, 0.44, 0.48, 0.78],
              [0, 0.46, -0.42, 0.78],
            ];

    for (const [lx, ly, lz, haloScale] of spots) {
      const post = new THREE.Mesh(this.sharedLanternPostGeo, this.matWoodProp);
      post.position.set(lx, ly - 0.14, lz);
      lanternGroup.add(post);

      const bulb = new THREE.Mesh(this.sharedLanternBulbGeo, this.matLanternBulb);
      bulb.position.set(lx, ly, lz);
      lanternGroup.add(bulb);

      const halo = new THREE.Sprite(this.matLanternHalo);
      halo.position.set(lx, ly, lz);
      halo.scale.setScalar(haloScale);
      lanternGroup.add(halo);
    }
  }

  private upgradeExistingDeerToRiggedModel(): void {
    for (const d of this.deer) {
      if (d.rig) continue;
      const rig = this.deerLib.createDeer();
      if (!rig) continue;
      this.group.remove(d.group);
      rig.root.position.set(d.x, d.group.position.y, d.z);
      rig.root.rotation.y = d.yaw;
      this.group.add(rig.root);
      d.group = rig.root;
      d.rig = rig;
      d.headGroup = null;
      d.legs = [];
    }
  }

  private upgradeExistingAgentsToKayKit(): void {
    for (const v of this.villagers) {
      if (v.rig) continue;
      const rig = this.kayKit.createVillager(v.role, v.colorIndex, false);
      if (!rig) continue;
      this.group.remove(v.group);
      rig.root.position.set(v.x, v.group.position.y, v.z);
      rig.root.rotation.y = v.yaw;
      this.group.add(rig.root);
      v.group = rig.root;
      v.rig = rig;
      v.leftLeg = null;
      v.rightLeg = null;
      v.leftArm = null;
      v.rightArm = null;
      v.head = null;
    }

    for (const s of this.sailboats) {
      this.populateBoatPassengers(s);
    }
  }

  private upgradeExistingBoatsToDetailedModels(): void {
    for (const s of this.sailboats) {
      if (s.hasDetailedHull) continue;
      this.applyBoatHull(s);
      this.populateBoatPassengers(s);
    }
  }

  private applyBoatHull(s: SailboatAgent): void {
    const built = this.boatLib.createBoat(s.variant);
    if (!built) return;

    while (s.hullContainer.children.length > 0) {
      s.hullContainer.remove(s.hullContainer.children[0]);
    }
    s.hullContainer.add(built.root);
    s.sailMesh = null;
    s.passengerSlots = built.passengerSlots;
    s.wakeMesh.position.set(0, 0.03, built.wakeZ);
    s.wakeBaseScale = built.wakeScale;
    s.hasDetailedHull = true;
    this.populateBoatLanterns(s.lanternGroup, s.variant, true);
  }

  private populateBoatPassengers(s: SailboatAgent): void {
    while (s.passengerContainer.children.length > 0) {
      s.passengerContainer.remove(s.passengerContainer.children[0]);
    }
    s.passengerRigs = [];

    const slots: BoatPassengerSlot[] =
      s.passengerSlots.length > 0
        ? s.passengerSlots
        : [
            { x: 0.06, y: 0.14, z: -0.24, yaw: 0, role: 'fisherman', seated: true, scaleMultiplier: 1.0 },
            { x: -0.06, y: 0.14, z: 0.2, yaw: Math.PI, role: 'farmer', seated: true, scaleMultiplier: 1.0 },
          ];

    if (this.kayKit.isReady) {
      slots.forEach((slot, idx) => {
        const rig = this.kayKit.createVillager(slot.role, s.boatIndex + idx * 2, slot.seated);
        if (!rig) return;
        rig.root.position.set(slot.x, slot.y, slot.z);
        rig.root.rotation.y = slot.yaw;
        rig.root.scale.setScalar(slot.scaleMultiplier);
        if (!slot.seated) {
          rig.playState(idx === 0 ? 'idle' : 'wave', 0.01);
        }
        s.passengerContainer.add(rig.root);
        s.passengerRigs.push(rig);
      });
      return;
    }

    slots.forEach((slot, idx) => {
      const p = this.buildDetailedVillagerModel(
        slot.role,
        this.tunicMats[(s.boatIndex + idx * 2) % this.tunicMats.length]
      );
      p.group.scale.setScalar(0.66 * slot.scaleMultiplier);
      p.group.position.set(slot.x, slot.y - 0.06, slot.z);
      p.group.rotation.y = slot.yaw;
      s.passengerContainer.add(p.group);
    });
  }

  // ==================== NAVIGATION GRAPHS & OBSTACLE AWARENESS ====================

  private isCellSolidObstacle(gx: number, gz: number, world: WorldState): boolean {
    if (!world.inBounds(gx, gz)) return true;
    const c = world.content[world.idx(gx, gz)];
    return (
      world.isBuildingContent(c) ||
      c === CellContent.TreeForest ||
      c === CellContent.TreePink ||
      c === CellContent.TreePine ||
      c === CellContent.Rock ||
      c === CellContent.Spring ||
      c === CellContent.PropGazebo ||
      c === CellContent.PropFountain
    );
  }

  private isMeadowCellClearForDeer(gx: number, gz: number, world: WorldState): boolean {
    if (!world.inBounds(gx, gz)) return false;
    const idx = world.idx(gx, gz);
    if (world.elevation[idx] < 0.38) return false;
    const c = world.content[idx];
    // Deer stay strictly in open grassy meadows & wildflower patches (never roads/buildings/trees/rocks)
    if (c !== CellContent.Empty && c !== CellContent.PropFlowers) return false;
    const { x, z } = world.cellToWorld(gx, gz);
    if (world.sampleHeight(x, z) < 0.36) return false;
    if (world.sampleSlope(x, z) > 0.56) return false;
    return true;
  }

  // Checks continuous world position clearance for deer (prevents clipping building/rock/tree/bridge edges)
  private isDeerPointSafe(wx: number, wz: number, world: WorldState): boolean {
    if (Math.abs(wx) > HALF_WORLD - 2.0 || Math.abs(wz) > HALF_WORLD - 2.0) return false;
    if (world.sampleHeight(wx, wz) < 0.32) return false;
    if (world.sampleSlope(wx, wz) > 0.62) return false;

    const { gx, gz } = world.worldToCell(wx, wz);
    if (!world.inBounds(gx, gz)) return false;
    if (this.isCellSolidObstacle(gx, gz, world)) return false;
    const centerC = world.content[world.idx(gx, gz)];
    if (centerC === CellContent.Road) return false;

    // Keep a 0.65-unit buffer away from surrounding solid buildings, rocks, trees & bridge abutments
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nx = gx + dx;
        const nz = gz + dz;
        if (!world.inBounds(nx, nz)) continue;
        if (this.isCellSolidObstacle(nx, nz, world)) {
          const np = world.cellToWorld(nx, nz);
          const minGap = world.isBuildingContent(world.content[world.idx(nx, nz)]) ? 1.25 : 0.92;
          if (Math.hypot(wx - np.x, wz - np.z) < minGap) return false;
        }
      }
    }

    for (const br of this.activeBridges) {
      const halfLen = (br.span + 1.0) * CELL_SIZE * 0.5;
      const ax = br.axis === 'x' ? br.x - halfLen : br.x;
      const az = br.axis === 'z' ? br.z - halfLen : br.z;
      const bx = br.axis === 'x' ? br.x + halfLen : br.x;
      const bz = br.axis === 'z' ? br.z + halfLen : br.z;
      if (distToSegment2D(wx, wz, ax, az, bx, bz) < 1.15) return false;
    }

    return true;
  }

  private isPointOnBridge(wx: number, wz: number): boolean {
    for (const br of this.activeBridges) {
      const halfLen = (br.span + 1.05) * CELL_SIZE * 0.5;
      const along = br.axis === 'x' ? wx - br.x : wz - br.z;
      const across = br.axis === 'x' ? Math.abs(wz - br.z) : Math.abs(wx - br.x);
      if (Math.abs(along) <= halfLen && across <= 0.62) {
        return true;
      }
    }
    return false;
  }

  private getPierDeckHeight(wx: number, wz: number): number | null {
    for (const pier of this.activePiers) {
      const endX = pier.x + pier.dirX * pier.length;
      const endZ = pier.z + pier.dirZ * pier.length;
      if (distToSegment2D(wx, wz, pier.x - pier.dirX * 0.35, pier.z - pier.dirZ * 0.35, endX, endZ) < 0.48) {
        return pier.y + 0.04;
      }
    }
    return null;
  }

  // Checks continuous world position clearance for villagers (strictly on dry land, active bridges, or pier decks!)
  private isVillagerPointSafe(wx: number, wz: number, world: WorldState): boolean {
    if (Math.abs(wx) > HALF_WORLD - 1.5 || Math.abs(wz) > HALF_WORLD - 1.5) return false;

    // 1. Inside an active arched bridge deck? Always valid!
    if (this.isPointOnBridge(wx, wz)) {
      return true;
    }

    // 2. Inside a harbor pier deck? Valid!
    if (this.getPierDeckHeight(wx, wz) !== null) {
      return true;
    }

    // 3. Otherwise MUST be strictly on dry land above water (never coastal submerged edge!) & clear of obstacles
    if (world.sampleHeight(wx, wz) < 0.22) return false;

    const { gx, gz } = world.worldToCell(wx, wz);
    if (!world.inBounds(gx, gz)) return false;
    if (world.isWater(gx, gz)) return false;
    if (this.isCellSolidObstacle(gx, gz, world)) return false;

    // Also maintain a margin from adjacent building/castle walls so villagers never clip eaves!
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nx = gx + dx;
        const nz = gz + dz;
        if (!world.inBounds(nx, nz)) continue;
        const nc = world.content[world.idx(nx, nz)];
        if (world.isBuildingContent(nc) || nc === CellContent.Rock || nc === CellContent.PropFountain) {
          const np = world.cellToWorld(nx, nz);
          if (Math.hypot(wx - np.x, wz - np.z) < 0.94) return false;
        }
      }
    }

    return true;
  }

  // Continuous clearance + escape gradient for boats so they NEVER dead-lock or spin in place!
  private computeBoatSafety(
    x: number,
    z: number,
    clearance: number,
    world: WorldState,
    ignoreBoat?: SailboatAgent
  ): { clear: boolean; margin: number; escapeX: number; escapeZ: number } {
    let minMargin = 10.0;
    let escapeX = 0;
    let escapeZ = 0;

    const edgeLimit = HALF_WORLD - clearance - 2.0;
    if (Math.abs(x) > edgeLimit) {
      const d = edgeLimit - Math.abs(x);
      minMargin = Math.min(minMargin, d);
      escapeX += -Math.sign(x) * (1.2 - d);
    }
    if (Math.abs(z) > edgeLimit) {
      const d = edgeLimit - Math.abs(z);
      minMargin = Math.min(minMargin, d);
      escapeZ += -Math.sign(z) * (1.2 - d);
    }

    // 1. Center + 8 perimeter points around hull clearance circle must ALL be deep open water!
    const centerH = world.sampleHeight(x, z);
    if (centerH > -0.36) {
      const deficit = -0.36 - centerH;
      minMargin = Math.min(minMargin, deficit - 0.6);
      // Push outward away from island center when center itself is shallow/land
      const outLen = Math.hypot(x, z) || 1;
      escapeX += (x / outLen) * 1.5;
      escapeZ += (z / outLen) * 1.5;
    }

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = x + ca * clearance;
      const pz = z + sa * clearance;
      const ph = world.sampleHeight(px, pz);
      if (ph > -0.30) {
        const pen = Math.min(2.0, (ph + 0.30) * 1.8 + 0.15);
        minMargin = Math.min(minMargin, -pen);
        escapeX -= ca * (1.0 + pen);
        escapeZ -= sa * (1.0 + pen);
      }
    }

    // 2. Keep wide clear distance from EVERY bridge span so tall masts & hulls NEVER clip bridges!
    for (const br of this.activeBridges) {
      const halfLen = (br.span + 1.1) * CELL_SIZE * 0.5;
      const ax = br.axis === 'x' ? br.x - halfLen : br.x;
      const az = br.axis === 'z' ? br.z - halfLen : br.z;
      const bx = br.axis === 'x' ? br.x + halfLen : br.x;
      const bz = br.axis === 'z' ? br.z + halfLen : br.z;
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 0.0001 ? clamp(((x - ax) * vx + (z - az) * vz) / lenSq, 0, 1) : 0;
      const cx = ax + vx * t;
      const cz = az + vz * t;
      const dist = Math.hypot(x - cx, z - cz);
      const req = clearance + 1.55;
      const margin = dist - req;
      if (margin < minMargin) minMargin = margin;
      if (margin < 0.6) {
        const w = 1.0 + Math.max(0, -margin) * 2.0;
        const inv = dist > 0.001 ? 1 / dist : 1;
        escapeX += (dist > 0.001 ? (x - cx) * inv : 1) * w;
        escapeZ += (dist > 0.001 ? (z - cz) * inv : 0) * w;
      }
    }

    // 3. Keep clear of EVERY harbor pier & piling!
    for (const pier of this.activePiers) {
      const endX = pier.x + pier.dirX * pier.length;
      const endZ = pier.z + pier.dirZ * pier.length;
      const vx = endX - pier.x;
      const vz = endZ - pier.z;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 0.0001 ? clamp(((x - pier.x) * vx + (z - pier.z) * vz) / lenSq, 0, 1) : 0;
      const cx = pier.x + vx * t;
      const cz = pier.z + vz * t;
      const dist = Math.hypot(x - cx, z - cz);
      const req = clearance + 1.05;
      const margin = dist - req;
      if (margin < minMargin) minMargin = margin;
      if (margin < 0.5) {
        const w = 1.0 + Math.max(0, -margin) * 2.0;
        const inv = dist > 0.001 ? 1 / dist : 1;
        escapeX += (dist > 0.001 ? (x - cx) * inv : pier.dirX) * w;
        escapeZ += (dist > 0.001 ? (z - cz) * inv : pier.dirZ) * w;
      }
    }

    // 4. Keep clear of other boats so vessels glide past each other gracefully!
    for (const other of this.sailboats) {
      if (other === ignoreBoat) continue;
      const dx = x - other.x;
      const dz = z - other.z;
      const dist = Math.hypot(dx, dz);
      const req = clearance + other.clearance + 0.65;
      const margin = dist - req;
      if (margin < minMargin) minMargin = margin;
      if (margin < 0.5) {
        const w = 1.0 + Math.max(0, -margin) * 2.2;
        const inv = dist > 0.001 ? 1 / dist : 1;
        escapeX += (dist > 0.001 ? dx * inv : 1) * w;
        escapeZ += (dist > 0.001 ? dz * inv : 0) * w;
      }
    }

    return {
      clear: minMargin >= 0,
      margin: minMargin,
      escapeX,
      escapeZ,
    };
  }

  private isBoatPositionClear(
    x: number,
    z: number,
    clearance: number,
    world: WorldState,
    ignoreBoat?: SailboatAgent
  ): boolean {
    return this.computeBoatSafety(x, z, clearance, world, ignoreBoat).clear;
  }

  private pickClearInitialBoatYaw(
    x: number,
    z: number,
    clearance: number,
    world: WorldState,
    ignoreBoat?: SailboatAgent
  ): number {
    const tangentYaw = Math.atan2(-z, x);
    let bestYaw = tangentYaw;
    let bestScore = -9999;
    for (let i = 0; i < 16; i++) {
      const cand = tangentYaw + (i / 16) * Math.PI * 2;
      const fx = Math.sin(cand);
      const fz = Math.cos(cand);
      const c1 = this.isBoatPositionClear(x + fx * clearance * 1.2, z + fz * clearance * 1.2, clearance, world, ignoreBoat);
      const c2 = c1 && this.isBoatPositionClear(x + fx * clearance * 2.5, z + fz * clearance * 2.5, clearance, world, ignoreBoat);
      const c3 = c2 && this.isBoatPositionClear(x + fx * clearance * 4.0, z + fz * clearance * 4.0, clearance, world, ignoreBoat);
      const score = (c1 ? 40 : -100) + (c2 ? 60 : 0) + (c3 ? 80 : 0) - Math.abs(wrapAngle(cand - tangentYaw)) * 6;
      if (score > bestScore) {
        bestScore = score;
        bestYaw = cand;
      }
    }
    return bestYaw;
  }

  private findClearBoatSpawn(
    nearX: number,
    nearZ: number,
    clearance: number,
    world: WorldState,
    ignoreBoat?: SailboatAgent
  ): { x: number; z: number } | null {
    // Prefer open-sea spots that ALSO have a clear forward runway so boats glide immediately without turning in circles!
    const hasRunway = (cx: number, cz: number): boolean => {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const nx = cx + Math.sin(a) * clearance * 2.1;
        const nz = cz + Math.cos(a) * clearance * 2.1;
        if (this.isBoatPositionClear(nx, nz, clearance, world, ignoreBoat)) {
          return true;
        }
      }
      return false;
    };

    // Spiral outward from harbor pier into verified deep clear open sea
    for (let r = 4.2; r <= 34; r += 1.6) {
      const steps = Math.max(12, Math.floor(r * 2.8));
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const cx = nearX + Math.cos(a) * r;
        const cz = nearZ + Math.sin(a) * r;
        if (this.isBoatPositionClear(cx, cz, clearance, world, ignoreBoat) && hasRunway(cx, cz)) {
          return { x: cx, z: cz };
        }
      }
    }
    // Fallback around world center outer ocean ring
    for (let r = 18; r <= 38; r += 3.0) {
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const cx = Math.cos(a) * r;
        const cz = Math.sin(a) * r;
        if (this.isBoatPositionClear(cx, cz, clearance, world, ignoreBoat)) {
          return { x: cx, z: cz };
        }
      }
    }
    return null;
  }

  private rebuildNavigationGraphs(world: WorldState, layout: ArchitectureLayout): void {
    this.roadNodesMap.clear();
    this.roadGraph.clear();
    this.roadNodeKeys = [];

    this.meadowNodesMap.clear();
    this.meadowGraph.clear();
    this.meadowNodeKeys = [];

    this.activeBridges = layout.bridges;
    this.activePiers = layout.piers;

    // 1. Collect road & verified bridge cells for villager street graph (NEVER orphan water tiles!)
    for (let gz = 1; gz < world.size - 1; gz++) {
      for (let gx = 1; gx < world.size - 1; gx++) {
        const idx = world.idx(gx, gz);
        const c = world.content[idx];
        const { x, z } = world.cellToWorld(gx, gz);
        const key = cellKey(gx, gz);

        if (c === CellContent.Road) {
          const isWaterCell = world.isWater(gx, gz);
          const onActiveBridge = this.isPointOnBridge(x, z);
          if (isWaterCell) {
            if (onActiveBridge) {
              this.roadNodesMap.set(key, { key, gx, gz, x, z, isRoad: true, isBridge: true, isPier: false });
              this.roadNodeKeys.push(key);
            }
          } else if (world.sampleHeight(x, z) >= 0.22 || onActiveBridge) {
            this.roadNodesMap.set(key, { key, gx, gz, x, z, isRoad: true, isBridge: onActiveBridge, isPier: false });
            this.roadNodeKeys.push(key);
          }
        }

        if (this.isMeadowCellClearForDeer(gx, gz, world)) {
          this.meadowNodesMap.set(key, { key, gx, gz, x, z, isRoad: false, isBridge: false, isPier: false });
          this.meadowNodeKeys.push(key);
        }
      }
    }

    // 1b. Collect dry walkable courtyard / village yard cells around EVERY building (radius 2)
    // so villagers naturally inhabit & stroll around new settlements even BEFORE roads are painted!
    for (const b of layout.buildings) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = b.gx + dx;
          const nz = b.gz + dz;
          if (nx < 1 || nx >= world.size - 1 || nz < 1 || nz >= world.size - 1) continue;
          const key = cellKey(nx, nz);
          if (this.roadNodesMap.has(key)) continue;
          if (!world.isLand(nx, nz)) continue;
          if (this.isCellSolidObstacle(nx, nz, world)) continue;
          const { x, z } = world.cellToWorld(nx, nz);
          if (world.sampleSlope(x, z) > 0.65) continue;
          if (!this.isVillagerPointSafe(x, z, world)) continue;
          this.roadNodesMap.set(key, {
            key,
            gx: nx,
            gz: nz,
            x,
            z,
            isRoad: false,
            isBridge: false,
            isPier: false,
          });
          this.roadNodeKeys.push(key);
        }
      }
    }

    // 2. Connect 4-way orthogonal walkable edges (never diagonal so villagers never clip building corners!)
    const dirs4: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const node of this.roadNodesMap.values()) {
      const neighbors: string[] = [];
      for (const [dx, dz] of dirs4) {
        const nk = cellKey(node.gx + dx, node.gz + dz);
        if (this.roadNodesMap.has(nk)) {
          neighbors.push(nk);
        }
      }
      this.roadGraph.set(node.key, neighbors);
    }

    // 3. Connect pier promenade decks (both connected to shore roads/yards AND standalone harbor piers!)
    layout.piers.forEach((pier, pi) => {
      const baseX = pier.x + pier.dirX * (pier.length * 0.22);
      const baseZ = pier.z + pier.dirZ * (pier.length * 0.22);
      const tipX = pier.x + pier.dirX * (pier.length * 0.68);
      const tipZ = pier.z + pier.dirZ * (pier.length * 0.68);

      const shoreKey = this.findNearestGraphNodeKey(pier.x, pier.z, this.roadNodesMap, 1.65);
      let canConnectShore = false;
      if (shoreKey) {
        const shoreNode = this.roadNodesMap.get(shoreKey)!;
        const mid1Safe = this.isVillagerPointSafe(
          shoreNode.x * 0.65 + baseX * 0.35,
          shoreNode.z * 0.65 + baseZ * 0.35,
          world
        );
        const mid2Safe = this.isVillagerPointSafe(
          shoreNode.x * 0.35 + baseX * 0.65,
          shoreNode.z * 0.35 + baseZ * 0.65,
          world
        );
        canConnectShore = mid1Safe && mid2Safe;
      }

      const pBaseKey = `pier_${pi}_a`;
      const pTipKey = `pier_${pi}_b`;
      this.roadNodesMap.set(pBaseKey, {
        key: pBaseKey,
        gx: pier.gx,
        gz: pier.gz,
        x: baseX,
        z: baseZ,
        isRoad: true,
        isBridge: false,
        isPier: true,
      });
      this.roadNodesMap.set(pTipKey, {
        key: pTipKey,
        gx: pier.gx,
        gz: pier.gz,
        x: tipX,
        z: tipZ,
        isRoad: true,
        isBridge: false,
        isPier: true,
      });
      this.roadNodeKeys.push(pBaseKey, pTipKey);
      this.roadGraph.set(pBaseKey, canConnectShore && shoreKey ? [shoreKey, pTipKey] : [pTipKey]);
      this.roadGraph.set(pTipKey, [pBaseKey]);
      if (canConnectShore && shoreKey) {
        this.roadGraph.get(shoreKey)?.push(pBaseKey);
      }
    });

    // 4. Connect meadow graph (4-way + safe diagonals where BOTH flanking cardinals are also clear!)
    const dirsDiag: [number, number][] = [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ];
    for (const node of this.meadowNodesMap.values()) {
      const neighbors: string[] = [];
      for (const [dx, dz] of dirs4) {
        const nk = cellKey(node.gx + dx, node.gz + dz);
        if (this.meadowNodesMap.has(nk)) neighbors.push(nk);
      }
      for (const [dx, dz] of dirsDiag) {
        const nk = cellKey(node.gx + dx, node.gz + dz);
        const sideA = cellKey(node.gx + dx, node.gz);
        const sideB = cellKey(node.gx, node.gz + dz);
        if (
          this.meadowNodesMap.has(nk) &&
          this.meadowNodesMap.has(sideA) &&
          this.meadowNodesMap.has(sideB)
        ) {
          neighbors.push(nk);
        }
      }
      this.meadowGraph.set(node.key, neighbors);
    }
  }

  private findNearestGraphNodeKey(
    x: number,
    z: number,
    nodesMap: Map<string, NavNode>,
    maxDist = Infinity
  ): string | null {
    let bestKey: string | null = null;
    let bestDistSq = maxDist * maxDist;
    for (const node of nodesMap.values()) {
      const dSq = (node.x - x) ** 2 + (node.z - z) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestKey = node.key;
      }
    }
    return bestKey;
  }

  // Fast BFS pathfinder returning a connected waypoint chain (never walks through buildings or water!)
  private findGraphPath(
    startKey: string,
    graph: Map<string, string[]>,
    nodesMap: Map<string, NavNode>,
    pickGoal: (reachable: string[]) => string | null,
    maxSteps = 18
  ): Waypoint[] {
    if (!nodesMap.has(startKey)) return [];
    const parent = new Map<string, string | null>();
    const depth = new Map<string, number>();
    const queue: string[] = [startKey];
    const reachable: string[] = [];
    parent.set(startKey, null);
    depth.set(startKey, 0);

    let head = 0;
    while (head < queue.length) {
      const cur = queue[head++];
      const d = depth.get(cur) ?? 0;
      if (d > 0) reachable.push(cur);
      if (d >= maxSteps) continue;

      const nbrs = graph.get(cur);
      if (!nbrs) continue;
      for (const nk of nbrs) {
        if (!parent.has(nk)) {
          parent.set(nk, cur);
          depth.set(nk, d + 1);
          queue.push(nk);
        }
      }
    }

    if (reachable.length === 0) return [];
    const goalKey = pickGoal(reachable);
    if (!goalKey || !parent.has(goalKey)) return [];

    // Reconstruct ordered waypoint list from start -> goal
    const rev: Waypoint[] = [];
    let k: string | null = goalKey;
    while (k && k !== startKey) {
      const node = nodesMap.get(k);
      if (node) {
        rev.push({ x: node.x, z: node.z, gx: node.gx, gz: node.gz });
      }
      k = parent.get(k) ?? null;
    }
    rev.reverse();
    return rev;
  }

  // Wipe all dynamic world agents cleanly when loading a new preset, importing a save, or resetting the game
  public resetAllAgents(): void {
    for (const d of this.deer) this.group.remove(d.group);
    this.deer = [];
    for (const b of this.butterflies) this.group.remove(b.group);
    this.butterflies = [];
    for (const v of this.villagers) this.group.remove(v.group);
    this.villagers = [];
    for (const s of this.sailboats) this.group.remove(s.group);
    this.sailboats = [];
    this.knownBuildingKeys.clear();
  }

  private pickSafeMeadowNode(world: WorldState): NavNode | null {
    if (this.meadowNodeKeys.length === 0) return null;
    for (let tries = 0; tries < 24; tries++) {
      const key = this.meadowNodeKeys[Math.floor(Math.random() * this.meadowNodeKeys.length)];
      const node = this.meadowNodesMap.get(key);
      if (node && this.isDeerPointSafe(node.x, node.z, world)) return node;
    }
    for (const node of this.meadowNodesMap.values()) {
      if (this.isDeerPointSafe(node.x, node.z, world)) return node;
    }
    return null;
  }

  private pickSafeRoadNode(world: WorldState, preferredKeys?: string[]): NavNode | null {
    const pool = preferredKeys && preferredKeys.length > 0 ? preferredKeys : this.roadNodeKeys;
    if (pool.length === 0) return null;
    for (let tries = 0; tries < 24; tries++) {
      const key = pool[Math.floor(Math.random() * pool.length)];
      const node = this.roadNodesMap.get(key);
      if (node && this.isVillagerPointSafe(node.x, node.z, world)) return node;
    }
    for (const key of pool) {
      const node = this.roadNodesMap.get(key);
      if (node && this.isVillagerPointSafe(node.x, node.z, world)) return node;
    }
    return null;
  }

  private computeWalkComponents(layout: ArchitectureLayout): {
    nodeToComp: Map<string, number>;
    comps: {
      id: number;
      nodeKeys: string[];
      buildingCount: number;
    }[];
  } {
    const nodeToComp = new Map<string, number>();
    const comps: { id: number; nodeKeys: string[]; buildingCount: number }[] = [];

    for (const startKey of this.roadNodeKeys) {
      if (nodeToComp.has(startKey)) continue;
      const compId = comps.length;
      const nodeKeys: string[] = [];
      const queue: string[] = [startKey];
      nodeToComp.set(startKey, compId);
      let head = 0;
      while (head < queue.length) {
        const cur = queue[head++];
        nodeKeys.push(cur);
        const nbrs = this.roadGraph.get(cur);
        if (!nbrs) continue;
        for (const nk of nbrs) {
          if (!nodeToComp.has(nk)) {
            nodeToComp.set(nk, compId);
            queue.push(nk);
          }
        }
      }
      comps.push({ id: compId, nodeKeys, buildingCount: 0 });
    }

    // Count how many buildings belong to each connected walkable settlement zone
    for (const b of layout.buildings) {
      const nearKey = this.findNearestGraphNodeKey(b.x, b.z, this.roadNodesMap, 4.2);
      if (!nearKey) continue;
      const compId = nodeToComp.get(nearKey);
      if (compId !== undefined) {
        comps[compId].buildingCount++;
      }
    }

    return { nodeToComp, comps };
  }

  public syncWithWorld(world: WorldState, layout: ArchitectureLayout): void {
    this.rebuildNavigationGraphs(world, layout);

    // Track newly constructed buildings so villagers discover & walk/move over to new neighborhoods!
    const hadKnownBuildings = this.knownBuildingKeys.size > 0;
    const newBuildings: { x: number; z: number }[] = [];
    const nextBuildingKeys = new Set<string>();
    for (const b of layout.buildings) {
      const bk = `${b.gx},${b.gz}`;
      nextBuildingKeys.add(bk);
      if (hadKnownBuildings && !this.knownBuildingKeys.has(bk)) {
        newBuildings.push({ x: b.x, z: b.z });
      }
    }
    this.knownBuildingKeys = nextBuildingKeys;

    // 1. Sync Deer (strictly on dry open meadow nodes — ZERO deer on Open Sea!)
    const desiredDeer =
      this.meadowNodeKeys.length >= 6
        ? Math.min(3, Math.max(1, Math.floor(this.meadowNodeKeys.length / 16)))
        : 0;

    while (this.deer.length > desiredDeer) {
      this.group.remove(this.deer.pop()!.group);
    }
    // Relocate or remove any existing deer stranded over sea or inside newly placed obstacles
    for (let i = this.deer.length - 1; i >= 0; i--) {
      const d = this.deer[i];
      d.path = [];
      if (!this.isDeerPointSafe(d.x, d.z, world)) {
        const nearestKey = this.findNearestGraphNodeKey(d.x, d.z, this.meadowNodesMap, 12.0);
        const nearest = nearestKey ? this.meadowNodesMap.get(nearestKey) : null;
        const spot =
          nearest && this.isDeerPointSafe(nearest.x, nearest.z, world)
            ? nearest
            : this.pickSafeMeadowNode(world);
        if (spot) {
          d.x = spot.x;
          d.z = spot.z;
          d.state = 'lookup';
          d.stateTimer = 1.6;
          d.group.position.set(d.x, world.sampleHeight(d.x, d.z), d.z);
        } else {
          this.group.remove(d.group);
          this.deer.splice(i, 1);
        }
      }
    }
    while (this.deer.length < desiredDeer) {
      const spot = this.pickSafeMeadowNode(world);
      if (!spot) break;
      this.spawnDeer(spot.x, spot.z, world);
    }

    // 2. Sync Butterflies (strictly anchored over dry land meadows — ZERO over Open Sea!)
    const desiredButterflies =
      this.meadowNodeKeys.length >= 4 ? Math.min(7, Math.floor(this.meadowNodeKeys.length / 9)) : 0;
    while (this.butterflies.length > desiredButterflies) {
      this.group.remove(this.butterflies.pop()!.group);
    }
    for (let i = this.butterflies.length - 1; i >= 0; i--) {
      const b = this.butterflies[i];
      if (world.sampleHeight(b.anchorX, b.anchorZ) < 0.25) {
        const spot = this.pickSafeMeadowNode(world);
        if (spot) {
          b.anchorX = spot.x;
          b.anchorZ = spot.z;
        } else {
          this.group.remove(b.group);
          this.butterflies.splice(i, 1);
        }
      }
    }
    while (this.butterflies.length < desiredButterflies) {
      const spot = this.pickSafeMeadowNode(world);
      if (!spot) break;
      this.spawnButterfly(spot.x, spot.z);
    }

    // 3. Sync Villagers (gentle natural growth: 2+ buildings -> 1 villager, scaling smoothly up to 8 max,
    // working on BOTH roads AND building courtyards/piers, and discovering newly built islands & neighborhoods!)
    const desiredVillagers =
      layout.buildings.length >= 2 && this.roadNodeKeys.length > 0
        ? Math.min(8, Math.max(1, Math.floor((layout.buildings.length + 1) / 3)))
        : 0;

    while (this.villagers.length > desiredVillagers) {
      this.group.remove(this.villagers.pop()!.group);
    }

    // Relocate any villager whose ground was erased or built over
    for (let i = this.villagers.length - 1; i >= 0; i--) {
      const v = this.villagers[i];
      v.path = [];
      if (!this.isVillagerPointSafe(v.x, v.z, world)) {
        const nearestKey = this.findNearestGraphNodeKey(v.x, v.z, this.roadNodesMap, 12.0);
        const nearest = nearestKey ? this.roadNodesMap.get(nearestKey) : null;
        const spot =
          nearest && this.isVillagerPointSafe(nearest.x, nearest.z, world)
            ? nearest
            : this.pickSafeRoadNode(world);
        if (spot) {
          v.x = spot.x;
          v.z = spot.z;
          v.waitTimer = 0.6;
          v.group.position.set(v.x, this.sampleWalkHeight(v.x, v.z, world), v.z);
        } else {
          this.group.remove(v.group);
          this.villagers.splice(i, 1);
        }
      }
    }

    // Analyze connected inhabited islands/neighborhoods so new settlements always attract people!
    const { nodeToComp, comps } = this.computeWalkComponents(layout);
    const inhabitedComps = comps.filter((c) => c.buildingCount > 0 && c.nodeKeys.length > 0);
    const getVillagerComp = (v: VillagerAgent): number => {
      const k = this.findNearestGraphNodeKey(v.x, v.z, this.roadNodesMap, 3.2);
      return k !== null ? (nodeToComp.get(k) ?? -1) : -1;
    };
    const countPerComp = new Map<number, number>();
    for (const v of this.villagers) {
      const cid = getVillagerComp(v);
      if (cid >= 0) countPerComp.set(cid, (countPerComp.get(cid) ?? 0) + 1);
    }

    // Spawn missing villagers in whichever inhabited settlement is most underserved (or where a new house was just built!)
    while (this.villagers.length < desiredVillagers) {
      let chosenSpot: NavNode | null = null;
      let chosenCompId = -1;

      if (inhabitedComps.length > 0) {
        let bestComp = inhabitedComps[0];
        let bestPriority = -Infinity;
        for (const c of inhabitedComps) {
          const curCount = countPerComp.get(c.id) ?? 0;
          // Strongly prioritize inhabited islands with 0 villagers, then balance villagers-per-building
          const priority =
            (curCount === 0 ? 100 : 0) + c.buildingCount / (curCount + 1);
          if (priority > bestPriority) {
            bestPriority = priority;
            bestComp = c;
          }
        }
        chosenCompId = bestComp.id;
        // If a brand-new building is in this settlement, spawn right near it!
        for (const nb of newBuildings) {
          const nearKey = this.findNearestGraphNodeKey(nb.x, nb.z, this.roadNodesMap, 4.2);
          if (nearKey && nodeToComp.get(nearKey) === bestComp.id) {
            const node = this.roadNodesMap.get(nearKey);
            if (node && this.isVillagerPointSafe(node.x, node.z, world)) {
              chosenSpot = node;
              break;
            }
          }
        }
        if (!chosenSpot) {
          chosenSpot = this.pickSafeRoadNode(world, bestComp.nodeKeys);
        }
      }

      if (!chosenSpot) {
        chosenSpot = this.pickSafeRoadNode(world);
      }
      if (!chosenSpot) break;
      this.spawnVillager(chosenSpot.x, chosenSpot.z, world);
      if (chosenCompId >= 0) {
        countPerComp.set(chosenCompId, (countPerComp.get(chosenCompId) ?? 0) + 1);
      }
    }

    // If a brand-new separate island has 2+ buildings and 0 villagers (e.g. already at the 8-villager cap),
    // move 1 villager over from the most crowded island so the new settlement comes alive without overpopulating!
    for (const comp of inhabitedComps) {
      if (comp.buildingCount < 2) continue;
      if ((countPerComp.get(comp.id) ?? 0) > 0) continue;

      let donorCompId = -1;
      let maxCount = 1;
      for (const [cid, cnt] of countPerComp.entries()) {
        if (cnt > maxCount) {
          maxCount = cnt;
          donorCompId = cid;
        }
      }
      if (donorCompId < 0) break;

      const donor = this.villagers.find((v) => getVillagerComp(v) === donorCompId);
      const dest = this.pickSafeRoadNode(world, comp.nodeKeys);
      if (donor && dest) {
        donor.x = dest.x;
        donor.z = dest.z;
        donor.path = [];
        donor.waitTimer = 0.4;
        donor.group.position.set(donor.x, this.sampleWalkHeight(donor.x, donor.z, world), donor.z);
        countPerComp.set(donorCompId, maxCount - 1);
        countPerComp.set(comp.id, 1);
      }
    }

    // If new buildings were placed on connected land/bridges, invite 1-2 nearby villagers to walk over and explore!
    if (newBuildings.length > 0 && this.villagers.length > 0) {
      const nb = newBuildings[newBuildings.length - 1];
      const goalKey = this.findNearestGraphNodeKey(nb.x, nb.z, this.roadNodesMap, 4.5);
      if (goalKey) {
        const goalComp = nodeToComp.get(goalKey);
        const candidates = this.villagers
          .filter((v) => getVillagerComp(v) === goalComp && Math.hypot(v.x - nb.x, v.z - nb.z) > 2.8)
          .sort((a, b) => Math.hypot(a.x - nb.x, a.z - nb.z) - Math.hypot(b.x - nb.x, b.z - nb.z));

        let dispatched = 0;
        for (const v of candidates) {
          if (dispatched >= 2) break;
          const startKey = this.findNearestGraphNodeKey(v.x, v.z, this.roadNodesMap, 3.0);
          if (!startKey || startKey === goalKey) continue;
          const route = this.findGraphPath(
            startKey,
            this.roadGraph,
            this.roadNodesMap,
            (reachable) => (reachable.includes(goalKey) ? goalKey : null),
            30
          );
          if (route.length > 0) {
            v.path = route;
            v.waitTimer = 0;
            dispatched++;
          }
        }
      }
    }

    // 4. Sync Boats (1 Royal Yacht + 2 Wooden Jute Boats spawned strictly in deep clear water away from bridges/piers)
    const desiredBoats = Math.min(
      3,
      Math.max(layout.piers.length > 0 ? 2 : 0, Math.ceil(layout.piers.length * 0.75))
    );
    while (this.sailboats.length > desiredBoats) {
      this.group.remove(this.sailboats.pop()!.group);
    }
    // Validate existing boats so none get trapped on newly raised land, coves, bridges, or piers!
    for (let i = this.sailboats.length - 1; i >= 0; i--) {
      const s = this.sailboats[i];
      if (!this.isBoatPositionClear(s.x, s.z, s.clearance, world, s)) {
        const pier = layout.piers.length > 0 ? layout.piers[i % layout.piers.length] : null;
        const spawn = this.findClearBoatSpawn(
          pier ? pier.x + pier.dirX * (pier.length + 4.5) : s.x,
          pier ? pier.z + pier.dirZ * (pier.length + 4.5) : s.z,
          s.clearance,
          world,
          s
        );
        if (spawn) {
          s.x = spawn.x;
          s.z = spawn.z;
          s.yaw = this.pickClearInitialBoatYaw(s.x, s.z, s.clearance, world, s);
          s.stuckTimer = 0;
          s.group.position.set(s.x, 0.02, s.z);
          s.group.rotation.y = s.yaw;
        } else {
          this.group.remove(s.group);
          this.sailboats.splice(i, 1);
        }
      }
    }
    while (this.sailboats.length < desiredBoats && layout.piers.length > 0) {
      const pier = layout.piers[this.sailboats.length % layout.piers.length];
      const variant: BoatVariant = this.sailboats.length === 0 ? 'yacht' : 'jute';
      const clearance = variant === 'yacht' ? 2.15 : 1.5;
      const spawn = this.findClearBoatSpawn(
        pier.x + pier.dirX * (pier.length + 4.5),
        pier.z + pier.dirZ * (pier.length + 4.5),
        clearance,
        world
      );
      if (spawn) {
        this.spawnSailboat(spawn.x, spawn.z, variant, clearance, world);
      } else {
        break;
      }
    }
  }

  public notifyBrushInteraction(worldX: number, worldZ: number, _world: WorldState, radius = 2.2): void {
    // Startle nearby deer into a real obstacle-avoiding RUN path away from the brush!
    for (const d of this.deer) {
      const dx = d.x - worldX;
      const dz = d.z - worldZ;
      const dist = Math.hypot(dx, dz);
      if (dist < radius * 1.45 && d.state !== 'run') {
        const startKey = this.findNearestGraphNodeKey(d.x, d.z, this.meadowNodesMap, 3.0);
        if (startKey) {
          const fleePath = this.findGraphPath(
            startKey,
            this.meadowGraph,
            this.meadowNodesMap,
            (reachable) => {
              // Choose the connected meadow tile furthest from the player's brush within 5 steps
              let best: string | null = null;
              let bestScore = -1;
              for (const rk of reachable) {
                const n = this.meadowNodesMap.get(rk)!;
                const distFromBrush = Math.hypot(n.x - worldX, n.z - worldZ);
                const distFromDeer = Math.hypot(n.x - d.x, n.z - d.z);
                const score = distFromBrush + (distFromDeer > 2.2 && distFromDeer < 7.5 ? 2.0 : 0);
                if (score > bestScore) {
                  bestScore = score;
                  best = rk;
                }
              }
              return best;
            },
            6
          );
          if (fleePath.length > 0) {
            d.path = fleePath;
            d.state = 'run';
            d.stateTimer = 3.2;
          }
        }
      }
    }

    // Nearby villagers turn and wave/cheer happily when the player builds nearby
    for (const v of this.villagers) {
      const dx = worldX - v.x;
      const dz = worldZ - v.z;
      const dist = Math.hypot(dx, dz);
      if (dist < radius * 2.1 && v.rig) {
        v.cheerTimer = 1.8 + Math.random() * 0.8;
        v.yaw = Math.atan2(dx, dz);
        v.group.rotation.y = v.yaw;
        v.rig.playState(Math.random() > 0.45 ? 'cheer' : 'wave', 0.18);
      }
    }
  }

  private spawnDeer(x: number, z: number, world: WorldState): void {
    const startY = Math.max(0.25, world.sampleHeight(x, z));
    const rig = this.deerLib.isReady ? this.deerLib.createDeer() : null;
    if (rig) {
      rig.root.position.set(x, startY, z);
      this.group.add(rig.root);
      this.deer.push({
        group: rig.root,
        rig,
        headGroup: null,
        legs: [],
        x,
        z,
        yaw: Math.random() * Math.PI * 2,
        path: [],
        state: 'graze',
        stateTimer: 2.2 + Math.random() * 3.0,
        phase: Math.random() * Math.PI * 2,
      });
      return;
    }

    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.5), this.matDeerCoat);
    body.position.set(0, 0.36, 0);
    g.add(body);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.44, 0.22);
    const neck = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.12), this.matDeerCoat);
    neck.position.set(0, 0.12, 0.04);
    headGroup.add(neck);
    g.add(headGroup);

    const legs: THREE.Mesh[] = [];
    const legGeo = new THREE.BoxGeometry(0.055, 0.28, 0.055);
    for (const [lx, lz] of [[-0.08, 0.16], [0.08, 0.16], [-0.08, -0.16], [0.08, -0.16]]) {
      const leg = new THREE.Mesh(legGeo, this.matDeerCoat);
      leg.position.set(lx, 0.14, lz);
      g.add(leg);
      legs.push(leg);
    }

    g.position.set(x, startY, z);
    this.group.add(g);
    this.deer.push({
      group: g,
      rig: null,
      headGroup,
      legs,
      x,
      z,
      yaw: Math.random() * Math.PI * 2,
      path: [],
      state: 'graze',
      stateTimer: 2.0 + Math.random() * 3.0,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private spawnButterfly(x: number, z: number): void {
    const g = new THREE.Group();
    const wingGeo = new THREE.PlaneGeometry(0.11, 0.09);
    const leftWing = new THREE.Mesh(wingGeo, this.matWhite);
    leftWing.position.set(-0.055, 0, 0);
    const rightWing = new THREE.Mesh(wingGeo, this.matWhite);
    rightWing.position.set(0.055, 0, 0);
    g.add(leftWing, rightWing);
    g.position.set(x, 1.5, z);
    this.group.add(g);
    this.butterflies.push({
      group: g,
      leftWing,
      rightWing,
      anchorX: x,
      anchorZ: z,
      phase: Math.random() * Math.PI * 2,
      speed: 1.2 + Math.random() * 0.8,
      radius: 0.9 + Math.random() * 1.3,
    });
  }

  private buildDetailedVillagerModel(role: VillagerRole, tunicMat: THREE.Material): {
    group: THREE.Group;
    leftLeg: THREE.Group;
    rightLeg: THREE.Group;
    leftArm: THREE.Group;
    rightArm: THREE.Group;
    head: THREE.Group;
  } {
    const g = new THREE.Group();

    const makeLeg = (xOff: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(xOff, 0.22, 0);
      const trouser = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.038, 0.17, 7), this.matHairBrown);
      trouser.position.y = -0.08;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.11), this.matBoots);
      boot.position.set(0, -0.18, 0.02);
      pivot.add(trouser, boot);
      g.add(pivot);
      return pivot;
    };
    const leftLeg = makeLeg(-0.055);
    const rightLeg = makeLeg(0.055);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.118, 0.3, 10), tunicMat);
    torso.position.y = 0.36;
    g.add(torso);

    const makeArm = (side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.125, 0.47, 0);
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.19, 7), tunicMat);
      sleeve.position.y = -0.085;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.034, 7, 7), this.matSkin);
      hand.position.y = -0.19;
      pivot.add(sleeve, hand);
      g.add(pivot);
      return pivot;
    };
    const leftArm = makeArm(-1);
    const rightArm = makeArm(1);

    const head = new THREE.Group();
    head.position.set(0, 0.56, 0);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), this.matSkin);
    skull.position.y = 0.04;
    head.add(skull);
    if (role === 'farmer') {
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.025, 12), this.matStrawHat);
      brim.position.y = 0.11;
      head.add(brim);
    }
    g.add(head);
    g.scale.setScalar(1.04);
    return { group: g, leftLeg, rightLeg, leftArm, rightArm, head };
  }

  private spawnVillager(x: number, z: number, world: WorldState): void {
    const startY = this.sampleWalkHeight(x, z, world);
    const roles: VillagerRole[] = ['farmer', 'fisherman', 'townswoman', 'traveler'];
    const idx = this.villagers.length;
    const role = roles[idx % roles.length];
    const idleChoices: ('idle' | 'wave' | 'interact')[] = ['idle', 'wave', 'interact'];
    const laneOffset = ((idx % 3) - 1) * 0.14;

    const rig = this.kayKit.isReady ? this.kayKit.createVillager(role, idx, false) : null;
    if (rig) {
      rig.root.position.set(x, startY, z);
      this.group.add(rig.root);
      this.villagers.push({
        group: rig.root,
        rig,
        leftLeg: null,
        rightLeg: null,
        leftArm: null,
        rightArm: null,
        head: null,
        x,
        z,
        yaw: Math.random() * Math.PI * 2,
        path: [],
        laneOffset,
        speed: 0.8 + Math.random() * 0.24,
        phase: Math.random() * Math.PI * 2,
        waitTimer: Math.random() * 1.2,
        cheerTimer: 0,
        idleAnim: idleChoices[idx % idleChoices.length],
        role,
        colorIndex: idx,
      });
      return;
    }

    const tunicMat = this.tunicMats[idx % this.tunicMats.length];
    const parts = this.buildDetailedVillagerModel(role, tunicMat);
    parts.group.position.set(x, startY, z);
    this.group.add(parts.group);

    this.villagers.push({
      ...parts,
      rig: null,
      x,
      z,
      yaw: Math.random() * Math.PI * 2,
      path: [],
      laneOffset,
      speed: 0.8 + Math.random() * 0.24,
      phase: Math.random() * Math.PI * 2,
      waitTimer: Math.random() * 1.2,
      cheerTimer: 0,
      idleAnim: idleChoices[idx % idleChoices.length],
      role,
      colorIndex: idx,
    });
  }

  private spawnSailboat(
    x: number,
    z: number,
    variant: BoatVariant,
    clearance: number,
    world: WorldState
  ): void {
    const g = new THREE.Group();
    const hullContainer = new THREE.Group();
    g.add(hullContainer);

    const boatIndex = this.sailboats.length;
    let sailMesh: THREE.Mesh | null = null;

    if (!this.boatLib.isReady) {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 1.04), this.matBoatHull);
      hull.position.y = 0.08;
      hullContainer.add(hull);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 1.18, 6), this.matAntler);
      mast.position.set(0, 0.68, 0.1);
      hullContainer.add(mast);
      const sailShape = new THREE.Shape();
      sailShape.moveTo(0, 0);
      sailShape.lineTo(0, 0.96);
      sailShape.lineTo(-0.64, 0.1);
      sailShape.closePath();
      const sailGeo = new THREE.ShapeGeometry(sailShape);
      sailGeo.rotateY(Math.PI / 2);
      sailMesh = new THREE.Mesh(sailGeo, this.matBoatSail);
      sailMesh.position.set(0, 0.24, 0.1);
      hullContainer.add(sailMesh);
    }

    const passengerContainer = new THREE.Group();
    g.add(passengerContainer);

    const lanternGroup = new THREE.Group();
    lanternGroup.visible = false;
    g.add(lanternGroup);

    const wakeShape = new THREE.Shape();
    wakeShape.moveTo(0, 0);
    wakeShape.lineTo(-0.46, -1.55);
    wakeShape.lineTo(0, -1.1);
    wakeShape.lineTo(0.46, -1.55);
    wakeShape.closePath();
    const wakeGeo = new THREE.ShapeGeometry(wakeShape);
    wakeGeo.rotateX(-Math.PI / 2);
    const wakeMesh = new THREE.Mesh(wakeGeo, this.matWake);
    wakeMesh.position.set(0, 0.03, -0.46);
    g.add(wakeMesh);

    const initialYaw = this.pickClearInitialBoatYaw(x, z, clearance, world);
    g.position.set(x, 0.02, z);
    g.rotation.y = initialYaw;
    this.group.add(g);

    const boat: SailboatAgent = {
      group: g,
      hullContainer,
      lanternGroup,
      sailMesh,
      wakeMesh,
      wakeBaseScale: 1.0,
      passengerContainer,
      passengerRigs: [],
      passengerSlots: [],
      variant,
      hasDetailedHull: false,
      boatIndex,
      clearance,
      x,
      z,
      yaw: initialYaw,
      cruiseSpeed: variant === 'yacht' ? 0.96 : 1.15,
      turnBias: boatIndex % 2 === 0 ? 1 : -1,
      phase: Math.random() * Math.PI * 2,
      stuckTimer: 0,
    };

    if (this.boatLib.isReady) {
      this.applyBoatHull(boat);
    } else {
      this.populateBoatLanterns(lanternGroup, variant, false);
    }
    this.populateBoatPassengers(boat);
    this.sailboats.push(boat);
  }

  private spawnSeabird(i: number): void {
    const g = new THREE.Group();
    const wGeo = new THREE.PlaneGeometry(0.42, 0.12);
    const leftWing = new THREE.Mesh(wGeo, this.matWhite);
    leftWing.position.set(-0.21, 0, 0);
    const rightWing = new THREE.Mesh(wGeo, this.matWhite);
    rightWing.position.set(0.21, 0, 0);
    g.add(leftWing, rightWing);
    this.group.add(g);

    this.seabirds.push({
      group: g,
      leftWing,
      rightWing,
      cx: (i - 1.5) * 7,
      cz: ((i % 2) - 0.5) * 10,
      radius: 14 + i * 3.5,
      altitude: 10.5 + i * 1.4,
      angle: i * 1.6,
      speed: 0.18 + i * 0.03,
    });
  }

  // ==================== MAIN SIMULATION TICK ====================

  public update(dt: number, elapsedTime: number, world: WorldState, nightGlow = 0): void {
    const safeDt = Math.min(dt, 0.05);

    this.updateDeer(safeDt, elapsedTime, world);
    this.updateButterflies(elapsedTime, world);
    this.updateVillagers(safeDt, elapsedTime, world);
    this.updateBoats(safeDt, elapsedTime, world, nightGlow);
    this.updateSeabirds(safeDt, elapsedTime);
  }

  private updateDeer(dt: number, elapsedTime: number, world: WorldState): void {
    for (let i = this.deer.length - 1; i >= 0; i--) {
      const d = this.deer[i];
      d.stateTimer -= dt;

      // Hard sea-safety guard: deer NEVER stand on or walk across water!
      if (!this.isDeerPointSafe(d.x, d.z, world)) {
        const curH = world.sampleHeight(d.x, d.z);
        const escapeKey = curH >= 0.25 ? this.findNearestGraphNodeKey(d.x, d.z, this.meadowNodesMap, 2.6) : null;
        if (escapeKey) {
          const esc = this.meadowNodesMap.get(escapeKey)!;
          const edx = esc.x - d.x;
          const edz = esc.z - d.z;
          const edist = Math.hypot(edx, edz);
          if (edist > 0.08) {
            const step = Math.min(edist, dt * 2.4);
            const nx = d.x + (edx / edist) * step;
            const nz = d.z + (edz / edist) * step;
            if (world.sampleHeight(nx, nz) >= 0.25) {
              d.x = nx;
              d.z = nz;
              d.yaw = steerAngle(d.yaw, Math.atan2(edx, edz), dt * 8.0);
              d.state = 'run';
            } else {
              d.x = esc.x;
              d.z = esc.z;
              d.path = [];
            }
          }
        } else {
          // Over water or stranded far from meadows -> immediately relocate to a safe meadow (or remove if none exist)
          const safeSpot = this.pickSafeMeadowNode(world);
          if (safeSpot) {
            d.x = safeSpot.x;
            d.z = safeSpot.z;
            d.path = [];
            d.state = 'lookup';
            d.stateTimer = 1.6;
          } else {
            this.group.remove(d.group);
            this.deer.splice(i, 1);
            continue;
          }
        }
      }

      if (d.state === 'walk' || d.state === 'run') {
        if (d.path.length === 0) {
          d.state = Math.random() > 0.35 ? 'graze' : 'lookup';
          d.stateTimer = 2.6 + Math.random() * 3.4;
        } else {
          const wp = d.path[0];
          const dx = wp.x - d.x;
          const dz = wp.z - d.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.22) {
            d.path.shift();
          } else {
            const moveSpeed = d.state === 'run' ? 2.55 : 1.08;
            const step = Math.min(dist, moveSpeed * dt);
            const nx = d.x + (dx / dist) * step;
            const nz = d.z + (dz / dist) * step;

            if (this.isDeerPointSafe(nx, nz, world)) {
              d.x = nx;
              d.z = nz;
              const targetYaw = Math.atan2(dx, dz);
              d.yaw = steerAngle(d.yaw, targetYaw, dt * (d.state === 'run' ? 8.5 : 5.2));
            } else {
              d.path = [];
              d.state = 'lookup';
              d.stateTimer = 1.0;
            }
          }
        }
      } else if (d.stateTimer <= 0) {
        const r = Math.random();
        if (d.state === 'graze' && r < 0.35) {
          d.state = 'lookup';
          d.stateTimer = 1.8 + Math.random() * 2.0;
        } else if (r < 0.85) {
          const startKey = this.findNearestGraphNodeKey(d.x, d.z, this.meadowNodesMap, 2.5);
          const walkPath = startKey
            ? this.findGraphPath(
                startKey,
                this.meadowGraph,
                this.meadowNodesMap,
                (reachable) => {
                  const good = reachable.filter((rk) => {
                    const n = this.meadowNodesMap.get(rk)!;
                    const dist = Math.hypot(n.x - d.x, n.z - d.z);
                    return dist >= 1.8 && dist <= 7.0;
                  });
                  const pool = good.length > 0 ? good : reachable;
                  return pool[Math.floor(Math.random() * pool.length)];
                },
                7
              )
            : [];
          if (walkPath.length > 0) {
            d.path = walkPath;
            d.state = Math.random() < 0.2 ? 'run' : 'walk';
            d.stateTimer = 6.0;
          } else {
            d.state = 'graze';
            d.stateTimer = 2.5 + Math.random() * 2.5;
          }
        } else {
          d.state = 'graze';
          d.stateTimer = 2.8 + Math.random() * 3.0;
        }
      }

      const groundY = world.sampleHeight(d.x, d.z);
      const runHop =
        d.state === 'run'
          ? Math.max(0, Math.sin(elapsedTime * 11.6 + d.phase)) * 0.12
          : 0;
      d.group.position.set(d.x, groundY + runHop, d.z);
      d.group.rotation.set(0, d.yaw, 0);

      if (d.rig) {
        d.rig.updateAnimation(dt, d.state);
      } else if (d.headGroup && d.legs.length >= 4) {
        if (d.state === 'walk' || d.state === 'run') {
          const stride = Math.sin(elapsedTime * (d.state === 'run' ? 12 : 7.5) + d.phase);
          d.legs[0].rotation.x = stride * 0.45;
          d.legs[1].rotation.x = -stride * 0.45;
          d.legs[2].rotation.x = -stride * 0.45;
          d.legs[3].rotation.x = stride * 0.45;
        } else {
          for (const leg of d.legs) leg.rotation.x = 0;
        }
      }
    }
  }

  private updateButterflies(elapsedTime: number, world: WorldState): void {
    for (const b of this.butterflies) {
      const t = elapsedTime * b.speed + b.phase;
      const bx = b.anchorX + Math.sin(t) * b.radius;
      const bz = b.anchorZ + Math.cos(t * 1.37) * b.radius;
      const by = Math.max(0.3, world.sampleHeight(bx, bz)) + 0.55 + Math.sin(t * 2.5) * 0.22;
      b.group.position.set(bx, by, bz);
      b.group.rotation.y = Math.atan2(
        Math.cos(t) * b.radius,
        -Math.sin(t * 1.37) * 1.37 * b.radius
      );
      const flap = Math.sin(elapsedTime * 19.0 + b.phase) * 0.72;
      b.leftWing.rotation.y = flap;
      b.rightWing.rotation.y = -flap;
    }
  }

  private updateVillagers(dt: number, elapsedTime: number, world: WorldState): void {
    for (let i = this.villagers.length - 1; i >= 0; i--) {
      const v = this.villagers[i];
      if (v.rig) {
        v.rig.mixer.update(dt);
      }

      // Hard sea-safety guard: villagers NEVER stand on or walk over open sea!
      if (!this.isVillagerPointSafe(v.x, v.z, world)) {
        const overWater =
          !this.isPointOnBridge(v.x, v.z) &&
          this.getPierDeckHeight(v.x, v.z) === null &&
          world.sampleHeight(v.x, v.z) < 0.22;
        const safeKey = !overWater
          ? this.findNearestGraphNodeKey(v.x, v.z, this.roadNodesMap, 2.0)
          : null;
        if (safeKey) {
          const sn = this.roadNodesMap.get(safeKey)!;
          const sdx = sn.x - v.x;
          const sdz = sn.z - v.z;
          const sdist = Math.hypot(sdx, sdz);
          if (sdist > 0.05) {
            const step = Math.min(sdist, dt * 1.9);
            const nx = v.x + (sdx / sdist) * step;
            const nz = v.z + (sdz / sdist) * step;
            if (world.sampleHeight(nx, nz) >= 0.22 || this.isPointOnBridge(nx, nz) || this.getPierDeckHeight(nx, nz) !== null) {
              v.x = nx;
              v.z = nz;
              v.yaw = steerAngle(v.yaw, Math.atan2(sdx, sdz), dt * 9.0);
              v.group.position.set(v.x, this.sampleWalkHeight(v.x, v.z, world), v.z);
              v.group.rotation.y = v.yaw;
              if (v.rig) v.rig.playState('walk', 0.2);
              continue;
            }
          }
        }
        // Over water or blocked far from road -> relocate immediately to a verified safe road node (or despawn)
        const safeSpot = this.pickSafeRoadNode(world);
        if (safeSpot) {
          v.x = safeSpot.x;
          v.z = safeSpot.z;
          v.path = [];
          v.waitTimer = 0.5;
          v.group.position.set(v.x, this.sampleWalkHeight(v.x, v.z, world), v.z);
          continue;
        } else {
          this.group.remove(v.group);
          this.villagers.splice(i, 1);
          continue;
        }
      }

      if (v.cheerTimer > 0) {
        v.cheerTimer -= dt;
        v.group.position.set(v.x, this.sampleWalkHeight(v.x, v.z, world), v.z);
        continue;
      }

      if (v.waitTimer > 0) {
        v.waitTimer -= dt;
        v.group.position.set(v.x, this.sampleWalkHeight(v.x, v.z, world), v.z);
        if (v.rig) {
          v.rig.playState(v.idleAnim, 0.26);
        } else if (v.leftLeg && v.rightLeg && v.leftArm && v.rightArm && v.head) {
          v.leftLeg.rotation.x *= 0.85;
          v.rightLeg.rotation.x *= 0.85;
          v.leftArm.rotation.x *= 0.85;
          v.rightArm.rotation.x *= 0.85;
          v.head.rotation.y = Math.sin(elapsedTime * 2.0 + v.phase) * 0.32;
        }
        continue;
      }

      // Need a fresh walkable BFS route (prefers roads/bridges/piers when present, and also explores yards!)
      if (v.path.length === 0) {
        const startKey = this.findNearestGraphNodeKey(v.x, v.z, this.roadNodesMap, 3.0);
        if (startKey) {
          v.path = this.findGraphPath(
            startKey,
            this.roadGraph,
            this.roadNodesMap,
            (reachable) => {
              const scenic = reachable.filter((rk) => {
                const n = this.roadNodesMap.get(rk)!;
                const d = Math.hypot(n.x - v.x, n.z - v.z);
                return d >= 1.1 && d <= 16.0;
              });
              const basePool = scenic.length > 0 ? scenic : reachable;
              const roadPool = basePool.filter((rk) => this.roadNodesMap.get(rk)?.isRoad);
              const pool = roadPool.length > 0 && Math.random() < 0.65 ? roadPool : basePool;
              return pool[Math.floor(Math.random() * pool.length)];
            },
            18
          );
        }
        if (v.path.length === 0) {
          v.waitTimer = 1.5;
          continue;
        }
      }

      const wp = v.path[0];
      const rawDx = wp.x - v.x;
      const rawDz = wp.z - v.z;
      const rawDist = Math.hypot(rawDx, rawDz);

      if (rawDist < 0.24) {
        v.path.shift();
        if (v.path.length === 0) {
          v.waitTimer = 1.1 + Math.random() * 2.2;
          const r = Math.random();
          v.idleAnim = r < 0.55 ? 'idle' : r < 0.82 ? 'wave' : 'interact';
          if (v.rig) v.rig.playState(v.idleAnim, 0.26);
        }
        continue;
      }

      const onNarrowDeck = this.isPointOnBridgeOrPier(v.x, v.z);
      const laneMag = onNarrowDeck ? v.laneOffset * 0.35 : v.laneOffset;
      const perpX = -rawDz / rawDist;
      const perpZ = rawDx / rawDist;
      const goalX = wp.x + perpX * laneMag;
      const goalZ = wp.z + perpZ * laneMag;

      const dx = goalX - v.x;
      const dz = goalZ - v.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const step = Math.min(dist, v.speed * dt);
      let nx = v.x + (dx / dist) * step;
      let nz = v.z + (dz / dist) * step;

      // Subtle personal-space separation between passing villagers
      for (const other of this.villagers) {
        if (other === v) continue;
        const ox = nx - other.x;
        const oz = nz - other.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.001 && od < 0.36) {
          const push = (0.36 - od) * 0.25;
          nx += (ox / od) * push;
          nz += (oz / od) * push;
        }
      }

      // Hard safety verify: never step inside a building, rock, tree, or open water!
      if (this.isVillagerPointSafe(nx, nz, world)) {
        v.x = nx;
        v.z = nz;
        const gy = this.sampleWalkHeight(v.x, v.z, world);
        v.yaw = steerAngle(v.yaw, Math.atan2(dx, dz), dt * 8.5);
        v.group.rotation.y = v.yaw;

        if (v.rig) {
          v.group.position.set(v.x, gy, v.z);
          v.rig.playState('walk', 0.22);
        } else if (v.leftLeg && v.rightLeg && v.leftArm && v.rightArm && v.head) {
          const swing = Math.sin(elapsedTime * 8.2 + v.phase);
          v.group.position.set(v.x, gy + Math.abs(swing) * 0.04, v.z);
          v.leftLeg.rotation.x = swing * 0.55;
          v.rightLeg.rotation.x = -swing * 0.55;
          v.leftArm.rotation.x = -swing * 0.42;
          v.rightArm.rotation.x = swing * 0.42;
        }
      } else {
        // Blocked by newly built structure or coast edge — immediately recompute route!
        v.path = [];
        v.waitTimer = 0.35;
      }
    }
  }

  // Smooth multi-whisker open-water steering AI with continuous clearance recovery (ZERO spinning in place!)
  private updateBoats(dt: number, elapsedTime: number, world: WorldState, nightGlow = 0): void {
    const whiskerAngles = [0, 0.35, -0.35, 0.78, -0.78, 1.32, -1.32, 2.0, -2.0, Math.PI];

    // Warm boat lanterns glow softly at dusk/night & stay completely off in bright daytime
    const lanternIntensity = nightGlow > 0.22 ? clamp((nightGlow - 0.22) / 0.52, 0, 1) : 0;
    const flicker = 0.90 + 0.10 * Math.sin(elapsedTime * 5.3);
    this.matLanternBulb.opacity = lanternIntensity;
    this.matLanternHalo.opacity = lanternIntensity * 0.82 * flicker;

    for (let i = this.sailboats.length - 1; i >= 0; i--) {
      const s = this.sailboats[i];
      s.lanternGroup.visible = lanternIntensity > 0.02;
      for (const pr of s.passengerRigs) {
        pr.mixer.update(dt);
      }

      const curSafety = this.computeBoatSafety(s.x, s.z, s.clearance, world, s);

      // If boat was caught directly inside newly raised land, relocate cleanly into open sea
      if (world.sampleHeight(s.x, s.z) > -0.22) {
        const spawn = this.findClearBoatSpawn(s.x, s.z, s.clearance, world, s);
        if (spawn) {
          s.x = spawn.x;
          s.z = spawn.z;
          s.yaw = this.pickClearInitialBoatYaw(s.x, s.z, s.clearance, world, s);
          s.stuckTimer = 0;
        }
      }

      const lookNear = s.clearance * 1.15;
      const lookFar = s.clearance * 2.45;
      const escLen = Math.hypot(curSafety.escapeX, curSafety.escapeZ);
      const hasEscape = !curSafety.clear && escLen > 0.01;
      const escYaw = hasEscape ? Math.atan2(curSafety.escapeX, curSafety.escapeZ) : s.yaw;

      // Score candidate headings: prefer smooth forward progress + open scenic coastal loop
      let bestAngle = hasEscape ? escYaw : s.yaw;
      let bestScore = -9999;

      for (const offset of whiskerAngles) {
        const candYaw = s.yaw + offset;
        const fx = Math.sin(candYaw);
        const fz = Math.cos(candYaw);
        const x1 = s.x + fx * lookNear;
        const z1 = s.z + fz * lookNear;
        const x2 = s.x + fx * lookFar;
        const z2 = s.z + fz * lookFar;

        const s1 = this.computeBoatSafety(x1, z1, s.clearance, world, s);
        const s2 = s1.clear ? this.computeBoatSafety(x2, z2, s.clearance, world, s) : s1;

        let score = 0;
        if (s1.clear && s2.clear) score += 120;
        else if (s1.clear) score += 50 + clamp(s2.margin, -2, 2) * 10;
        else score += clamp(s1.margin, -4, 0) * 35 - 70;

        // Strongly prefer gentle turns over sudden reversals
        score -= Math.abs(offset) * 16;

        // If encroaching on a margin boundary, reward headings aligned with outward escape normal
        if (hasEscape) {
          const align = Math.cos(wrapAngle(candYaw - escYaw));
          score += align * 65;
        }

        // Gentle scenic tendency to stay in open coastal waters (~14..28 units from center)
        const rFromCenter = Math.hypot(x2, z2);
        if (rFromCenter > 28) {
          score -= (rFromCenter - 28) * 3.2;
        } else if (rFromCenter < 13) {
          score -= (13 - rFromCenter) * 2.2;
        }

        // Consistent clockwise/counter-clockwise coastal patrol bias
        score += Math.sign(offset) * s.turnBias * 2.2;

        if (score > bestScore) {
          bestScore = score;
          bestAngle = candYaw;
        }
      }

      // Smooth maritime rudder steering toward chosen open-water heading
      const turnRate = s.variant === 'yacht' ? 0.95 : 1.25;
      const prevYaw = s.yaw;
      s.yaw = steerAngle(s.yaw, bestAngle, turnRate * dt);
      const headingError = Math.abs(wrapAngle(bestAngle - s.yaw));
      const turnBank = clamp(wrapAngle(s.yaw - prevYaw) * 4.5, -0.07, 0.07);

      // Modulate forward throttle smoothly during tight turns so the boat glides naturally
      const speedFactor = headingError > 1.2 ? 0.52 : headingError > 0.6 ? 0.78 : 1.0;
      const stepDist = s.cruiseSpeed * speedFactor * dt;
      const nx = s.x + Math.sin(s.yaw) * stepDist;
      const nz = s.z + Math.cos(s.yaw) * stepDist;
      const nextSafety = this.computeBoatSafety(nx, nz, s.clearance, world, s);

      let moved = false;
      // Move forward if clear OR if actively escaping out of a boundary encroachment while staying in deep water!
      if (
        nextSafety.clear ||
        (nextSafety.margin > curSafety.margin + 0.0005 && world.sampleHeight(nx, nz) <= -0.28)
      ) {
        s.x = nx;
        s.z = nz;
        moved = true;
      } else if (hasEscape) {
        // Gentle lateral current drift away from nearby hull/pier/shore boundary so boats never deadlock!
        const ex = s.x + (curSafety.escapeX / escLen) * dt * 1.15;
        const ez = s.z + (curSafety.escapeZ / escLen) * dt * 1.15;
        if (world.sampleHeight(ex, ez) <= -0.28) {
          s.x = ex;
          s.z = ez;
          moved = true;
        }
      }

      if (moved && headingError < 1.35) {
        s.stuckTimer = Math.max(0, s.stuckTimer - dt * 2.0);
      } else {
        s.stuckTimer += dt;
      }

      // Anti-spin failsafe: if completely walled inside a closed lagoon/cove, relocate smoothly to open sea
      if (s.stuckTimer > 2.4) {
        const spawn = this.findClearBoatSpawn(s.x, s.z, s.clearance, world, s);
        if (spawn) {
          s.x = spawn.x;
          s.z = spawn.z;
          s.yaw = this.pickClearInitialBoatYaw(s.x, s.z, s.clearance, world, s);
        }
        s.stuckTimer = 0;
      }

      const swell = Math.sin(elapsedTime * 2.0 + s.phase) * 0.03;
      const roll = Math.sin(elapsedTime * 1.55 + s.phase) * 0.042 + turnBank;
      s.group.position.set(s.x, 0.02 + swell, s.z);
      s.group.rotation.set(Math.cos(elapsedTime * 1.35 + s.phase) * 0.02, s.yaw, roll);
      if (s.sailMesh) {
        s.sailMesh.rotation.y = Math.sin(elapsedTime * 2.4 + s.phase) * 0.08;
      }
      s.wakeMesh.scale.setScalar(
        s.wakeBaseScale * (0.92 + Math.sin(elapsedTime * 3.5 + s.phase) * 0.08)
      );
    }
  }

  private updateSeabirds(dt: number, elapsedTime: number): void {
    for (const bird of this.seabirds) {
      bird.angle += bird.speed * dt;
      const bx = bird.cx + Math.cos(bird.angle) * bird.radius;
      const bz = bird.cz + Math.sin(bird.angle) * bird.radius;
      bird.group.position.set(bx, bird.altitude + Math.sin(bird.angle * 2.0) * 0.6, bz);
      bird.group.rotation.y = -bird.angle;
      const flap = Math.sin(elapsedTime * 5.2 + bird.angle) * 0.38;
      bird.leftWing.rotation.z = flap;
      bird.rightWing.rotation.z = -flap;
    }
  }

  private isPointOnBridgeOrPier(x: number, z: number): boolean {
    return this.isPointOnBridge(x, z) || this.getPierDeckHeight(x, z) !== null;
  }

  private sampleWalkHeight(x: number, z: number, world: WorldState): number {
    for (const br of this.activeBridges) {
      const totalLen = (br.span + 0.95) * CELL_SIZE;
      const halfLen = totalLen * 0.5;
      const along = br.axis === 'x' ? x - br.x : z - br.z;
      const across = br.axis === 'x' ? Math.abs(z - br.z) : Math.abs(x - br.x);
      if (Math.abs(along) <= halfLen && across <= 0.85) {
        const t = clamp((along + halfLen) / totalLen, 0, 1);
        const archPeak = Math.min(2.15, 1.42 + br.span * 0.15);
        return br.y + Math.sin(t * Math.PI) * archPeak + 0.08;
      }
    }

    const pierY = this.getPierDeckHeight(x, z);
    if (pierY !== null) {
      return pierY;
    }

    return world.sampleHeight(x, z);
  }

  public dispose(): void {
    this.kayKit.dispose();
    this.boatLib.dispose();
    this.deerLib.dispose();
    this.lanternHaloTex.dispose();
    this.sharedLanternBulbGeo.dispose();
    this.sharedLanternPostGeo.dispose();
    this.sharedMats.forEach((m) => m.dispose());
  }
}
