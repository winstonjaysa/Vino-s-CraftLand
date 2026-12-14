import {
  CellContent,
  SerializedWorld,
  SurfaceType,
  WorldSnapshot,
} from './types';
import { clamp, fbm2D, hash2D, smax, smoothstep } from './noise';

export const GRID_SIZE = 72;
export const CELL_SIZE = 1.65;
export const WORLD_EXTENT = GRID_SIZE * CELL_SIZE;
export const HALF_WORLD = WORLD_EXTENT * 0.5;

// Discrete plateau steps matching the painterly terraced topography
export const ELEVATION_STEPS = [-1.6, 1.05, 2.35, 3.85, 5.55];

const STORAGE_KEY = 'brushland_world_v2';
const MAX_HISTORY = 120;

export class WorldState {
  public readonly size = GRID_SIZE;
  public readonly cellSize = CELL_SIZE;
  public seed = 4207;

  // Logical elevation per cell (-1.6 ocean floor up to +5.55 peaks)
  public elevation: Float32Array;
  // Continuous smooth metaball heightfield sampled on a 2x sub-grid for crisp organic mounds & small islets
  public readonly fieldRes = GRID_SIZE * 2;
  public smoothField: Float32Array;
  public surface: Uint8Array;
  public content: Uint8Array;

  private undoStack: WorldSnapshot[] = [];
  private redoStack: WorldSnapshot[] = [];
  private strokeSnapshot: WorldSnapshot | null = null;

  constructor(seed = 4207) {
    this.seed = seed;
    const count = this.size * this.size;
    this.elevation = new Float32Array(count).fill(-1.6);
    this.smoothField = new Float32Array(this.fieldRes * this.fieldRes).fill(-1.6);
    this.surface = new Uint8Array(count).fill(SurfaceType.Grass);
    this.content = new Uint8Array(count).fill(CellContent.Empty);
  }

  public inBounds(gx: number, gz: number): boolean {
    return gx >= 0 && gx < this.size && gz >= 0 && gz < this.size;
  }

  public idx(gx: number, gz: number): number {
    return gz * this.size + gx;
  }

  public cellToWorld(gx: number, gz: number): { x: number; z: number } {
    return {
      x: (gx + 0.5) * this.cellSize - HALF_WORLD,
      z: (gz + 0.5) * this.cellSize - HALF_WORLD,
    };
  }

  public worldToCell(x: number, z: number): { gx: number; gz: number } {
    const gx = Math.floor((x + HALF_WORLD) / this.cellSize);
    const gz = Math.floor((z + HALF_WORLD) / this.cellSize);
    return { gx, gz };
  }

  public getCellSeed(gx: number, gz: number): number {
    return hash2D(gx, gz, this.seed);
  }

  public isLand(gx: number, gz: number): boolean {
    if (!this.inBounds(gx, gz)) return false;
    return this.elevation[this.idx(gx, gz)] > 0.05;
  }

  public isWater(gx: number, gz: number): boolean {
    if (!this.inBounds(gx, gz)) return true;
    return this.elevation[this.idx(gx, gz)] <= 0.05;
  }

  public captureSnapshot(): WorldSnapshot {
    return {
      elevation: new Float32Array(this.elevation),
      surface: new Uint8Array(this.surface),
      content: new Uint8Array(this.content),
    };
  }

  public beginStroke(): void {
    if (!this.strokeSnapshot) {
      this.strokeSnapshot = this.captureSnapshot();
    }
  }

  public commitStroke(): boolean {
    if (!this.strokeSnapshot) return false;
    const before = this.strokeSnapshot;
    this.strokeSnapshot = null;

    let changed = false;
    for (let i = 0; i < this.elevation.length; i++) {
      if (
        before.elevation[i] !== this.elevation[i] ||
        before.surface[i] !== this.surface[i] ||
        before.content[i] !== this.content[i]
      ) {
        changed = true;
        break;
      }
    }
    if (!changed) return false;

    this.undoStack.push(before);
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
    return true;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(this.captureSnapshot());
    this.elevation.set(prev.elevation);
    this.surface.set(prev.surface);
    this.content.set(prev.content);
    this.recomputeSmoothField();
    return true;
  }

  public redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(this.captureSnapshot());
    this.elevation.set(next.elevation);
    this.surface.set(next.surface);
    this.content.set(next.content);
    this.recomputeSmoothField();
    return true;
  }

  public clearToOcean(): void {
    this.beginStroke();
    this.elevation.fill(-1.6);
    this.surface.fill(SurfaceType.Grass);
    this.content.fill(CellContent.Empty);
    this.recomputeSmoothField();
    this.commitStroke();
  }

  // True radial metaball dome accumulation on a 2x sub-grid:
  // Even a SINGLE click in open sea rises cleanly into a plump, rounded grassy hillock (+1.05),
  // adjacent clicks smoothly fuse via smax, and 1-cell water channels stay open for bridges!
  public recomputeSmoothField(): void {
    const res = this.fieldRes;
    const field = this.smoothField;
    field.fill(-1.6);

    const influenceR = 1.48; // In logical cells: plump organic mound without bridging across 1-cell channels!
    const ceilR = Math.ceil(influenceR * 2) + 1;

    for (let gz = 0; gz < this.size; gz++) {
      const row = gz * this.size;
      for (let gx = 0; gx < this.size; gx++) {
        const elev = this.elevation[row + gx];
        if (elev <= 0.05) continue;

        // Center of logical cell in sub-grid coordinates
        const cx = (gx + 0.5) * 2;
        const cz = (gz + 0.5) * 2;
        const minX = Math.max(0, Math.floor(cx - ceilR));
        const maxX = Math.min(res - 1, Math.ceil(cx + ceilR));
        const minZ = Math.max(0, Math.floor(cz - ceilR));
        const maxZ = Math.min(res - 1, Math.ceil(cz + ceilR));

        for (let fz = minZ; fz <= maxZ; fz++) {
          const dzCells = (fz + 0.5 - cz) * 0.5;
          const fRow = fz * res;
          for (let fx = minX; fx <= maxX; fx++) {
            const dxCells = (fx + 0.5 - cx) * 0.5;
            const d = Math.hypot(dxCells, dzCells);
            if (d >= influenceR) continue;

            // Flat-topped soft dome curve: crisp buildable crest, rolling organic shoreline slope
            const t = clamp(1.0 - d / influenceR, 0, 1);
            const domeProfile = smoothstep(0.0, 0.72, t);
            const h = -1.6 + (elev + 1.6) * domeProfile;

            const fi = fRow + fx;
            // Smooth-max organically fuses adjacent mounds into rounded coves & peninsulas
            field[fi] = smax(field[fi], h, 0.42);
          }
        }
      }
    }

    // Add gentle organic hill undulation on dry land
    for (let fz = 0; fz < res; fz++) {
      const fRow = fz * res;
      for (let fx = 0; fx < res; fx++) {
        const fi = fRow + fx;
        const h = field[fi];
        if (h > 0.22) {
          const hill = (fbm2D(fx * 0.11, fz * 0.11, 2, this.seed + 7) - 0.5) * 0.22;
          field[fi] = clamp(h + hill * smoothstep(0.22, 0.75, h), -1.6, 6.2);
        }
      }
    }
  }

  // Continuous world-space bilinear height sampler over the 2x metaball sub-grid
  public sampleHeight(worldX: number, worldZ: number): number {
    // Organic contour domain warp so shorelines curve gracefully like hand-painted coves
    const wx =
      worldX +
      (fbm2D(worldX * 0.16 + 11.3, worldZ * 0.16 - 4.7, 2, this.seed + 19) - 0.5) * 0.44;
    const wz =
      worldZ +
      (fbm2D(worldX * 0.16 - 7.1, worldZ * 0.16 + 13.2, 2, this.seed + 53) - 0.5) * 0.44;

    const subCellSize = this.cellSize * 0.5;
    const fx = (wx + HALF_WORLD) / subCellSize - 0.5;
    const fz = (wz + HALF_WORLD) / subCellSize - 0.5;

    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const tx = clamp(fx - x0, 0, 1);
    const tz = clamp(fz - z0, 0, 1);

    const sx = tx * tx * (3 - 2 * tx);
    const sz = tz * tz * (3 - 2 * tz);

    const h00 = this.getFieldAt(x0, z0);
    const h10 = this.getFieldAt(x0 + 1, z0);
    const h01 = this.getFieldAt(x0, z0 + 1);
    const h11 = this.getFieldAt(x0 + 1, z0 + 1);

    const hx0 = h00 + (h10 - h00) * sx;
    const hx1 = h01 + (h11 - h01) * sx;
    return hx0 + (hx1 - hx0) * sz;
  }

  private getFieldAt(fx: number, fz: number): number {
    if (fx < 0 || fx >= this.fieldRes || fz < 0 || fz >= this.fieldRes) return -1.6;
    return this.smoothField[fz * this.fieldRes + fx];
  }

  public sampleSlope(worldX: number, worldZ: number): number {
    const eps = 0.32;
    const hx1 = this.sampleHeight(worldX + eps, worldZ);
    const hx0 = this.sampleHeight(worldX - eps, worldZ);
    const hz1 = this.sampleHeight(worldX, worldZ + eps);
    const hz0 = this.sampleHeight(worldX, worldZ - eps);
    const dx = (hx1 - hx0) / (2 * eps);
    const dz = (hz1 - hz0) / (2 * eps);
    return Math.sqrt(dx * dx + dz * dz);
  }

  public sampleSurfaceWeights(worldX: number, worldZ: number): {
    grass: number;
    dirt: number;
    stone: number;
    cobble: number;
  } {
    const fx = (worldX + HALF_WORLD) / this.cellSize - 0.5;
    const fz = (worldZ + HALF_WORLD) / this.cellSize - 0.5;
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const tx = clamp(fx - x0, 0, 1);
    const tz = clamp(fz - z0, 0, 1);

    const w00 = (1 - tx) * (1 - tz);
    const w10 = tx * (1 - tz);
    const w01 = (1 - tx) * tz;
    const w11 = tx * tz;

    let grass = 0;
    let dirt = 0;
    let stone = 0;
    let cobble = 0;

    const samples: [number, number, number][] = [
      [x0, z0, w00],
      [x0 + 1, z0, w10],
      [x0, z0 + 1, w01],
      [x0 + 1, z0 + 1, w11],
    ];

    for (const [cx, cz, w] of samples) {
      if (!this.inBounds(cx, cz)) {
        dirt += w;
        continue;
      }
      const s = this.surface[this.idx(cx, cz)];
      if (s === SurfaceType.Grass) grass += w;
      else if (s === SurfaceType.Dirt || s === SurfaceType.RoadDirt) dirt += w;
      else if (s === SurfaceType.Stone) stone += w;
      else if (s === SurfaceType.RoadCobble) cobble += w;
    }

    return { grass, dirt, stone, cobble };
  }

  // Paint terrain raise or biome material on a cell
  public paintTerrain(
    gx: number,
    gz: number,
    variant: 'grass' | 'dirt' | 'stone',
    allowRaise: boolean
  ): { changed: boolean; raisedFromSea: boolean; newLevel: number } {
    if (!this.inBounds(gx, gz)) return { changed: false, raisedFromSea: false, newLevel: 0 };
    const i = this.idx(gx, gz);
    const prevE = this.elevation[i];
    const targetSurface =
      variant === 'grass'
        ? SurfaceType.Grass
        : variant === 'dirt'
        ? SurfaceType.Dirt
        : SurfaceType.Stone;

    let changed = false;
    let raisedFromSea = false;

    if (prevE <= 0.05) {
      // Raise a plump rounded island mound immediately above sea level!
      this.elevation[i] = ELEVATION_STEPS[1];
      this.surface[i] = targetSurface;
      changed = true;
      raisedFromSea = true;
    } else {
      if (this.surface[i] !== targetSurface) {
        this.surface[i] = targetSurface;
        changed = true;
      }
      if (allowRaise) {
        let nextStep = prevE;
        for (let s = 1; s < ELEVATION_STEPS.length; s++) {
          if (prevE < ELEVATION_STEPS[s] - 0.15) {
            nextStep = ELEVATION_STEPS[s];
            break;
          }
        }
        if (nextStep !== prevE) {
          this.elevation[i] = nextStep;
          changed = true;
        }
      }
    }

    if (changed) {
      this.recomputeSmoothField();
    }
    return { changed, raisedFromSea, newLevel: this.elevation[i] };
  }

  public paintContent(gx: number, gz: number, content: CellContent): {
    changed: boolean;
    raisedFromSea: boolean;
  } {
    if (!this.inBounds(gx, gz)) return { changed: false, raisedFromSea: false };
    const i = this.idx(gx, gz);
    let raisedFromSea = false;

    // Roads painted across water build arched bridges!
    // If painted across water adjacent to an existing bridge or land, keep the water cell as bridge span
    // so boats glide underneath; and if a player paints Road onto land, pave dirt or cobblestone.
    if (content === CellContent.Road) {
      if (this.content[i] === CellContent.Road) {
        return { changed: false, raisedFromSea: false };
      }
      this.content[i] = CellContent.Road;
      if (this.isLand(gx, gz)) {
        this.surface[i] =
          this.countAdjacentBuildings(gx, gz) >= 1
            ? SurfaceType.RoadCobble
            : SurfaceType.RoadDirt;
      }
      this.updateRoadSurfacesAround(gx, gz);
      return { changed: true, raisedFromSea: false };
    }

    // Painting trees, village, castle, rocks, or props onto open water automatically raises a cozy small island!
    if (this.elevation[i] <= 0.05) {
      const isCastle = this.isCastleContent(content);
      this.elevation[i] = isCastle ? ELEVATION_STEPS[2] : ELEVATION_STEPS[1];
      this.surface[i] = isCastle ? SurfaceType.Stone : SurfaceType.Grass;
      raisedFromSea = true;
    }

    if (content === CellContent.Spring && this.elevation[i] < ELEVATION_STEPS[2]) {
      this.elevation[i] = ELEVATION_STEPS[2];
      this.surface[i] = SurfaceType.Stone;
      raisedFromSea = true;
    }

    const prevContent = this.content[i];
    if (prevContent === content && !raisedFromSea) {
      return { changed: false, raisedFromSea: false };
    }

    this.content[i] = content;

    // Auto-connect nearby small inhabited islands across 1-cell water gaps?
    // Keep water channels navigable unless the player paints Road/Bridge — and update cobble surfaces around buildings.
    if (this.isBuildingContent(content)) {
      this.updateRoadSurfacesAround(gx, gz);
    }

    if (raisedFromSea) {
      this.recomputeSmoothField();
    }
    return { changed: true, raisedFromSea };
  }

  // When ending a Road/Bridge stroke that extended into open water, if the far tip of a bridge
  // ends in open sea (no land at the end), automatically form a charming small grassy islet at the bridge landing!
  public formSmallIslandsAtOpenBridgeEnds(endGx: number, endGz: number): boolean {
    if (!this.inBounds(endGx, endGz)) return false;
    const i = this.idx(endGx, endGz);
    if (this.content[i] !== CellContent.Road || !this.isWater(endGx, endGz)) {
      return false;
    }

    // Determine bridge direction from adjacent road/land neighbor
    const dirs: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    let dirX = 0;
    let dirZ = 0;
    for (const [dx, dz] of dirs) {
      const nx = endGx - dx;
      const nz = endGz - dz;
      if (this.inBounds(nx, nz) && (this.content[this.idx(nx, nz)] === CellContent.Road || this.isLand(nx, nz))) {
        dirX = dx;
        dirZ = dz;
        break;
      }
    }
    if (dirX === 0 && dirZ === 0) return false;

    // Check if the cell ahead of the bridge tip is open water (unanchored)
    const landGx = endGx + dirX;
    const landGz = endGz + dirZ;
    if (this.inBounds(landGx, landGz) && this.isWater(landGx, landGz)) {
      const li = this.idx(landGx, landGz);
      this.elevation[li] = ELEVATION_STEPS[1];
      this.surface[li] = SurfaceType.Grass;
      this.content[li] = CellContent.Road;
      this.surface[li] = SurfaceType.RoadDirt;

      // Also raise one cozy adjacent meadow tile on the new small islet so it feels organic & buildable
      const sideX = landGx + (dirZ !== 0 ? 1 : 0);
      const sideZ = landGz + (dirX !== 0 ? 1 : 0);
      if (this.inBounds(sideX, sideZ) && this.isWater(sideX, sideZ)) {
        const si = this.idx(sideX, sideZ);
        this.elevation[si] = ELEVATION_STEPS[1];
        this.surface[si] = SurfaceType.Grass;
      }

      this.recomputeSmoothField();
      return true;
    }
    return false;
  }

  public eraseCell(gx: number, gz: number): {
    changed: boolean;
    removedContent: boolean;
    loweredTerrain: boolean;
  } {
    if (!this.inBounds(gx, gz)) {
      return { changed: false, removedContent: false, loweredTerrain: false };
    }
    const i = this.idx(gx, gz);
    if (this.content[i] !== CellContent.Empty) {
      const wasRoad = this.content[i] === CellContent.Road;
      this.content[i] = CellContent.Empty;
      if (wasRoad) {
        this.surface[i] = SurfaceType.Grass;
      }
      this.updateRoadSurfacesAround(gx, gz);
      return { changed: true, removedContent: true, loweredTerrain: false };
    }

    if (this.elevation[i] > -1.55) {
      let nextStep = -1.6;
      for (let s = ELEVATION_STEPS.length - 1; s >= 0; s--) {
        if (this.elevation[i] > ELEVATION_STEPS[s] + 0.15) {
          nextStep = ELEVATION_STEPS[s];
          break;
        }
      }
      this.elevation[i] = nextStep;
      if (nextStep <= 0.05) {
        this.surface[i] = SurfaceType.Grass;
      }
      this.recomputeSmoothField();
      return { changed: true, removedContent: false, loweredTerrain: true };
    }

    return { changed: false, removedContent: false, loweredTerrain: false };
  }

  public isBuildingContent(c: number): boolean {
    return (
      c === CellContent.VillageAuto ||
      c === CellContent.VillageTudor ||
      c === CellContent.VillageHarbor ||
      c === CellContent.CastleAuto ||
      c === CellContent.CastleTower ||
      c === CellContent.CastlePalace
    );
  }

  public isVillageContent(c: number): boolean {
    return (
      c === CellContent.VillageAuto ||
      c === CellContent.VillageTudor ||
      c === CellContent.VillageHarbor
    );
  }

  public isCastleContent(c: number): boolean {
    return (
      c === CellContent.CastleAuto ||
      c === CellContent.CastleTower ||
      c === CellContent.CastlePalace
    );
  }

  public countAdjacentBuildings(gx: number, gz: number): number {
    let count = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nx = gx + dx;
        const nz = gz + dz;
        if (this.inBounds(nx, nz) && this.isBuildingContent(this.content[this.idx(nx, nz)])) {
          count++;
        }
      }
    }
    return count;
  }

  private updateRoadSurfacesAround(gx: number, gz: number): void {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = gx + dx;
        const nz = gz + dz;
        if (!this.inBounds(nx, nz)) continue;
        const ni = this.idx(nx, nz);
        if (this.content[ni] === CellContent.Road && this.isLand(nx, nz)) {
          this.surface[ni] =
            this.countAdjacentBuildings(nx, nz) >= 2
              ? SurfaceType.RoadCobble
              : SurfaceType.RoadDirt;
        }
      }
    }
  }

  // Generate a charming starter fairytale cove with distinct small islands linked by arched wooden bridges!
  public loadStarterIsland(): void {
    this.elevation.fill(-1.6);
    this.surface.fill(SurfaceType.Grass);
    this.content.fill(CellContent.Empty);

    const cx = Math.floor(this.size / 2);
    const cz = Math.floor(this.size / 2);

    // Main sunlit cove island
    for (let dz = -5; dz <= 4; dz++) {
      for (let dx = -6; dx <= 4; dx++) {
        const bayCut = dx > 0 && dz > 1 ? 2.4 : 0;
        const dist = Math.hypot(dx * 0.92, dz * 1.05) + bayCut;
        const wobble = (fbm2D((cx + dx) * 0.28, (cz + dz) * 0.28, 2, this.seed) - 0.5) * 1.6;
        if (dist + wobble < 4.9) {
          const gx = cx + dx;
          const gz = cz + dz;
          const i = this.idx(gx, gz);
          this.elevation[i] = ELEVATION_STEPS[1];
          this.surface[i] = SurfaceType.Grass;
          if (dx <= -1 && dz <= -1 && dist < 3.4) {
            this.elevation[i] = ELEVATION_STEPS[2];
          }
          if (dx <= -2 && dz <= -2 && dist < 2.2) {
            this.elevation[i] = ELEVATION_STEPS[3];
            this.surface[i] = SurfaceType.Stone;
          }
          if (dz >= 2 && dx >= -3 && dx <= 0) {
            this.surface[i] = SurfaceType.Dirt;
          }
        }
      }
    }

    // Small Island #1 across a clean 2-cell turquoise boat channel (East)
    const islet1: [number, number][] = [
      [cx + 5, cz + 2],
      [cx + 6, cz + 2],
      [cx + 5, cz + 3],
      [cx + 6, cz + 3],
    ];
    // Small Island #2 across a clean 2-cell channel (South-East, matching video 00:29-00:34!)
    const islet2: [number, number][] = [
      [cx + 2, cz + 6],
      [cx + 3, cz + 6],
      [cx + 4, cz + 6],
      [cx + 3, cz + 7],
    ];
    for (const [gx, gz] of [...islet1, ...islet2]) {
      const i = this.idx(gx, gz);
      this.elevation[i] = ELEVATION_STEPS[1];
      this.surface[i] = SurfaceType.Grass;
    }

    const placements: [number, number, CellContent][] = [
      // Pine grove framing northern hill
      [cx - 4, cz - 3, CellContent.TreePine],
      [cx - 5, cz - 2, CellContent.TreePine],
      [cx - 4, cz - 1, CellContent.TreePine],
      [cx - 2, cz - 4, CellContent.TreePine],
      [cx - 1, cz - 4, CellContent.TreePine],
      [cx + 1, cz - 3, CellContent.TreePine],
      [cx + 2, cz - 2, CellContent.TreeForest],
      [cx - 5, cz + 0, CellContent.TreeForest],
      // Soft sakura blossoms
      [cx + 1, cz - 1, CellContent.TreePink],
      [cx + 6, cz + 2, CellContent.TreePink],
      [cx + 4, cz + 6, CellContent.TreeForest],
      // Hillside fairytale castle keep + mossy cliff boulders
      [cx - 3, cz - 3, CellContent.CastlePalace],
      [cx - 2, cz - 3, CellContent.CastlePalace],
      [cx - 3, cz - 2, CellContent.CastleTower],
      [cx - 2, cz - 2, CellContent.CastleAuto],
      [cx - 1, cz - 2, CellContent.Rock],
      // Waterfront Tudor village & stilt shacks
      [cx - 2, cz + 1, CellContent.VillageTudor],
      [cx - 1, cz + 1, CellContent.VillageTudor],
      [cx + 0, cz + 1, CellContent.VillageHarbor],
      [cx - 2, cz + 2, CellContent.VillageTudor],
      [cx - 1, cz + 2, CellContent.VillageHarbor],
      // Cozy village cottages on the small islets!
      [cx + 5, cz + 3, CellContent.VillageHarbor],
      [cx + 6, cz + 3, CellContent.VillageTudor],
      [cx + 2, cz + 6, CellContent.VillageHarbor],
      [cx + 3, cz + 7, CellContent.VillageAuto],
      // Winding cobblestone streets + TWO arched wooden bridges spanning across the channels to the small islands!
      [cx - 1, cz + 0, CellContent.Road],
      [cx + 0, cz + 0, CellContent.Road],
      [cx + 1, cz + 0, CellContent.Road],
      [cx + 1, cz + 1, CellContent.Road],
      [cx + 1, cz + 2, CellContent.Road],
      // Arched bridge East -> Small Island #1
      [cx + 2, cz + 2, CellContent.Road],
      [cx + 3, cz + 2, CellContent.Road],
      [cx + 4, cz + 2, CellContent.Road],
      [cx + 5, cz + 2, CellContent.Road],
      // Arched bridge South -> Small Island #2
      [cx + 3, cz + 3, CellContent.Road],
      [cx + 3, cz + 4, CellContent.Road],
      [cx + 3, cz + 5, CellContent.Road],
      [cx + 3, cz + 6, CellContent.Road],
      // Garden gazebo, mossy rocks & wildflowers
      [cx + 2, cz - 1, CellContent.PropGazebo],
      [cx + 0, cz - 1, CellContent.PropFlowers],
      [cx - 4, cz + 1, CellContent.Rock],
    ];

    for (const [gx, gz, c] of placements) {
      if (!this.inBounds(gx, gz)) continue;
      this.content[this.idx(gx, gz)] = c;
    }

    for (let z = 0; z < this.size; z++) {
      for (let x = 0; x < this.size; x++) {
        const i = this.idx(x, z);
        if (this.content[i] === CellContent.Road && this.isLand(x, z)) {
          this.surface[i] =
            this.countAdjacentBuildings(x, z) >= 2
              ? SurfaceType.RoadCobble
              : SurfaceType.RoadDirt;
        }
      }
    }

    this.recomputeSmoothField();
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }

  public loadGrandKingdomPreset(): void {
    this.loadStarterIsland();
    const cx = Math.floor(this.size / 2);
    const cz = Math.floor(this.size / 2);

    // Expand highlands for grand walled palace
    for (let dz = -7; dz <= 4; dz++) {
      for (let dx = -8; dx <= 3; dx++) {
        const d1 = Math.hypot((dx + 3) * 0.88, (dz + 2) * 0.95);
        const w = (fbm2D((cx + dx) * 0.22, (cz + dz) * 0.22, 2, this.seed + 7) - 0.5) * 1.4;
        if (d1 + w < 5.4) {
          const gx = cx + dx;
          const gz = cz + dz;
          if (!this.inBounds(gx, gz)) continue;
          const i = this.idx(gx, gz);
          if (this.elevation[i] < ELEVATION_STEPS[1]) this.elevation[i] = ELEVATION_STEPS[1];
          if (d1 < 3.4 && dx < -1 && dz < -1) {
            this.elevation[i] = ELEVATION_STEPS[3];
            this.surface[i] = SurfaceType.Stone;
          } else if (d1 < 4.4 && dx < 0 && dz < 0) {
            this.elevation[i] = Math.max(this.elevation[i], ELEVATION_STEPS[2]);
          }
        }
      }
    }

    const extra: [number, number, CellContent][] = [
      [cx - 4, cz - 3, CellContent.CastlePalace],
      [cx - 4, cz - 2, CellContent.CastlePalace],
      [cx - 3, cz - 4, CellContent.CastlePalace],
      [cx - 2, cz - 4, CellContent.CastleTower],
      [cx - 5, cz - 3, CellContent.CastleAuto],
      [cx - 5, cz - 2, CellContent.CastleAuto],
      [cx - 5, cz - 1, CellContent.CastleTower],
      [cx - 4, cz - 1, CellContent.CastleAuto],
      [cx - 3, cz + 1, CellContent.VillageTudor],
      [cx - 3, cz + 2, CellContent.VillageHarbor],
      [cx + 0, cz + 0, CellContent.PropFountain],
      [cx - 7, cz - 2, CellContent.TreePine],
      [cx - 7, cz - 1, CellContent.TreePine],
      [cx - 6, cz + 0, CellContent.TreePine],
      [cx - 6, cz + 1, CellContent.TreeForest],
      [cx - 5, cz + 2, CellContent.TreePink],
      [cx - 1, cz - 3, CellContent.Rock],
    ];

    for (const [gx, gz, c] of extra) {
      if (!this.inBounds(gx, gz)) continue;
      this.content[this.idx(gx, gz)] = c;
    }

    for (let z = 0; z < this.size; z++) {
      for (let x = 0; x < this.size; x++) {
        const i = this.idx(x, z);
        if (this.content[i] === CellContent.Road && this.isLand(x, z)) {
          this.surface[i] =
            this.countAdjacentBuildings(x, z) >= 2
              ? SurfaceType.RoadCobble
              : SurfaceType.RoadDirt;
        }
      }
    }

    this.recomputeSmoothField();
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }

  public serialize(timeOfDay: number): SerializedWorld {
    return {
      version: 2,
      seed: this.seed,
      gridSize: this.size,
      timeOfDay,
      elevation: Array.from(this.elevation, (v) => Math.round(v * 100) / 100),
      surface: Array.from(this.surface),
      content: Array.from(this.content),
    };
  }

  public deserialize(data: SerializedWorld): number {
    if (!data || data.gridSize !== this.size) return 0.46;
    this.seed = data.seed || 4207;
    this.elevation.set(data.elevation);
    this.surface.set(data.surface);
    this.content.set(data.content);
    this.recomputeSmoothField();
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    return typeof data.timeOfDay === 'number' ? data.timeOfDay : 0.46;
  }

  public saveToLocalStorage(timeOfDay: number): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.serialize(timeOfDay)));
    } catch {
      // Ignore quota errors
    }
  }

  public loadFromLocalStorage(): { loaded: boolean; timeOfDay: number } {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { loaded: false, timeOfDay: 0.46 };
      const parsed = JSON.parse(raw) as SerializedWorld;
      if (parsed && parsed.version === 2 && parsed.gridSize === this.size) {
        const t = this.deserialize(parsed);
        return { loaded: true, timeOfDay: t };
      }
    } catch {
      // Ignore malformed storage
    }
    return { loaded: false, timeOfDay: 0.46 };
  }

  public clearSavedStorage(): void {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage restrictions
    }
  }

  // Compute crisp 2D Shoreline Signed Distance Field (SDF) texture (160x160) for ocean foam contours & shallow water depth
  public buildWaterDataTexture(texSize = 160): Uint8Array {
    const data = new Uint8Array(texSize * texSize * 4);
    const landMask = new Uint8Array(texSize * texSize);
    const depthGrid = new Float32Array(texSize * texSize);

    for (let py = 0; py < texSize; py++) {
      const wz = ((py + 0.5) / texSize - 0.5) * WORLD_EXTENT;
      for (let px = 0; px < texSize; px++) {
        const wx = ((px + 0.5) / texSize - 0.5) * WORLD_EXTENT;
        const h = this.sampleHeight(wx, wz);
        const i = py * texSize + px;
        depthGrid[i] = h;
        landMask[i] = h >= -0.02 ? 1 : 0;
      }
    }

    const INF = 9999;
    const dist = new Float32Array(texSize * texSize);
    for (let i = 0; i < dist.length; i++) {
      dist[i] = landMask[i] ? 0 : INF;
    }

    for (let y = 0; y < texSize; y++) {
      for (let x = 0; x < texSize; x++) {
        const i = y * texSize + x;
        let d = dist[i];
        if (d === 0) continue;
        if (x > 0) d = Math.min(d, dist[i - 1] + 1.0);
        if (y > 0) d = Math.min(d, dist[i - texSize] + 1.0);
        if (x > 0 && y > 0) d = Math.min(d, dist[i - texSize - 1] + 1.414);
        if (x < texSize - 1 && y > 0) d = Math.min(d, dist[i - texSize + 1] + 1.414);
        dist[i] = d;
      }
    }

    for (let y = texSize - 1; y >= 0; y--) {
      for (let x = texSize - 1; x >= 0; x--) {
        const i = y * texSize + x;
        let d = dist[i];
        if (d === 0) continue;
        if (x < texSize - 1) d = Math.min(d, dist[i + 1] + 1.0);
        if (y < texSize - 1) d = Math.min(d, dist[i + texSize] + 1.0);
        if (x < texSize - 1 && y < texSize - 1) d = Math.min(d, dist[i + texSize + 1] + 1.414);
        if (x > 0 && y < texSize - 1) d = Math.min(d, dist[i + texSize - 1] + 1.414);
        dist[i] = d;
      }
    }

    const maxDistTexels = 11.5;
    for (let i = 0; i < texSize * texSize; i++) {
      const sdfNorm = clamp(dist[i] / maxDistTexels, 0, 1);
      const waterDepth = clamp(-depthGrid[i] / 1.85, 0, 1);
      const shallowMask = smoothstep(0.0, 0.55, 1.0 - sdfNorm);
      const o = i * 4;
      data[o] = Math.round(sdfNorm * 255);
      data[o + 1] = Math.round(waterDepth * 255);
      data[o + 2] = Math.round(shallowMask * 255);
      data[o + 3] = 255;
    }

    return data;
  }
}
