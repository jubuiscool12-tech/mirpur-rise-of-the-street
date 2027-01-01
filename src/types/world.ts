export type ThemeId = 'day' | 'market' | 'dusk';

export type MovementMode = 'vehicle' | 'foot';

export type CameraMode = 'chase' | 'first';

export type RoadKind = 'main' | 'lane';

export type BuildingKind =
  | 'commercial'
  | 'civic'
  | 'apartments'
  | 'residential'
  | 'industrial'
  | 'generic';

export type DhakaZoneId =
  | 'mirpur-1216'
  | 'mirpur-10'
  | 'mirpur-11'
  | 'benaroshi-jutpotti'
  | 'bou-bazar'
  | 'paris-road'
  | 'mirpur-13'
  | 'mirpur-14'
  | 'mirpur-1'
  | 'sangshad-bhaban';

export interface DhakaZoneConfig {
  id: DhakaZoneId;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
  radiusM: number;
  isLocalDataset?: boolean;
}

export interface PointXZ {
  x: number;
  z: number;
}

export type FeatureKind =
  | 'hospital'
  | 'school'
  | 'tin_shed'
  | 'residential_apt'
  | 'commercial'
  | 'canal_water'
  | 'bridge'
  | 'road_main'
  | 'road_lane'
  | 'park';

export type StructureKind =
  | 'hospital'
  | 'school'
  | 'mosque'
  | 'church'
  | 'market'
  | 'civic'
  | 'tin_shed';

export type BuildingMaterialKind =
  | 'metal'
  | 'tin'
  | 'corrugated'
  | 'concrete'
  | 'brick'
  | 'plaster';

export interface RoadData {
  id: number;
  osmId?: string;
  kind: RoadKind;
  featureKind?: FeatureKind;
  highwayType: string;
  name?: string;
  isBridge?: boolean;
  points: PointXZ[];
  width: number;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface BuildingData {
  id: number;
  osmId?: string;
  kind: BuildingKind;
  featureKind?: FeatureKind;
  structureKind?: StructureKind;
  material?: BuildingMaterialKind;
  buildingMaterial?: string;
  isTinShed?: boolean;
  buildingType: string;
  name?: string;
  nameBn?: string;
  nameEn?: string;
  address?: string;
  amenity?: string;
  waterway?: string;
  natural?: string;
  landuse?: string;
  phone?: string;
  openingHours?: string;
  levels?: number;
  isFeaturedLandmark?: boolean;
  landmarkOrder?: number;
  ring: PointXZ[];
  centroid: PointXZ;
  height: number;
  variant: number;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface WaterFeatureData {
  id: number;
  osmId?: string;
  name?: string;
  waterType: string;
  waterway?: string;
  natural?: string;
  landuse?: string;
  ring: PointXZ[]; // Closed polygon in XZ (converted from line ribbon if waterway=canal|river|stream)
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface BridgeFeatureData {
  id: number;
  osmId?: string;
  name?: string;
  ring: PointXZ[]; // Closed deck polygon in XZ
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface ParkFeatureData {
  id: number;
  osmId?: string;
  name?: string;
  landuse?: string;
  natural?: string;
  ring: PointXZ[];
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

export interface TreeSpot {
  x: number;
  z: number;
  scale: number;
  rotation: number;
}

export interface CollisionCell {
  buildings: number[];
}

export interface WorldBounds {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  width: number;
  depth: number;
}

export interface ZoneDatasetStats {
  totalBuildings: number;
  namedBuildings: number;
  unnamedBuildings: number;
  featuredLandmarks: number;
  totalRoads: number;
  buildingTypeCounts: Record<string, number>;
  unnamedCategoryCounts: Record<string, number>;
  roadTypeCounts: Record<string, number>;
  featureKindCounts: Record<string, number>;
}

export interface ResolvedLandmark {
  order: number;
  osmId: string;
  buildingId: number;
  x: number;
  z: number;
  arrivalX: number;
  arrivalZ: number;
  arrivalHeading: number;
  height: number;
  buildingType: string;
}

export interface ZoneWorldData {
  zone: DhakaZoneConfig;
  source: 'local-geojson' | 'overpass' | 'fallback';
  roads: RoadData[];
  buildings: BuildingData[];
  waters: WaterFeatureData[];
  bridges: BridgeFeatureData[];
  parks: ParkFeatureData[];
  trees: TreeSpot[];
  bounds: WorldBounds;
  cellSize: number;
  gridCols: number;
  gridRows: number;
  collisionGrid: Array<CollisionCell | null>;
  spawnPoint: PointXZ;
  datasetStats: ZoneDatasetStats;
  resolvedLandmarks: ResolvedLandmark[];
}

export interface Player3DState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  grounded: boolean;
  heading: number;
  camYaw: number;
  steerAngle: number;
  speed: number;
  radius: number;
  stridePhase: number;
  wheelSpin: number;
  stamina: number;
  health: number;
  sprinting: boolean;
  colliding: boolean;
}

export interface ParkedVehicleState {
  x: number;
  z: number;
  heading: number;
  steerAngle: number;
  wheelSpin: number;
}
