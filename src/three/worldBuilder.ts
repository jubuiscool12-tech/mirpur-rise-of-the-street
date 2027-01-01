import * as THREE from 'three';
import {
  getProceduralTextures,
  type FacadeStyle,
  type TextureQuality,
} from './textures';
import { CITY_THEMES, type CityTheme } from './themes';
import type {
  BuildingData,
  BuildingKind,
  FeatureKind,
  PointXZ,
  RoadData,
  ThemeId,
  ZoneWorldData,
} from '../types/world';

const CHUNK_SIZE = 320; // meters per spatial chunk (fewer draw calls & lightweight low-quality buildings)
const FACADE_STYLES: FacadeStyle[] = [
  'plaster',
  'concrete',
  'brick',
  'shopfront',
];

export interface BuildingColorRange {
  kind: BuildingKind;
  featureKind?: FeatureKind;
  variant: number;
  startVertex: number;
  vertexCount: number;
}

export interface CityChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  wallMeshes: Partial<Record<FacadeStyle, THREE.Mesh>>;
  wallRanges: Partial<Record<FacadeStyle, BuildingColorRange[]>>;
  wallAoScales: Partial<Record<FacadeStyle, Float32Array>>;
}

export interface BuiltCity3D {
  root: THREE.Group;
  groundMesh: THREE.Mesh;
  groundMat: THREE.MeshStandardMaterial;
  mainRoadMat: THREE.MeshStandardMaterial;
  laneRoadMat: THREE.MeshStandardMaterial;
  sidewalkMat: THREE.MeshStandardMaterial;
  padMat: THREE.MeshStandardMaterial | null;
  roofMat: THREE.MeshLambertMaterial;
  wallMaterials: Record<FacadeStyle, THREE.MeshLambertMaterial>;
  trunkMesh: THREE.InstancedMesh | null;
  foliageMesh: THREE.InstancedMesh | null;
  trunkMat: THREE.MeshStandardMaterial;
  foliageMat: THREE.MeshStandardMaterial;
  chunks: CityChunk[];
  geometriesToDispose: THREE.BufferGeometry[];
  texturesToDispose: THREE.Texture[];
  renderedCounts: { residential_apt: number; commercial: number };
}

const HOSPITAL_PALETTE = ['#F4FAFE', '#E6F2FA', '#EEF6FC', '#DCECF7'];
const SCHOOL_PALETTE = ['#F9E8CE', '#F0C7A5', '#F4DEC0', '#E8B894'];
const TIN_SHED_PALETTE = ['#93A3B5', '#7F91A6', '#A1AEBD', '#8A9CAE'];

function terrainNoise2D(x: number, z: number): number {
  const n1 = Math.sin(x * 0.0041 + z * 0.0029) * Math.cos(z * 0.0037 - x * 0.0019);
  const n2 = Math.sin(x * 0.0095 - z * 0.0083) * 0.5;
  const n3 = Math.cos(x * 0.021 + z * 0.017) * 0.25;
  return n1 + n2 + n3;
}

function treeFbm3D(x: number, y: number, z: number): number {
  const a = Math.sin(x * 1.9 + y * 1.4) * Math.cos(z * 1.8 - y * 1.1);
  const b = Math.sin(x * 3.7 - z * 3.1 + y * 2.5) * 0.48;
  const c = Math.cos(x * 6.3 + y * 5.2 + z * 5.8) * 0.22;
  return a + b + c;
}

function pickBuildingTint(
  kind: BuildingKind,
  featureKind: FeatureKind | undefined,
  variant: number,
  theme: CityTheme
): string {
  if (!theme.isDark) {
    if (featureKind === 'hospital') {
      return HOSPITAL_PALETTE[variant % HOSPITAL_PALETTE.length];
    }
    if (featureKind === 'school') {
      return SCHOOL_PALETTE[variant % SCHOOL_PALETTE.length];
    }
    if (featureKind === 'tin_shed') {
      return TIN_SHED_PALETTE[variant % TIN_SHED_PALETTE.length];
    }
  } else {
    if (featureKind === 'hospital') return '#BFD8EE';
    if (featureKind === 'school') return '#D4B093';
    if (featureKind === 'tin_shed') return '#66758A';
  }
  const palette = theme.buildingPalettes[kind];
  return palette[variant % palette.length];
}

function chooseFacadeStyle(b: BuildingData): FacadeStyle {
  if (b.featureKind === 'hospital') return 'plaster';
  if (b.featureKind === 'school') return b.variant % 2 === 0 ? 'brick' : 'plaster';
  if (b.featureKind === 'tin_shed') return 'concrete';
  if (b.material === 'brick') return 'brick';
  if (b.material === 'concrete') return 'concrete';
  if (b.material === 'plaster') return 'plaster';
  switch (b.kind) {
    case 'commercial':
      return b.variant === 3 ? 'concrete' : 'shopfront';
    case 'apartments':
      return b.variant % 2 === 0 ? 'concrete' : 'plaster';
    case 'residential':
      return b.variant % 2 === 0 ? 'brick' : 'plaster';
    case 'civic':
      return b.variant % 2 === 0 ? 'plaster' : 'concrete';
    case 'industrial':
      return b.variant % 2 === 0 ? 'concrete' : 'brick';
    default:
      if (b.variant === 0) return 'plaster';
      if (b.variant === 1) return 'concrete';
      if (b.variant === 2) return 'brick';
      return 'plaster';
  }
}

function appendTri(
  positions: number[],
  normals: number[],
  uvs: number[],
  ax: number,
  ay: number,
  az: number,
  au: number,
  av: number,
  bx: number,
  by: number,
  bz: number,
  bu: number,
  bv: number,
  cx: number,
  cy: number,
  cz: number,
  cu: number,
  cv: number,
  nx: number,
  ny: number,
  nz: number
) {
  positions.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  uvs.push(au, av, bu, bv, cu, cv);
}

function simplifyBuildingRing(ring: PointXZ[]): PointXZ[] {
  if (ring.length <= 4) return ring;

  // 1. Aggressive low-poly simplification: drop segments < 0.45m
  const dedup: PointXZ[] = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (dedup.length === 0) {
      dedup.push(p);
      continue;
    }
    const prev = dedup[dedup.length - 1];
    if (Math.hypot(p.x - prev.x, p.z - prev.z) >= 0.45) {
      dedup.push(p);
    }
  }
  if (dedup.length >= 3) {
    const first = dedup[0];
    const last = dedup[dedup.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) < 0.45) {
      dedup.pop();
    }
  }
  if (dedup.length <= 4) return dedup.length >= 3 ? dedup : ring;

  // 2. Remove nearly-collinear intermediate vertices (< 0.30m deviation)
  const out: PointXZ[] = [];
  const n = dedup.length;
  for (let i = 0; i < n; i++) {
    const prev = dedup[(i - 1 + n) % n];
    const curr = dedup[i];
    const next = dedup[(i + 1) % n];
    const vx = next.x - prev.x;
    const vz = next.z - prev.z;
    const segLen = Math.hypot(vx, vz);
    if (segLen < 1e-4) continue;
    const perp = Math.abs((curr.x - prev.x) * vz - (curr.z - prev.z) * vx) / segLen;
    if (perp < 0.3 && n - (i - out.length) > 3) {
      continue;
    }
    out.push(curr);
  }
  return out.length >= 3 ? out : dedup;
}

function appendBuildingGeometry(
  b: BuildingData,
  wallPos: number[],
  wallNorm: number[],
  wallUv: number[],
  wallCol: number[],
  wallAoOut: number[],
  wallIdx: number[],
  roofPos: number[],
  roofNorm: number[],
  roofUv: number[],
  roofIdx: number[],
  tintHex: string
): BuildingColorRange | null {
  if (b.ring.length < 3 || b.height <= 0.1) return null;

  const cleanRing = simplifyBuildingRing(b.ring);
  let ordered = cleanRing;
  let tris: number[][] = [];

  for (const candidate of cleanRing === b.ring ? [cleanRing] : [cleanRing, b.ring]) {
    let signedArea = 0;
    for (let i = 0; i < candidate.length; i++) {
      const p0 = candidate[i];
      const p1 = candidate[(i + 1) % candidate.length];
      signedArea += p0.x * p1.z - p1.x * p0.z;
    }
    ordered = signedArea < 0 ? [...candidate] : [...candidate].reverse();
    const shapePts = ordered.map((p) => new THREE.Vector2(p.x, -p.z));
    tris = THREE.ShapeUtils.triangulateShape(shapePts, []);
    if (tris.length > 0) break;
  }
  if (tris.length === 0) return null;

  const tint = new THREE.Color(tintHex);
  const startVertex = wallPos.length / 3;
  const h = b.height;
  const vTop = h / 12;

  // Paper-thin hollow exterior shell: only 1 quad (4 indexed vertices, 2 outward tris) per wall edge
  for (let i = 0; i < ordered.length; i++) {
    const p0 = ordered[i];
    const p1 = ordered[(i + 1) % ordered.length];
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    const nx = -dz / len;
    const nz = dx / len;
    const u1 = Math.max(0.25, len / 12);

    const dirShade = 0.92 + 0.08 * Math.abs(nx);
    const groundAo = dirShade * 0.72;
    const topAo = dirShade * 1.0;

    const vBase = wallPos.length / 3;
    wallPos.push(
      p0.x, 0, p0.z,
      p1.x, 0, p1.z,
      p1.x, h, p1.z,
      p0.x, h, p0.z
    );
    wallNorm.push(
      nx, 0, nz,
      nx, 0, nz,
      nx, 0, nz,
      nx, 0, nz
    );
    wallUv.push(0, 0, u1, 0, u1, vTop, 0, vTop);
    wallCol.push(
      tint.r * groundAo, tint.g * groundAo, tint.b * groundAo,
      tint.r * groundAo, tint.g * groundAo, tint.b * groundAo,
      tint.r * topAo, tint.g * topAo, tint.b * topAo,
      tint.r * topAo, tint.g * topAo, tint.b * topAo
    );
    wallAoOut.push(groundAo, groundAo, topAo, topAo);
    wallIdx.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
  }

  // Indexed single-sided outward roof cap (0 interior faces, 0 duplicated vertices)
  const rBase = roofPos.length / 3;
  const roofScale = 0.065;
  for (let i = 0; i < ordered.length; i++) {
    const p = ordered[i];
    roofPos.push(p.x, h, p.z);
    roofNorm.push(0, 1, 0);
    roofUv.push(p.x * roofScale, p.z * roofScale);
  }
  for (let i = 0; i < tris.length; i++) {
    const [ia, ib, ic] = tris[i];
    roofIdx.push(rBase + ia, rBase + ib, rBase + ic);
  }

  const endVertex = wallPos.length / 3;
  return {
    kind: b.kind,
    featureKind: b.featureKind,
    variant: b.variant,
    startVertex,
    vertexCount: endVertex - startVertex,
  };
}

function getEndpointJunctionInset(
  x: number,
  z: number,
  selfRoadId: number,
  roads: RoadData[]
): number {
  let maxInset = 0;
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const other = roads[rIdx];
    if (other.id === selfRoadId) continue;
    const pad = other.width * 0.65 + 1.5;
    if (
      x < other.minX - pad ||
      x > other.maxX + pad ||
      z < other.minZ - pad ||
      z > other.maxZ + pad
    ) {
      continue;
    }
    const pts = other.points;
    const threshold = other.width * 0.56 + 1.0;
    const threshSq = threshold * threshold;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
      const dx = x - (a.x + vx * t);
      const dz = z - (a.z + vz * t);
      if (dx * dx + dz * dz < threshSq) {
        const needed = other.width * 0.5 + 0.55;
        if (needed > maxInset) maxInset = needed;
      }
    }
  }
  return maxInset;
}

function appendRoadAndCurbs(
  road: RoadData,
  yRoad: number,
  yCurbTop: number,
  curbWidth: number,
  allRoads: RoadData[],
  roadPos: number[],
  roadNorm: number[],
  roadUv: number[],
  sidewalkPos: number[],
  sidewalkNorm: number[],
  sidewalkUv: number[]
) {
  const pts = road.points;
  const hw = road.width * 0.5;
  const swOuter = hw + curbWidth;
  const crownLift = road.kind === 'main' ? 0.018 : 0.012;
  const curbLipW = 0.16;
  const curbRise = yCurbTop + (road.kind === 'main' ? 0.105 : 0.085);
  const yCurbBase = yRoad - 0.015;

  // Sloped normal magnitude for subtle 2-half road drainage camber
  const crownSlope = crownLift / Math.max(1, hw);
  const cNy = 1 / Math.hypot(crownSlope, 1);
  const cSide = crownSlope * cNy;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.25) continue;

    const ux = dx / len;
    const uz = dz / len;
    const nx = -uz;
    const nz = ux;

    const ext = Math.min(hw * 0.22, 0.9);
    const ax = a.x - ux * ext;
    const az = a.z - uz * ext;
    const bx = b.x + ux * ext;
    const bz = b.z + uz * ext;
    const vLen = (len + ext * 2) / 16;

    // 2-strip cambered asphalt carriageway (gutter -> crown -> gutter)
    const rLAx = ax + nx * hw;
    const rLAz = az + nz * hw;
    const rRAx = ax - nx * hw;
    const rRAz = az - nz * hw;
    const rRBx = bx - nx * hw;
    const rRBz = bz - nz * hw;
    const rLBx = bx + nx * hw;
    const rLBz = bz + nz * hw;

    // Left lane camber strip (+nx side -> center crown)
    appendTri(
      roadPos,
      roadNorm,
      roadUv,
      rLAx,
      yRoad,
      rLAz,
      0,
      0,
      bx,
      yRoad + crownLift,
      bz,
      0.5,
      vLen,
      ax,
      yRoad + crownLift,
      az,
      0.5,
      0,
      nx * cSide,
      cNy,
      nz * cSide
    );
    appendTri(
      roadPos,
      roadNorm,
      roadUv,
      rLAx,
      yRoad,
      rLAz,
      0,
      0,
      rLBx,
      yRoad,
      rLBz,
      0,
      vLen,
      bx,
      yRoad + crownLift,
      bz,
      0.5,
      vLen,
      nx * cSide,
      cNy,
      nz * cSide
    );

    // Right lane camber strip (center crown -> -nx side)
    appendTri(
      roadPos,
      roadNorm,
      roadUv,
      ax,
      yRoad + crownLift,
      az,
      0.5,
      0,
      rRBx,
      yRoad,
      rRBz,
      1,
      vLen,
      rRAx,
      yRoad,
      rRAz,
      1,
      0,
      -nx * cSide,
      cNy,
      -nz * cSide
    );
    appendTri(
      roadPos,
      roadNorm,
      roadUv,
      ax,
      yRoad + crownLift,
      az,
      0.5,
      0,
      bx,
      yRoad + crownLift,
      bz,
      0.5,
      vLen,
      rRBx,
      yRoad,
      rRBz,
      1,
      vLen,
      -nx * cSide,
      cNy,
      -nz * cSide
    );

    // Trim sidewalks cleanly back from intersecting cross-roads so curbs never jut onto asphalt intersections!
    const rawInsetA = getEndpointJunctionInset(a.x, a.z, road.id, allRoads);
    const rawInsetB = getEndpointJunctionInset(b.x, b.z, road.id, allRoads);
    const swStartOff = rawInsetA > 0 ? Math.min(len * 0.45, rawInsetA) : -ext;
    const swEndOff = rawInsetB > 0 ? Math.min(len * 0.45, rawInsetB) : -ext;
    const swSegLen = len - swStartOff - swEndOff;
    if (swSegLen < 0.6) continue;

    const swAx = a.x + ux * swStartOff;
    const swAz = a.z + uz * swStartOff;
    const swBx = b.x - ux * swEndOff;
    const swBz = b.z - uz * swEndOff;

    const sLAx = swAx + nx * hw;
    const sLAz = swAz + nz * hw;
    const sLBx = swBx + nx * hw;
    const sLBz = swBz + nz * hw;
    const sRAx = swAx - nx * hw;
    const sRAz = swAz - nz * hw;
    const sRBx = swBx - nx * hw;
    const sRBz = swBz - nz * hw;

    // 3D Beveled Granite Curbs + Raised Sidewalk Pavements (Left & Right)
    const svLen = swSegLen / 4;
    const lLipAx = swAx + nx * (hw + curbLipW);
    const lLipAz = swAz + nz * (hw + curbLipW);
    const lLipBx = swBx + nx * (hw + curbLipW);
    const lLipBz = swBz + nz * (hw + curbLipW);
    const lOutAx = swAx + nx * swOuter;
    const lOutAz = swAz + nz * swOuter;
    const lOutBx = swBx + nx * swOuter;
    const lOutBz = swBz + nz * swOuter;

    // Left curb bevel face (facing street -nx)
    appendTri(
      sidewalkPos,
      sidewalkNorm,
      sidewalkUv,
      lLipAx,
      curbRise,
      lLipAz,
      0.06,
      0,
      sLBx,
      yCurbBase,
      sLBz,
      0,
      svLen,
      sLAx,
      yCurbBase,
      sLAz,
      0,
      0,
      -nx * 0.72,
      0.69,
      -nz * 0.72
    );
    appendTri(
      sidewalkPos,
      sidewalkNorm,
      sidewalkUv,
      lLipAx,
      curbRise,
      lLipAz,
      0.06,
      0,
      lLipBx,
      curbRise,
      lLipBz,
      0.06,
      svLen,
      sLBx,
      yCurbBase,
      sLBz,
      0,
      svLen,
      -nx * 0.72,
      0.69,
      -nz * 0.72
    );

    // Left sidewalk top deck
    appendTri(
      sidewalkPos,
      sidewalkNorm,
      sidewalkUv,
      lOutAx,
      curbRise,
      lOutAz,
      0,
      0,
      lLipBx,
      curbRise,
      lLipBz,
      1,
      svLen,
      lLipAx,
      curbRise,
      lLipAz,
      1,
      0,
      0,
      1,
      0
    );
    appendTri(
      sidewalkPos,
      sidewalkNorm,
      sidewalkUv,
      lOutAx,
      curbRise,
      lOutAz,
      0,
      0,
      lOutBx,
      curbRise,
      lOutBz,
      0,
      svLen,
      lLipBx,
      curbRise,
      lLipBz,
      1,
      svLen,
      0,
      1,
      0
    );

    const rLipAx = swAx - nx * (hw + curbLipW);
    const rLipAz = swAz - nz * (hw + curbLipW);
    const rLipBx = swBx - nx * (hw + curbLipW);
    const rLipBz = swBz - nz * (hw + curbLipW);
    const rOutAx = swAx - nx * swOuter;
    const rOutAz = swAz - nz * swOuter;
    const rOutBx = swBx - nx * swOuter;
    const rOutBz = swBz - nz * swOuter;

    // Right curb bevel face (facing street +nx)
    appendTri(
      sidewalkPos,
      sidewalkNorm,
      sidewalkUv,
      sRAx,
      yCurbBase,
      sRAz,
      0,
      0,
      rLipBx,
      curbRise,
      rLipBz,
      0.06,
      svLen,
      rLipAx,
      curbRise,
      rLipAz,
      0.06,
      0,
      nx * 0.72,
      0.69,
      nz * 0.72
    );
    appendTri(
      sidewalkPos,
      sidewalkNorm,
      sidewalkUv,
      sRAx,
      yCurbBase,
      sRAz,
      0,
      0,
      sRBx,
      yCurbBase,
      sRBz,
      0,
      svLen,
      rLipBx,
      curbRise,
      rLipBz,
      0.06,
      svLen,
      nx * 0.72,
      0.69,
      nz * 0.72
    );

    // Right sidewalk top deck
    appendTri(
      sidewalkPos,
      sidewalkNorm,
      sidewalkUv,
      rLipAx,
      curbRise,
      rLipAz,
      0,
      0,
      rOutBx,
      curbRise,
      rOutBz,
      1,
      svLen,
      rOutAx,
      curbRise,
      rOutAz,
      1,
      0,
      0,
      1,
      0
    );
    appendTri(
      sidewalkPos,
      sidewalkNorm,
      sidewalkUv,
      rLipAx,
      curbRise,
      rLipAz,
      0,
      0,
      rLipBx,
      curbRise,
      rLipBz,
      0,
      svLen,
      rOutBx,
      curbRise,
      rOutBz,
      1,
      svLen,
      0,
      1,
      0
    );
  }
}

function buildTexturedBufferGeo(
  positions: number[],
  normals: number[],
  uvs: number[],
  colors?: number[],
  indices?: number[],
  addUv1 = true
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  const uvAttr = new THREE.Float32BufferAttribute(uvs, 2);
  geo.setAttribute('uv', uvAttr);
  if (addUv1) {
    geo.setAttribute('uv1', uvAttr);
  }
  if (colors) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  if (indices && indices.length > 0) {
    const vertexCount = positions.length / 3;
    geo.setIndex(
      vertexCount <= 65535
        ? new THREE.Uint16BufferAttribute(indices, 1)
        : new THREE.Uint32BufferAttribute(indices, 1)
    );
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function buildCity3D(
  world: ZoneWorldData,
  theme: CityTheme,
  maxAnisotropy: number,
  shadowsEnabled: boolean,
  textureQuality: TextureQuality = 'standard',
  skipBuildingIds?: Set<number>
): BuiltCity3D {
  const root = new THREE.Group();
  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const texturesToDispose: THREE.Texture[] = [];
  const textures = getProceduralTextures(maxAnisotropy, textureQuality);

  // Seamless PBR ground terrain with normal mapping, roughness variation & horizon AO
  const groundMat = new THREE.MeshStandardMaterial({
    color: theme.groundTintHex,
    map: textures.groundTerrain.map,
    normalMap: textures.groundTerrain.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.groundTerrain.roughnessMap,
    aoMap: textures.groundTerrain.aoMap,
    aoMapIntensity: 0.9,
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.35,
  });

  let groundGeo: THREE.BufferGeometry;
  if (world.waters.length > 0) {
    const outer = new THREE.Shape();
    outer.moveTo(-2100, -2100);
    outer.lineTo(2100, -2100);
    outer.lineTo(2100, 2100);
    outer.lineTo(-2100, 2100);
    outer.closePath();
    for (let i = 0; i < world.waters.length; i++) {
      const r = world.waters[i].ring;
      if (r.length < 3) continue;
      const hole = new THREE.Path();
      hole.moveTo(r[0].x, -r[0].z);
      for (let j = 1; j < r.length; j++) {
        hole.lineTo(r[j].x, -r[j].z);
      }
      hole.closePath();
      outer.holes.push(hole);
    }
    groundGeo = new THREE.ShapeGeometry(outer);
    const uvAttr = groundGeo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(
        i,
        (uvAttr.getX(i) + 2100) / 4200,
        (uvAttr.getY(i) + 2100) / 4200
      );
    }
    uvAttr.needsUpdate = true;
    groundGeo.setAttribute('uv1', uvAttr);
    groundGeo.rotateX(-Math.PI / 2);

    const isLowQual = textureQuality === 'low';
    const hillRingGeo = new THREE.RingGeometry(
      980,
      2150,
      isLowQual ? 48 : 96,
      isLowQual ? 8 : 16
    );
    hillRingGeo.rotateX(-Math.PI / 2);
    const hPos = hillRingGeo.getAttribute('position') as THREE.BufferAttribute;
    const hUv = hillRingGeo.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < hPos.count; i++) {
      const hx = hPos.getX(i);
      const hz = hPos.getZ(i);
      const r = Math.hypot(hx, hz);
      const blend = Math.max(0, Math.min(1, (r - 980) / 560));
      const smooth = blend * blend * (3 - 2 * blend);
      const elev = Math.max(0, (terrainNoise2D(hx, hz) + 0.55) * 9.5) * smooth;
      hPos.setY(i, elev);
      hUv.setXY(i, (hx + 2100) / 4200, (hz + 2100) / 4200);
    }
    hPos.needsUpdate = true;
    hUv.needsUpdate = true;
    hillRingGeo.setAttribute('uv1', hUv);
    hillRingGeo.computeVertexNormals();
    geometriesToDispose.push(hillRingGeo);
    const hillRingMesh = new THREE.Mesh(hillRingGeo, groundMat);
    hillRingMesh.position.y = 0.01;
    hillRingMesh.receiveShadow = shadowsEnabled;
    root.add(hillRingMesh);
  } else {
    // High-poly 112x112 terrain grid (or 48x48 on low-end) keeping Mirpur interior flat at y=0
    const terrainSegs = textureQuality === 'low' ? 48 : 112;
    groundGeo = new THREE.PlaneGeometry(4200, 4200, terrainSegs, terrainSegs);
    groundGeo.rotateX(-Math.PI / 2);
    const gPos = groundGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < gPos.count; i++) {
      const gx = gPos.getX(i);
      const gz = gPos.getZ(i);
      const r = Math.hypot(gx, gz);
      if (r > 960) {
        const blend = Math.min(1, (r - 960) / 580);
        const smooth = blend * blend * (3 - 2 * blend);
        const elev = Math.max(0, (terrainNoise2D(gx, gz) + 0.5) * 9.2) * smooth;
        gPos.setY(i, elev);
      }
    }
    gPos.needsUpdate = true;
    groundGeo.setAttribute('uv1', groundGeo.getAttribute('uv'));
    groundGeo.computeVertexNormals();
  }
  geometriesToDispose.push(groundGeo);

  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.y = 0;
  groundMesh.receiveShadow = shadowsEnabled;
  root.add(groundMesh);

  // Load user's uploaded highway asphalt texture (extracted from road__highway.glb)
  // Lanes run horizontally in the source PNG/JPG, so rotate 90° to align with road V length axis.
  const texLoader = new THREE.TextureLoader();
  const roadAniso = textureQuality === 'low' ? 1 : maxAnisotropy;
  const roadHighwayMainTex = texLoader.load('/road_highway_asphalt.jpg');
  roadHighwayMainTex.colorSpace = THREE.SRGBColorSpace;
  roadHighwayMainTex.wrapS = THREE.RepeatWrapping;
  roadHighwayMainTex.wrapT = THREE.RepeatWrapping;
  roadHighwayMainTex.center.set(0.5, 0.5);
  roadHighwayMainTex.rotation = Math.PI / 2;
  roadHighwayMainTex.anisotropy = roadAniso;

  const roadHighwayLaneTex = texLoader.load('/road_highway_asphalt.jpg');
  roadHighwayLaneTex.colorSpace = THREE.SRGBColorSpace;
  roadHighwayLaneTex.wrapS = THREE.RepeatWrapping;
  roadHighwayLaneTex.wrapT = THREE.RepeatWrapping;
  roadHighwayLaneTex.center.set(0.5, 0.5);
  roadHighwayLaneTex.rotation = Math.PI / 2;
  roadHighwayLaneTex.repeat.set(0.52, 1.0);
  roadHighwayLaneTex.anisotropy = roadAniso;

  texturesToDispose.push(roadHighwayMainTex, roadHighwayLaneTex);

  // Seamless PBR Asphalt Roads & Flush Concrete Sidewalks with normal, roughness & AO maps
  // Strict layer order: Ground (0) < Sidewalk (-1) < Lane Road (-2) < Main Road (-3)
  const mainRoadMat = new THREE.MeshStandardMaterial({
    color: theme.isDark ? 0x9aa4b2 : 0xffffff,
    map: roadHighwayMainTex,
    normalMap: textures.mainAsphalt.normalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: textures.mainAsphalt.roughnessMap,
    aoMap: textures.mainAsphalt.aoMap,
    aoMapIntensity: 0.85,
    roughness: 0.86,
    metalness: 0.04,
    envMapIntensity: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const laneRoadMat = new THREE.MeshStandardMaterial({
    color: theme.isDark ? 0x8f98a6 : 0xeef1f5,
    map: roadHighwayLaneTex,
    normalMap: textures.laneAsphalt.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.laneAsphalt.roughnessMap,
    aoMap: textures.laneAsphalt.aoMap,
    aoMapIntensity: 0.85,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.35,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: theme.sidewalkTintHex,
    map: textures.sidewalkCurb.map,
    normalMap: textures.sidewalkCurb.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: textures.sidewalkCurb.roughnessMap,
    aoMap: textures.sidewalkCurb.aoMap,
    aoMapIntensity: 0.95,
    roughness: 0.92,
    metalness: 0.02,
    envMapIntensity: 0.4,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  // Low-quality lightweight building materials (no PBR normal/roughness/AO overhead)
  const roofMat = new THREE.MeshLambertMaterial({
    color: theme.roofTintHex,
    map: textures.roofSlab.map,
    side: THREE.FrontSide,
  });

  const makeWallMat = (style: FacadeStyle) =>
    new THREE.MeshLambertMaterial({
      vertexColors: true,
      map: textures.facades[style].map,
      emissive: theme.windowEmissiveHex,
      emissiveMap: textures.windowEmissive,
      emissiveIntensity: theme.windowEmissiveIntensity,
      side: THREE.FrontSide,
    });

  const wallMaterials: Record<FacadeStyle, THREE.MeshLambertMaterial> = {
    plaster: makeWallMat('plaster'),
    concrete: makeWallMat('concrete'),
    brick: makeWallMat('brick'),
    shopfront: makeWallMat('shopfront'),
  };

  // Spatial chunk buckets (180m x 180m)
  // Store INDIVIDUAL road segments in each chunk so long highways never disappear
  const chunkBuckets = new Map<
    string,
    {
      ix: number;
      iz: number;
      buildings: BuildingData[];
      roadSegs: Array<{ roadId: number; kind: RoadData['kind']; width: number; a: PointXZ; b: PointXZ }>;
    }
  >();

  const getBucket = (ix: number, iz: number) => {
    const key = `${ix},${iz}`;
    let b = chunkBuckets.get(key);
    if (!b) {
      b = { ix, iz, buildings: [], roadSegs: [] };
      chunkBuckets.set(key, b);
    }
    return b;
  };

  for (const b of world.buildings) {
    const ix = Math.floor(b.centroid.x / CHUNK_SIZE);
    const iz = Math.floor(b.centroid.z / CHUNK_SIZE);
    getBucket(ix, iz).buildings.push(b);
  }

  for (const r of world.roads) {
    const pts = r.points;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const ix = Math.floor(mx / CHUNK_SIZE);
      const iz = Math.floor(mz / CHUNK_SIZE);
      getBucket(ix, iz).roadSegs.push({ roadId: r.id, kind: r.kind, width: r.width, a, b });
    }
  }

  const chunks: CityChunk[] = [];
  let residentialCount = 0;
  let commercialCount = 0;

  for (const [key, bucket] of chunkBuckets.entries()) {
    const chunkGroup = new THREE.Group();
    const cx = (bucket.ix + 0.5) * CHUNK_SIZE;
    const cz = (bucket.iz + 0.5) * CHUNK_SIZE;

    const wallMeshes: Partial<Record<FacadeStyle, THREE.Mesh>> = {};
    const wallRanges: Partial<Record<FacadeStyle, BuildingColorRange[]>> = {};
    const wallAoScales: Partial<Record<FacadeStyle, Float32Array>> = {};

    if (bucket.buildings.length > 0) {
      const styleBuffers: Record<
        FacadeStyle,
        {
          pos: number[];
          norm: number[];
          uv: number[];
          col: number[];
          ao: number[];
          idx: number[];
          ranges: BuildingColorRange[];
        }
      > = {
        plaster: { pos: [], norm: [], uv: [], col: [], ao: [], idx: [], ranges: [] },
        concrete: { pos: [], norm: [], uv: [], col: [], ao: [], idx: [], ranges: [] },
        brick: { pos: [], norm: [], uv: [], col: [], ao: [], idx: [], ranges: [] },
        shopfront: { pos: [], norm: [], uv: [], col: [], ao: [], idx: [], ranges: [] },
      };

      const roofPos: number[] = [];
      const roofNorm: number[] = [];
      const roofUv: number[] = [];
      const roofIdx: number[] = [];

      for (const b of bucket.buildings) {
        // Skip the 3–4 residential buildings replaced by modern_residential_building.glb
        if (skipBuildingIds && skipBuildingIds.has(b.id)) {
          continue;
        }
        // Dedicated custom 3D architectural builders render hospital, school, mosque, church, market, civic, and tin_shed in cityDetails.ts
        if (
          b.structureKind ||
          b.featureKind === 'hospital' ||
          b.featureKind === 'school' ||
          b.featureKind === 'tin_shed' ||
          b.isTinShed
        ) {
          continue;
        }
        if (b.featureKind === 'commercial' || b.kind === 'commercial') {
          commercialCount++;
        } else {
          residentialCount++;
        }
        const style = chooseFacadeStyle(b);
        const buf = styleBuffers[style];
        const tintHex = pickBuildingTint(b.kind, b.featureKind, b.variant, theme);
        const range = appendBuildingGeometry(
          b,
          buf.pos,
          buf.norm,
          buf.uv,
          buf.col,
          buf.ao,
          buf.idx,
          roofPos,
          roofNorm,
          roofUv,
          roofIdx,
          tintHex
        );
        if (range) buf.ranges.push(range);
      }

      for (const style of FACADE_STYLES) {
        const buf = styleBuffers[style];
        if (buf.pos.length === 0) continue;
        const geo = buildTexturedBufferGeo(
          buf.pos,
          buf.norm,
          buf.uv,
          buf.col,
          buf.idx,
          false
        );
        geometriesToDispose.push(geo);
        const mesh = new THREE.Mesh(geo, wallMaterials[style]);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.userData.isBuilding = true;
        chunkGroup.add(mesh);
        wallMeshes[style] = mesh;
        wallRanges[style] = buf.ranges;
        wallAoScales[style] = new Float32Array(buf.ao);
      }

      if (roofPos.length > 0) {
        const rGeo = buildTexturedBufferGeo(
          roofPos,
          roofNorm,
          roofUv,
          undefined,
          roofIdx,
          false
        );
        geometriesToDispose.push(rGeo);
        const rMesh = new THREE.Mesh(rGeo, roofMat);
        rMesh.castShadow = false;
        rMesh.receiveShadow = false;
        rMesh.userData.isBuilding = true;
        chunkGroup.add(rMesh);
      }
    }

    if (bucket.roadSegs.length > 0) {
      const mainPos: number[] = [];
      const mainNorm: number[] = [];
      const mainUv: number[] = [];
      const lanePos: number[] = [];
      const laneNorm: number[] = [];
      const laneUv: number[] = [];
      const swPos: number[] = [];
      const swNorm: number[] = [];
      const swUv: number[] = [];

      for (let rs = 0; rs < bucket.roadSegs.length; rs++) {
        const seg = bucket.roadSegs[rs];
        const segRoad = {
          id: seg.roadId,
          kind: seg.kind,
          highwayType: '',
          points: [seg.a, seg.b],
          width: seg.width,
          minX: 0,
          minZ: 0,
          maxX: 0,
          maxZ: 0,
        };
        if (seg.kind === 'main') {
          appendRoadAndCurbs(
            segRoad,
            0.048,
            0.03,
            3.2,
            world.roads,
            mainPos,
            mainNorm,
            mainUv,
            swPos,
            swNorm,
            swUv
          );
        } else {
          appendRoadAndCurbs(
            segRoad,
            0.036,
            0.024,
            1.85,
            world.roads,
            lanePos,
            laneNorm,
            laneUv,
            swPos,
            swNorm,
            swUv
          );
        }
      }

      if (lanePos.length > 0) {
        const lGeo = buildTexturedBufferGeo(lanePos, laneNorm, laneUv);
        geometriesToDispose.push(lGeo);
        const lMesh = new THREE.Mesh(lGeo, laneRoadMat);
        lMesh.receiveShadow = shadowsEnabled;
        chunkGroup.add(lMesh);
      }
      if (mainPos.length > 0) {
        const mGeo = buildTexturedBufferGeo(mainPos, mainNorm, mainUv);
        geometriesToDispose.push(mGeo);
        const mMesh = new THREE.Mesh(mGeo, mainRoadMat);
        mMesh.receiveShadow = shadowsEnabled;
        chunkGroup.add(mMesh);
      }
      if (swPos.length > 0) {
        const sGeo = buildTexturedBufferGeo(swPos, swNorm, swUv);
        geometriesToDispose.push(sGeo);
        const sMesh = new THREE.Mesh(sGeo, sidewalkMat);
        sMesh.receiveShadow = shadowsEnabled;
        chunkGroup.add(sMesh);
      }
    }

    root.add(chunkGroup);
    chunks.push({
      key,
      cx,
      cz,
      group: chunkGroup,
      wallMeshes,
      wallRanges,
      wallAoScales,
    });
  }

  // Smooth high-poly 40-seg tarmac junction pads at intersections AND T-junctions
  const juncNodes: Array<{ x: number; z: number; r: number }> = [];
  const juncGrid = new Map<string, Array<{ roadId: number; x: number; z: number; w: number }>>();
  const JCELL = 24;
  for (let i = 0; i < world.roads.length; i++) {
    const rd = world.roads[i];
    for (let p = 0; p < rd.points.length; p++) {
      const pt = rd.points[p];
      const gx = Math.floor(pt.x / JCELL);
      const gz = Math.floor(pt.z / JCELL);
      const k = `${gx},${gz}`;
      let list = juncGrid.get(k);
      if (!list) {
        list = [];
        juncGrid.set(k, list);
      }
      list.push({ roadId: rd.id, x: pt.x, z: pt.z, w: rd.width });
    }
  }
  const placedPad = new Set<string>();
  juncGrid.forEach((list) => {
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (a.roadId === b.roadId) continue;
        const dSq = (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
        if (dSq > 14 * 14) continue;
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        const pk = `${Math.round(mx / 10)},${Math.round(mz / 10)}`;
        if (placedPad.has(pk)) continue;
        placedPad.add(pk);
        juncNodes.push({ x: mx, z: mz, r: Math.min(a.w, b.w) * 0.48 });
      }
    }
  });
  // Also place tarmac pads at T-junction endpoints meeting another road's segment interior
  for (let i = 0; i < world.roads.length; i++) {
    const rd = world.roads[i];
    if (rd.points.length < 2) continue;
    for (const ptIdx of [0, rd.points.length - 1]) {
      const pt = rd.points[ptIdx];
      for (let r2 = 0; r2 < world.roads.length; r2++) {
        const other = world.roads[r2];
        if (other.id === rd.id) continue;
        const pad = other.width * 0.65 + 4;
        if (
          pt.x < other.minX - pad ||
          pt.x > other.maxX + pad ||
          pt.z < other.minZ - pad ||
          pt.z > other.maxZ + pad
        ) {
          continue;
        }
        const pts2 = other.points;
        for (let s = 0; s < pts2.length - 1; s++) {
          const a = pts2[s];
          const b = pts2[s + 1];
          const vx = b.x - a.x;
          const vz = b.z - a.z;
          const lenSq = vx * vx + vz * vz;
          if (lenSq < 1) continue;
          const t = Math.max(0, Math.min(1, ((pt.x - a.x) * vx + (pt.z - a.z) * vz) / lenSq));
          const px = a.x + vx * t;
          const pz = a.z + vz * t;
          const dSq = (px - pt.x) ** 2 + (pz - pt.z) ** 2;
          if (dSq < 8.5 * 8.5) {
            const mx = (pt.x + px) * 0.5;
            const mz = (pt.z + pz) * 0.5;
            const pk = `${Math.round(mx / 10)},${Math.round(mz / 10)}`;
            if (!placedPad.has(pk)) {
              placedPad.add(pk);
              juncNodes.push({ x: mx, z: mz, r: Math.min(rd.width, other.width) * 0.47 });
            }
            break;
          }
        }
      }
    }
  }
  let padMat: THREE.MeshStandardMaterial | null = null;
  if (juncNodes.length > 0) {
    const padGeo = new THREE.CircleGeometry(1, 36);
    padGeo.rotateX(-Math.PI / 2);
    const padUv = padGeo.getAttribute('uv');
    if (padUv) {
      for (let u = 0; u < padUv.count; u++) {
        padUv.setXY(u, padUv.getX(u) * 3.0, padUv.getY(u) * 3.0);
      }
      padUv.needsUpdate = true;
    }
    padGeo.setAttribute('uv1', padGeo.getAttribute('uv'));
    padMat = new THREE.MeshStandardMaterial({
      color: theme.isDark ? 0x8f98a6 : 0xcbd2db,
      map: textures.plainAsphalt.map,
      normalMap: textures.plainAsphalt.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.plainAsphalt.roughnessMap,
      aoMap: textures.plainAsphalt.aoMap,
      aoMapIntensity: 0.75,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const padMesh = new THREE.InstancedMesh(padGeo, padMat, juncNodes.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < juncNodes.length; i++) {
      const jn = juncNodes[i];
      dummy.position.set(jn.x, 0.042, jn.z);
      dummy.scale.set(jn.r, 1, jn.r);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      padMesh.setMatrixAt(i, dummy.matrix);
    }
    padMesh.instanceMatrix.needsUpdate = true;
    padMesh.receiveShadow = shadowsEnabled;
    padMesh.computeBoundingSphere();
    root.add(padMesh);
    geometriesToDispose.push(padGeo);
  }

  // High-Poly Procedural-Noise Street Trees (2 InstancedMesh draw calls)
  const trunkMat = new THREE.MeshStandardMaterial({
    color: theme.treeTrunkHex,
    map: textures.treeBark.map,
    normalMap: textures.treeBark.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: textures.treeBark.roughnessMap,
    aoMap: textures.treeBark.aoMap,
    aoMapIntensity: 0.9,
    roughness: 0.92,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    map: textures.treeFoliage.map,
    normalMap: textures.treeFoliage.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.treeFoliage.roughnessMap,
    aoMap: textures.treeFoliage.aoMap,
    aoMapIntensity: 0.85,
    roughness: 0.84,
    metalness: 0.02,
  });
  let trunkMesh: THREE.InstancedMesh | null = null;
  let foliageMesh: THREE.InstancedMesh | null = null;

  const roadCheckSegs: Array<{
    ax: number;
    az: number;
    dx: number;
    dz: number;
    lenSq: number;
    halfW: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }> = [];
  for (let r = 0; r < world.roads.length; r++) {
    const rd = world.roads[r];
    const pts = rd.points;
    const hw = rd.width * 0.5;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 0.01) continue;
      roadCheckSegs.push({
        ax: a.x,
        az: a.z,
        dx,
        dz,
        lenSq,
        halfW: hw,
        minX: Math.min(a.x, b.x) - hw - 3.5,
        maxX: Math.max(a.x, b.x) + hw + 3.5,
        minZ: Math.min(a.z, b.z) - hw - 3.5,
        maxZ: Math.max(a.z, b.z) + hw + 3.5,
      });
    }
  }
  const safeTrees = world.trees.filter((t) => {
    for (let i = 0; i < roadCheckSegs.length; i++) {
      const sg = roadCheckSegs[i];
      if (t.x < sg.minX || t.x > sg.maxX || t.z < sg.minZ || t.z > sg.maxZ) continue;
      const u = Math.max(
        0,
        Math.min(1, ((t.x - sg.ax) * sg.dx + (t.z - sg.az) * sg.dz) / sg.lenSq)
      );
      const px = sg.ax + sg.dx * u;
      const pz = sg.az + sg.dz * u;
      const clear = sg.halfW + 2.4;
      const ddx = t.x - px;
      const ddz = t.z - pz;
      if (ddx * ddx + ddz * ddz < clear * clear) return false;
    }
    return true;
  });

  if (safeTrees.length > 0) {
    const count = safeTrees.length;
    // Fluted 16-seg x 4-tier trunk with organic buttress root flare
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.44, 3.0, 16, 4);
    trunkGeo.translate(0, 1.5, 0);
    const tPos = trunkGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vy = tPos.getY(i);
      const vz = tPos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const rootBlend = Math.max(0, 1 - vy / 1.15);
      const flute = 1 + rootBlend * 0.24 * Math.cos(ang * 5);
      const sway = (vy / 3.0) * 0.08 * Math.sin(vy * 1.4);
      tPos.setXYZ(i, vx * flute + sway, vy, vz * flute);
    }
    tPos.needsUpdate = true;
    trunkGeo.setAttribute('uv1', trunkGeo.getAttribute('uv'));
    trunkGeo.computeVertexNormals();

    // High-poly noise-sculpted IcosahedronGeometry (detail 3 = 1,280 faces) + baked canopy AO
    const foliageGeo = new THREE.IcosahedronGeometry(2.1, 3);
    const fPos = foliageGeo.getAttribute('position') as THREE.BufferAttribute;
    const fColors = new Float32Array(fPos.count * 3);
    for (let i = 0; i < fPos.count; i++) {
      const vx = fPos.getX(i);
      const vy = fPos.getY(i);
      const vz = fPos.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      const nx = vx / len;
      const ny = vy / len;
      const nz = vz / len;
      const n = treeFbm3D(nx * 2.2, ny * 2.2, nz * 2.2);
      const disp = 1.0 + n * 0.22;
      const yFlatten = ny < 0 ? 0.78 : 0.94;
      fPos.setXYZ(i, vx * disp * 1.1, vy * disp * yFlatten + 3.85, vz * disp * 1.1);

      // Baked underside / pocket vertex AO
      const ao = Math.max(
        0.54,
        Math.min(1.06, 0.76 + ny * 0.26 + n * 0.14)
      );
      fColors[i * 3] = ao;
      fColors[i * 3 + 1] = ao;
      fColors[i * 3 + 2] = ao;
    }
    fPos.needsUpdate = true;
    foliageGeo.setAttribute('color', new THREE.BufferAttribute(fColors, 3));
    foliageGeo.setAttribute('uv1', foliageGeo.getAttribute('uv'));
    foliageGeo.computeVertexNormals();

    geometriesToDispose.push(trunkGeo, foliageGeo);

    trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    foliageMesh = new THREE.InstancedMesh(foliageGeo, foliageMat, count);
    trunkMesh.castShadow = shadowsEnabled;
    foliageMesh.castShadow = shadowsEnabled;

    const dummy = new THREE.Object3D();
    const baseFoliage = new THREE.Color(theme.treeFoliageHex);
    const tint = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const t = safeTrees[i];
      dummy.position.set(t.x, 0, t.z);
      dummy.rotation.set(0, t.rotation, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      foliageMesh.setMatrixAt(i, dummy.matrix);

      const shade = 0.86 + (i % 5) * 0.07;
      tint.copy(baseFoliage).multiplyScalar(shade);
      foliageMesh.setColorAt(i, tint);
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    foliageMesh.instanceMatrix.needsUpdate = true;
    if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;
    trunkMesh.computeBoundingSphere();
    foliageMesh.computeBoundingSphere();

    root.add(trunkMesh);
    root.add(foliageMesh);
  }

  return {
    root,
    groundMesh,
    groundMat,
    mainRoadMat,
    laneRoadMat,
    sidewalkMat,
    padMat,
    roofMat,
    wallMaterials,
    trunkMesh,
    foliageMesh,
    trunkMat,
    foliageMat,
    chunks,
    geometriesToDispose,
    texturesToDispose,
    renderedCounts: {
      residential_apt: residentialCount,
      commercial: commercialCount,
    },
  };
}

export function applyTextureQualityToCity3D(
  city: BuiltCity3D,
  maxAnisotropy: number,
  quality: TextureQuality
): void {
  const textures = getProceduralTextures(maxAnisotropy, quality);

  city.groundMat.map = textures.groundTerrain.map;
  city.groundMat.normalMap = textures.groundTerrain.normalMap;
  city.groundMat.roughnessMap = textures.groundTerrain.roughnessMap;
  city.groundMat.aoMap = textures.groundTerrain.aoMap;
  city.groundMat.needsUpdate = true;

  // Keep user's uploaded highway asphalt texture on main & lane roads; refresh normal/roughness/AO maps
  city.mainRoadMat.normalMap = textures.mainAsphalt.normalMap;
  city.mainRoadMat.roughnessMap = textures.mainAsphalt.roughnessMap;
  city.mainRoadMat.aoMap = textures.mainAsphalt.aoMap;
  city.mainRoadMat.needsUpdate = true;

  city.laneRoadMat.normalMap = textures.laneAsphalt.normalMap;
  city.laneRoadMat.roughnessMap = textures.laneAsphalt.roughnessMap;
  city.laneRoadMat.aoMap = textures.laneAsphalt.aoMap;
  city.laneRoadMat.needsUpdate = true;

  if (city.padMat) {
    city.padMat.map = textures.plainAsphalt.map;
    city.padMat.normalMap = textures.plainAsphalt.normalMap;
    city.padMat.roughnessMap = textures.plainAsphalt.roughnessMap;
    city.padMat.aoMap = textures.plainAsphalt.aoMap;
    city.padMat.needsUpdate = true;
  }

  city.sidewalkMat.map = textures.sidewalkCurb.map;
  city.sidewalkMat.normalMap = textures.sidewalkCurb.normalMap;
  city.sidewalkMat.roughnessMap = textures.sidewalkCurb.roughnessMap;
  city.sidewalkMat.aoMap = textures.sidewalkCurb.aoMap;
  city.sidewalkMat.needsUpdate = true;

  city.roofMat.map = textures.roofSlab.map;
  city.roofMat.needsUpdate = true;

  city.trunkMat.map = textures.treeBark.map;
  city.trunkMat.normalMap = textures.treeBark.normalMap;
  city.trunkMat.roughnessMap = textures.treeBark.roughnessMap;
  city.trunkMat.aoMap = textures.treeBark.aoMap;
  city.trunkMat.needsUpdate = true;

  city.foliageMat.map = textures.treeFoliage.map;
  city.foliageMat.normalMap = textures.treeFoliage.normalMap;
  city.foliageMat.roughnessMap = textures.treeFoliage.roughnessMap;
  city.foliageMat.aoMap = textures.treeFoliage.aoMap;
  city.foliageMat.needsUpdate = true;

  for (const style of FACADE_STYLES) {
    const mat = city.wallMaterials[style];
    mat.map = textures.facades[style].map;
    mat.emissiveMap = textures.windowEmissive;
    mat.needsUpdate = true;
  }
}

export function applyThemeToCity3D(
  city: BuiltCity3D,
  themeId: ThemeId
): void {
  const theme = CITY_THEMES[themeId];

  city.groundMat.color.setHex(theme.groundTintHex);
  city.mainRoadMat.color.setHex(theme.isDark ? 0x9aa4b2 : 0xffffff);
  city.laneRoadMat.color.setHex(theme.isDark ? 0x8f98a6 : 0xeef1f5);
  if (city.padMat) {
    city.padMat.color.setHex(theme.isDark ? 0x9aa4b2 : 0xdadfe6);
  }
  city.sidewalkMat.color.setHex(theme.sidewalkTintHex);
  city.roofMat.color.setHex(theme.roofTintHex);

  for (const style of FACADE_STYLES) {
    const mat = city.wallMaterials[style];
    mat.emissive.setHex(theme.windowEmissiveHex);
    mat.emissiveIntensity = theme.windowEmissiveIntensity;
  }

  const tmpColor = new THREE.Color();
  for (let c = 0; c < city.chunks.length; c++) {
    const chunk = city.chunks[c];
    for (const style of FACADE_STYLES) {
      const mesh = chunk.wallMeshes[style];
      const ranges = chunk.wallRanges[style];
      const aoScales = chunk.wallAoScales[style];
      if (!mesh || !ranges) continue;

      const colorAttr = mesh.geometry.getAttribute(
        'color'
      ) as THREE.BufferAttribute;
      const arr = colorAttr.array as Float32Array;

      for (let r = 0; r < ranges.length; r++) {
        const range = ranges[r];
        tmpColor.set(
          pickBuildingTint(range.kind, range.featureKind, range.variant, theme)
        );

        const endV = range.startVertex + range.vertexCount;
        for (let v = range.startVertex; v < endV; v++) {
          const ao = aoScales ? aoScales[v] : 1;
          const idx = v * 3;
          arr[idx] = tmpColor.r * ao;
          arr[idx + 1] = tmpColor.g * ao;
          arr[idx + 2] = tmpColor.b * ao;
        }
      }
      colorAttr.needsUpdate = true;
    }
  }

  city.trunkMat.color.setHex(theme.treeTrunkHex);
  if (city.foliageMesh) {
    const baseFoliage = new THREE.Color(theme.treeFoliageHex);
    const tint = new THREE.Color();
    for (let i = 0; i < city.foliageMesh.count; i++) {
      const shade = 0.86 + (i % 5) * 0.07;
      tint.copy(baseFoliage).multiplyScalar(shade);
      city.foliageMesh.setColorAt(i, tint);
    }
    if (city.foliageMesh.instanceColor) {
      city.foliageMesh.instanceColor.needsUpdate = true;
    }
  }
}

export function setCityShadowsEnabled(
  city: BuiltCity3D,
  enabled: boolean
): void {
  city.groundMesh.receiveShadow = enabled;
  if (city.trunkMesh) city.trunkMesh.castShadow = enabled;
  if (city.foliageMesh) city.foliageMesh.castShadow = enabled;
  for (const chunk of city.chunks) {
    for (const child of chunk.group.children) {
      if (child.userData.isBuilding) {
        child.castShadow = false;
        child.receiveShadow = false;
      } else {
        child.receiveShadow = enabled;
      }
    }
  }
}

export function updateChunkVisibility(
  city: BuiltCity3D,
  playerX: number,
  playerZ: number,
  drawDistance: number
): { visibleChunks: number; totalChunks: number } {
  const maxDistSq = (drawDistance + CHUNK_SIZE * 0.72) ** 2;
  let visibleChunks = 0;
  for (let i = 0; i < city.chunks.length; i++) {
    const chunk = city.chunks[i];
    const dx = chunk.cx - playerX;
    const dz = chunk.cz - playerZ;
    const show = dx * dx + dz * dz <= maxDistSq;
    chunk.group.visible = show;
    if (show) visibleChunks++;
  }
  return { visibleChunks, totalChunks: city.chunks.length };
}

export function disposeCity3D(city: BuiltCity3D): void {
  for (const geo of city.geometriesToDispose) {
    geo.dispose();
  }
  for (const tex of city.texturesToDispose) {
    tex.dispose();
  }
  city.groundMat.dispose();
  city.mainRoadMat.dispose();
  city.laneRoadMat.dispose();
  city.sidewalkMat.dispose();
  if (city.padMat) city.padMat.dispose();
  city.roofMat.dispose();
  for (const style of FACADE_STYLES) {
    city.wallMaterials[style].dispose();
  }
  city.trunkMat.dispose();
  city.foliageMat.dispose();
}
