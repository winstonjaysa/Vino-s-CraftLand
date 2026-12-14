import { WorldState } from '../core/WorldState';
import {
  ArchitectureLayout,
  BridgeDescriptor,
  BuildingDescriptor,
  BuildingKind,
  CellContent,
  PierDescriptor,
  PropDescriptor,
  RockDescriptor,
  TreeDescriptor,
  WaterfallDescriptor,
} from '../core/types';
import { hash2D } from '../core/noise';

const DIRS_4: [number, number, number][] = [
  [0, -1, 1], // N
  [1, 0, 2],  // E
  [0, 1, 4],  // S
  [-1, 0, 8], // W
];

export function solveArchitectureLayout(world: WorldState): ArchitectureLayout {
  const buildings: BuildingDescriptor[] = [];
  const bridges: BridgeDescriptor[] = [];
  const piers: PierDescriptor[] = [];
  const trees: TreeDescriptor[] = [];
  const rocks: RockDescriptor[] = [];
  const props: PropDescriptor[] = [];
  const waterfalls: WaterfallDescriptor[] = [];

  const visitedBridgeWater = new Uint8Array(world.size * world.size);
  const autoFountainClaimed = new Uint8Array(world.size * world.size);

  // 1. Detect water-crossing road spans and emit gracefully arched bridges
  for (let gz = 0; gz < world.size; gz++) {
    for (let gx = 0; gx < world.size; gx++) {
      const idx = world.idx(gx, gz);
      if (visitedBridgeWater[idx]) continue;
      if (world.content[idx] !== CellContent.Road) continue;
      if (!world.isWater(gx, gz)) continue;

      // Determine whether this bridge runs horizontally (x) or vertically (z)
      // Consider both adjacent road cells and adjacent land shores so single-cell island bridges orient cleanly
      const roadW = world.inBounds(gx - 1, gz) && world.content[world.idx(gx - 1, gz)] === CellContent.Road;
      const roadE = world.inBounds(gx + 1, gz) && world.content[world.idx(gx + 1, gz)] === CellContent.Road;
      const roadN = world.inBounds(gx, gz - 1) && world.content[world.idx(gx, gz - 1)] === CellContent.Road;
      const roadS = world.inBounds(gx, gz + 1) && world.content[world.idx(gx, gz + 1)] === CellContent.Road;

      const landW = world.inBounds(gx - 1, gz) && world.isLand(gx - 1, gz);
      const landE = world.inBounds(gx + 1, gz) && world.isLand(gx + 1, gz);
      const landN = world.inBounds(gx, gz - 1) && world.isLand(gx, gz - 1);
      const landS = world.inBounds(gx, gz + 1) && world.isLand(gx, gz + 1);

      const horizScore = (roadW ? 2 : 0) + (roadE ? 2 : 0) + (landW ? 1 : 0) + (landE ? 1 : 0);
      const vertScore = (roadN ? 2 : 0) + (roadS ? 2 : 0) + (landN ? 1 : 0) + (landS ? 1 : 0);
      const axis: 'x' | 'z' = horizScore >= vertScore ? 'x' : 'z';

      const dx = axis === 'x' ? 1 : 0;
      const dz = axis === 'z' ? 1 : 0;

      // Walk backwards to the start of the contiguous water-road span
      let sx = gx;
      let sz = gz;
      while (
        world.inBounds(sx - dx, sz - dz) &&
        world.content[world.idx(sx - dx, sz - dz)] === CellContent.Road &&
        world.isWater(sx - dx, sz - dz)
      ) {
        sx -= dx;
        sz -= dz;
      }

      // Walk forward to collect the full span (cap at 6 cells per arched bridge)
      let span = 0;
      let ex = sx;
      let ez = sz;
      while (
        span < 6 &&
        world.inBounds(ex, ez) &&
        world.content[world.idx(ex, ez)] === CellContent.Road &&
        world.isWater(ex, ez)
      ) {
        visitedBridgeWater[world.idx(ex, ez)] = 1;
        ex += dx;
        ez += dz;
        span++;
      }

      // Compute world center of the bridge span
      const pStart = world.cellToWorld(sx, sz);
      const pEnd = world.cellToWorld(ex - dx, ez - dz);
      const cx = (pStart.x + pEnd.x) * 0.5;
      const cz = (pStart.z + pEnd.z) * 0.5;

      // Check if nearby castles exist -> build arched stone bridge instead of timber
      let nearCastle = false;
      for (let oy = -2; oy <= 2; oy++) {
        for (let ox = -2; ox <= 2; ox++) {
          const nx = sx + ox;
          const nz = sz + oy;
          if (world.inBounds(nx, nz) && world.isCastleContent(world.content[world.idx(nx, nz)])) {
            nearCastle = true;
          }
        }
      }

      bridges.push({
        id: `bridge_${sx}_${sz}_${axis}_${span}`,
        gx: sx,
        gz: sz,
        x: cx,
        y: 0.08,
        z: cz,
        axis,
        span,
        isStone: nearCastle,
        seed: world.getCellSeed(sx, sz),
      });
    }
  }

  // 2. Auto-spawn carved limestone fountain on 2x2 cobblestone squares surrounded by buildings
  for (let gz = 1; gz < world.size - 2; gz++) {
    for (let gx = 1; gx < world.size - 2; gx++) {
      if (
        world.content[world.idx(gx, gz)] === CellContent.Road &&
        world.content[world.idx(gx + 1, gz)] === CellContent.Road &&
        world.content[world.idx(gx, gz + 1)] === CellContent.Road &&
        world.content[world.idx(gx + 1, gz + 1)] === CellContent.Road &&
        world.isLand(gx, gz) &&
        world.isLand(gx + 1, gz) &&
        world.isLand(gx, gz + 1) &&
        world.isLand(gx + 1, gz + 1) &&
        !autoFountainClaimed[world.idx(gx, gz)]
      ) {
        let surroundingBuildings = 0;
        for (let dz = -1; dz <= 2; dz++) {
          for (let dx = -1; dx <= 2; dx++) {
            if (dx >= 0 && dx <= 1 && dz >= 0 && dz <= 1) continue;
            const nx = gx + dx;
            const nz = gz + dz;
            if (world.inBounds(nx, nz) && world.isBuildingContent(world.content[world.idx(nx, nz)])) {
              surroundingBuildings++;
            }
          }
        }
        if (surroundingBuildings >= 3) {
          autoFountainClaimed[world.idx(gx, gz)] = 1;
          autoFountainClaimed[world.idx(gx + 1, gz)] = 1;
          autoFountainClaimed[world.idx(gx, gz + 1)] = 1;
          autoFountainClaimed[world.idx(gx + 1, gz + 1)] = 1;
          const p0 = world.cellToWorld(gx, gz);
          const p1 = world.cellToWorld(gx + 1, gz + 1);
          const fx = (p0.x + p1.x) * 0.5;
          const fz = (p0.z + p1.z) * 0.5;
          props.push({
            id: `autofountain_${gx}_${gz}`,
            gx,
            gz,
            x: fx,
            y: world.sampleHeight(fx, fz),
            z: fz,
            kind: 'fountain',
            rotation: 0,
            seed: world.getCellSeed(gx, gz),
          });
        }
      }
    }
  }

  // 3. Evaluate all cells for contextual buildings, piers, flora, rocks, props, and waterfalls
  for (let gz = 0; gz < world.size; gz++) {
    for (let gx = 0; gx < world.size; gx++) {
      const idx = world.idx(gx, gz);
      const content = world.content[idx];
      if (content === CellContent.Empty || content === CellContent.Road) continue;

      const { x, z } = world.cellToWorld(gx, gz);
      const h = world.sampleHeight(x, z);
      const seed = world.getCellSeed(gx, gz);

      // --- FLORA ---
      if (
        content === CellContent.TreeForest ||
        content === CellContent.TreePink ||
        content === CellContent.TreePine
      ) {
        if (h < 0.05) continue;
        const kind =
          content === CellContent.TreePine
            ? 'pine'
            : content === CellContent.TreePink
            ? 'pink'
            : 'forest';
        // Slight organic jitter within cell so groves never look grid-aligned
        const jx = (hash2D(gx, gz, world.seed + 13) - 0.5) * world.cellSize * 0.34;
        const jz = (hash2D(gx, gz, world.seed + 29) - 0.5) * world.cellSize * 0.34;
        const tx = x + jx;
        const tz = z + jz;
        const ty = world.sampleHeight(tx, tz);
        trees.push({
          id: `tree_${gx}_${gz}_${kind}`,
          gx,
          gz,
          x: tx,
          y: ty,
          z: tz,
          kind,
          scale: 0.85 + hash2D(gx, gz, world.seed + 47) * 0.42,
          rotation: seed * Math.PI * 2,
          seed,
        });
        continue;
      }

      // --- ROCKS & SPRINGS / WATERFALLS ---
      if (content === CellContent.Rock || content === CellContent.Spring) {
        if (h < -0.1) continue;
        const isSpring = content === CellContent.Spring;
        rocks.push({
          id: `rock_${gx}_${gz}_${isSpring ? 's' : 'r'}`,
          gx,
          gz,
          x,
          y: h,
          z,
          scale: 0.88 + seed * 0.36,
          rotation: seed * Math.PI * 2,
          seed,
          isSpring,
        });

        // If this is a mountain spring bordering a cliff drop, emit a cascading waterfall ribbon!
        if (isSpring) {
          let bestDrop = 0.85;
          let bestDirX = 0;
          let bestDirZ = 0;
          let bestBottomY = 0;

          for (const [dx, dz] of DIRS_4) {
            const nx = gx + dx;
            const nz = gz + dz;
            if (!world.inBounds(nx, nz)) continue;
            const np = world.cellToWorld(nx, nz);
            const nh = Math.max(0.0, world.sampleHeight(np.x, np.z));
            const drop = h - nh;
            if (drop > bestDrop) {
              bestDrop = drop;
              bestDirX = dx;
              bestDirZ = dz;
              bestBottomY = nh;
            }
          }

          if (bestDirX !== 0 || bestDirZ !== 0) {
            const topOffset = world.cellSize * 0.34;
            const botOffset = world.cellSize * 1.12;
            waterfalls.push({
              id: `wf_${gx}_${gz}_${bestDirX}_${bestDirZ}`,
              gx,
              gz,
              topX: x + bestDirX * topOffset,
              topY: h + 0.08,
              topZ: z + bestDirZ * topOffset,
              bottomX: x + bestDirX * botOffset,
              bottomY: bestBottomY,
              bottomZ: z + bestDirZ * botOffset,
              dirX: bestDirX,
              dirZ: bestDirZ,
              width: 0.78,
            });
          }
        }
        continue;
      }

      // --- GARDEN & TOWN PROPS ---
      if (
        content === CellContent.PropGazebo ||
        content === CellContent.PropFountain ||
        content === CellContent.PropFlowers
      ) {
        if (h < 0.08) continue;
        const kind =
          content === CellContent.PropGazebo
            ? 'gazebo'
            : content === CellContent.PropFountain
            ? 'fountain'
            : 'flowers';
        props.push({
          id: `prop_${gx}_${gz}_${kind}`,
          gx,
          gz,
          x,
          y: h,
          z,
          kind,
          rotation: Math.floor(seed * 4) * (Math.PI / 2),
          seed,
        });
        continue;
      }

      // --- VILLAGE BUILDINGS (TIER 1 & TIER 2 + EMERGENT CHURCH/WINDMILL + AUTO PIERS) ---
      if (world.isVillageContent(content)) {
        if (h < -0.25) continue;

        let villageNeighbors = 0;
        let roadNeighbors = 0;
        let roadDirRot = -1;
        let waterDirX = 0;
        let waterDirZ = 0;
        let hasWaterNeighbor = false;

        for (const [dx, dz] of DIRS_4) {
          const nx = gx + dx;
          const nz = gz + dz;
          if (!world.inBounds(nx, nz)) continue;
          const nc = world.content[world.idx(nx, nz)];
          if (world.isVillageContent(nc)) villageNeighbors++;
          if (nc === CellContent.Road) {
            roadNeighbors++;
            if (roadDirRot < 0) {
              roadDirRot = Math.atan2(dx, dz);
            }
          }
          if (world.isWater(nx, nz) && nc !== CellContent.Road) {
            hasWaterNeighbor = true;
            waterDirX = dx;
            waterDirZ = dz;
          }
        }

        // Count surrounding open grassy meadow tiles in 3x3 ring for emergent Windmill detection
        let openMeadowNeighbors = 0;
        for (let oz = -1; oz <= 1; oz++) {
          for (let ox = -1; ox <= 1; ox++) {
            if (ox === 0 && oz === 0) continue;
            const nx = gx + ox;
            const nz = gz + oz;
            if (!world.inBounds(nx, nz)) continue;
            const nIdx = world.idx(nx, nz);
            if (world.content[nIdx] === CellContent.Empty && world.elevation[nIdx] > 0.35) {
              openMeadowNeighbors++;
            }
          }
        }

        // Avoid spawning duplicate churches right next to each other
        const hasNearbyChurch = buildings.some(
          (b) => b.kind === 'village_church' && Math.hypot(b.gx - gx, b.gz - gz) < 4.5
        );

        // Determine architectural tier from neighborhood context + player sub-variant
        let kind: BuildingKind = 'shack';
        let stories = 1;
        let roofTone = 3; // mossy shingle

        if (
          !hasNearbyChurch &&
          !hasWaterNeighbor &&
          content !== CellContent.VillageHarbor &&
          (roadNeighbors >= 3 || (roadNeighbors >= 2 && villageNeighbors <= 1 && seed > 0.35))
        ) {
          // Emergent upgrade: house ringed/flanked by village roads evolves into a storybook Village Church with spire!
          kind = 'village_church';
          stories = 3;
          roofTone = 0; // slate blue spire
        } else if (
          content === CellContent.VillageAuto &&
          villageNeighbors === 0 &&
          !hasWaterNeighbor &&
          h >= 0.42 &&
          openMeadowNeighbors >= 6
        ) {
          // Emergent upgrade: lone house surrounded by open meadow evolves into a rotating Countryside Windmill!
          kind = 'village_windmill';
          stories = 3;
          roofTone = 1;
        } else if (content === CellContent.VillageHarbor && hasWaterNeighbor) {
          kind = villageNeighbors >= 1 ? 'tudor_small' : 'stilt_shack';
          stories = villageNeighbors >= 1 ? 2 : 1;
          roofTone = villageNeighbors >= 1 ? (seed > 0.5 ? 0 : 1) : 3;
        } else if (content === CellContent.VillageTudor || villageNeighbors >= 1) {
          if (villageNeighbors >= 3 || (villageNeighbors >= 2 && seed > 0.55)) {
            kind = seed > 0.62 ? 'tudor_tavern' : 'tudor_tall';
            stories = 3;
          } else {
            kind = 'tudor_small';
            stories = 2;
          }
          roofTone = seed > 0.45 ? 0 : 1; // slate blue or burgundy terracotta
        } else {
          kind = hasWaterNeighbor || h < 0.55 ? 'stilt_shack' : 'shack';
          stories = 1;
          roofTone = 3;
        }

        // Face road if adjacent, else face water bay, else deterministic orthogonal angle
        let rotation = Math.floor(seed * 4) * (Math.PI / 2);
        if (roadDirRot >= 0) {
          rotation = roadDirRot;
        } else if (hasWaterNeighbor) {
          rotation = Math.atan2(waterDirX, waterDirZ);
        }

        // Check slope drop below building to add cozy stone basement plinth if perched on hill
        let minNeighborH = h;
        for (const [dx, dz] of DIRS_4) {
          const np = world.cellToWorld(gx + dx, gz + dz);
          minNeighborH = Math.min(minNeighborH, world.sampleHeight(np.x, np.z));
        }
        const retainingDrop = Math.max(0, h - Math.max(-0.2, minNeighborH));

        buildings.push({
          id: `b_${gx}_${gz}_${kind}_${stories}`,
          gx,
          gz,
          x,
          y: Math.max(0.18, h),
          z,
          kind,
          rotation,
          roofTone,
          stories,
          seed,
          hasChimney:
            kind !== 'shack' &&
            kind !== 'village_church' &&
            kind !== 'village_windmill' &&
            seed > 0.25,
          hasSign: (kind === 'tudor_tavern' || (kind === 'tudor_tall' && roadDirRot >= 0)) && seed > 0.35,
          hasBanner: false,
          retainingDrop,
          wallMask: 0,
        });

        // Automatic waterfront timber pier extending into adjacent open sea!
        if (hasWaterNeighbor && (content === CellContent.VillageHarbor || seed > 0.32)) {
          piers.push({
            id: `pier_${gx}_${gz}_${waterDirX}_${waterDirZ}`,
            gx,
            gz,
            x: x + waterDirX * world.cellSize * 0.72,
            y: 0.24,
            z: z + waterDirZ * world.cellSize * 0.72,
            dirX: waterDirX,
            dirZ: waterDirZ,
            length: 1.55 + seed * 0.65,
            seed,
          });
        }
        continue;
      }

      // --- CASTLES, WATCHTOWERS, WALLS & GRAND PALACES (TIER 3 & TIER 4) ---
      if (world.isCastleContent(content)) {
        if (h < -0.1) continue;

        let wallMask = 0;
        let castleNeighbors = 0;
        let roadNeighbor = false;

        for (const [dx, dz, bit] of DIRS_4) {
          const nx = gx + dx;
          const nz = gz + dz;
          if (!world.inBounds(nx, nz)) continue;
          const nc = world.content[world.idx(nx, nz)];
          if (world.isCastleContent(nc)) {
            wallMask |= bit;
            castleNeighbors++;
          }
          if (nc === CellContent.Road) {
            roadNeighbor = true;
          }
        }

        // Check if part of a 2x2 contiguous castle cluster -> evolve into Tier 4 Grand Palace!
        const isIn2x2 =
          thisIsCastle2x2(world, gx, gz) ||
          thisIsCastle2x2(world, gx - 1, gz) ||
          thisIsCastle2x2(world, gx, gz - 1) ||
          thisIsCastle2x2(world, gx - 1, gz - 1);

        let kind: BuildingKind = 'castle_tower';
        let stories = 2;

        if (content === CellContent.CastleTower) {
          kind = 'castle_tower';
          stories = 3;
        } else if (content === CellContent.CastlePalace || isIn2x2) {
          kind = castleNeighbors >= 3 || content === CellContent.CastlePalace ? 'palace_keep' : 'palace_wing';
          stories = kind === 'palace_keep' ? 3 : 2;
        } else if (castleNeighbors === 0) {
          kind = 'castle_tower';
          stories = 3;
        } else if (roadNeighbor && (wallMask === 5 || wallMask === 10)) {
          kind = 'castle_gate';
          stories = 2;
        } else if (castleNeighbors === 2 && wallMask !== 5 && wallMask !== 10) {
          // Corner between two perpendicular walls -> automatic round bastion tower!
          kind = 'castle_tower';
          stories = 3;
        } else {
          kind = 'castle_wall';
          stories = 2;
        }

        // Compute cliff retaining drop for vaulted ivy-draped retaining arches
        let minNeighborH = h;
        for (const [dx, dz] of DIRS_4) {
          const np = world.cellToWorld(gx + dx, gz + dz);
          minNeighborH = Math.min(minNeighborH, world.sampleHeight(np.x, np.z));
        }
        const retainingDrop = Math.max(0, h - Math.max(-0.4, minNeighborH));

        const rotation =
          kind === 'castle_gate' && wallMask === 5
            ? Math.PI / 2
            : Math.floor(seed * 4) * (Math.PI / 2);

        buildings.push({
          id: `c_${gx}_${gz}_${kind}_${wallMask}`,
          gx,
          gz,
          x,
          y: Math.max(0.25, h),
          z,
          kind,
          rotation,
          roofTone: 2, // rose terracotta palace roof
          stories,
          seed,
          hasChimney: false,
          hasSign: false,
          hasBanner: kind === 'palace_keep' || kind === 'palace_wing' || (kind === 'castle_tower' && seed > 0.45),
          retainingDrop,
          wallMask,
        });
      }
    }
  }

  return {
    buildings,
    bridges,
    piers,
    trees,
    rocks,
    props,
    waterfalls,
  };
}

function thisIsCastle2x2(world: WorldState, gx: number, gz: number): boolean {
  if (!world.inBounds(gx, gz) || !world.inBounds(gx + 1, gz + 1)) return false;
  return (
    world.isCastleContent(world.content[world.idx(gx, gz)]) &&
    world.isCastleContent(world.content[world.idx(gx + 1, gz)]) &&
    world.isCastleContent(world.content[world.idx(gx, gz + 1)]) &&
    world.isCastleContent(world.content[world.idx(gx + 1, gz + 1)])
  );
}
