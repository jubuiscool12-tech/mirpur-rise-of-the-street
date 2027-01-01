import { buildFallbackZoneGeometry } from '../data/dhakaZones';
import { FEATURED_1216_LANDMARKS } from '../data/mirpur1216Catalog';
import {
  MIRPUR_1216_GEOJSON_URL,
  parseMirpur1216GeoJson,
  type GeoJsonFeatureCollection,
} from './mirpur1216GeoJson';
import {
  classifyBuildingFeature,
  classifyFeatureKind,
  classifyRoadTags,
  isBridgeTags,
  isParkTags,
  isWaterTags,
  parseBuildingMaterial,
} from './osmClassifier';
import type {
  BridgeFeatureData,
  BuildingData,
  CollisionCell,
  DhakaZoneConfig,
  DhakaZoneId,
  ParkFeatureData,
  PointXZ,
  ResolvedLandmark,
  RoadData,
  TreeSpot,
  WaterFeatureData,
  ZoneDatasetStats,
  ZoneWorldData,
} from '../types/world';

export { classifyFeatureKind, parseBuildingMaterial };

interface OverpassGeomNode {
  lat: number;
  lon: number;
}

interface OverpassMember {
  type: string;
  role?: string;
  geometry?: OverpassGeomNode[];
}

interface OverpassElement {
  type: string;
  id: number;
  tags?: Record<string, string>;
  geometry?: OverpassGeomNode[];
  members?: OverpassMember[];
}

interface OverpassResponse {
  elements?: OverpassElement[];
}

const COLLISION_CELL_SIZE = 44;

// Primary + mirror endpoints for live OpenStreetMap Overpass API
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const zoneCache = new Map<DhakaZoneId, ZoneWorldData>();

function lineToRibbonPolygon(pts: PointXZ[], halfWidth: number): PointXZ[] {
  const left: PointXZ[] = [];
  const right: PointXZ[] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    left.push({ x: pts[i].x + nx * halfWidth, z: pts[i].z + nz * halfWidth });
    right.push({ x: pts[i].x - nx * halfWidth, z: pts[i].z - nz * halfWidth });
  }
  return [...left, ...right.reverse()];
}

function computePolygonMetrics(ring: PointXZ[]): {
  centroid: PointXZ;
  area: number;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
} {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let signedArea = 0;
  let cx = 0;
  let cz = 0;

  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p0 = ring[i];
    const p1 = ring[(i + 1) % n];
    if (p0.x < minX) minX = p0.x;
    if (p0.z < minZ) minZ = p0.z;
    if (p0.x > maxX) maxX = p0.x;
    if (p0.z > maxZ) maxZ = p0.z;

    const cross = p0.x * p1.z - p1.x * p0.z;
    signedArea += cross;
    cx += (p0.x + p1.x) * cross;
    cz += (p0.z + p1.z) * cross;
  }

  signedArea *= 0.5;
  const absArea = Math.abs(signedArea);
  if (absArea < 1e-4) {
    return {
      centroid: { x: (minX + maxX) * 0.5, z: (minZ + maxZ) * 0.5 },
      area: 0,
      minX,
      minZ,
      maxX,
      maxZ,
    };
  }

  return {
    centroid: { x: cx / (6 * signedArea), z: cz / (6 * signedArea) },
    area: absArea,
    minX,
    minZ,
    maxX,
    maxZ,
  };
}

export function pointInPolygonXZ(
  px: number,
  pz: number,
  ring: PointXZ[]
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect =
      zi > pz !== zj > pz &&
      px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function distanceToPolygonSquaredXZ(
  px: number,
  pz: number,
  ring: PointXZ[]
): number {
  if (pointInPolygonXZ(px, pz, ring)) return 0;
  let minDistSq = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const wx = px - a.x;
    const wz = pz - a.z;
    const lenSq = vx * vx + vz * vz;
    const t =
      lenSq > 1e-8 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
    const cx = a.x + vx * t;
    const cz = a.z + vz * t;
    const dx = px - cx;
    const dz = pz - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) minDistSq = dSq;
  }
  return minDistSq;
}

function closestRoadPointXZ(
  px: number,
  pz: number,
  road: RoadData
): { dist: number; nx: number; nz: number; cx: number; cz: number } {
  let bestDist = Infinity;
  let bestNx = 0;
  let bestNz = 0;
  let bestCx = px;
  let bestCz = pz;

  for (let k = 0; k < road.points.length - 1; k++) {
    const pA = road.points[k];
    const pB = road.points[k + 1];
    const vx = pB.x - pA.x;
    const vz = pB.z - pA.z;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-6) continue;
    const t = Math.max(
      0,
      Math.min(1, ((px - pA.x) * vx + (pz - pA.z) * vz) / lenSq)
    );
    const cx = pA.x + vx * t;
    const cz = pA.z + vz * t;
    const dx = px - cx;
    const dz = pz - cz;
    const d = Math.hypot(dx, dz);
    if (d < bestDist) {
      bestDist = d;
      bestCx = cx;
      bestCz = cz;
      if (d > 1e-4) {
        bestNx = dx / d;
        bestNz = dz / d;
      } else {
        const segLen = Math.sqrt(lenSq);
        bestNx = -vz / segLen;
        bestNz = vx / segLen;
      }
    }
  }

  return { dist: bestDist, nx: bestNx, nz: bestNz, cx: bestCx, cz: bestCz };
}

/**
 * Keeps every building on its true block while cleanly pushing and boundary-clamping
 * any polygon whose vertices intrude onto a road carriageway so NO buildings stand
 * in the middle of roads.
 */
function enforceBuildingRoadClearance(
  buildings: BuildingData[],
  roads: RoadData[]
): BuildingData[] {
  const cleaned: BuildingData[] = [];

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const nearbyRoads: RoadData[] = [];
    for (let rIdx = 0; rIdx < roads.length; rIdx++) {
      const road = roads[rIdx];
      const pad = road.width * 0.5 + 16.0;
      if (
        b.maxX < road.minX - pad ||
        b.minX > road.maxX + pad ||
        b.maxZ < road.minZ - pad ||
        b.minZ > road.maxZ + pad
      ) {
        continue;
      }
      nearbyRoads.push(road);
    }

    if (nearbyRoads.length > 0) {
      const isProtected =
        b.isFeaturedLandmark ||
        Boolean(b.name) ||
        Boolean(b.structureKind) ||
        b.featureKind === 'hospital' ||
        b.featureKind === 'school' ||
        b.featureKind === 'tin_shed';

      // Pass 1: Iterative translation away from deepest overlapping road (up to 16m total)
      let totalShift = 0;
      for (let iter = 0; iter < 5 && totalShift < 16.0; iter++) {
        let worstPen = 0;
        let pushNx = 0;
        let pushNz = 0;

        for (const road of nearbyRoads) {
          const halfClear =
            road.width * 0.5 + (road.kind === 'main' ? 1.5 : 0.9);
          for (let vIdx = 0; vIdx < b.ring.length; vIdx++) {
            const pt = b.ring[vIdx];
            const hit = closestRoadPointXZ(pt.x, pt.z, road);
            const pen = halfClear - hit.dist;
            if (pen > worstPen) {
              worstPen = pen;
              const cHit = closestRoadPointXZ(b.centroid.x, b.centroid.z, road);
              if (cHit.dist > 0.15) {
                pushNx = cHit.nx;
                pushNz = cHit.nz;
              } else {
                pushNx = hit.nx;
                pushNz = hit.nz;
              }
            }
          }
        }

        if (worstPen <= 0.05) break;
        const step = Math.min(worstPen + 0.08, 16.0 - totalShift);
        const fx = pushNx * step;
        const fz = pushNz * step;
        for (let vIdx = 0; vIdx < b.ring.length; vIdx++) {
          b.ring[vIdx].x += fx;
          b.ring[vIdx].z += fz;
        }
        b.centroid.x += fx;
        b.centroid.z += fz;
        totalShift += step;
      }

      // Pass 2: Project any remaining intruding vertices cleanly onto road shoulder boundary
      // (handles corner buildings sandwiched between two intersecting or parallel roads)
      for (let pass = 0; pass < 3; pass++) {
        let adjusted = false;
        for (const road of nearbyRoads) {
          const halfClear =
            road.width * 0.5 + (road.kind === 'main' ? 1.35 : 0.8);
          for (let vIdx = 0; vIdx < b.ring.length; vIdx++) {
            const pt = b.ring[vIdx];
            const hit = closestRoadPointXZ(pt.x, pt.z, road);
            if (hit.dist < halfClear) {
              pt.x = hit.cx + hit.nx * halfClear;
              pt.z = hit.cz + hit.nz * halfClear;
              adjusted = true;
            }
          }
        }
        if (!adjusted) break;
      }

      const m = computePolygonMetrics(b.ring);
      b.centroid = m.centroid;
      b.minX = m.minX;
      b.minZ = m.minZ;
      b.maxX = m.maxX;
      b.maxZ = m.maxZ;

      // Drop unresolvable road-straddling slivers or degenerate compressed footprints
      if (!isProtected) {
        if (m.area < 8.5) continue;
        let stuckInRoad = false;
        for (const road of nearbyRoads) {
          const core = road.width * 0.48;
          const hit = closestRoadPointXZ(b.centroid.x, b.centroid.z, road);
          if (hit.dist < core) {
            stuckInRoad = true;
            break;
          }
        }
        if (stuckInRoad) continue;
      }
    }

    b.id = cleaned.length;
    cleaned.push(b);
  }

  return cleaned;
}

function computeDatasetStats(
  buildings: BuildingData[],
  roads: RoadData[],
  waters: WaterFeatureData[],
  bridges: BridgeFeatureData[],
  parks: ParkFeatureData[]
): ZoneDatasetStats {
  const buildingTypeCounts: Record<string, number> = {};
  const unnamedCategoryCounts: Record<string, number> = {};
  const roadTypeCounts: Record<string, number> = {};
  const featureKindCounts: Record<string, number> = {};
  let namedBuildings = 0;
  let unnamedBuildings = 0;
  let featuredLandmarks = 0;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const bt = b.buildingType || 'yes';
    buildingTypeCounts[bt] = (buildingTypeCounts[bt] || 0) + 1;
    const fk = b.featureKind || 'residential_apt';
    featureKindCounts[fk] = (featureKindCounts[fk] || 0) + 1;
    if (b.isFeaturedLandmark) featuredLandmarks++;
    if (b.name || b.nameBn || b.nameEn) {
      namedBuildings++;
    } else {
      unnamedBuildings++;
      unnamedCategoryCounts[bt] = (unnamedCategoryCounts[bt] || 0) + 1;
    }
  }

  for (let i = 0; i < roads.length; i++) {
    const rt = roads[i].highwayType || 'residential';
    roadTypeCounts[rt] = (roadTypeCounts[rt] || 0) + 1;
    const fk = roads[i].featureKind || (roads[i].kind === 'main' ? 'road_main' : 'road_lane');
    featureKindCounts[fk] = (featureKindCounts[fk] || 0) + 1;
  }
  if (waters.length > 0) featureKindCounts.canal_water = waters.length;
  if (bridges.length > 0) featureKindCounts.bridge = bridges.length;
  if (parks.length > 0) featureKindCounts.park = parks.length;

  return {
    totalBuildings: buildings.length,
    namedBuildings,
    unnamedBuildings,
    featuredLandmarks,
    totalRoads: roads.length,
    buildingTypeCounts,
    unnamedCategoryCounts,
    roadTypeCounts,
    featureKindCounts,
  };
}

export function finalizeZoneWorld(
  zone: DhakaZoneConfig,
  source: 'local-geojson' | 'overpass' | 'fallback',
  roads: RoadData[],
  rawBuildings: BuildingData[],
  trees: TreeSpot[],
  waters: WaterFeatureData[] = [],
  bridges: BridgeFeatureData[] = [],
  parks: ParkFeatureData[] = []
): ZoneWorldData {
  const buildings = enforceBuildingRoadClearance(rawBuildings, roads);

  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;

  const expand = (x0: number, z0: number, x1: number, z1: number) => {
    if (x0 < minX) minX = x0;
    if (z0 < minZ) minZ = z0;
    if (x1 > maxX) maxX = x1;
    if (z1 > maxZ) maxZ = z1;
  };

  for (const r of roads) expand(r.minX, r.minZ, r.maxX, r.maxZ);
  for (const b of buildings) expand(b.minX, b.minZ, b.maxX, b.maxZ);
  for (const w of waters) expand(w.minX, w.minZ, w.maxX, w.maxZ);
  for (const p of parks) expand(p.minX, p.minZ, p.maxX, p.maxZ);

  if (!Number.isFinite(minX)) {
    minX = -420;
    minZ = -420;
    maxX = 420;
    maxZ = 420;
  }

  const margin = 45;
  minX -= margin;
  minZ -= margin;
  maxX += margin;
  maxZ += margin;

  const width = maxX - minX;
  const depth = maxZ - minZ;
  const gridCols = Math.max(1, Math.ceil(width / COLLISION_CELL_SIZE));
  const gridRows = Math.max(1, Math.ceil(depth / COLLISION_CELL_SIZE));
  const collisionGrid: Array<CollisionCell | null> = new Array(
    gridCols * gridRows
  ).fill(null);

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const c0 = Math.max(0, Math.floor((b.minX - minX) / COLLISION_CELL_SIZE));
    const c1 = Math.min(
      gridCols - 1,
      Math.floor((b.maxX - minX) / COLLISION_CELL_SIZE)
    );
    const r0 = Math.max(0, Math.floor((b.minZ - minZ) / COLLISION_CELL_SIZE));
    const r1 = Math.min(
      gridRows - 1,
      Math.floor((b.maxZ - minZ) / COLLISION_CELL_SIZE)
    );

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const idx = r * gridCols + c;
        let cell = collisionGrid[idx];
        if (!cell) {
          cell = { buildings: [] };
          collisionGrid[idx] = cell;
        }
        cell.buildings.push(i);
      }
    }
  }

  const datasetStats = computeDatasetStats(
    buildings,
    roads,
    waters,
    bridges,
    parks
  );

  const world: ZoneWorldData = {
    zone,
    source,
    roads,
    buildings,
    waters,
    bridges,
    parks,
    trees,
    bounds: { minX, minZ, maxX, maxZ, width, depth },
    cellSize: COLLISION_CELL_SIZE,
    gridCols,
    gridRows,
    collisionGrid,
    spawnPoint: { x: 0, z: 0 },
    datasetStats,
    resolvedLandmarks: [],
  };

  // Resolve all 23 featured landmarks + safe arrival road points
  const resolved: ResolvedLandmark[] = [];
  for (const spec of FEATURED_1216_LANDMARKS) {
    const b = buildings.find(
      (item) =>
        item.osmId === spec.osmId || item.landmarkOrder === spec.order
    );
    if (!b) continue;
    const arrival = findSafeSpawnPointXZ(
      world,
      b.centroid.x,
      b.centroid.z,
      4.5
    );
    const arrivalHeading = Math.atan2(
      b.centroid.z - arrival.z,
      b.centroid.x - arrival.x
    );
    resolved.push({
      order: spec.order,
      osmId: spec.osmId,
      buildingId: b.id,
      x: b.centroid.x,
      z: b.centroid.z,
      arrivalX: arrival.x,
      arrivalZ: arrival.z,
      arrivalHeading,
      height: b.height,
      buildingType: b.buildingType,
    });
  }
  world.resolvedLandmarks = resolved;

  const udayonLandmark = resolved.find(
    (lm) => lm.osmId === 'way/374964367' || lm.order === 21
  );
  const udayonBuilding = !udayonLandmark
    ? buildings.find((b) => /uday[ao]n/i.test(b.nameEn || b.name || ''))
    : undefined;

  world.spawnPoint = udayonLandmark
    ? findSafeSpawnPointXZ(
        world,
        udayonLandmark.arrivalX,
        udayonLandmark.arrivalZ,
        5.0
      )
    : udayonBuilding
      ? findSafeSpawnPointXZ(
          world,
          udayonBuilding.centroid.x,
          udayonBuilding.centroid.z,
          5.0
        )
      : findSafeSpawnPointXZ(world, 0, 0, 5.0);
  return world;
}

export function isPointClearOfBuildingsXZ(
  world: ZoneWorldData,
  x: number,
  z: number,
  clearance: number
): boolean {
  const { minX, minZ } = world.bounds;
  const c0 = Math.max(0, Math.floor((x - clearance - minX) / world.cellSize));
  const c1 = Math.min(
    world.gridCols - 1,
    Math.floor((x + clearance - minX) / world.cellSize)
  );
  const r0 = Math.max(0, Math.floor((z - clearance - minZ) / world.cellSize));
  const r1 = Math.min(
    world.gridRows - 1,
    Math.floor((z + clearance - minZ) / world.cellSize)
  );
  const rSq = clearance * clearance;

  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      const cell = world.collisionGrid[r * world.gridCols + c];
      if (!cell) continue;
      for (let i = 0; i < cell.buildings.length; i++) {
        const b = world.buildings[cell.buildings[i]];
        if (
          x + clearance < b.minX ||
          x - clearance > b.maxX ||
          z + clearance < b.minZ ||
          z - clearance > b.maxZ
        ) {
          continue;
        }
        if (distanceToPolygonSquaredXZ(x, z, b.ring) < rSq) {
          return false;
        }
      }
    }
  }
  return true;
}

export function findSafeSpawnPointXZ(
  world: ZoneWorldData,
  targetX: number,
  targetZ: number,
  clearance: number
): PointXZ {
  const clampedX = Math.max(
    world.bounds.minX + 18,
    Math.min(world.bounds.maxX - 18, targetX)
  );
  const clampedZ = Math.max(
    world.bounds.minZ + 18,
    Math.min(world.bounds.maxZ - 18, targetZ)
  );

  let bestRoadPt: PointXZ | null = null;
  let bestRoadDistSq = Infinity;

  for (let i = 0; i < world.roads.length; i++) {
    const road = world.roads[i];
    for (let j = 0; j < road.points.length; j++) {
      const pt = road.points[j];
      const dSq = (pt.x - clampedX) ** 2 + (pt.z - clampedZ) ** 2;
      if (
        dSq < bestRoadDistSq &&
        isPointClearOfBuildingsXZ(world, pt.x, pt.z, clearance)
      ) {
        bestRoadDistSq = dSq;
        bestRoadPt = pt;
      }
    }
  }

  if (bestRoadPt && bestRoadDistSq < 180 * 180) {
    return { x: bestRoadPt.x, z: bestRoadPt.z };
  }

  if (isPointClearOfBuildingsXZ(world, clampedX, clampedZ, clearance)) {
    return { x: clampedX, z: clampedZ };
  }

  for (let rad = 8; rad <= 260; rad += 8) {
    for (let ang = 0; ang < Math.PI * 2; ang += Math.PI / 8) {
      const tx = clampedX + Math.cos(ang) * rad;
      const tz = clampedZ + Math.sin(ang) * rad;
      if (
        tx >= world.bounds.minX + 12 &&
        tx <= world.bounds.maxX - 12 &&
        tz >= world.bounds.minZ + 12 &&
        tz <= world.bounds.maxZ - 12 &&
        isPointClearOfBuildingsXZ(world, tx, tz, clearance)
      ) {
        return { x: tx, z: tz };
      }
    }
  }

  return bestRoadPt
    ? { x: bestRoadPt.x, z: bestRoadPt.z }
    : { x: clampedX, z: clampedZ };
}

function parseOverpassResponse(
  zone: DhakaZoneConfig,
  data: OverpassResponse
): ZoneWorldData {
  const elements = Array.isArray(data.elements) ? data.elements : [];
  const latRad = (zone.lat * Math.PI) / 180;
  const metersPerDegLat =
    111132.92 -
    559.82 * Math.cos(2 * latRad) +
    1.175 * Math.cos(4 * latRad);
  const metersPerDegLon =
    111412.84 * Math.cos(latRad) - 93.5 * Math.cos(3 * latRad);

  const project = (lon: number, lat: number): PointXZ => ({
    x: (lon - zone.lon) * metersPerDegLon,
    z: -(lat - zone.lat) * metersPerDegLat,
  });

  const roads: RoadData[] = [];
  const buildings: BuildingData[] = [];
  const waters: WaterFeatureData[] = [];
  const bridges: BridgeFeatureData[] = [];
  const parks: ParkFeatureData[] = [];
  const trees: TreeSpot[] = [];

  const toRing = (geom: OverpassGeomNode[]): PointXZ[] => {
    const ring: PointXZ[] = [];
    for (let j = 0; j < geom.length; j++) {
      ring.push(project(geom[j].lon, geom[j].lat));
    }
    if (ring.length > 3) {
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (Math.hypot(first.x - last.x, first.z - last.z) < 0.1) ring.pop();
    }
    return ring;
  };

  const pushBuildingRing = (
    geom: OverpassGeomNode[],
    tags: Record<string, string>,
    osmId?: string
  ) => {
    if (geom.length < 3) return;
    const ring = toRing(geom);
    if (ring.length < 3) return;

    const metrics = computePolygonMetrics(ring);
    if (metrics.area < 10) return;
    const idx = buildings.length;
    const classified = classifyBuildingFeature(tags, idx, metrics.area);
    buildings.push({
      id: idx,
      osmId,
      kind: classified.kind,
      featureKind: classified.featureKind,
      structureKind: classified.structureKind,
      material: classified.material,
      buildingMaterial: tags['building:material'],
      isTinShed: classified.isTinShed,
      buildingType: tags.building || (tags.amenity ? tags.amenity : 'yes'),
      name: tags.name || tags['name:en'] || tags['name:bn'],
      amenity: tags.amenity,
      waterway: tags.waterway,
      natural: tags.natural,
      landuse: tags.landuse,
      levels: classified.levels,
      ring,
      centroid: metrics.centroid,
      height: classified.height,
      variant: ((idx * 2654435761) >>> 0) & 3,
      minX: metrics.minX,
      minZ: metrics.minZ,
      maxX: metrics.maxX,
      maxZ: metrics.maxZ,
    });
  };

  const pushWaterRing = (
    ring: PointXZ[],
    tags: Record<string, string>,
    osmId?: string
  ) => {
    if (ring.length < 3) return;
    const m = computePolygonMetrics(ring);
    if (m.area < 8) return;
    waters.push({
      id: waters.length,
      osmId,
      name: tags.name,
      waterType: tags.waterway || tags.natural || tags.landuse || 'water',
      waterway: tags.waterway,
      natural: tags.natural,
      landuse: tags.landuse,
      ring,
      minX: m.minX,
      minZ: m.minZ,
      maxX: m.maxX,
      maxZ: m.maxZ,
    });
  };

  const pushBridgeRing = (
    ring: PointXZ[],
    tags: Record<string, string>,
    osmId?: string
  ) => {
    if (ring.length < 3) return;
    const m = computePolygonMetrics(ring);
    if (m.area < 6) return;
    bridges.push({
      id: bridges.length,
      osmId,
      name: tags.name,
      ring,
      minX: m.minX,
      minZ: m.minZ,
      maxX: m.maxX,
      maxZ: m.maxZ,
    });
  };

  const pushParkRing = (
    ring: PointXZ[],
    tags: Record<string, string>,
    osmId?: string
  ) => {
    if (ring.length < 3) return;
    const m = computePolygonMetrics(ring);
    if (m.area < 16) return;
    parks.push({
      id: parks.length,
      osmId,
      name: tags.name,
      landuse: tags.landuse,
      natural: tags.natural,
      ring,
      minX: m.minX,
      minZ: m.minZ,
      maxX: m.maxX,
      maxZ: m.maxZ,
    });
  };

  const isBuildingLike = (tags: Record<string, string>) =>
    typeof tags.building === 'string' ||
    tags.amenity === 'school' ||
    tags.amenity === 'college' ||
    tags.amenity === 'university' ||
    tags.amenity === 'hospital' ||
    tags.amenity === 'clinic';

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const tags = el.tags;
    if (!tags) continue;
    const osmId = `${el.type}/${el.id}`;

    if (el.type === 'way' && Array.isArray(el.geometry)) {
      if (typeof tags.highway === 'string' && el.geometry.length >= 2) {
        const classified = classifyRoadTags(tags.highway);
        if (!classified) continue;

        const pts: PointXZ[] = [];
        let minX = Infinity;
        let minZ = Infinity;
        let maxX = -Infinity;
        let maxZ = -Infinity;

        for (let j = 0; j < el.geometry.length; j++) {
          const g = el.geometry[j];
          const pt = project(g.lon, g.lat);
          pts.push(pt);
          if (pt.x < minX) minX = pt.x;
          if (pt.z < minZ) minZ = pt.z;
          if (pt.x > maxX) maxX = pt.x;
          if (pt.z > maxZ) maxZ = pt.z;
        }

        const { kind, featureKind, width } = classified;
        const pad = width * 0.7;
        roads.push({
          id: roads.length,
          osmId,
          kind,
          featureKind,
          isBridge: isBridgeTags(tags),
          highwayType: tags.highway,
          name: tags.name,
          points: pts,
          width,
          minX: minX - pad,
          minZ: minZ - pad,
          maxX: maxX + pad,
          maxZ: maxZ + pad,
        });

        // Avenue trees placed cleanly outside road + sidewalk clearance
        if (kind === 'main' && pts.length >= 2) {
          for (let j = 0; j < pts.length - 1; j += 2) {
            const a = pts[j];
            const b = pts[j + 1];
            const dx = b.x - a.x;
            const dz = b.z - a.z;
            const len = Math.hypot(dx, dz);
            if (len > 16) {
              const nx = -dz / len;
              const nz = dx / len;
              const mx = (a.x + b.x) * 0.5;
              const mz = (a.z + b.z) * 0.5;
              trees.push({
                x: mx + nx * (width * 0.5 + 3.2),
                z: mz + nz * (width * 0.5 + 3.2),
                scale: 0.8 + ((roads.length + j) % 3) * 0.16,
                rotation: ((roads.length + j) * 1.7) % (Math.PI * 2),
              });
            }
          }
        }
      } else if (isWaterTags(tags)) {
        const first = el.geometry[0];
        const last = el.geometry[el.geometry.length - 1];
        const isClosed =
          el.geometry.length >= 4 &&
          Math.hypot(first.lon - last.lon, first.lat - last.lat) < 0.0001;
        if (isClosed) {
          pushWaterRing(toRing(el.geometry), tags, osmId);
        } else if (el.geometry.length >= 2) {
          const pts = el.geometry.map((g) => project(g.lon, g.lat));
          const halfW =
            tags.waterway === 'river' ? 12 : tags.waterway === 'stream' ? 4.2 : 7.5;
          pushWaterRing(lineToRibbonPolygon(pts, halfW), tags, osmId);
        }
      } else if (tags.man_made === 'bridge' && !tags.building) {
        const first = el.geometry[0];
        const last = el.geometry[el.geometry.length - 1];
        const isClosed =
          el.geometry.length >= 4 &&
          Math.hypot(first.lon - last.lon, first.lat - last.lat) < 0.0001;
        if (isClosed) {
          pushBridgeRing(toRing(el.geometry), tags, osmId);
        } else if (el.geometry.length >= 2) {
          const pts = el.geometry.map((g) => project(g.lon, g.lat));
          pushBridgeRing(lineToRibbonPolygon(pts, 4.5), tags, osmId);
        }
      } else if (isParkTags(tags) && !tags.building) {
        pushParkRing(toRing(el.geometry), tags, osmId);
      } else if (isBuildingLike(tags)) {
        pushBuildingRing(el.geometry, tags, osmId);
      }
    } else if (el.type === 'relation' && Array.isArray(el.members)) {
      for (const m of el.members) {
        if (
          m.type !== 'way' ||
          (m.role && m.role !== 'outer') ||
          !Array.isArray(m.geometry) ||
          m.geometry.length < 3
        ) {
          continue;
        }
        if (isWaterTags(tags)) {
          pushWaterRing(toRing(m.geometry), tags, osmId);
        } else if (tags.man_made === 'bridge' && !tags.building) {
          pushBridgeRing(toRing(m.geometry), tags, osmId);
        } else if (isParkTags(tags) && !tags.building) {
          pushParkRing(toRing(m.geometry), tags, osmId);
        } else if (isBuildingLike(tags)) {
          pushBuildingRing(m.geometry, tags, osmId);
        }
      }
    }
  }

  if (roads.length < 3 && buildings.length < 5) {
    throw new Error('Overpass returned insufficient geometry for this zone.');
  }

  const world = finalizeZoneWorld(
    zone,
    'overpass',
    roads,
    buildings,
    [],
    waters,
    bridges,
    parks
  );
  world.trees = trees.filter((t) =>
    isPointClearOfBuildingsXZ(world, t.x, t.z, 2.2)
  );
  return world;
}

async function fetchFromEndpoint(
  endpoint: string,
  query: string,
  externalSignal?: AbortSignal
): Promise<OverpassResponse> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 14000);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onAbort);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: 'application/json',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed.startsWith('{')) {
      throw new Error('Overpass returned non-JSON response');
    }

    const json = JSON.parse(trimmed) as OverpassResponse;
    if (!Array.isArray(json.elements)) {
      throw new Error('Invalid Overpass JSON payload');
    }
    return json;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onAbort);
  }
}

export async function loadDhakaZone(
  zone: DhakaZoneConfig,
  externalSignal?: AbortSignal,
  forceRefresh = false
): Promise<ZoneWorldData> {
  if (!forceRefresh) {
    const cached = zoneCache.get(zone.id);
    if (cached) return cached;
  }

  // Primary local OSM GeoJSON dataset via runtime fetch('/mirpur_map.json')
  if (zone.isLocalDataset || zone.id === 'mirpur-1216') {
    try {
      const res = await fetch(MIRPUR_1216_GEOJSON_URL, {
        signal: externalSignal,
      });
      if (!res.ok) {
        throw new Error(`Local dataset fetch failed (${res.status})`);
      }
      const geojson = (await res.json()) as GeoJsonFeatureCollection;
      const parsed = parseMirpur1216GeoJson(zone, geojson);
      const world = finalizeZoneWorld(
        zone,
        'local-geojson',
        parsed.roads,
        parsed.buildings,
        [],
        parsed.waters,
        parsed.bridges,
        parsed.parks
      );
      world.trees = parsed.trees.filter((t) =>
        isPointClearOfBuildingsXZ(world, t.x, t.z, 2.2)
      );
      zoneCache.set(zone.id, world);
      return world;
    } catch (err) {
      if (externalSignal?.aborted) throw err;
      console.warn('[3D Map] Local GeoJSON unavailable, using fallback city', err);
      const fb = buildFallbackZoneGeometry(zone);
      const fbWorld = finalizeZoneWorld(
        zone,
        'fallback',
        fb.roads,
        fb.buildings,
        fb.trees
      );
      zoneCache.set(zone.id, fbWorld);
      return fbWorld;
    }
  }

  // Rich Overpass QL query fetching way + relation for roads, buildings, schools, hospitals, sheds, bridges, canals, water & parks
  const latRad = (zone.lat * Math.PI) / 180;
  const dLat = zone.radiusM / 111132;
  const dLon = zone.radiusM / (111320 * Math.cos(latRad));
  const bbox = `${(zone.lat - dLat).toFixed(5)},${(zone.lon - dLon).toFixed(5)},${(zone.lat + dLat).toFixed(5)},${(zone.lon + dLon).toFixed(5)}`;

  const query = `[out:json][timeout:22];(
    way["highway"](${bbox});
    relation["highway"](${bbox});
    way["building"](${bbox});
    relation["building"](${bbox});
    way["amenity"~"^(school|college|university|hospital|clinic)$"](${bbox});
    relation["amenity"~"^(school|college|university|hospital|clinic)$"](${bbox});
    way["building"~"^(roof|shed|garages|industrial|retail)$"](${bbox});
    relation["building"~"^(roof|shed|garages|industrial|retail)$"](${bbox});
    way["man_made"="bridge"](${bbox});
    relation["man_made"="bridge"](${bbox});
    way["waterway"~"^(canal|river|stream)$"](${bbox});
    relation["waterway"~"^(canal|river|stream)$"](${bbox});
    way["natural"="water"](${bbox});
    relation["natural"="water"](${bbox});
    way["landuse"~"^(basin|reservoir|grass|park)$"](${bbox});
    relation["landuse"~"^(basin|reservoir|grass|park)$"](${bbox});
  );out geom;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    if (externalSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      const json = await fetchFromEndpoint(endpoint, query, externalSignal);
      const parsed = parseOverpassResponse(zone, json);
      zoneCache.set(zone.id, parsed);
      return parsed;
    } catch (err) {
      if (externalSignal?.aborted) throw err;
      // Try next Overpass mirror
    }
  }

  // All Overpass mirrors unreachable / offline -> organic realistic neighborhood fallback
  const fb = buildFallbackZoneGeometry(zone);
  return finalizeZoneWorld(zone, 'fallback', fb.roads, fb.buildings, fb.trees);
}
