import { FEATURED_1216_LANDMARKS } from '../data/mirpur1216Catalog';
import {
  classifyBuildingFeature,
  classifyRoadTags,
  isBridgeTags,
  isParkTags,
  isWaterTags,
} from './osmClassifier';
import type {
  BridgeFeatureData,
  BuildingData,
  DhakaZoneConfig,
  ParkFeatureData,
  PointXZ,
  RoadData,
  TreeSpot,
  WaterFeatureData,
} from '../types/world';

export interface GeoJsonFeature {
  type: 'Feature';
  id?: string;
  properties?: Record<string, string | undefined>;
  geometry?: {
    type: string;
    coordinates: unknown;
  };
}

export interface GeoJsonFeatureCollection {
  type: 'FeatureCollection';
  features: GeoJsonFeature[];
}

export const MIRPUR_1216_GEOJSON_URL = '/mirpur_map.json';

const featuredByOsmId = new Map(
  FEATURED_1216_LANDMARKS.map((l) => [l.osmId, l])
);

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

function computeRingMetrics(ring: PointXZ[]) {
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
  const area = Math.abs(signedArea);
  if (area < 1e-4) {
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
    area,
    minX,
    minZ,
    maxX,
    maxZ,
  };
}

function formatAddress(tags: Record<string, string | undefined>): string | undefined {
  const parts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'],
    tags['addr:city'],
    tags['addr:postcode'],
  ].filter((p): p is string => Boolean(p && p.trim().length > 0));
  return parts.length > 0 ? parts.join(', ') : undefined;
}

export function parseMirpur1216GeoJson(
  zone: DhakaZoneConfig,
  geojson: GeoJsonFeatureCollection
): {
  roads: RoadData[];
  buildings: BuildingData[];
  waters: WaterFeatureData[];
  bridges: BridgeFeatureData[];
  parks: ParkFeatureData[];
  trees: TreeSpot[];
} {
  const features = Array.isArray(geojson.features) ? geojson.features : [];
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

  const pushRoadLine = (
    coords: number[][],
    tags: Record<string, string | undefined>,
    osmId?: string
  ) => {
    if (!Array.isArray(coords) || coords.length < 2 || !tags.highway) return;
    const classified = classifyRoadTags(tags.highway);
    if (!classified) return;

    const pts: PointXZ[] = [];
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;

    for (let j = 0; j < coords.length; j++) {
      const c = coords[j];
      if (!Array.isArray(c) || c.length < 2) continue;
      const pt = project(c[0], c[1]);
      pts.push(pt);
      if (pt.x < minX) minX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z > maxZ) maxZ = pt.z;
    }

    if (pts.length < 2) return;

    const { kind, featureKind, width } = classified;
    const pad = width * 0.7;
    roads.push({
      id: roads.length,
      osmId,
      kind,
      featureKind,
      isBridge: isBridgeTags(tags),
      highwayType: tags.highway,
      name: tags.name || tags['name:bn'] || tags['name:en'],
      points: pts,
      width,
      minX: minX - pad,
      minZ: minZ - pad,
      maxX: maxX + pad,
      maxZ: maxZ + pad,
    });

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
  };

  const pushBuildingRing = (
    coords: number[][],
    tags: Record<string, string | undefined>,
    osmId?: string
  ) => {
    if (!Array.isArray(coords) || coords.length < 3) return;
    const ring: PointXZ[] = [];
    for (let j = 0; j < coords.length; j++) {
      const c = coords[j];
      if (Array.isArray(c) && c.length >= 2) {
        ring.push(project(c[0], c[1]));
      }
    }

    if (ring.length > 3) {
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (Math.hypot(first.x - last.x, first.z - last.z) < 0.1) {
        ring.pop();
      }
    }
    if (ring.length < 3) return;

    const metrics = computeRingMetrics(ring);
    if (metrics.area < 8) return;

    const idx = buildings.length;
    const featured = osmId ? featuredByOsmId.get(osmId) : undefined;
    const effectiveTags = { ...tags };
    if (featured) {
      if (!effectiveTags['name:en']) effectiveTags['name:en'] = featured.nameEn;
      if (!effectiveTags['name:bn']) effectiveTags['name:bn'] = featured.nameBn;
      if (featured.category === 'worship' && /church/i.test(featured.nameEn)) {
        effectiveTags.building = 'church';
      } else if (featured.category === 'worship') {
        effectiveTags.building = 'mosque';
      } else if (featured.category === 'education' && effectiveTags.building === 'yes') {
        effectiveTags.building = 'school';
      }
    }
    const classified = classifyBuildingFeature(
      effectiveTags,
      idx,
      metrics.area
    );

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
      name: featured?.nameEn || tags['name:en'] || tags.name,
      nameBn: featured?.nameBn || tags['name:bn'] || tags.name,
      nameEn: featured?.nameEn || tags['name:en'] || tags.name,
      address: featured?.address || formatAddress(tags),
      amenity: tags.amenity,
      waterway: tags.waterway,
      natural: tags.natural,
      landuse: tags.landuse,
      phone: tags.phone || tags['contact:phone'] || featured?.phone,
      openingHours: tags.opening_hours || featured?.hours,
      levels: classified.levels,
      isFeaturedLandmark: Boolean(featured),
      landmarkOrder: featured?.order,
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

  const toProjectedPoints = (coords: number[][]): PointXZ[] => {
    const out: PointXZ[] = [];
    for (let j = 0; j < coords.length; j++) {
      const c = coords[j];
      if (Array.isArray(c) && c.length >= 2) {
        out.push(project(c[0], c[1]));
      }
    }
    return out;
  };

  const pushPolygonFeature = <T extends { id: number; osmId?: string; name?: string; ring: PointXZ[]; minX: number; minZ: number; maxX: number; maxZ: number }>(
    list: T[],
    ring: PointXZ[],
    tags: Record<string, string | undefined>,
    osmId: string | undefined,
    extra: Partial<T>
  ) => {
    if (ring.length > 3) {
      const first = ring[0];
      const last = ring[ring.length - 1];
      if (Math.hypot(first.x - last.x, first.z - last.z) < 0.1) ring.pop();
    }
    if (ring.length < 3) return;
    const m = computeRingMetrics(ring);
    if (m.area < 8) return;
    list.push({
      id: list.length,
      osmId,
      name: tags.name || tags['name:en'] || tags['name:bn'],
      ring,
      minX: m.minX,
      minZ: m.minZ,
      maxX: m.maxX,
      maxZ: m.maxZ,
      ...extra,
    } as T);
  };

  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    const tags = f.properties;
    const geom = f.geometry;
    if (!tags || !geom || !geom.coordinates) continue;
    const osmId =
      typeof f.id === 'string'
        ? f.id
        : typeof tags['@id'] === 'string'
          ? tags['@id']
          : undefined;

    if (typeof tags.highway === 'string') {
      if (geom.type === 'LineString') {
        pushRoadLine(geom.coordinates as number[][], tags, osmId);
      } else if (geom.type === 'MultiLineString') {
        const lines = geom.coordinates as number[][][];
        for (const line of lines) {
          pushRoadLine(line, tags, osmId);
        }
      }
    } else if (isWaterTags(tags)) {
      const waterType = tags.waterway || tags.natural || tags.landuse || 'water';
      const waterMeta = {
        waterType,
        waterway: tags.waterway,
        natural: tags.natural,
        landuse: tags.landuse,
      };
      const halfW = waterType === 'river' ? 12 : waterType === 'stream' ? 4.2 : 7.5;
      if (geom.type === 'LineString') {
        const pts = toProjectedPoints(geom.coordinates as number[][]);
        if (pts.length >= 2) {
          pushPolygonFeature(waters, lineToRibbonPolygon(pts, halfW), tags, osmId, waterMeta);
        }
      } else if (geom.type === 'Polygon') {
        const rings = geom.coordinates as number[][][];
        if (rings.length > 0) {
          pushPolygonFeature(waters, toProjectedPoints(rings[0]), tags, osmId, waterMeta);
        }
      } else if (geom.type === 'MultiPolygon') {
        const polys = geom.coordinates as number[][][][];
        for (const poly of polys) {
          if (poly.length > 0) {
            pushPolygonFeature(waters, toProjectedPoints(poly[0]), tags, osmId, waterMeta);
          }
        }
      }
    } else if (tags.man_made === 'bridge' && !tags.building) {
      if (geom.type === 'Polygon') {
        const rings = geom.coordinates as number[][][];
        if (rings.length > 0) {
          pushPolygonFeature(bridges, toProjectedPoints(rings[0]), tags, osmId, {});
        }
      } else if (geom.type === 'LineString') {
        const pts = toProjectedPoints(geom.coordinates as number[][]);
        if (pts.length >= 2) {
          pushPolygonFeature(bridges, lineToRibbonPolygon(pts, 4.5), tags, osmId, {});
        }
      }
    } else if (isParkTags(tags) && !tags.building) {
      const parkMeta = {
        landuse: tags.landuse,
        natural: tags.natural,
      };
      if (geom.type === 'Polygon') {
        const rings = geom.coordinates as number[][][];
        if (rings.length > 0) {
          pushPolygonFeature(parks, toProjectedPoints(rings[0]), tags, osmId, parkMeta);
        }
      } else if (geom.type === 'MultiPolygon') {
        const polys = geom.coordinates as number[][][][];
        for (const poly of polys) {
          if (poly.length > 0) {
            pushPolygonFeature(parks, toProjectedPoints(poly[0]), tags, osmId, parkMeta);
          }
        }
      }
    } else if (
      typeof tags.building === 'string' ||
      tags.amenity === 'hospital' ||
      tags.amenity === 'clinic' ||
      tags.amenity === 'school' ||
      tags.amenity === 'college' ||
      tags.amenity === 'university'
    ) {
      if (geom.type === 'Polygon') {
        const rings = geom.coordinates as number[][][];
        if (rings.length > 0) {
          pushBuildingRing(rings[0], tags, osmId);
        }
      } else if (geom.type === 'MultiPolygon') {
        const polys = geom.coordinates as number[][][][];
        for (const poly of polys) {
          if (poly.length > 0) {
            pushBuildingRing(poly[0], tags, osmId);
          }
        }
      }
    }
  }

  return { roads, buildings, waters, bridges, parks, trees };
}
