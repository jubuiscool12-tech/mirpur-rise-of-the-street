import type {
  BuildingData,
  BuildingKind,
  DhakaZoneConfig,
  DhakaZoneId,
  PointXZ,
  RoadData,
  RoadKind,
  TreeSpot,
} from '../types/world';

export const DHAKA_ZONES: DhakaZoneConfig[] = [
  {
    id: 'mirpur-1216',
    name: 'Mirpur 10–11 · Pallabi · Benaroshi (1216)',
    subtitle: 'Full 3D Area Map · Mirpur 10, 11, Pallabi & Benaroshi Polli',
    lat: 23.8082,
    lon: 90.3775,
    radiusM: 1100,
    isLocalDataset: true,
  },
  {
    id: 'mirpur-10',
    name: 'Mirpur 10',
    subtitle: 'Mirpur 10 Circle & Begum Rokeya Sarani',
    lat: 23.8069,
    lon: 90.3687,
    radiusM: 460,
  },
  {
    id: 'mirpur-11',
    name: 'Mirpur 11',
    subtitle: 'Mirpur 11 Bus Stand & Avenue Blocks',
    lat: 23.8165,
    lon: 90.3652,
    radiusM: 460,
  },
  {
    id: 'benaroshi-jutpotti',
    name: 'Benaroshi Jutpotti',
    subtitle: 'Benaroshi Polli Textile Market Lanes',
    lat: 23.8108,
    lon: 90.3682,
    radiusM: 430,
  },
  {
    id: 'bou-bazar',
    name: 'Bou Bazar',
    subtitle: 'Bou Bazar Streets & Residential Blocks',
    lat: 23.8042,
    lon: 90.3612,
    radiusM: 440,
  },
  {
    id: 'paris-road',
    name: 'Paris Road',
    subtitle: 'Paris Road & Block C-D Connectors',
    lat: 23.8142,
    lon: 90.3724,
    radiusM: 450,
  },
  {
    id: 'mirpur-13',
    name: 'Mirpur 13',
    subtitle: 'Mirpur 13 Grid & BRTA Corridor',
    lat: 23.8038,
    lon: 90.3765,
    radiusM: 460,
  },
  {
    id: 'mirpur-14',
    name: 'Mirpur 14',
    subtitle: 'Mirpur 14 & Kachukhet Avenue',
    lat: 23.7995,
    lon: 90.3865,
    radiusM: 460,
  },
  {
    id: 'mirpur-1',
    name: 'Mirpur 1',
    subtitle: 'Sony Square & Mazar Road Hub',
    lat: 23.7985,
    lon: 90.3536,
    radiusM: 460,
  },
  {
    id: 'sangshad-bhaban',
    name: 'Sangshad Bhaban',
    subtitle: 'National Parliament & Manik Mia Avenue',
    lat: 23.7625,
    lon: 90.3785,
    radiusM: 500,
  },
];

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashZoneId(id: DhakaZoneId): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRoad(
  id: number,
  kind: RoadKind,
  width: number,
  points: PointXZ[],
  name?: string
): RoadData {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  const pad = width * 0.7;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.x > maxX) maxX = p.x;
    if (p.z > maxZ) maxZ = p.z;
  }
  return {
    id,
    kind,
    highwayType: kind === 'main' ? 'primary' : 'residential',
    name,
    points,
    width,
    minX: minX - pad,
    minZ: minZ - pad,
    maxX: maxX + pad,
    maxZ: maxZ + pad,
  };
}

function computePolygonBounds(ring: PointXZ[]): {
  centroid: PointXZ;
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
} {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  let cx = 0;
  let cz = 0;
  for (const p of ring) {
    if (p.x < minX) minX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.x > maxX) maxX = p.x;
    if (p.z > maxZ) maxZ = p.z;
    cx += p.x;
    cz += p.z;
  }
  return {
    centroid: { x: cx / ring.length, z: cz / ring.length },
    minX,
    minZ,
    maxX,
    maxZ,
  };
}

function makeFootprintBuilding(
  id: number,
  cx: number,
  cz: number,
  w: number,
  d: number,
  angle: number,
  height: number,
  kind: BuildingKind,
  isLShape: boolean,
  name?: string
): BuildingData {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const localPts: Array<[number, number]> = isLShape
    ? [
        [-hw, -hd],
        [hw, -hd],
        [hw, 0],
        [0, 0],
        [0, hd],
        [-hw, hd],
      ]
    : [
        [-hw, -hd],
        [hw, -hd],
        [hw, hd],
        [-hw, hd],
      ];

  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const ring: PointXZ[] = localPts.map(([lx, lz]) => ({
    x: cx + lx * cos - lz * sin,
    z: cz + lx * sin + lz * cos,
  }));

  const bounds = computePolygonBounds(ring);
  return {
    id,
    kind,
    buildingType: kind,
    name,
    ring,
    centroid: bounds.centroid,
    height,
    variant: id & 3,
    minX: bounds.minX,
    minZ: bounds.minZ,
    maxX: bounds.maxX,
    maxZ: bounds.maxZ,
  };
}

function makeOctagonBuilding(
  id: number,
  cx: number,
  cz: number,
  radius: number,
  height: number,
  kind: BuildingKind,
  name: string
): BuildingData {
  const ring: PointXZ[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    ring.push({ x: cx + Math.cos(a) * radius, z: cz + Math.sin(a) * radius });
  }
  const bounds = computePolygonBounds(ring);
  return {
    id,
    kind,
    buildingType: 'public',
    name,
    ring,
    centroid: bounds.centroid,
    height,
    variant: 0,
    minX: bounds.minX,
    minZ: bounds.minZ,
    maxX: bounds.maxX,
    maxZ: bounds.maxZ,
  };
}

function pointToSegmentDistSq(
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
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

function canPlaceBuilding(
  cx: number,
  cz: number,
  radius: number,
  roads: RoadData[],
  buildings: BuildingData[]
): boolean {
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    const minClearence = r.width * 0.5 + 2.8 + radius;
    if (
      cx + minClearence < r.minX ||
      cx - minClearence > r.maxX ||
      cz + minClearence < r.minZ ||
      cz - minClearence > r.maxZ
    ) {
      continue;
    }
    const cSq = minClearence * minClearence;
    for (let j = 0; j < r.points.length - 1; j++) {
      if (
        pointToSegmentDistSq(
          cx,
          cz,
          r.points[j].x,
          r.points[j].z,
          r.points[j + 1].x,
          r.points[j + 1].z
        ) < cSq
      ) {
        return false;
      }
    }
  }

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const sep = radius + (b.maxX - b.minX) * 0.45 + 3.2;
    if (
      Math.abs(cx - b.centroid.x) < sep &&
      Math.abs(cz - b.centroid.z) < sep &&
      Math.hypot(cx - b.centroid.x, cz - b.centroid.z) < sep
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Generates an organic, road-aligned Dhaka neighborhood layout when offline or
 * when all Overpass API mirrors are unreachable. Never creates a flat uniform grid.
 */
export function buildFallbackZoneGeometry(zone: DhakaZoneConfig): {
  roads: RoadData[];
  buildings: BuildingData[];
  trees: TreeSpot[];
} {
  const rand = seededRandom(hashZoneId(zone.id));
  const roads: RoadData[] = [];
  const buildings: BuildingData[] = [];
  const trees: TreeSpot[] = [];
  const extent = 390;

  if (zone.id === 'sangshad-bhaban') {
    // Manik Mia Avenue + Mirpur Road + Begum Rokeya Sarani + Crescent Lake Curve
    roads.push(
      makeRoad(roads.length, 'main', 18, [
        { x: -extent, z: 145 },
        { x: -120, z: 142 },
        { x: 120, z: 140 },
        { x: extent, z: 138 },
      ], 'Manik Mia Avenue')
    );
    roads.push(
      makeRoad(roads.length, 'main', 14.5, [
        { x: -175, z: -extent },
        { x: -168, z: -60 },
        { x: -162, z: 145 },
        { x: -158, z: extent },
      ], 'Mirpur Road')
    );
    roads.push(
      makeRoad(roads.length, 'main', 14.5, [
        { x: 175, z: -extent },
        { x: 184, z: -40 },
        { x: 188, z: 140 },
        { x: 196, z: extent },
      ], 'Begum Rokeya Sarani')
    );
    roads.push(
      makeRoad(roads.length, 'main', 11.5, [
        { x: -extent, z: -150 },
        { x: -130, z: -178 },
        { x: 0, z: -195 },
        { x: 135, z: -175 },
        { x: extent, z: -145 },
      ], 'Crescent Lake Road')
    );

    const plazaPts: PointXZ[] = [];
    for (let i = 0; i <= 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      plazaPts.push({ x: Math.cos(a) * 112, z: Math.sin(a) * 112 });
    }
    roads.push(makeRoad(roads.length, 'lane', 7.5, plazaPts, 'Parliament Plaza'));

    buildings.push(
      makeOctagonBuilding(
        buildings.length,
        0,
        0,
        52,
        29,
        'civic',
        'Jatiya Sangsad Bhaban'
      )
    );
    buildings.push(
      makeFootprintBuilding(buildings.length, -76, 4, 22, 42, 0, 17, 'civic', false, 'West Wing')
    );
    buildings.push(
      makeFootprintBuilding(buildings.length, 76, 4, 22, 42, 0, 17, 'civic', false, 'East Wing')
    );
  } else {
    // Winding primary avenue (S-curve) + angled cross avenue
    const curveAmp = 24 + rand() * 22;
    const baseTilt = (rand() - 0.5) * 0.28;
    const mainPtsA: PointXZ[] = [];
    const mainPtsB: PointXZ[] = [];

    for (let t = -extent; t <= extent; t += 65) {
      const n = t / extent;
      mainPtsA.push({
        x: t,
        z: t * Math.sin(baseTilt) + Math.sin(n * Math.PI * 1.4) * curveAmp,
      });
      mainPtsB.push({
        x: -t * Math.sin(baseTilt * 0.8) + Math.cos(n * Math.PI * 1.2) * (curveAmp * 0.7),
        z: t,
      });
    }

    roads.push(makeRoad(roads.length, 'main', 14.5, mainPtsA, `${zone.name} Road`));
    roads.push(makeRoad(roads.length, 'main', 13.5, mainPtsB, 'Link Arterial'));

    if (zone.id === 'mirpur-10' || zone.id === 'mirpur-1') {
      const circlePts: PointXZ[] = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        circlePts.push({ x: Math.cos(a) * 32, z: Math.sin(a) * 32 });
      }
      roads.push(makeRoad(roads.length, 'main', 10.5, circlePts, `${zone.name} Circle`));
    }

    // Organic neighborhood collector & mahalla lanes branching from main avenues
    const branchCount =
      zone.id === 'benaroshi-jutpotti' || zone.id === 'bou-bazar' ? 18 : 14;

    for (let b = 0; b < branchCount; b++) {
      const onRoadA = b % 2 === 0;
      const anchor = onRoadA
        ? mainPtsA[1 + (b % (mainPtsA.length - 2))]
        : mainPtsB[1 + (b % (mainPtsB.length - 2))];

      const dirSign = b % 4 < 2 ? 1 : -1;
      const baseAngle =
        (onRoadA ? Math.PI * 0.5 : 0) +
        (dirSign < 0 ? Math.PI : 0) +
        (rand() - 0.5) * 0.45;
      const len = 140 + rand() * 190;
      const segs = 4;
      const pts: PointXZ[] = [{ x: anchor.x, z: anchor.z }];
      let curX = anchor.x;
      let curZ = anchor.z;
      let curAngle = baseAngle;

      for (let s = 0; s < segs; s++) {
        curAngle += (rand() - 0.5) * 0.35;
        const stepLen = len / segs;
        curX += Math.cos(curAngle) * stepLen;
        curZ += Math.sin(curAngle) * stepLen;
        pts.push({ x: curX, z: curZ });

        // Occasional short side alley (cul-de-sac)
        if (s === 1 || (s === 2 && rand() > 0.45)) {
          const alleyAngle = curAngle + (rand() > 0.5 ? 1 : -1) * (1.25 + rand() * 0.35);
          const alleyLen = 55 + rand() * 75;
          roads.push(
            makeRoad(roads.length, 'lane', 4.6, [
              { x: curX, z: curZ },
              {
                x: curX + Math.cos(alleyAngle) * alleyLen,
                z: curZ + Math.sin(alleyAngle) * alleyLen,
              },
            ])
          );
        }
      }
      roads.push(makeRoad(roads.length, 'lane', 5.8 + rand() * 1.4, pts));
    }
  }

  // Place buildings organically along road frontages (never on roads, always y=0)
  const kinds: BuildingKind[] =
    zone.id === 'benaroshi-jutpotti' || zone.id === 'bou-bazar'
      ? ['commercial', 'commercial', 'apartments', 'residential']
      : ['residential', 'apartments', 'commercial', 'civic', 'generic'];

  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const road = roads[rIdx];
    const isMain = road.kind === 'main';

    for (let s = 0; s < road.points.length - 1; s++) {
      const a = road.points[s];
      const b = road.points[s + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz);
      if (segLen < 16) continue;

      const ux = dx / segLen;
      const uz = dz / segLen;
      const nx = -uz;
      const nz = ux;
      const segAngle = Math.atan2(dz, dx);

      for (let d = 14; d < segLen - 10; d += 22 + rand() * 10) {
        for (const side of [-1, 1]) {
          const w = isMain ? 14 + rand() * 11 : 10 + rand() * 9;
          const depth = isMain ? 12 + rand() * 9 : 9 + rand() * 7;
          const setback = road.width * 0.5 + 3.4 + depth * 0.55 + rand() * 3.5;

          const cx = a.x + ux * d + nx * side * setback;
          const cz = a.z + uz * d + nz * side * setback;
          if (Math.abs(cx) > 375 || Math.abs(cz) > 375) continue;

          const footprintRad = Math.hypot(w * 0.5, depth * 0.5);
          if (!canPlaceBuilding(cx, cz, footprintRad, roads, buildings)) {
            if (isMain && rand() < 0.35) {
              trees.push({
                x: a.x + ux * d + nx * side * (road.width * 0.5 + 2.4),
                z: a.z + uz * d + nz * side * (road.width * 0.5 + 2.4),
                scale: 0.8 + rand() * 0.45,
                rotation: rand() * Math.PI * 2,
              });
            }
            continue;
          }

          const kind = isMain
            ? rand() < 0.6
              ? 'commercial'
              : 'apartments'
            : kinds[Math.floor(rand() * kinds.length)];
          const height =
            kind === 'commercial' || kind === 'apartments'
              ? 12 + rand() * 20
              : 6.5 + rand() * 11;

          buildings.push(
            makeFootprintBuilding(
              buildings.length,
              cx,
              cz,
              w,
              depth,
              segAngle + (rand() - 0.5) * 0.08,
              height,
              kind,
              rand() < 0.25
            )
          );
        }
      }
    }
  }

  return { roads, buildings, trees };
}
