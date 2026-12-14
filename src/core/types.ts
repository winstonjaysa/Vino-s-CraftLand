export type ToolId =
  | 'terrain'
  | 'flora'
  | 'village'
  | 'road'
  | 'castle'
  | 'rock'
  | 'prop'
  | 'eraser';

export type TerrainVariant = 'grass' | 'dirt' | 'stone';
export type FloraVariant = 'forest' | 'pink' | 'pine';
export type VillageVariant = 'auto' | 'tudor' | 'harbor';
export type CastleVariant = 'auto' | 'tower' | 'palace';
export type RockVariant = 'boulder' | 'spring';
export type PropVariant = 'gazebo' | 'fountain' | 'flowers';

export type TimePreset = 'morning' | 'midday' | 'sunset' | 'twilight';
export type InteractionMode = 'paint' | 'look';
export type LookDragAction = 'orbit' | 'pan';

export interface ToolSelection {
  tool: ToolId;
  terrainVariant: TerrainVariant;
  floraVariant: FloraVariant;
  villageVariant: VillageVariant;
  castleVariant: CastleVariant;
  rockVariant: RockVariant;
  propVariant: PropVariant;
}

export const enum SurfaceType {
  Grass = 0,
  Dirt = 1,
  Stone = 2,
  RoadDirt = 3,
  RoadCobble = 4,
}

export const enum CellContent {
  Empty = 0,
  TreeForest = 1,
  TreePink = 2,
  TreePine = 3,
  VillageAuto = 4,
  VillageTudor = 5,
  VillageHarbor = 6,
  CastleAuto = 7,
  CastleTower = 8,
  CastlePalace = 9,
  Road = 10,
  Rock = 11,
  Spring = 12,
  PropGazebo = 13,
  PropFountain = 14,
  PropFlowers = 15,
}

export interface WorldSnapshot {
  elevation: Float32Array;
  surface: Uint8Array;
  content: Uint8Array;
}

export interface SerializedWorld {
  version: number;
  seed: number;
  gridSize: number;
  timeOfDay: number;
  elevation: number[];
  surface: number[];
  content: number[];
}

export type BuildingKind =
  | 'shack'
  | 'stilt_shack'
  | 'tudor_small'
  | 'tudor_tall'
  | 'tudor_tavern'
  | 'village_church'
  | 'village_windmill'
  | 'castle_wall'
  | 'castle_tower'
  | 'castle_gate'
  | 'palace_wing'
  | 'palace_keep';

export interface BuildingDescriptor {
  id: string;
  gx: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  kind: BuildingKind;
  rotation: number;
  roofTone: number; // 0 = slate blue, 1 = burgundy, 2 = rose terracotta, 3 = mossy thatch
  stories: number;
  seed: number;
  hasChimney: boolean;
  hasSign: boolean;
  hasBanner: boolean;
  retainingDrop: number;
  wallMask: number; // bitmask N=1, E=2, S=4, W=8
}

export interface BridgeDescriptor {
  id: string;
  gx: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  axis: 'x' | 'z';
  span: number;
  isStone: boolean;
  seed: number;
}

export interface PierDescriptor {
  id: string;
  gx: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  length: number;
  seed: number;
}

export interface TreeDescriptor {
  id: string;
  gx: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  kind: FloraVariant;
  scale: number;
  rotation: number;
  seed: number;
}

export interface RockDescriptor {
  id: string;
  gx: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotation: number;
  seed: number;
  isSpring: boolean;
}

export interface PropDescriptor {
  id: string;
  gx: number;
  gz: number;
  x: number;
  y: number;
  z: number;
  kind: 'gazebo' | 'fountain' | 'flowers';
  rotation: number;
  seed: number;
}

export interface WaterfallDescriptor {
  id: string;
  gx: number;
  gz: number;
  topX: number;
  topY: number;
  topZ: number;
  bottomX: number;
  bottomY: number;
  bottomZ: number;
  dirX: number;
  dirZ: number;
  width: number;
}

export interface ArchitectureLayout {
  buildings: BuildingDescriptor[];
  bridges: BridgeDescriptor[];
  piers: PierDescriptor[];
  trees: TreeDescriptor[];
  rocks: RockDescriptor[];
  props: PropDescriptor[];
  waterfalls: WaterfallDescriptor[];
}
