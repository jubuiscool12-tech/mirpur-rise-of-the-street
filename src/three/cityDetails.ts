import * as THREE from 'three';
import { isPointClearOfBuildingsXZ } from '../services/overpassClient';
import { buildSpecialLandmarkStructures } from './landmarkStructures';
import { getProceduralTextures, type TextureQuality } from './textures';
import type { CityTheme } from './themes';
import type { BuildingData, PointXZ, ZoneWorldData } from '../types/world';

export interface CityDetailsRig {
  root: THREE.Group;
  lampBulbMat: THREE.MeshStandardMaterial;
  foliageMesh: THREE.InstancedMesh | null;
  trunkMat: THREE.MeshStandardMaterial;
  waterMat: THREE.MeshStandardMaterial | null;
  hospitalWallMat: THREE.MeshLambertMaterial | null;
  schoolWallMat: THREE.MeshLambertMaterial | null;
  tinWallMat: THREE.MeshLambertMaterial | null;
  tinRoofMat: THREE.MeshLambertMaterial | null;
  mosqueWallMat: THREE.MeshLambertMaterial | null;
  churchWallMat: THREE.MeshLambertMaterial | null;
  marketWallMat: THREE.MeshLambertMaterial | null;
  civicWallMat: THREE.MeshLambertMaterial | null;
  featureMeshCounts: {
    hospital: number;
    school: number;
    tin_shed: number;
    canal_water: number;
    bridge: number;
    park: number;
    mosque: number;
    church: number;
    market: number;
    civic: number;
  };
  disposables: Array<{ dispose: () => void }>;
}

const UMBRELLA_COLORS = [
  0xdc2626, // Dhaka bazaar red
  0xeab308, // turmeric yellow
  0x0d9488, // teal
  0xea580c, // orange
  0x2563eb, // royal blue
  0x16a34a, // emerald green
];

function hash2(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Computes a tight oriented footprint (width, depth, yaw) aligned to the building's longest edge
 * so dedicated InstancedMesh groups match real OSM footprints cleanly.
 */
function computeOrientedBox(b: BuildingData): {
  cx: number;
  cz: number;
  w: number;
  d: number;
  yaw: number;
} {
  const ring = b.ring;
  let yaw = 0;
  let maxLenSq = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const p = ring[(i + 1) % ring.length];
    const dx = p.x - a.x;
    const dz = p.z - a.z;
    const lSq = dx * dx + dz * dz;
    if (lSq > maxLenSq) {
      maxLenSq = lSq;
      yaw = Math.atan2(dz, dx);
    }
  }
  const cos = Math.cos(-yaw);
  const sin = Math.sin(-yaw);
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const rx = ring[i].x - b.centroid.x;
    const rz = ring[i].z - b.centroid.z;
    const u = rx * cos - rz * sin;
    const v = rx * sin + rz * cos;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const localCx = (minU + maxU) * 0.5;
  const localCz = (minV + maxV) * 0.5;
  const cosB = Math.cos(yaw);
  const sinB = Math.sin(yaw);
  return {
    cx: b.centroid.x + localCx * cosB - localCz * sinB,
    cz: b.centroid.z + localCx * sinB + localCz * cosB,
    w: Math.max(2.2, (maxU - minU) * 0.96),
    d: Math.max(2.2, (maxV - minV) * 0.96),
    yaw,
  };
}

function fitOrientedBoxClearOfRoads(
  b: BuildingData,
  roadSegs: Array<{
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
  }>
): {
  cx: number;
  cz: number;
  w: number;
  d: number;
  yaw: number;
} {
  const ob = computeOrientedBox(b);
  const ux = Math.cos(ob.yaw);
  const uz = Math.sin(ob.yaw);
  const nx = -uz;
  const nz = ux;

  for (let pass = 0; pass < 3; pass++) {
    const hw = ob.w * 0.5;
    const hd = ob.d * 0.5;
    let worstPen = 0;
    let pushX = 0;
    let pushZ = 0;

    const corners = [
      { x: ob.cx + ux * hw + nx * hd, z: ob.cz + uz * hw + nz * hd },
      { x: ob.cx + ux * hw - nx * hd, z: ob.cz + uz * hw - nz * hd },
      { x: ob.cx - ux * hw + nx * hd, z: ob.cz - uz * hw + nz * hd },
      { x: ob.cx - ux * hw - nx * hd, z: ob.cz - uz * hw - nz * hd },
    ];

    for (let s = 0; s < roadSegs.length; s++) {
      const sg = roadSegs[s];
      const clear = sg.halfW + 0.85;
      if (
        ob.cx + hw + hd < sg.minX ||
        ob.cx - hw - hd > sg.maxX ||
        ob.cz + hw + hd < sg.minZ ||
        ob.cz - hw - hd > sg.maxZ
      ) {
        continue;
      }
      for (let c = 0; c < corners.length; c++) {
        const pt = corners[c];
        const t = Math.max(
          0,
          Math.min(1, ((pt.x - sg.ax) * sg.dx + (pt.z - sg.az) * sg.dz) / sg.lenSq)
        );
        const rx = sg.ax + sg.dx * t;
        const rz = sg.az + sg.dz * t;
        const dx = pt.x - rx;
        const dz = pt.z - rz;
        const dist = Math.hypot(dx, dz);
        const pen = clear - dist;
        if (pen > worstPen) {
          worstPen = pen;
          const ct = Math.max(
            0,
            Math.min(1, ((ob.cx - sg.ax) * sg.dx + (ob.cz - sg.az) * sg.dz) / sg.lenSq)
          );
          const cdx = ob.cx - (sg.ax + sg.dx * ct);
          const cdz = ob.cz - (sg.az + sg.dz * ct);
          const clen = Math.hypot(cdx, cdz);
          if (clen > 0.1) {
            pushX = cdx / clen;
            pushZ = cdz / clen;
          } else if (dist > 1e-4) {
            pushX = dx / dist;
            pushZ = dz / dist;
          }
        }
      }
    }

    if (worstPen <= 0.1) break;
    // Shrink slightly AND nudge away so corners never overhang into asphalt
    if (ob.w > 4.2 && ob.d > 4.2) {
      const shrink = Math.min(worstPen * 0.7, Math.min(ob.w, ob.d) * 0.22);
      ob.w -= shrink;
      ob.d -= shrink;
    }
    const shift = Math.min(worstPen * 0.65, 3.2);
    ob.cx += pushX * shift;
    ob.cz += pushZ * shift;
  }

  return ob;
}

function appendFlatPolygon(
  ring: PointXZ[],
  y: number,
  uvScale: number,
  pos: number[],
  norm: number[],
  uv: number[]
) {
  if (ring.length < 3) return;
  let signedArea = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    signedArea += a.x * b.z - b.x * a.z;
  }
  const ordered = signedArea < 0 ? ring : [...ring].reverse();
  const shapePts = ordered.map((p) => new THREE.Vector2(p.x, -p.z));
  const tris = THREE.ShapeUtils.triangulateShape(shapePts, []);
  for (let i = 0; i < tris.length; i++) {
    const [ia, ib, ic] = tris[i];
    const a = ordered[ia];
    const b = ordered[ib];
    const c = ordered[ic];
    pos.push(a.x, y, a.z, b.x, y, b.z, c.x, y, c.z);
    norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(
      a.x * uvScale,
      a.z * uvScale,
      b.x * uvScale,
      b.z * uvScale,
      c.x * uvScale,
      c.z * uvScale
    );
  }
}

function appendWallRibbon(
  ring: PointXZ[],
  yBottom: number,
  yTop: number,
  pos: number[],
  norm: number[],
  uv: number[]
) {
  if (ring.length < 2) return;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const nx = -dz / len;
    const nz = dx / len;
    const u1 = len / 8;
    pos.push(
      a.x, yBottom, a.z,
      b.x, yBottom, b.z,
      b.x, yTop, b.z,
      a.x, yBottom, a.z,
      b.x, yTop, b.z,
      a.x, yTop, a.z
    );
    norm.push(
      nx, 0.2, nz, nx, 0.2, nz, nx, 0.2, nz,
      nx, 0.2, nz, nx, 0.2, nz, nx, 0.2, nz
    );
    uv.push(0, 0, u1, 0, u1, 1, 0, 0, u1, 1, 0, 1);
  }
}

function makeGeoFromBuffers(
  pos: number[],
  norm: number[],
  uv: number[]
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  const uvAttr = new THREE.Float32BufferAttribute(uv, 2);
  geo.setAttribute('uv', uvAttr);
  geo.setAttribute('uv1', uvAttr);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 5-face hollow paper shell box (4 walls + roof, NO bottom face = 10 tris vs 12 tris).
 */
function createOpenBottomShellBoxGeometry(): THREE.BufferGeometry {
  const pos = new Float32Array([
    // +X
    0.5, -0.5, 0.5,   0.5, -0.5, -0.5,  0.5, 0.5, -0.5,   0.5, 0.5, 0.5,
    // -X
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5,  -0.5, 0.5, 0.5,   -0.5, 0.5, -0.5,
    // +Y (top)
    -0.5, 0.5, 0.5,   0.5, 0.5, 0.5,    0.5, 0.5, -0.5,   -0.5, 0.5, -0.5,
    // +Z
    -0.5, -0.5, 0.5,  0.5, -0.5, 0.5,   0.5, 0.5, 0.5,    -0.5, 0.5, 0.5,
    // -Z
    0.5, -0.5, -0.5,  -0.5, -0.5, -0.5, -0.5, 0.5, -0.5,  0.5, 0.5, -0.5,
  ]);
  const norm = new Float32Array([
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
    0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
  ]);
  const uv = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]);
  const idx = new Uint16Array([
    0, 1, 2, 0, 2, 3,
    4, 5, 6, 4, 6, 7,
    8, 9, 10, 8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  const uvAttr = new THREE.BufferAttribute(uv, 2);
  geo.setAttribute('uv', uvAttr);
  geo.setAttribute('uv1', uvAttr);
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

function detailTreeFbm3D(x: number, y: number, z: number): number {
  const a = Math.sin(x * 1.9 + y * 1.4) * Math.cos(z * 1.8 - y * 1.1);
  const b = Math.sin(x * 3.7 - z * 3.1 + y * 2.5) * 0.48;
  const c = Math.cos(x * 6.3 + y * 5.2 + z * 5.8) * 0.22;
  return a + b + c;
}

function createScallopedUmbrellaGeometry(): THREE.BufferGeometry {
  // High-poly 24-radial x 5-ring scalloped market parasol with rib ridges
  const radialSegs = 24;
  const rings = 5;
  const geo = new THREE.ConeGeometry(1.75, 0.74, radialSegs, rings, true);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const t = Math.min(1, r / 1.75);
    const ang = Math.atan2(z, x);
    // 8 structural umbrella ribs + gentle sagging fabric lobes between ribs
    const ribPhase = Math.abs(Math.sin(ang * 4));
    const sag = -0.08 * t * t * ribPhase;
    // Slight dome crown curvature
    const crownLift = 0.11 * Math.sin(t * Math.PI);
    pos.setXYZ(i, x, y + crownLift + sag + 2.68, z);
  }
  pos.needsUpdate = true;
  geo.setAttribute('uv1', geo.getAttribute('uv'));
  geo.computeVertexNormals();
  return geo;
}

export function buildCityDetails(
  world: ZoneWorldData,
  theme: CityTheme,
  shadowsEnabled: boolean,
  maxAnisotropy = 4,
  quality: TextureQuality = 'standard'
): CityDetailsRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const textures = getProceduralTextures(maxAnisotropy, quality);

  // =========================================================================
  // 1. SPLIT InstancedMesh GROUPS BY featureKind (each with its OWN material!)
  // =========================================================================
  const hospitalWallMats: THREE.Matrix4[] = [];
  const hospitalTrimMats: THREE.Matrix4[] = [];
  const hospitalCrossMats: THREE.Matrix4[] = [];
  const hospitalSignMats: THREE.Matrix4[] = [];

  const schoolWallMats: THREE.Matrix4[] = [];
  const schoolTrimMats: THREE.Matrix4[] = [];

  const tinWallMats: THREE.Matrix4[] = [];
  const tinRoofMats: THREE.Matrix4[] = [];
  const tinColors: number[] = [];

  // Precompute road segments early so BOTH custom landmark OBBs AND roadside props stay 100% clear of roads!
  interface RoadSegCheck {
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
  }
  const roadSegs: RoadSegCheck[] = [];
  for (let r = 0; r < world.roads.length; r++) {
    const rd = world.roads[r];
    const pts = rd.points;
    const halfW = rd.width * 0.5;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 0.01) continue;
      roadSegs.push({
        ax: a.x,
        az: a.z,
        dx,
        dz,
        lenSq,
        halfW,
        minX: Math.min(a.x, b.x) - halfW - 3.5,
        maxX: Math.max(a.x, b.x) + halfW + 3.5,
        minZ: Math.min(a.z, b.z) - halfW - 3.5,
        maxZ: Math.max(a.z, b.z) + halfW + 3.5,
      });
    }
  }
  const safeOrientedBox = (b: BuildingData) => fitOrientedBoxClearOfRoads(b, roadSegs);

  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    const fk = b.featureKind;
    const sk = b.structureKind;

    // Skip mosque, church, market, civic — rendered with rich custom 3D architecture below
    if (sk === 'mosque' || sk === 'church' || sk === 'market' || sk === 'civic') {
      continue;
    }

    // 1A. HOSPITAL InstancedMesh group (off-white/light-blue + red roof cross marker & sign)
    if (fk === 'hospital' || sk === 'hospital') {
      const ob = safeOrientedBox(b);
      const h = Math.max(9.5, b.height);
      dummy.position.set(ob.cx, h * 0.5, ob.cz);
      dummy.rotation.set(0, -ob.yaw, 0);
      dummy.scale.set(ob.w, h, ob.d);
      dummy.updateMatrix();
      hospitalWallMats.push(dummy.matrix.clone());

      // Light-blue parapet roof trim
      dummy.position.set(ob.cx, h + 0.35, ob.cz);
      dummy.rotation.set(0, -ob.yaw, 0);
      dummy.scale.set(ob.w + 0.5, 0.7, ob.d + 0.5);
      dummy.updateMatrix();
      hospitalTrimMats.push(dummy.matrix.clone());

      // Roof red cross marker
      dummy.position.set(ob.cx, h + 0.85, ob.cz);
      dummy.rotation.set(0, -ob.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      hospitalCrossMats.push(dummy.matrix.clone());

      // Front facade red cross sign
      const nx = -Math.sin(ob.yaw);
      const nz = Math.cos(ob.yaw);
      dummy.position.set(
        ob.cx + nx * (ob.d * 0.5 + 0.25),
        Math.max(5.5, h - 2.6),
        ob.cz + nz * (ob.d * 0.5 + 0.25)
      );
      dummy.rotation.order = 'YXZ';
      dummy.rotation.set(Math.PI / 2, -ob.yaw, 0);
      dummy.scale.set(0.62, 0.62, 0.62);
      dummy.updateMatrix();
      dummy.rotation.order = 'XYZ';
      hospitalSignMats.push(dummy.matrix.clone());
      continue;
    }

    // 1B. SCHOOL InstancedMesh group (warm cream walls + terracotta roof trim)
    if (fk === 'school' || sk === 'school') {
      const ob = safeOrientedBox(b);
      const h = Math.max(8.5, b.height);
      dummy.position.set(ob.cx, h * 0.5, ob.cz);
      dummy.rotation.set(0, -ob.yaw, 0);
      dummy.scale.set(ob.w, h, ob.d);
      dummy.updateMatrix();
      schoolWallMats.push(dummy.matrix.clone());

      // Warm terracotta roof/courtyard parapet border
      dummy.position.set(ob.cx, h + 0.34, ob.cz);
      dummy.rotation.set(0, -ob.yaw, 0);
      dummy.scale.set(ob.w + 0.45, 0.68, ob.d + 0.45);
      dummy.updateMatrix();
      schoolTrimMats.push(dummy.matrix.clone());
      continue;
    }

    // 1C. TIN SHED InstancedMesh group (corrugated zinc/grey-blue at 3-5m)
    if (fk === 'tin_shed' || b.isTinShed) {
      const ob = safeOrientedBox(b);
      const h = Math.min(5.0, Math.max(3.0, b.height));
      dummy.position.set(ob.cx, h * 0.5, ob.cz);
      dummy.rotation.set(0, -ob.yaw, 0);
      dummy.scale.set(ob.w, h, ob.d);
      dummy.updateMatrix();
      tinWallMats.push(dummy.matrix.clone());

      const roofH = Math.max(0.42, Math.min(0.9, Math.min(ob.w, ob.d) * 0.08));
      dummy.position.set(ob.cx, h + roofH * 0.45, ob.cz);
      dummy.rotation.set(0, -ob.yaw, 0);
      dummy.scale.set(ob.w + 0.55, roofH, ob.d + 0.55);
      dummy.updateMatrix();
      tinRoofMats.push(dummy.matrix.clone());
      tinColors.push(
        i % 3 === 0 ? 0x99afc2 : i % 3 === 1 ? 0x7b90a4 : 0xacb9c7
      );
      continue;
    }
  }

  const shellBoxGeo = createOpenBottomShellBoxGeometry();
  const overhangBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  overhangBoxGeo.setAttribute('uv1', overhangBoxGeo.getAttribute('uv'));
  disposables.push(shellBoxGeo, overhangBoxGeo);

  // HOSPITAL InstancedMesh group (low-quality matte walls + red cross marker)
  let hospitalWallMat: THREE.MeshLambertMaterial | null = null;
  if (hospitalWallMats.length > 0) {
    hospitalWallMat = new THREE.MeshLambertMaterial({
      color: theme.isDark ? 0xc2daf0 : 0xf4fafe,
      map: textures.facades.plaster.map,
      side: THREE.FrontSide,
    });
    const hospWallMesh = new THREE.InstancedMesh(
      shellBoxGeo,
      hospitalWallMat,
      hospitalWallMats.length
    );
    hospWallMesh.name = 'feature_hospital_walls';
    hospWallMesh.castShadow = false;
    hospWallMesh.receiveShadow = false;

    const hospTrimMat = new THREE.MeshLambertMaterial({
      color: 0xbfdbfe,
      side: THREE.FrontSide,
    });
    const hospTrimMesh = new THREE.InstancedMesh(
      overhangBoxGeo,
      hospTrimMat,
      hospitalTrimMats.length
    );
    hospTrimMesh.name = 'feature_hospital_trim';

    for (let i = 0; i < hospitalWallMats.length; i++) {
      hospWallMesh.setMatrixAt(i, hospitalWallMats[i]);
      hospTrimMesh.setMatrixAt(i, hospitalTrimMats[i]);
    }
    hospWallMesh.instanceMatrix.needsUpdate = true;
    hospTrimMesh.instanceMatrix.needsUpdate = true;
    hospWallMesh.computeBoundingSphere();
    hospTrimMesh.computeBoundingSphere();
    root.add(hospWallMesh, hospTrimMesh);
    disposables.push(hospitalWallMat, hospTrimMat);

    const crossBarGeo = new THREE.BoxGeometry(3.6, 0.34, 1.15);
    const crossBarMat = new THREE.MeshLambertMaterial({
      color: 0xdc2626,
      emissive: 0x991b1b,
      emissiveIntensity: 0.35,
    });
    const allCross = [...hospitalCrossMats, ...hospitalSignMats];
    const barA = new THREE.InstancedMesh(crossBarGeo, crossBarMat, allCross.length);
    const barB = new THREE.InstancedMesh(crossBarGeo, crossBarMat, allCross.length);
    barA.name = 'feature_hospital_cross_a';
    barB.name = 'feature_hospital_cross_b';
    const rot90 = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    const tmpM = new THREE.Matrix4();
    for (let i = 0; i < allCross.length; i++) {
      barA.setMatrixAt(i, allCross[i]);
      tmpM.multiplyMatrices(allCross[i], rot90);
      barB.setMatrixAt(i, tmpM);
    }
    barA.instanceMatrix.needsUpdate = true;
    barB.instanceMatrix.needsUpdate = true;
    barA.computeBoundingSphere();
    barB.computeBoundingSphere();
    root.add(barA, barB);
    disposables.push(crossBarGeo, crossBarMat);
  }

  // SCHOOL InstancedMesh group (low-quality warm cream walls + terracotta parapet trim)
  let schoolWallMat: THREE.MeshLambertMaterial | null = null;
  if (schoolWallMats.length > 0) {
    schoolWallMat = new THREE.MeshLambertMaterial({
      color: theme.isDark ? 0xcfb092 : 0xf7e3c4,
      map: textures.facades.plaster.map,
      side: THREE.FrontSide,
    });
    const schWallMesh = new THREE.InstancedMesh(
      shellBoxGeo,
      schoolWallMat,
      schoolWallMats.length
    );
    schWallMesh.name = 'feature_school_walls';
    schWallMesh.castShadow = false;
    schWallMesh.receiveShadow = false;

    const schTrimMat = new THREE.MeshLambertMaterial({
      color: 0xc25e3c,
      side: THREE.FrontSide,
    });
    const schTrimMesh = new THREE.InstancedMesh(
      overhangBoxGeo,
      schTrimMat,
      schoolTrimMats.length
    );
    schTrimMesh.name = 'feature_school_trim';

    for (let i = 0; i < schoolWallMats.length; i++) {
      schWallMesh.setMatrixAt(i, schoolWallMats[i]);
      schTrimMesh.setMatrixAt(i, schoolTrimMats[i]);
    }
    schWallMesh.instanceMatrix.needsUpdate = true;
    schTrimMesh.instanceMatrix.needsUpdate = true;
    schWallMesh.computeBoundingSphere();
    schTrimMesh.computeBoundingSphere();
    root.add(schWallMesh, schTrimMesh);
    disposables.push(schoolWallMat, schTrimMat);
  }

  // TIN SHED InstancedMesh group (low-quality flat corrugated zinc)
  let tinWallMat: THREE.MeshLambertMaterial | null = null;
  let tinRoofMat: THREE.MeshLambertMaterial | null = null;
  if (tinWallMats.length > 0) {
    tinWallMat = new THREE.MeshLambertMaterial({
      color: theme.isDark ? 0x627385 : 0x8fa1b2,
      map: textures.corrugatedTin.map,
      side: THREE.FrontSide,
    });
    tinRoofMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      map: textures.corrugatedTin.map,
      side: THREE.FrontSide,
    });

    const tinWallsMesh = new THREE.InstancedMesh(
      shellBoxGeo,
      tinWallMat,
      tinWallMats.length
    );
    tinWallsMesh.name = 'feature_tin_shed_walls';
    tinWallsMesh.castShadow = false;
    tinWallsMesh.receiveShadow = false;

    const tinRoofsMesh = new THREE.InstancedMesh(
      overhangBoxGeo,
      tinRoofMat,
      tinRoofMats.length
    );
    tinRoofsMesh.name = 'feature_tin_shed_roofs';

    for (let i = 0; i < tinWallMats.length; i++) {
      tinWallsMesh.setMatrixAt(i, tinWallMats[i]);
      tinRoofsMesh.setMatrixAt(i, tinRoofMats[i]);
      color.setHex(tinColors[i]);
      tinRoofsMesh.setColorAt(i, color);
    }
    tinWallsMesh.instanceMatrix.needsUpdate = true;
    tinRoofsMesh.instanceMatrix.needsUpdate = true;
    if (tinRoofsMesh.instanceColor) tinRoofsMesh.instanceColor.needsUpdate = true;
    tinWallsMesh.computeBoundingSphere();
    tinRoofsMesh.computeBoundingSphere();
    root.add(tinWallsMesh, tinRoofsMesh);
    disposables.push(tinWallMat, tinRoofMat);
  }

  // 1D. Rich custom 3D architectural structures & nameplates
  const special = buildSpecialLandmarkStructures(
    root,
    world.buildings,
    theme,
    shadowsEnabled,
    safeOrientedBox,
    disposables,
    maxAnisotropy,
    quality
  );

  // CANAL WATER (dark teal at y = -0.6 with animated ripple normal map & raised concrete bank edges)
  let waterMat: THREE.MeshStandardMaterial | null = null;
  if (world.waters.length > 0) {
    const wPos: number[] = [];
    const wNorm: number[] = [];
    const wUv: number[] = [];
    const bPos: number[] = [];
    const bNorm: number[] = [];
    const bUv: number[] = [];

    for (let i = 0; i < world.waters.length; i++) {
      const w = world.waters[i];
      appendFlatPolygon(w.ring, -0.6, 0.035, wPos, wNorm, wUv);
      appendWallRibbon(w.ring, -0.78, 0.22, bPos, bNorm, bUv);
    }

    if (wPos.length > 0) {
      const wGeo = makeGeoFromBuffers(wPos, wNorm, wUv);
      waterMat = new THREE.MeshStandardMaterial({
        color: theme.isDark ? 0x0b4252 : 0x0c5e73,
        map: textures.canalWater.map,
        normalMap: textures.canalWater.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: textures.canalWater.roughnessMap,
        aoMap: textures.canalWater.aoMap,
        aoMapIntensity: 0.75,
        roughness: 0.22,
        metalness: 0.42,
        side: THREE.DoubleSide,
      });
      const wMesh = new THREE.Mesh(wGeo, waterMat);
      wMesh.name = 'feature_canal_water';
      root.add(wMesh);
      disposables.push(wGeo, waterMat);
    }

    if (bPos.length > 0) {
      const bGeo = makeGeoFromBuffers(bPos, bNorm, bUv);
      const bMat = new THREE.MeshStandardMaterial({
        color: 0x6b6257,
        map: textures.groundTerrain.map,
        normalMap: textures.groundTerrain.normalMap,
        normalScale: new THREE.Vector2(0.9, 0.9),
        roughnessMap: textures.groundTerrain.roughnessMap,
        aoMap: textures.groundTerrain.aoMap,
        aoMapIntensity: 0.9,
        roughness: 0.94,
        side: THREE.DoubleSide,
      });
      const bMesh = new THREE.Mesh(bGeo, bMat);
      bMesh.name = 'feature_canal_banks';
      root.add(bMesh);
      disposables.push(bGeo, bMat);
    }
  }

  // BRIDGES (elevated PBR concrete decks at y = 1.45 over crossings + guardrails)
  if (world.bridges.length > 0) {
    const dPos: number[] = [];
    const dNorm: number[] = [];
    const dUv: number[] = [];
    const pPos: number[] = [];
    const pNorm: number[] = [];
    const pUv: number[] = [];
    for (let i = 0; i < world.bridges.length; i++) {
      const br = world.bridges[i];
      appendFlatPolygon(br.ring, 1.45, 0.08, dPos, dNorm, dUv);
      appendWallRibbon(br.ring, -0.2, 2.2, pPos, pNorm, pUv);
    }
    if (dPos.length > 0) {
      const dGeo = makeGeoFromBuffers(dPos, dNorm, dUv);
      const dMat = new THREE.MeshStandardMaterial({
        color: 0x9ca3af,
        map: textures.concreteTrim.map,
        normalMap: textures.concreteTrim.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.concreteTrim.roughnessMap,
        aoMap: textures.concreteTrim.aoMap,
        aoMapIntensity: 0.9,
        roughness: 0.85,
        side: THREE.DoubleSide,
      });
      const dMesh = new THREE.Mesh(dGeo, dMat);
      dMesh.name = 'feature_bridge_decks';
      root.add(dMesh);
      disposables.push(dGeo, dMat);
    }
    if (pPos.length > 0) {
      const pGeo = makeGeoFromBuffers(pPos, pNorm, pUv);
      const pMat = new THREE.MeshStandardMaterial({
        color: 0xd1d5db,
        map: textures.concreteTrim.map,
        normalMap: textures.concreteTrim.normalMap,
        normalScale: new THREE.Vector2(0.8, 0.8),
        roughnessMap: textures.concreteTrim.roughnessMap,
        aoMap: textures.concreteTrim.aoMap,
        aoMapIntensity: 0.9,
        roughness: 0.82,
        side: THREE.DoubleSide,
      });
      const pMesh = new THREE.Mesh(pGeo, pMat);
      pMesh.name = 'feature_bridge_parapets';
      root.add(pMesh);
      disposables.push(pGeo, pMat);
    }
  }

  // PARKS (textured grass polygons)
  if (world.parks.length > 0) {
    const pkPos: number[] = [];
    const pkNorm: number[] = [];
    const pkUv: number[] = [];
    for (let i = 0; i < world.parks.length; i++) {
      appendFlatPolygon(world.parks[i].ring, 0.035, 0.05, pkPos, pkNorm, pkUv);
    }
    if (pkPos.length > 0) {
      const pkGeo = makeGeoFromBuffers(pkPos, pkNorm, pkUv);
      const pkMat = new THREE.MeshStandardMaterial({
        color: 0x4d9954,
        map: textures.groundTerrain.map,
        normalMap: textures.groundTerrain.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: textures.groundTerrain.roughnessMap,
        aoMap: textures.groundTerrain.aoMap,
        aoMapIntensity: 0.9,
        roughness: 0.94,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const pkMesh = new THREE.Mesh(pkGeo, pkMat);
      pkMesh.name = 'feature_parks';
      root.add(pkMesh);
      disposables.push(pkGeo, pkMat);
    }
  }

  // =========================================================================
  // 2. ROADSIDE PROPS: Lush Street Trees, Streetlamps, Market Umbrellas, Crosswalks
  // =========================================================================
  const treePositions: Array<{ x: number; z: number; scale: number; rot: number }> = [];
  const lampPositions: Array<{ x: number; z: number; yaw: number }> = [];
  const umbrellaPositions: Array<{ x: number; z: number; rot: number; color: number }> = [];
  const crosswalkMatrices: THREE.Matrix4[] = [];

  const MAX_TREES = 340;
  const MAX_LAMPS = 260;
  const MAX_UMBRELLAS = 190;
  const MAX_CROSSWALKS = 220;

  const isPointClearOfAllRoads = (x: number, z: number, margin: number): boolean => {
    for (let i = 0; i < roadSegs.length; i++) {
      const sg = roadSegs[i];
      if (x < sg.minX || x > sg.maxX || z < sg.minZ || z > sg.maxZ) continue;
      const t = Math.max(
        0,
        Math.min(1, ((x - sg.ax) * sg.dx + (z - sg.az) * sg.dz) / sg.lenSq)
      );
      const px = sg.ax + sg.dx * t;
      const pz = sg.az + sg.dz * t;
      const clear = sg.halfW + margin;
      const ddx = x - px;
      const ddz = z - pz;
      if (ddx * ddx + ddz * ddz < clear * clear) return false;
    }
    return true;
  };

  for (let r = 0; r < world.roads.length; r++) {
    const road = world.roads[r];
    const pts = road.points;
    if (pts.length < 2) continue;
    const isMain = road.kind === 'main';
    const edgeOffset = road.width * 0.5 + (isMain ? 3.4 : 2.1);

    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s];
      const b = pts[s + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 10) continue;

      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz;
      const nz = ux;
      const yaw = Math.atan2(dz, dx);

      if (
        isMain &&
        len > 24 &&
        crosswalkMatrices.length < MAX_CROSSWALKS - 10
      ) {
        const cx = a.x + dx * 0.16;
        const cz = a.z + dz * 0.16;
        const stripes = 9;
        const halfW = road.width * 0.42;
        for (let k = 0; k < stripes; k++) {
          const lat = -halfW + (k / (stripes - 1)) * halfW * 2;
          dummy.position.set(cx + nx * lat, 0.11, cz + nz * lat);
          dummy.rotation.set(-Math.PI / 2, 0, -yaw);
          dummy.scale.set(3.6, 0.65, 1);
          dummy.updateMatrix();
          crosswalkMatrices.push(dummy.matrix.clone());
        }
      }

      const stepDist = isMain ? 30 : 40;
      const count = Math.max(1, Math.floor(len / stepDist));
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / count;
        const px = a.x + dx * t;
        const pz = a.z + dz * t;
        const side = (r + s + k) % 2 === 0 ? 1 : -1;
        const seed = hash2(r * 19.1 + s * 7.3 + k * 3.7);

        // Streetlamps strictly on the outer sidewalk edge, NEVER inside ANY road!
        if (isMain && lampPositions.length < MAX_LAMPS) {
          const lx = px + nx * side * (road.width * 0.5 + 2.4);
          const lz = pz + nz * side * (road.width * 0.5 + 2.4);
          if (
            isPointClearOfAllRoads(lx, lz, 1.3) &&
            isPointClearOfBuildingsXZ(world, lx, lz, 0.85)
          ) {
            const armYaw = Math.atan2(-nz * side, -nx * side);
            lampPositions.push({ x: lx, z: lz, yaw: armYaw });
          }
        }

        // Roadside trees strictly outside ALL roads & intersections
        if (treePositions.length < MAX_TREES && seed > 0.28) {
          const tx = px - nx * side * (edgeOffset + 1.1);
          const tz = pz - nz * side * (edgeOffset + 1.1);
          if (
            isPointClearOfAllRoads(tx, tz, 2.2) &&
            isPointClearOfBuildingsXZ(world, tx, tz, 1.5)
          ) {
            treePositions.push({
              x: tx,
              z: tz,
              scale: 0.85 + seed * 0.65,
              rot: seed * Math.PI * 2,
            });
          }
        }

        // Market umbrellas strictly outside ALL roads & intersections
        if (
          umbrellaPositions.length < MAX_UMBRELLAS &&
          (isMain ? seed > 0.42 : seed > 0.82)
        ) {
          const ox = px + nx * side * (edgeOffset + 0.8);
          const oz = pz + nz * side * (edgeOffset + 0.8);
          if (
            isPointClearOfAllRoads(ox, oz, 1.8) &&
            isPointClearOfBuildingsXZ(world, ox, oz, 1.1)
          ) {
            umbrellaPositions.push({
              x: ox,
              z: oz,
              rot: yaw,
              color: UMBRELLA_COLORS[(r + s + k) % UMBRELLA_COLORS.length],
            });
          }
        }
      }
    }
  }

  // High-Poly Street Trees (fluted root trunks + FBM-sculpted 1280-face foliage crowns)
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
  let foliageMesh: THREE.InstancedMesh | null = null;
  if (treePositions.length > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.16, 0.36, 3.0, 16, 4);
    trunkGeo.translate(0, 1.5, 0);
    const tPos = trunkGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vy = tPos.getY(i);
      const vz = tPos.getZ(i);
      const ang = Math.atan2(vz, vx);
      const rootBlend = Math.max(0, 1 - vy / 1.15);
      const flute = 1 + rootBlend * 0.24 * Math.cos(ang * 5);
      tPos.setXYZ(i, vx * flute, vy, vz * flute);
    }
    tPos.needsUpdate = true;
    trunkGeo.setAttribute('uv1', trunkGeo.getAttribute('uv'));
    trunkGeo.computeVertexNormals();

    const canopyGeo = new THREE.IcosahedronGeometry(2.15, 3);
    const cPos = canopyGeo.getAttribute('position') as THREE.BufferAttribute;
    const cCols = new Float32Array(cPos.count * 3);
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i);
      const vy = cPos.getY(i);
      const vz = cPos.getZ(i);
      const len = Math.hypot(vx, vy, vz) || 1;
      const nx = vx / len;
      const ny = vy / len;
      const nz = vz / len;
      const n = detailTreeFbm3D(nx * 2.1, ny * 2.1, nz * 2.1);
      const disp = 1.0 + n * 0.21;
      const yFlat = ny < 0 ? 0.78 : 0.92;
      cPos.setXYZ(i, vx * disp * 1.15, vy * disp * yFlat + 4.05, vz * disp * 1.15);

      const ao = Math.max(0.55, Math.min(1.06, 0.77 + ny * 0.25 + n * 0.14));
      cCols[i * 3] = ao;
      cCols[i * 3 + 1] = ao;
      cCols[i * 3 + 2] = ao;
    }
    cPos.needsUpdate = true;
    canopyGeo.setAttribute('color', new THREE.BufferAttribute(cCols, 3));
    canopyGeo.setAttribute('uv1', canopyGeo.getAttribute('uv'));
    canopyGeo.computeVertexNormals();

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      map: textures.treeFoliage.map,
      normalMap: textures.treeFoliage.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: textures.treeFoliage.roughnessMap,
      aoMap: textures.treeFoliage.aoMap,
      aoMapIntensity: 0.85,
      roughness: 0.82,
      metalness: 0.02,
    });

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    foliageMesh = new THREE.InstancedMesh(canopyGeo, foliageMat, treePositions.length);
    trunkMesh.castShadow = shadowsEnabled;
    foliageMesh.castShadow = shadowsEnabled;

    const baseCol = new THREE.Color(theme.treeFoliageHex);
    for (let i = 0; i < treePositions.length; i++) {
      const tp = treePositions[i];
      dummy.position.set(tp.x, 0, tp.z);
      dummy.rotation.set(0, tp.rot, 0);
      dummy.scale.setScalar(tp.scale);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);
      foliageMesh.setMatrixAt(i, dummy.matrix);

      const shade = 0.82 + (i % 6) * 0.08;
      color.copy(baseCol).multiplyScalar(shade);
      foliageMesh.setColorAt(i, color);
    }
    trunkMesh.instanceMatrix.needsUpdate = true;
    foliageMesh.instanceMatrix.needsUpdate = true;
    if (foliageMesh.instanceColor) foliageMesh.instanceColor.needsUpdate = true;
    trunkMesh.computeBoundingSphere();
    foliageMesh.computeBoundingSphere();
    root.add(trunkMesh, foliageMesh);
    disposables.push(trunkGeo, canopyGeo, foliageMat);
  }
  disposables.push(trunkMat);

  // High-Poly Stepped-Collar Gooseneck Streetlamps
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: theme.lampGlowHex,
    emissiveIntensity: theme.lampGlowIntensity,
    roughness: 0.3,
  });
  disposables.push(lampBulbMat);

  if (lampPositions.length > 0) {
    // Stepped cast-iron base collar + smooth tapered column via LatheGeometry (16 radials)
    const poleProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.24, 0.0),
      new THREE.Vector2(0.24, 0.16),
      new THREE.Vector2(0.19, 0.24),
      new THREE.Vector2(0.18, 0.82),
      new THREE.Vector2(0.145, 0.92),
      new THREE.Vector2(0.095, 7.15),
      new THREE.Vector2(0.0, 7.15),
    ];
    const poleGeo = new THREE.LatheGeometry(poleProfile, 16);
    poleGeo.setAttribute('uv1', poleGeo.getAttribute('uv'));
    poleGeo.computeVertexNormals();

    // Smooth gooseneck CatmullRom arm curving gracefully over roadway
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 7.05, 0),
      new THREE.Vector3(0.28, 7.48, 0),
      new THREE.Vector3(0.9, 7.66, 0),
      new THREE.Vector3(1.52, 7.56, 0),
    ]);
    const armGeo = new THREE.TubeGeometry(armCurve, 16, 0.072, 10, false);
    armGeo.setAttribute('uv1', armGeo.getAttribute('uv'));

    const bulbGeo = new THREE.CylinderGeometry(0.22, 0.3, 0.16, 12);
    bulbGeo.scale(1.35, 1.0, 0.85);
    bulbGeo.translate(1.56, 7.48, 0);

    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      normalMap: textures.concreteTrim.normalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: 0.45,
      metalness: 0.72,
    });

    const poleMesh = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
    const armMesh = new THREE.InstancedMesh(armGeo, poleMat, lampPositions.length);
    const bulbMesh = new THREE.InstancedMesh(bulbGeo, lampBulbMat, lampPositions.length);

    for (let i = 0; i < lampPositions.length; i++) {
      const lp = lampPositions[i];
      dummy.position.set(lp.x, 0, lp.z);
      dummy.rotation.set(0, -lp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poleMesh.setMatrixAt(i, dummy.matrix);
      armMesh.setMatrixAt(i, dummy.matrix);
      bulbMesh.setMatrixAt(i, dummy.matrix);
    }
    poleMesh.instanceMatrix.needsUpdate = true;
    armMesh.instanceMatrix.needsUpdate = true;
    bulbMesh.instanceMatrix.needsUpdate = true;
    poleMesh.computeBoundingSphere();
    armMesh.computeBoundingSphere();
    bulbMesh.computeBoundingSphere();
    root.add(poleMesh, armMesh, bulbMesh);
    disposables.push(poleGeo, armGeo, bulbGeo, poleMat);
  }

  // High-Poly Scalloped Ribbed Dhaka Market Umbrellas
  if (umbrellaPositions.length > 0) {
    const uPoleGeo = new THREE.CylinderGeometry(0.055, 0.078, 2.75, 12);
    uPoleGeo.translate(0, 1.375, 0);
    const uTopGeo = createScallopedUmbrellaGeometry();

    const uPoleMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.52,
      metalness: 0.45,
    });
    const uTopMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      normalMap: textures.fabricDenim.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: textures.fabricDenim.roughnessMap,
      aoMap: textures.fabricDenim.aoMap,
      aoMapIntensity: 0.85,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });

    const uPoleMesh = new THREE.InstancedMesh(
      uPoleGeo,
      uPoleMat,
      umbrellaPositions.length
    );
    const uTopMesh = new THREE.InstancedMesh(
      uTopGeo,
      uTopMat,
      umbrellaPositions.length
    );

    for (let i = 0; i < umbrellaPositions.length; i++) {
      const up = umbrellaPositions[i];
      dummy.position.set(up.x, 0, up.z);
      dummy.rotation.set(0, up.rot, 0);
      dummy.scale.setScalar(0.9 + (i % 3) * 0.14);
      dummy.updateMatrix();
      uPoleMesh.setMatrixAt(i, dummy.matrix);
      uTopMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(up.color);
      uTopMesh.setColorAt(i, color);
    }
    uPoleMesh.instanceMatrix.needsUpdate = true;
    uTopMesh.instanceMatrix.needsUpdate = true;
    if (uTopMesh.instanceColor) uTopMesh.instanceColor.needsUpdate = true;
    uPoleMesh.computeBoundingSphere();
    uTopMesh.computeBoundingSphere();
    root.add(uPoleMesh, uTopMesh);
    disposables.push(uPoleGeo, uTopGeo, uPoleMat, uTopMat);
  }

  // Zebra Crosswalks
  if (crosswalkMatrices.length > 0) {
    const cwGeo = new THREE.PlaneGeometry(1, 1);
    const cwMat = new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const cwMesh = new THREE.InstancedMesh(
      cwGeo,
      cwMat,
      crosswalkMatrices.length
    );
    for (let i = 0; i < crosswalkMatrices.length; i++) {
      cwMesh.setMatrixAt(i, crosswalkMatrices[i]);
    }
    cwMesh.instanceMatrix.needsUpdate = true;
    cwMesh.computeBoundingSphere();
    root.add(cwMesh);
    disposables.push(cwGeo, cwMat);
  }

  return {
    root,
    lampBulbMat,
    foliageMesh,
    trunkMat,
    waterMat,
    hospitalWallMat,
    schoolWallMat,
    tinWallMat,
    tinRoofMat,
    mosqueWallMat: special.materials.mosqueWall,
    churchWallMat: special.materials.churchWall,
    marketWallMat: special.materials.marketWall,
    civicWallMat: special.materials.civicWall,
    featureMeshCounts: {
      hospital: hospitalWallMats.length,
      school: schoolWallMats.length,
      tin_shed: tinWallMats.length,
      canal_water: world.waters.length,
      bridge: world.bridges.length,
      park: world.parks.length,
      mosque: special.counts.mosque,
      church: special.counts.church,
      market: special.counts.market,
      civic: special.counts.civic,
    },
    disposables,
  };
}

export function applyThemeToCityDetails(
  rig: CityDetailsRig,
  theme: CityTheme
): void {
  rig.lampBulbMat.emissive.setHex(theme.lampGlowHex);
  rig.lampBulbMat.emissiveIntensity = theme.lampGlowIntensity;
  rig.trunkMat.color.setHex(theme.treeTrunkHex);

  if (rig.waterMat) {
    rig.waterMat.color.setHex(theme.isDark ? 0x0b4252 : 0x0c5e73);
  }
  if (rig.hospitalWallMat) {
    rig.hospitalWallMat.color.setHex(theme.isDark ? 0xc2daf0 : 0xf4fafe);
  }
  if (rig.schoolWallMat) {
    rig.schoolWallMat.color.setHex(theme.isDark ? 0xcfb092 : 0xf7e3c4);
  }
  if (rig.tinWallMat) {
    rig.tinWallMat.color.setHex(theme.isDark ? 0x627385 : 0x8fa1b2);
  }
  if (rig.mosqueWallMat) {
    rig.mosqueWallMat.color.setHex(theme.isDark ? 0xd0e2dc : 0xf4faf7);
  }
  if (rig.churchWallMat) {
    rig.churchWallMat.color.setHex(theme.isDark ? 0xd8d0c4 : 0xf5efe4);
  }
  if (rig.marketWallMat) {
    rig.marketWallMat.color.setHex(theme.isDark ? 0xc2b5a2 : 0xeee3d1);
  }
  if (rig.civicWallMat) {
    rig.civicWallMat.color.setHex(theme.isDark ? 0xb8c8d8 : 0xe3ecf5);
  }

  if (rig.foliageMesh) {
    const baseCol = new THREE.Color(theme.treeFoliageHex);
    const tint = new THREE.Color();
    for (let i = 0; i < rig.foliageMesh.count; i++) {
      const shade = 0.82 + (i % 6) * 0.08;
      tint.copy(baseCol).multiplyScalar(shade);
      rig.foliageMesh.setColorAt(i, tint);
    }
    if (rig.foliageMesh.instanceColor) {
      rig.foliageMesh.instanceColor.needsUpdate = true;
    }
  }
}

export function disposeCityDetails(rig: CityDetailsRig): void {
  for (const d of rig.disposables) d.dispose();
}
