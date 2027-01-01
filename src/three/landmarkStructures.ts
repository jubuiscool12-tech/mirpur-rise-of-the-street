import * as THREE from 'three';
import { getProceduralTextures, type TextureQuality } from './textures';
import type { CityTheme } from './themes';
import type { BuildingData, StructureKind } from '../types/world';

interface OrientedBox {
  cx: number;
  cz: number;
  w: number;
  d: number;
  yaw: number;
}

const SIGN_STYLES: Record<
  string,
  { boardBg: string; border: string; text: string; badgeBg: string; badgeText: string; tag: string }
> = {
  hospital: {
    boardBg: '#f8fafc',
    border: '#dc2626',
    text: '#0f172a',
    badgeBg: '#dc2626',
    badgeText: '#ffffff',
    tag: '+',
  },
  school: {
    boardBg: '#1e3a5f',
    border: '#f59e0b',
    text: '#ffffff',
    badgeBg: '#c2410c',
    badgeText: '#ffffff',
    tag: 'S',
  },
  mosque: {
    boardBg: '#065f46',
    border: '#eab308',
    text: '#fef9c3',
    badgeBg: '#047857',
    badgeText: '#fde047',
    tag: '☾',
  },
  church: {
    boardBg: '#4c1d95',
    border: '#e9d5ff',
    text: '#ffffff',
    badgeBg: '#6d28d9',
    badgeText: '#ffffff',
    tag: '†',
  },
  market: {
    boardBg: '#991b1b',
    border: '#facc15',
    text: '#ffffff',
    badgeBg: '#b45309',
    badgeText: '#fef08a',
    tag: 'B',
  },
  civic: {
    boardBg: '#0f172a',
    border: '#38bdf8',
    text: '#f8fafc',
    badgeBg: '#1d4ed8',
    badgeText: '#ffffff',
    tag: 'C',
  },
};

function createSignboardTexture(
  label: string,
  kind: string
): THREE.CanvasTexture {
  const clean = label.length > 34 ? `${label.slice(0, 33)}…` : label;
  const st = SIGN_STYLES[kind] ?? SIGN_STYLES.civic;
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = st.boardBg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const sheen = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = st.border;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);

    ctx.fillStyle = st.badgeBg;
    ctx.fillRect(28, 28, 104, 104);
    ctx.fillStyle = st.badgeText;
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.tag, 80, 82);

    ctx.fillStyle = st.text;
    ctx.font = '800 42px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(clean, 152, 82, canvas.width - 180);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function mountWallSignboards(
  parent: THREE.Group,
  label: string,
  kind: string,
  ob: OrientedBox,
  buildingHeight: number,
  frameMat: THREE.MeshLambertMaterial,
  boxGeo: THREE.BoxGeometry,
  planeGeo: THREE.PlaneGeometry,
  disposables: Array<{ dispose: () => void }>
): void {
  const tex = createSignboardTexture(label, kind);
  const faceMat = new THREE.MeshLambertMaterial({
    map: tex,
  });
  disposables.push(tex, faceMat);

  const boardW = Math.max(4.6, Math.min(ob.w * 0.84, 11.5));
  const boardH = Math.max(1.15, Math.min(2.05, boardW * 0.21));
  const boardDepth = 0.24;
  const preferredY = kind === 'mosque' ? 6.6 : kind === 'market' ? 6.25 : 5.55;
  const mountY = Math.min(
    Math.max(4.8, buildingHeight - boardH * 0.85),
    preferredY
  );

  for (const side of [1, -1]) {
    const faceZ = side * (ob.d * 0.5 + 0.24);

    const housing = new THREE.Mesh(boxGeo, frameMat);
    housing.position.set(0, mountY, faceZ);
    housing.scale.set(boardW + 0.22, boardH + 0.22, boardDepth);
    parent.add(housing);

    for (const bx of [-0.34, 0.34]) {
      const brk = new THREE.Mesh(boxGeo, frameMat);
      brk.position.set(bx * boardW, mountY, side * (ob.d * 0.5 + 0.08));
      brk.scale.set(0.18, 0.22, 0.34);
      parent.add(brk);
    }

    const panel = new THREE.Mesh(planeGeo, faceMat);
    panel.position.set(0, mountY, faceZ + side * (boardDepth * 0.5 + 0.012));
    panel.scale.set(boardW, boardH, 1);
    if (side === -1) panel.rotation.y = Math.PI;
    parent.add(panel);
  }
}

function createOnionDomeGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  // Low-poly onion-dome profile normalized to radius ~1, height ~1.08
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (t < 0.25) {
      const s = t / 0.25;
      const r = 0.86 + Math.sin(s * Math.PI * 0.5) * 0.16;
      const y = t * 0.95;
      pts.push(new THREE.Vector2(r, y));
    } else {
      const s = (t - 0.25) / 0.75;
      const r = Math.max(0.0, 1.02 * Math.cos(s * Math.PI * 0.5) * (1 - s * 0.16));
      const y = 0.21 + Math.sin(s * Math.PI * 0.5) * 0.82 + s * s * 0.12;
      pts.push(new THREE.Vector2(r, y));
    }
  }
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.setAttribute('uv1', geo.getAttribute('uv'));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 5-face hollow paper shell box (4 walls + roof, NO bottom face).
 */
function createOpenBottomShellBoxGeometry(): THREE.BufferGeometry {
  const pos = new Float32Array([
    0.5, -0.5, 0.5,   0.5, -0.5, -0.5,  0.5, 0.5, -0.5,   0.5, 0.5, 0.5,
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5,  -0.5, 0.5, 0.5,   -0.5, 0.5, -0.5,
    -0.5, 0.5, 0.5,   0.5, 0.5, 0.5,    0.5, 0.5, -0.5,   -0.5, 0.5, -0.5,
    -0.5, -0.5, 0.5,  0.5, -0.5, 0.5,   0.5, 0.5, 0.5,    -0.5, 0.5, 0.5,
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

/**
 * 4-face perimeter ribbon (NO top/bottom caps) for exterior facade window & trim bands.
 */
function createOpenPerimeterBandGeometry(): THREE.BufferGeometry {
  const pos = new Float32Array([
    0.5, -0.5, 0.5,   0.5, -0.5, -0.5,  0.5, 0.5, -0.5,   0.5, 0.5, 0.5,
    -0.5, -0.5, -0.5, -0.5, -0.5, 0.5,  -0.5, 0.5, 0.5,   -0.5, 0.5, -0.5,
    -0.5, -0.5, 0.5,  0.5, -0.5, 0.5,   0.5, 0.5, 0.5,    -0.5, 0.5, 0.5,
    0.5, -0.5, -0.5,  -0.5, -0.5, -0.5, -0.5, 0.5, -0.5,  0.5, 0.5, -0.5,
  ]);
  const norm = new Float32Array([
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
    -1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0,
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0, -1,
  ]);
  const uv = new Float32Array([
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

export interface LandmarkStructuresResult {
  counts: {
    mosque: number;
    church: number;
    market: number;
    civic: number;
  };
  materials: {
    mosqueWall: THREE.MeshLambertMaterial;
    churchWall: THREE.MeshLambertMaterial;
    marketWall: THREE.MeshLambertMaterial;
    civicWall: THREE.MeshLambertMaterial;
  };
}

function normalizePolygonCCW(ring: Array<{ x: number; z: number }>): Array<{ x: number; z: number }> {
  const clean: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    if (clean.length === 0) {
      clean.push({ x: p.x, z: p.z });
    } else {
      const prev = clean[clean.length - 1];
      if (Math.hypot(p.x - prev.x, p.z - prev.z) > 0.35) {
        clean.push({ x: p.x, z: p.z });
      }
    }
  }
  if (clean.length > 2) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) < 0.35) clean.pop();
  }
  if (clean.length < 3) return clean;
  let signed = 0;
  for (let i = 0; i < clean.length; i++) {
    const a = clean[i];
    const b = clean[(i + 1) % clean.length];
    signed += a.x * b.z - b.x * a.z;
  }
  return signed < 0 ? clean : [...clean].reverse();
}

function buildPolygonBandGeo(
  ring: Array<{ x: number; z: number }>,
  yBottom: number,
  yTop: number,
  outset: number,
  includeTopCap: boolean
): THREE.BufferGeometry {
  const n = ring.length;
  // Compute outward-offset ring points using mitered edge normals (clamped so sharp triangle corners don't spike)
  const edgeNx: number[] = [];
  const edgeNz: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    edgeNx.push(-(b.z - a.z) / len);
    edgeNz.push((b.x - a.x) / len);
  }
  const pts: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < n; i++) {
    const prev = (i - 1 + n) % n;
    let mx = edgeNx[prev] + edgeNx[i];
    let mz = edgeNz[prev] + edgeNz[i];
    const mLen = Math.hypot(mx, mz);
    if (mLen > 0.05) {
      mx /= mLen;
      mz /= mLen;
      const dot = Math.max(0.45, mx * edgeNx[i] + mz * edgeNz[i]);
      const scale = Math.min(outset * 2.2, outset / dot);
      pts.push({ x: ring[i].x + mx * scale, z: ring[i].z + mz * scale });
    } else {
      pts.push({ x: ring[i].x + edgeNx[i] * outset, z: ring[i].z + edgeNz[i] * outset });
    }
  }

  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const bandH = Math.max(0.1, yTop - yBottom);

  for (let i = 0; i < n; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % n];
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    if (len < 0.05) continue;
    const nx = -(p1.z - p0.z) / len;
    const nz = (p1.x - p0.x) / len;
    const u1 = Math.max(0.25, len / 10);
    const vTop = bandH / 10;
    const base = pos.length / 3;
    pos.push(
      p0.x, yBottom, p0.z,
      p1.x, yBottom, p1.z,
      p1.x, yTop, p1.z,
      p0.x, yTop, p0.z
    );
    norm.push(nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz);
    uv.push(0, 0, u1, 0, u1, vTop, 0, vTop);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  if (includeTopCap && n >= 3) {
    const shapePts = pts.map((p) => new THREE.Vector2(p.x, -p.z));
    const tris = THREE.ShapeUtils.triangulateShape(shapePts, []);
    const capBase = pos.length / 3;
    for (let i = 0; i < n; i++) {
      pos.push(pts[i].x, yTop, pts[i].z);
      norm.push(0, 1, 0);
      uv.push(pts[i].x / 10, pts[i].z / 10);
    }
    for (let t = 0; t < tris.length; t++) {
      const [a, b, c] = tris[t];
      idx.push(capBase + a, capBase + c, capBase + b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  const uvAttr = new THREE.Float32BufferAttribute(uv, 2);
  geo.setAttribute('uv', uvAttr);
  geo.setAttribute('uv1', uvAttr);
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

export function buildSpecialLandmarkStructures(
  root: THREE.Group,
  buildings: BuildingData[],
  theme: CityTheme,
  _shadowsEnabled: boolean,
  computeOrientedBox: (b: BuildingData) => OrientedBox,
  disposables: Array<{ dispose: () => void }>,
  maxAnisotropy = 4,
  quality: TextureQuality = 'standard'
): LandmarkStructuresResult {
  const textures = getProceduralTextures(maxAnisotropy, quality);

  const mosqueWallMat = new THREE.MeshLambertMaterial({
    color: theme.isDark ? 0xd0e2dc : 0xf4faf7,
    map: textures.facades.plaster.map,
    side: THREE.FrontSide,
  });
  const mosqueGreenMat = new THREE.MeshLambertMaterial({
    color: 0x059669,
    side: THREE.FrontSide,
  });
  const goldMat = new THREE.MeshLambertMaterial({
    color: 0xfacc15,
  });
  const churchWallMat = new THREE.MeshLambertMaterial({
    color: theme.isDark ? 0xd8d0c4 : 0xf5efe4,
    map: textures.facades.concrete.map,
    side: THREE.FrontSide,
  });
  const churchRoofMat = new THREE.MeshLambertMaterial({
    color: 0x6b3fa0,
    side: THREE.FrontSide,
  });
  const marketWallMat = new THREE.MeshLambertMaterial({
    color: theme.isDark ? 0xc2b5a2 : 0xeee3d1,
    map: textures.facades.plaster.map,
    side: THREE.FrontSide,
  });
  const marketAwningBlueMat = new THREE.MeshLambertMaterial({
    color: 0x2563eb,
    side: THREE.FrontSide,
  });
  const marketAwningRedMat = new THREE.MeshLambertMaterial({
    color: 0xdc2626,
    side: THREE.FrontSide,
  });
  const rebarMat = new THREE.MeshLambertMaterial({
    color: 0x64748b,
    side: THREE.FrontSide,
  });
  const civicWallMat = new THREE.MeshLambertMaterial({
    color: theme.isDark ? 0xb8c8d8 : 0xe3ecf5,
    map: textures.facades.concrete.map,
    side: THREE.FrontSide,
  });
  const civicTrimMat = new THREE.MeshLambertMaterial({
    color: 0x1e3a8a,
    side: THREE.FrontSide,
  });
  const glassBandMat = new THREE.MeshLambertMaterial({
    color: 0x1e3a5f,
    side: THREE.FrontSide,
  });
  const poleMat = new THREE.MeshLambertMaterial({
    color: 0xe2e8f0,
  });
  const bdGreenMat = new THREE.MeshLambertMaterial({
    color: 0x006a4e,
    side: THREE.DoubleSide,
  });
  const bdRedMat = new THREE.MeshLambertMaterial({
    color: 0xf42a41,
    side: THREE.DoubleSide,
  });

  disposables.push(
    mosqueWallMat,
    mosqueGreenMat,
    goldMat,
    churchWallMat,
    churchRoofMat,
    marketWallMat,
    marketAwningBlueMat,
    marketAwningRedMat,
    rebarMat,
    civicWallMat,
    civicTrimMat,
    glassBandMat,
    poleMat,
    bdGreenMat,
    bdRedMat
  );

  // Shared hollow low-poly paper-shell geometries
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.setAttribute('uv1', boxGeo.getAttribute('uv'));
  const shellBoxGeo = createOpenBottomShellBoxGeometry();
  const bandGeo = createOpenPerimeterBandGeometry();
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8, 1, true);
  cylGeo.setAttribute('uv1', cylGeo.getAttribute('uv'));
  const cappedCylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  cappedCylGeo.setAttribute('uv1', cappedCylGeo.getAttribute('uv'));
  const domeGeo = createOnionDomeGeometry();
  const coneGeo = new THREE.ConeGeometry(1, 1, 8, 1, true);
  coneGeo.setAttribute('uv1', coneGeo.getAttribute('uv'));
  const prismRoofGeo = new THREE.CylinderGeometry(0.01, 0.72, 1, 4, 1, true);
  prismRoofGeo.rotateY(Math.PI * 0.25);
  prismRoofGeo.setAttribute('uv1', prismRoofGeo.getAttribute('uv'));
  const flagGeo = new THREE.PlaneGeometry(2.1, 1.25, 1, 1);
  const signPlaneGeo = new THREE.PlaneGeometry(1, 1);
  const circleGeo = new THREE.CircleGeometry(0.36, 8);
  disposables.push(
    boxGeo,
    shellBoxGeo,
    bandGeo,
    cylGeo,
    cappedCylGeo,
    domeGeo,
    coneGeo,
    prismRoofGeo,
    flagGeo,
    signPlaneGeo,
    circleGeo
  );

  const counts = { mosque: 0, church: 0, market: 0, civic: 0 };
  const usedLabels = new Set<string>();

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const sk: StructureKind | undefined = b.structureKind;

    // 1. Add architectural enhancements & crisp 3D nameplates for ALL named special structures
    const ob = computeOrientedBox(b);

    // Extra iconic features on hospitals & schools (whose base walls are InstancedMesh in cityDetails.ts)
    if (sk === 'hospital') {
      const h = Math.max(9.5, b.height);
      const grp = new THREE.Group();
      grp.position.set(ob.cx, 0, ob.cz);
      grp.rotation.y = -ob.yaw;

      // Ground-floor ambulance canopy overhang + columns
      const canopy = new THREE.Mesh(boxGeo, civicWallMat);
      canopy.position.set(0, 4.1, ob.d * 0.5 + 1.45);
      canopy.scale.set(Math.min(ob.w * 0.58, 9.5), 0.42, 3.0);
      grp.add(canopy);

      const strip = new THREE.Mesh(boxGeo, marketAwningRedMat);
      strip.position.set(0, 4.35, ob.d * 0.5 + 2.9);
      strip.scale.set(Math.min(ob.w * 0.58, 9.5), 0.28, 0.18);
      grp.add(strip);

      // Horizontal light-blue clinical window bands (4-face perimeter shell)
      const floors = Math.max(2, Math.floor(h / 3.4));
      for (let f = 1; f < floors; f++) {
        const band = new THREE.Mesh(bandGeo, glassBandMat);
        band.position.set(0, f * 3.3, 0);
        band.scale.set(ob.w + 0.12, 0.95, ob.d + 0.12);
        grp.add(band);
      }

      root.add(grp);
    } else if (sk === 'school') {
      const h = Math.max(9.5, b.height);
      const grp = new THREE.Group();
      grp.position.set(ob.cx, 0, ob.cz);
      grp.rotation.y = -ob.yaw;

      // Multi-floor terracotta balcony/veranda horizontal academic bands (4-face perimeter shell)
      const floors = Math.max(2, Math.floor(h / 3.4));
      for (let f = 1; f < floors; f++) {
        const slab = new THREE.Mesh(bandGeo, glassBandMat);
        slab.position.set(0, f * 3.35, 0);
        slab.scale.set(ob.w + 0.14, 0.88, ob.d + 0.14);
        grp.add(slab);
      }

      // Pillared school entrance portico
      const portico = new THREE.Mesh(boxGeo, churchWallMat);
      portico.position.set(0, 4.0, ob.d * 0.5 + 1.4);
      portico.scale.set(Math.min(ob.w * 0.5, 8.5), 0.45, 2.8);
      grp.add(portico);

      // Rooftop Bangladesh national flagpole (distinct school campus silhouette!)
      const pole = new THREE.Mesh(cylGeo, poleMat);
      pole.position.set(ob.w * 0.34, h + 3.2, ob.d * 0.28);
      pole.scale.set(0.16, 6.4, 0.16);
      grp.add(pole);

      const flag = new THREE.Mesh(flagGeo, bdGreenMat);
      flag.position.set(ob.w * 0.34 + 1.05, h + 5.65, ob.d * 0.28);
      const sunDot = new THREE.Mesh(circleGeo, bdRedMat);
      sunDot.position.set(-0.1, 0, 0.02);
      const sunDotBack = new THREE.Mesh(circleGeo, bdRedMat);
      sunDotBack.position.set(-0.1, 0, -0.02);
      sunDotBack.rotation.y = Math.PI;
      flag.add(sunDot, sunDotBack);
      grp.add(flag);

      root.add(grp);
    } else if (sk === 'mosque') {
      counts.mosque++;
      const h = Math.max(11.5, b.height);
      const grp = new THREE.Group();
      grp.name = `structure_mosque_${i}`;

      // Build strictly from the real OSM polygon (so triangular mosques stay 3-cornered & clear of roads!)
      const rawRing = normalizePolygonCCW(b.ring);
      if (rawRing.length >= 3) {
        const cx = b.centroid.x;
        const cz = b.centroid.z;
        const localRing = rawRing.map((p) => ({ x: p.x - cx, z: p.z - cz }));
        grp.position.set(cx, 0, cz);

        const bodyGeo = buildPolygonBandGeo(localRing, 0, h, 0, true);
        const topBandGeo = buildPolygonBandGeo(localRing, h - 0.1, h + 0.85, 0.28, true);
        const midBandGeo = buildPolygonBandGeo(localRing, h * 0.5 - 0.22, h * 0.5 + 0.22, 0.12, false);
        disposables.push(bodyGeo, topBandGeo, midBandGeo);

        const body = new THREE.Mesh(bodyGeo, mosqueWallMat);
        const bandTop = new THREE.Mesh(topBandGeo, mosqueGreenMat);
        const bandMid = new THREE.Mesh(midBandGeo, mosqueGreenMat);
        grp.add(body, bandTop, bandMid);

        // Pick longest exterior edge for entrance portal & signboard
        let bestEdgeIdx = 0;
        let bestEdgeLen = 0;
        for (let ei = 0; ei < localRing.length; ei++) {
          const p0 = localRing[ei];
          const p1 = localRing[(ei + 1) % localRing.length];
          const elen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
          if (elen > bestEdgeLen) {
            bestEdgeLen = elen;
            bestEdgeIdx = ei;
          }
        }
        const ep0 = localRing[bestEdgeIdx];
        const ep1 = localRing[(bestEdgeIdx + 1) % localRing.length];
        const edx = ep1.x - ep0.x;
        const edz = ep1.z - ep0.z;
        const eLen = Math.hypot(edx, edz) || 1;
        const enx = -edz / eLen;
        const enz = edx / eLen;
        const edgeMidX = (ep0.x + ep1.x) * 0.5;
        const edgeMidZ = (ep0.z + ep1.z) * 0.5;
        const edgeYaw = Math.atan2(enx, enz);

        const portalGrp = new THREE.Group();
        portalGrp.position.set(edgeMidX + enx * 0.38, 0, edgeMidZ + enz * 0.38);
        portalGrp.rotation.y = edgeYaw;
        const portalW = Math.min(bestEdgeLen * 0.44, 5.2);
        const portal = new THREE.Mesh(shellBoxGeo, mosqueGreenMat);
        portal.position.set(0, 2.8, 0);
        portal.scale.set(portalW, 5.6, 0.78);
        const innerArch = new THREE.Mesh(shellBoxGeo, glassBandMat);
        innerArch.position.set(0, 2.1, 0.2);
        innerArch.scale.set(Math.min(portalW * 0.58, 3.0), 4.0, 0.45);
        portalGrp.add(portal, innerArch);
        grp.add(portalGrp);

        // Compute inscribed distance from centroid to nearest wall edge so dome & minaret fit strictly inside
        let minEdgeDist = Infinity;
        let avgX = 0;
        let avgZ = 0;
        for (let k = 0; k < localRing.length; k++) {
          avgX += localRing[k].x;
          avgZ += localRing[k].z;
        }
        avgX /= localRing.length;
        avgZ /= localRing.length;
        for (let k = 0; k < localRing.length; k++) {
          const p0 = localRing[k];
          const p1 = localRing[(k + 1) % localRing.length];
          const vx = p1.x - p0.x;
          const vz = p1.z - p0.z;
          const lSq = vx * vx + vz * vz || 1;
          const t = Math.max(0, Math.min(1, ((avgX - p0.x) * vx + (avgZ - p0.z) * vz) / lSq));
          const d = Math.hypot(avgX - (p0.x + vx * t), avgZ - (p0.z + vz * t));
          if (d < minEdgeDist) minEdgeDist = d;
        }

        const domeR = Math.max(2.0, Math.min(5.0, minEdgeDist * 0.68));
        const drum = new THREE.Mesh(cylGeo, mosqueWallMat);
        drum.position.set(avgX, h + 1.4, avgZ);
        drum.scale.set(domeR * 1.9, 2.2, domeR * 1.9);
        const dome = new THREE.Mesh(domeGeo, mosqueGreenMat);
        dome.position.set(avgX, h + 2.1, avgZ);
        dome.scale.set(domeR, domeR * 0.92, domeR);
        const finial = new THREE.Mesh(coneGeo, goldMat);
        finial.position.set(avgX, h + 2.1 + domeR * 0.95 + 1.2, avgZ);
        finial.scale.set(0.28, 2.4, 0.28);
        grp.add(drum, dome, finial);

        // Place slender minaret neatly tucked inside the vertex farthest from the dome center
        let cornerPt = localRing[0];
        let bestCornerD = 0;
        for (let k = 0; k < localRing.length; k++) {
          const cd = Math.hypot(localRing[k].x - avgX, localRing[k].z - avgZ);
          if (cd > bestCornerD) {
            bestCornerD = cd;
            cornerPt = localRing[k];
          }
        }
        const insetFrac = bestCornerD > 1.8 ? Math.max(0.55, (bestCornerD - 1.35) / bestCornerD) : 0.7;
        const mx = avgX + (cornerPt.x - avgX) * insetFrac;
        const mz = avgZ + (cornerPt.z - avgZ) * insetFrac;
        const minH = h + 12.5;
        const minaret = new THREE.Mesh(cylGeo, mosqueWallMat);
        minaret.position.set(mx, minH * 0.5, mz);
        minaret.scale.set(2.0, minH, 2.0);
        const balcony = new THREE.Mesh(cappedCylGeo, mosqueGreenMat);
        balcony.position.set(mx, minH - 3.6, mz);
        balcony.scale.set(2.8, 0.65, 2.8);
        const minDome = new THREE.Mesh(coneGeo, mosqueGreenMat);
        minDome.position.set(mx, minH + 1.4, mz);
        minDome.scale.set(1.1, 3.0, 1.1);
        const minFinial = new THREE.Mesh(coneGeo, goldMat);
        minFinial.position.set(mx, minH + 3.6, mz);
        minFinial.scale.set(0.16, 1.5, 0.16);
        grp.add(minaret, balcony, minDome, minFinial);
      }

      root.add(grp);
    } else if (sk === 'church') {
      counts.church++;
      const h = Math.max(10.5, b.height);
      const grp = new THREE.Group();
      grp.name = `structure_church_${i}`;
      grp.position.set(ob.cx, 0, ob.cz);
      grp.rotation.y = -ob.yaw;

      // Ivory-stone sanctuary hall (hollow 5-face shell)
      const hall = new THREE.Mesh(shellBoxGeo, churchWallMat);
      hall.position.y = h * 0.5;
      hall.scale.set(ob.w, h, ob.d);
      hall.castShadow = false;
      hall.receiveShadow = false;
      grp.add(hall);

      // Pitched chapel gable roof
      const roof = new THREE.Mesh(prismRoofGeo, churchRoofMat);
      roof.position.set(0, h + 2.2, 0);
      roof.scale.set(ob.w * 0.78, 4.6, ob.d * 0.78);
      grp.add(roof);

      // Tall arched side glass windows as flush single-sided exterior paper panes (0 interior pass-through)
      const wCount = Math.max(2, Math.floor(ob.w / 4.2));
      for (let wi = 0; wi < wCount; wi++) {
        const wx = -ob.w * 0.36 + (wCount > 1 ? (wi / (wCount - 1)) * ob.w * 0.72 : 0);
        for (const side of [1, -1]) {
          const pane = new THREE.Mesh(signPlaneGeo, glassBandMat);
          pane.position.set(wx, h * 0.52, side * (ob.d * 0.5 + 0.09));
          pane.scale.set(1.15, h * 0.48, 1);
          if (side === -1) pane.rotation.y = Math.PI;
          grp.add(pane);
        }
      }

      // Front bell steeple tower + unmistakable vertical cross
      const towerH = h + 7.5;
      const tower = new THREE.Mesh(shellBoxGeo, churchWallMat);
      tower.position.set(0, towerH * 0.5, ob.d * 0.44);
      tower.scale.set(3.4, towerH, 3.4);
      const spire = new THREE.Mesh(coneGeo, churchRoofMat);
      spire.position.set(0, towerH + 2.4, ob.d * 0.44);
      spire.scale.set(2.1, 4.8, 2.1);

      const crossV = new THREE.Mesh(boxGeo, goldMat);
      crossV.position.set(0, towerH + 6.4, ob.d * 0.44);
      crossV.scale.set(0.38, 3.4, 0.38);
      const crossH = new THREE.Mesh(boxGeo, goldMat);
      crossH.position.set(0, towerH + 6.9, ob.d * 0.44);
      crossH.scale.set(2.0, 0.38, 0.38);
      grp.add(tower, spire, crossV, crossH);

      root.add(grp);
    } else if (sk === 'market') {
      counts.market++;
      const h = Math.max(11.5, b.height);
      const grp = new THREE.Group();
      grp.name = `structure_market_${i}`;
      grp.position.set(ob.cx, 0, ob.cz);
      grp.rotation.y = -ob.yaw;

      const isBestBuy = /best buy/i.test(b.name || '');
      const body = new THREE.Mesh(shellBoxGeo, isBestBuy ? civicWallMat : marketWallMat);
      body.position.y = h * 0.5;
      body.scale.set(ob.w, h, ob.d);
      body.castShadow = false;
      body.receiveShadow = false;
      grp.add(body);

      // Bold retail fascia & glazed showroom band (capped overhang so street view never sees gaps)
      const fascia = new THREE.Mesh(
        boxGeo,
        isBestBuy ? marketAwningBlueMat : marketAwningRedMat
      );
      fascia.position.y = 4.6;
      fascia.scale.set(ob.w + 0.5, 1.15, ob.d + 0.5);
      grp.add(fascia);

      const topBand = new THREE.Mesh(
        boxGeo,
        isBestBuy ? marketAwningBlueMat : marketAwningRedMat
      );
      topBand.position.y = h + 0.38;
      topBand.scale.set(ob.w + 0.55, 0.78, ob.d + 0.55);
      grp.add(topBand);

      // Ground-floor market awning wrapping front/sides
      const awning = new THREE.Mesh(
        boxGeo,
        isBestBuy ? marketAwningBlueMat : mosqueGreenMat
      );
      awning.position.set(0, 3.8, ob.d * 0.5 + 1.0);
      awning.scale.set(ob.w + 0.3, 0.25, 2.0);
      grp.add(awning);

      // Upper window bands (4-face perimeter shell)
      const floors = Math.max(2, Math.floor(h / 3.5));
      for (let f = 1; f < floors; f++) {
        const band = new THREE.Mesh(bandGeo, glassBandMat);
        band.position.y = f * 3.5 + 1.2;
        band.scale.set(ob.w + 0.14, 1.05, ob.d + 0.14);
        grp.add(band);
      }

      // Exposed construction pillars on rooftop for City Corporation Market (construction!)
      if (b.buildingType === 'construction') {
        const pxCount = 2;
        const pzCount = 2;
        for (let px = -1; px <= pxCount - 1; px += 2) {
          for (let pz = -1; pz <= pzCount - 1; pz += 2) {
            const col = new THREE.Mesh(shellBoxGeo, rebarMat);
            col.position.set(px * ob.w * 0.35, h + 1.9, pz * ob.d * 0.35);
            col.scale.set(0.55, 3.8, 0.55);
            grp.add(col);
          }
        }
      }

      root.add(grp);
    } else if (sk === 'civic') {
      counts.civic++;
      const h = Math.max(11.0, b.height);
      const grp = new THREE.Group();
      grp.name = `structure_civic_${i}`;
      grp.position.set(ob.cx, 0, ob.cz);
      grp.rotation.y = -ob.yaw;

      const body = new THREE.Mesh(shellBoxGeo, civicWallMat);
      body.position.y = h * 0.5;
      body.scale.set(ob.w, h, ob.d);
      body.castShadow = false;
      body.receiveShadow = false;
      grp.add(body);

      const trim = new THREE.Mesh(boxGeo, civicTrimMat);
      trim.position.y = h + 0.42;
      trim.scale.set(ob.w + 0.5, 0.85, ob.d + 0.5);
      grp.add(trim);

      const floors = Math.max(2, Math.floor(h / 3.4));
      for (let f = 1; f < floors; f++) {
        const band = new THREE.Mesh(bandGeo, glassBandMat);
        band.position.y = f * 3.35;
        band.scale.set(ob.w + 0.14, 0.9, ob.d + 0.14);
        grp.add(band);
      }

      // Twin-pillar institutional entrance portico
      const portico = new THREE.Mesh(boxGeo, civicTrimMat);
      portico.position.set(0, 4.1, ob.d * 0.5 + 1.4);
      portico.scale.set(Math.min(ob.w * 0.52, 8.0), 0.5, 2.8);
      grp.add(portico);
      for (const sx of [-1, 1]) {
        const pil = new THREE.Mesh(cylGeo, mosqueWallMat);
        pil.position.set(sx * Math.min(ob.w * 0.2, 2.9), 2.0, ob.d * 0.5 + 2.4);
        pil.scale.set(0.42, 4.0, 0.42);
        grp.add(pil);
      }

      root.add(grp);
    }

    // 2. Physical 3D wall-mounted signboard bolted directly onto the building facade (no floating sky text!)
    const label = b.nameEn || b.name;
    const signKind = sk && sk !== 'tin_shed' ? sk : b.isFeaturedLandmark ? 'civic' : null;
    if (label && signKind && !usedLabels.has(label)) {
      usedLabels.add(label);
      if (signKind === 'mosque' && b.ring.length >= 3) {
        // Mount mosque signboard flush against its real longest wall edge
        const poly = normalizePolygonCCW(b.ring);
        let bestIdx = 0;
        let bestLen = 0;
        for (let ei = 0; ei < poly.length; ei++) {
          const p0 = poly[ei];
          const p1 = poly[(ei + 1) % poly.length];
          const elen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
          if (elen > bestLen) {
            bestLen = elen;
            bestIdx = ei;
          }
        }
        const ep0 = poly[bestIdx];
        const ep1 = poly[(bestIdx + 1) % poly.length];
        const edx = ep1.x - ep0.x;
        const edz = ep1.z - ep0.z;
        const eLen = Math.hypot(edx, edz) || 1;
        const enx = -edz / eLen;
        const enz = edx / eLen;
        const mx = (ep0.x + ep1.x) * 0.5 + enx * 0.24;
        const mz = (ep0.z + ep1.z) * 0.5 + enz * 0.24;

        const tex = createSignboardTexture(label, 'mosque');
        const faceMat = new THREE.MeshLambertMaterial({ map: tex });
        disposables.push(tex, faceMat);
        const boardW = Math.max(4.4, Math.min(bestLen * 0.78, 10.5));
        const boardH = Math.max(1.15, Math.min(1.95, boardW * 0.21));
        const mountY = Math.min(Math.max(4.8, Math.max(11.5, b.height) - boardH * 0.85), 6.6);

        const sGrp = new THREE.Group();
        sGrp.position.set(mx, mountY, mz);
        sGrp.rotation.y = Math.atan2(enx, enz);
        const housing = new THREE.Mesh(boxGeo, rebarMat);
        housing.scale.set(boardW + 0.22, boardH + 0.22, 0.24);
        const panel = new THREE.Mesh(signPlaneGeo, faceMat);
        panel.position.z = 0.132;
        panel.scale.set(boardW, boardH, 1);
        sGrp.add(housing, panel);
        root.add(sGrp);
      } else {
        const signGrp = new THREE.Group();
        signGrp.position.set(ob.cx, 0, ob.cz);
        signGrp.rotation.y = -ob.yaw;
        const minH =
          signKind === 'mosque' || signKind === 'market'
            ? 11.5
            : signKind === 'civic'
              ? 11.0
              : signKind === 'church'
                ? 10.5
                : 9.5;
        mountWallSignboards(
          signGrp,
          label,
          signKind,
          ob,
          Math.max(minH, b.height),
          rebarMat,
          boxGeo,
          signPlaneGeo,
          disposables
        );
        root.add(signGrp);
      }
    }
  }

  return {
    counts,
    materials: {
      mosqueWall: mosqueWallMat,
      churchWall: churchWallMat,
      marketWall: marketWallMat,
      civicWall: civicWallMat,
    },
  };
}
