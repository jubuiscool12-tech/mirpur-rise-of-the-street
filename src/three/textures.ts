import * as THREE from 'three';

export type FacadeStyle = 'plaster' | 'concrete' | 'brick' | 'shopfront';
export type TextureQuality = 'low' | 'standard' | '4k';

export interface PbrTextureMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

export interface ProceduralTextureSet {
  quality: TextureQuality;
  facades: Record<FacadeStyle, PbrTextureMaps>;
  windowEmissive: THREE.CanvasTexture;
  roofSlab: PbrTextureMaps;
  mainAsphalt: PbrTextureMaps;
  laneAsphalt: PbrTextureMaps;
  plainAsphalt: PbrTextureMaps;
  sidewalkCurb: PbrTextureMaps;
  groundTerrain: PbrTextureMaps;
  corrugatedTin: PbrTextureMaps;
  canalWater: PbrTextureMaps;
  treeBark: PbrTextureMaps;
  treeFoliage: PbrTextureMaps;
  concreteTrim: PbrTextureMaps;
  fabricDenim: PbrTextureMaps;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function configureMap(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  channel = 0
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.channel = channel;
  return tex;
}

/**
 * Deterministic 2D integer hash in [0, 1)
 */
function hash2(ix: number, iy: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Quintic Perlin-style periodic 2D Gradient Noise (100% tileable across [0..period]).
 * Smooth C2 derivatives ensure artifact-free Sobel normal maps.
 */
function gradientNoisePeriodic(
  u: number,
  v: number,
  period: number,
  seed: number
): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;

  // Quintic smoothstep: 6t^5 - 15t^4 + 10t^3
  const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const gradDot = (gx: number, gy: number, dx: number, dy: number): number => {
    const ix = ((gx % period) + period) % period;
    const iy = ((gy % period) + period) % period;
    const ang = hash2(ix, iy, seed) * Math.PI * 2;
    return Math.cos(ang) * dx + Math.sin(ang) * dy;
  };

  const d00 = gradDot(x0, y0, fx, fy);
  const d10 = gradDot(x0 + 1, y0, fx - 1, fy);
  const d01 = gradDot(x0, y0 + 1, fx, fy - 1);
  const d11 = gradDot(x0 + 1, y0 + 1, fx - 1, fy - 1);

  const nx0 = d00 + (d10 - d00) * sx;
  const nx1 = d01 + (d11 - d01) * sx;
  // Normalize from approx [-0.707, 0.707] into [0, 1]
  return Math.max(0, Math.min(1, 0.5 + (nx0 + (nx1 - nx0) * sy) * 0.72));
}

/**
 * Multi-octave Fractal Brownian Motion using seamless gradient noise.
 */
function fbmGradient(
  u: number,
  v: number,
  basePeriod: number,
  seed: number,
  octaves = 4
): number {
  let sum = 0;
  let norm = 0;
  let amp = 0.52;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += amp * gradientNoisePeriodic(u, v, period, seed + o * 79);
    norm += amp;
    period *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

/**
 * Ridged multifractal gradient noise (1 - |2n - 1|)^2 for sharp stone veins, bark fissures, & water crests.
 */
function ridgedGradient(
  u: number,
  v: number,
  basePeriod: number,
  seed: number,
  octaves = 3
): number {
  let sum = 0;
  let norm = 0;
  let amp = 0.55;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    const n = gradientNoisePeriodic(u, v, period, seed + o * 113);
    const r = 1 - Math.abs(n * 2 - 1);
    sum += amp * r * r;
    norm += amp;
    period *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

/**
 * Seamless 2D Worley / Cellular Noise returning { f1, edge }:
 * - f1: closest cell distance (pebbles, aggregate grains, foliage tufts)
 * - edge: f2 - f1 crack/crevice distance (mortar joints, dried mud/asphalt cracks, bark scales)
 */
function worleySeamless(
  u: number,
  v: number,
  cells: number,
  seed: number
): { f1: number; edge: number } {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let d1 = 99;
  let d2 = 99;

  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox;
      const cy = iy + oy;
      const wx = ((cx % cells) + cells) % cells;
      const wy = ((cy % cells) + cells) % cells;
      const px = cx + 0.12 + hash2(wx, wy, seed) * 0.76;
      const py = cy + 0.12 + hash2(wx, wy, seed + 53) * 0.76;
      const dx = px - x;
      const dy = py - y;
      const d = Math.hypot(dx, dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  return { f1: Math.min(1, d1), edge: Math.min(1, d2 - d1) };
}

/**
 * Generates seamless Sobel normal map canvas from a grayscale height canvas (0..255).
 * Wraps modulo width/height so tile edges remain 100% seamless.
 */
function buildNormalCanvasFromHeight(
  heightCanvas: HTMLCanvasElement,
  strength: number
): HTMLCanvasElement {
  const size = heightCanvas.width;
  const hCtx = heightCanvas.getContext('2d')!;
  const hData = hCtx.getImageData(0, 0, size, size).data;

  const [nCanvas, nCtx] = makeCanvas(size);
  const nImg = nCtx.createImageData(size, size);
  const out = nImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return hData[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      out[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  return nCanvas;
}

/**
 * Generates seamless Horizon-Neighborhood Ambient Occlusion canvas from a height canvas
 * and combines it cleanly with any pre-drawn architectural recess occlusion.
 */
function finalizeAoCanvasFromHeight(
  heightCanvas: HTMLCanvasElement,
  aoCanvas: HTMLCanvasElement,
  depthContrast = 0.62
): void {
  const size = heightCanvas.width;
  const hData = heightCanvas.getContext('2d')!.getImageData(0, 0, size, size).data;
  const aoCtx = aoCanvas.getContext('2d')!;
  const aoImg = aoCtx.getImageData(0, 0, size, size);
  const aoData = aoImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return hData[(wy * size + wx) * 4] / 255;
  };

  const rad = Math.max(2, Math.round(size / 128));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hCenter = sampleH(x, y);
      // Compare against 4 directional horizon neighbors for real cavity occlusion
      const hAvg =
        (sampleH(x - rad, y) +
          sampleH(x + rad, y) +
          sampleH(x, y - rad) +
          sampleH(x, y + rad) +
          sampleH(x - rad * 2, y - rad * 2) +
          sampleH(x + rad * 2, y + rad * 2)) /
        6;
      const cavity = Math.max(0, hAvg - hCenter);
      const heightBase = 0.78 + hCenter * 0.22;
      const cavityOcc = Math.max(0.32, heightBase - cavity * depthContrast * 3.0);

      const idx = (y * size + x) * 4;
      const existing = aoData[idx] / 255;
      const finalAo = Math.round(Math.max(0.18, Math.min(1, existing * cavityOcc)) * 255);
      aoData[idx] = aoData[idx + 1] = aoData[idx + 2] = finalAo;
      aoData[idx + 3] = 255;
    }
  }
  aoCtx.putImageData(aoImg, 0, 0);
}

/**
 * Applies multi-octave gradient FBM + domain-warped monsoon streaks + Worley micro-pitting
 * onto albedo, height, roughness, and ambient occlusion canvases simultaneously.
 */
function applyMirpurWeathering(
  aCtx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  aoCtx: CanvasRenderingContext2D,
  size: number,
  seed: number,
  dampIntensity: number
) {
  const aImg = aCtx.getImageData(0, 0, size, size);
  const hImg = hCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  const aoImg = aoCtx.getImageData(0, 0, size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const aod = aoImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const plinthDamp = Math.max(0, (v - 0.84) / 0.16);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Domain-warped FBM stucco/stone grain + sharp micro-pitting
      const warpU = u + (gradientNoisePeriodic(u, v, 6, seed + 17) - 0.5) * 0.06;
      const warpV = v + (gradientNoisePeriodic(u, v, 6, seed + 31) - 0.5) * 0.06;
      const grain = fbmGradient(warpU, warpV, 10, seed, 4);
      const streak = gradientNoisePeriodic(u, v * 0.25, 14, seed + 303);
      const pit = ridgedGradient(u, v, 16, seed + 409, 2);

      const mossPatch = Math.max(0, grain - 0.54) * plinthDamp * dampIntensity;
      const rainDarken = Math.max(0, streak - 0.53) * 0.25 * dampIntensity;

      const idx = (y * size + x) * 4;
      const micro = (grain - 0.5) * 28 + (pit - 0.5) * 14;

      const r = ad[idx] + micro - rainDarken * 95 - mossPatch * 78;
      const g = ad[idx + 1] + micro - rainDarken * 90 - mossPatch * 42;
      const b = ad[idx + 2] + micro - rainDarken * 95 - mossPatch * 92;

      ad[idx] = Math.max(0, Math.min(255, r));
      ad[idx + 1] = Math.max(0, Math.min(255, g));
      ad[idx + 2] = Math.max(0, Math.min(255, b));

      const hv = Math.max(
        0,
        Math.min(255, hd[idx] + (grain - 0.5) * 54 + (pit - 0.5) * 28 - rainDarken * 18)
      );
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hv;

      const rv = Math.max(
        35,
        Math.min(252, rd[idx] + (grain - 0.5) * 34 - mossPatch * 34 - pit * 10)
      );
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;

      const aoShift = 1.0 - plinthDamp * 0.26 * dampIntensity - Math.max(0, 0.5 - grain) * 0.14;
      const aov = Math.max(45, Math.min(255, Math.round(aod[idx] * aoShift)));
      aod[idx] = aod[idx + 1] = aod[idx + 2] = aov;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);
}

function createNeutralMap(
  r: number,
  g: number,
  b: number,
  anisotropy: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(2);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, 2, 2);
  return configureMap(c, anisotropy, false);
}

function createLowBuildingPbr(
  aC: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): PbrTextureMaps {
  return {
    map: configureMap(aC, anisotropy, true, repeatX, repeatY, 0),
    normalMap: createNeutralMap(128, 128, 255, 1),
    roughnessMap: createNeutralMap(235, 235, 235, 1),
    aoMap: createNeutralMap(255, 255, 255, 1),
  };
}

function createLowFacade(
  bgHex: string,
  bandHex: string,
  winHex: string,
  style: FacadeStyle,
  size: number,
  anisotropy: number
): PbrTextureMaps {
  const [aC, ctx] = makeCanvas(size);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, size, size);

  const floors = 4;
  const cols = 4;
  const floorH = size / floors;
  const colW = size / cols;
  const padX = Math.max(3, Math.round(colW * 0.22));
  const padY = Math.max(4, Math.round(floorH * 0.24));

  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;
    ctx.fillStyle = bandHex;
    ctx.fillRect(0, fy, size, Math.max(2, Math.round(floorH * 0.08)));

    if (style === 'shopfront' && f === 3) {
      ctx.fillStyle = '#4B525A';
      ctx.fillRect(0, fy, size, floorH);
      for (let col = 0; col < cols; col++) {
        ctx.fillStyle = col % 2 === 1 ? '#64748B' : '#1E293B';
        ctx.fillRect(
          col * colW + padX * 0.6,
          fy + padY * 0.8,
          colW - padX * 1.2,
          floorH - padY * 1.1
        );
      }
      continue;
    }

    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = winHex;
      ctx.fillRect(
        col * colW + padX,
        fy + padY,
        colW - padX * 2,
        floorH - padY * 2
      );
    }
  }

  return createLowBuildingPbr(aC, anisotropy);
}

function createLowRoofSlab(size: number, anisotropy: number): PbrTextureMaps {
  const [aC, ctx] = makeCanvas(size);
  ctx.fillStyle = '#B8B2A6';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(60, 62, 58, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);
  return createLowBuildingPbr(aC, anisotropy);
}

function createLowCorrugatedTin(size: number, anisotropy: number): PbrTextureMaps {
  const [aC, ctx] = makeCanvas(size);
  ctx.fillStyle = '#8FA1B2';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.22)';
  const stripes = 12;
  const step = size / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillRect(i * step, 0, Math.max(1, step * 0.35), size);
  }
  return createLowBuildingPbr(aC, anisotropy);
}

function finalizePbrMaps(
  aC: HTMLCanvasElement,
  hC: HTMLCanvasElement,
  rC: HTMLCanvasElement,
  aoC: HTMLCanvasElement,
  normalStrength: number,
  aoContrast: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): PbrTextureMaps {
  finalizeAoCanvasFromHeight(hC, aoC, aoContrast);
  const nC = buildNormalCanvasFromHeight(hC, normalStrength);
  return {
    map: configureMap(aC, anisotropy, true, repeatX, repeatY, 0),
    normalMap: configureMap(nC, anisotropy, false, repeatX, repeatY, 0),
    roughnessMap: configureMap(rC, anisotropy, false, repeatX, repeatY, 0),
    aoMap: configureMap(aoC, anisotropy, false, repeatX, repeatY, 0),
  };
}

function createWindowEmissiveMap(size: number, anisotropy: number): THREE.CanvasTexture {
  const s = size / 512;
  const [c, ctx] = makeCanvas(size);
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  const floors = 4;
  const cols = 4;
  const floorH = size / floors;
  const colW = size / cols;

  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;
    for (let col = 0; col < cols; col++) {
      const lit = hash2(col, f, 9001);
      if (lit < 0.36) continue;
      ctx.fillStyle = lit > 0.8 ? '#CBE7FF' : '#FCD38D';
      ctx.fillRect(
        col * colW + 24 * s,
        fy + 28 * s,
        colW - 48 * s,
        floorH - 56 * s
      );
    }
  }

  return configureMap(c, anisotropy, true);
}

function createAsphaltPbr(
  size: number,
  anisotropy: number,
  isMain: boolean,
  drawLines = true
): PbrTextureMaps {
  const s = size / 512;
  const [aC, aCtx] = makeCanvas(size);
  const [hC, hCtx] = makeCanvas(size);
  const [rC, rCtx] = makeCanvas(size);
  const [aoC, aoCtx] = makeCanvas(size);

  aCtx.fillStyle = isMain ? '#2F333B' : '#454A53';
  aCtx.fillRect(0, 0, size, size);

  const aImg = aCtx.getImageData(0, 0, size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const aod = aoImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Rich procedural asphalt mineral aggregate (Worley stone chips + Gradient FBM + micro pores)
      const warpU = u + (gradientNoisePeriodic(u, v, 8, isMain ? 601 : 602) - 0.5) * 0.04;
      const warpV = v + (gradientNoisePeriodic(u, v, 8, isMain ? 603 : 604) - 0.5) * 0.04;
      const coarse = fbmGradient(warpU, warpV, 12, isMain ? 611 : 612, 4);
      const stone = worleySeamless(u, v, 44, isMain ? 711 : 712);
      const micro = gradientNoisePeriodic(u, v, 72, isMain ? 811 : 812);

      const chipBump = (1 - stone.f1) * 0.45 + micro * 0.35 + coarse * 0.2;
      const val = (chipBump - 0.52) * 42;

      const idx = (y * size + x) * 4;
      ad[idx] = Math.max(0, Math.min(255, ad[idx] + val));
      ad[idx + 1] = Math.max(0, Math.min(255, ad[idx + 1] + val));
      ad[idx + 2] = Math.max(0, Math.min(255, ad[idx + 2] + val));

      const hv = Math.max(0, Math.min(255, Math.round(128 + (chipBump - 0.5) * 145)));
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hv;
      hd[idx + 3] = 255;

      // Tire wear tracks are polished smoother (lower roughness ~0.58) vs porous rough aggregate (~0.92)
      const inTrack =
        isMain && ((u > 0.17 && u < 0.35) || (u > 0.65 && u < 0.83));
      const baseRough = inTrack ? 152 : 218;
      const rv = Math.max(105, Math.min(248, Math.round(baseRough + (micro - 0.5) * 40 - (1 - stone.f1) * 26)));
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
      rd[idx + 3] = 255;

      // Curb-gutter & pore crevice AO
      const curbProx = Math.min(u, 1 - u);
      const gutterAo = curbProx < 0.08 ? 0.72 + (curbProx / 0.08) * 0.28 : 1.0;
      const poreAo = 0.8 + Math.min(1, stone.edge * 2.2) * 0.2;
      const aov = Math.round(Math.max(110, Math.min(255, 255 * gutterAo * poreAo)));
      aod[idx] = aod[idx + 1] = aod[idx + 2] = aov;
      aod[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  if (drawLines && isMain) {
    const leftDust = aCtx.createLinearGradient(0, 0, 22 * s, 0);
    leftDust.addColorStop(0, 'rgba(138, 128, 110, 0.28)');
    leftDust.addColorStop(1, 'rgba(138, 128, 110, 0)');
    aCtx.fillStyle = leftDust;
    aCtx.fillRect(0, 0, 22 * s, size);

    const rightDust = aCtx.createLinearGradient(size, 0, size - 22 * s, 0);
    rightDust.addColorStop(0, 'rgba(138, 128, 110, 0.28)');
    rightDust.addColorStop(1, 'rgba(138, 128, 110, 0)');
    aCtx.fillStyle = rightDust;
    aCtx.fillRect(size - 22 * s, 0, 22 * s, size);

    aCtx.fillStyle = 'rgba(235, 238, 242, 0.65)';
    aCtx.fillRect(size * 0.5 - 5 * s, 0, 3 * s, size);
    aCtx.fillRect(size * 0.5 + 2 * s, 0, 3 * s, size);

    aCtx.fillStyle = 'rgba(230, 235, 240, 0.44)';
    for (let y = 14 * s; y < size; y += 84 * s) {
      aCtx.fillRect(size * 0.25 - 1.8 * s, y, 3.6 * s, 40 * s);
      aCtx.fillRect(size * 0.75 - 1.8 * s, y, 3.6 * s, 40 * s);
    }
  } else if (drawLines) {
    aCtx.fillStyle = 'rgba(225, 230, 235, 0.34)';
    for (let y = 18 * s; y < size; y += 96 * s) {
      aCtx.fillRect(size * 0.5 - 1.8 * s, y, 3.6 * s, 42 * s);
    }
  }

  return finalizePbrMaps(aC, hC, rC, aoC, 2.8, 0.55, anisotropy);
}

function createSidewalkCurbPbr(size: number, anisotropy: number): PbrTextureMaps {
  const s = size / 256;
  const [aC, aCtx] = makeCanvas(size);
  const [hC, hCtx] = makeCanvas(size);
  const [rC, rCtx] = makeCanvas(size);
  const [aoC, aoCtx] = makeCanvas(size);

  aCtx.fillStyle = '#B8B5AE';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#9E9E9E';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(220, 220, 220)';
  rCtx.fillRect(0, 0, size, size);
  aoCtx.fillStyle = '#FFFFFF';
  aoCtx.fillRect(0, 0, size, size);

  applyMirpurWeathering(aCtx, hCtx, rCtx, aoCtx, size, 808, 0.7);

  // Recessed stone paver joints with sharp height drop & crevice AO
  aCtx.strokeStyle = 'rgba(55, 60, 66, 0.34)';
  aCtx.lineWidth = Math.max(1, 2.2 * s);
  hCtx.strokeStyle = '#383838';
  hCtx.lineWidth = Math.max(1, 2.5 * s);
  aoCtx.strokeStyle = 'rgb(110, 110, 110)';
  aoCtx.lineWidth = Math.max(2, 4 * s);

  const step = size / 4;
  for (let i = 0; i < size; i += step) {
    for (const ctx of [aCtx, hCtx, aoCtx]) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
    }
  }

  // Curbstone granite border strips + curb edge AO
  aCtx.fillStyle = '#71767E';
  aCtx.fillRect(0, 0, 14 * s, size);
  aCtx.fillRect(size - 14 * s, 0, 14 * s, size);
  rCtx.fillStyle = 'rgb(185, 185, 185)';
  rCtx.fillRect(0, 0, 14 * s, size);
  rCtx.fillRect(size - 14 * s, 0, 14 * s, size);
  aoCtx.fillStyle = 'rgb(175, 175, 175)';
  aoCtx.fillRect(0, 0, 16 * s, size);
  aoCtx.fillRect(size - 16 * s, 0, 16 * s, size);

  return finalizePbrMaps(aC, hC, rC, aoC, 3.2, 0.68, anisotropy);
}

function createGroundTerrainPbr(size: number, anisotropy: number): PbrTextureMaps {
  const [aC, aCtx] = makeCanvas(size);
  const [hC, hCtx] = makeCanvas(size);
  const [rC, rCtx] = makeCanvas(size);
  const [aoC, aoCtx] = makeCanvas(size);

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const aod = aoImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warpU = u + (gradientNoisePeriodic(u, v, 6, 901) - 0.5) * 0.08;
      const warpV = v + (gradientNoisePeriodic(u, v, 6, 902) - 0.5) * 0.08;
      const n1 = fbmGradient(warpU, warpV, 8, 909, 4);
      const blade = ridgedGradient(u, v, 24, 919, 2);
      const clump = worleySeamless(u, v, 18, 929);

      const mix = n1 * 0.6 + blade * 0.25 + (1 - clump.f1) * 0.15;

      const idx = (y * size + x) * 4;
      ad[idx] = Math.round(152 + (mix - 0.5) * 52);
      ad[idx + 1] = Math.round(164 + (mix - 0.45) * 48);
      ad[idx + 2] = Math.round(130 + (mix - 0.5) * 40);
      ad[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, Math.round(128 + (mix - 0.5) * 125)));
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hv;
      hd[idx + 3] = 255;

      const rv = Math.max(165, Math.min(250, Math.round(224 + (blade - 0.5) * 44)));
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
      rd[idx + 3] = 255;

      const aov = Math.round(Math.max(135, Math.min(255, 195 + clump.edge * 60)));
      aod[idx] = aod[idx + 1] = aod[idx + 2] = aov;
      aod[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  return finalizePbrMaps(aC, hC, rC, aoC, 2.4, 0.58, anisotropy, 90, 90);
}

function createCanalWaterPbr(size: number, anisotropy: number): PbrTextureMaps {
  const [aC, aCtx] = makeCanvas(size);
  const [hC, hCtx] = makeCanvas(size);
  const [rC, rCtx] = makeCanvas(size);
  const [aoC, aoCtx] = makeCanvas(size);

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const aod = aoImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = fbmGradient(u, v, 6, 404, 4);
      const rdg = ridgedGradient(u * 1.0, v * 1.0, 12, 439, 3);
      const ripple = Math.sin(v * Math.PI * 16 + n1 * 4.5) * 0.5 + 0.5;
      const height = ripple * 0.45 + rdg * 0.35 + n1 * 0.2;

      const idx = (y * size + x) * 4;
      ad[idx] = Math.round(14 + height * 18);
      ad[idx + 1] = Math.round(62 + height * 40);
      ad[idx + 2] = Math.round(86 + height * 44);
      ad[idx + 3] = 255;

      const hv = Math.round(Math.max(0, Math.min(255, height * 255)));
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hv;
      hd[idx + 3] = 255;

      // Glossy specular water surface (~22..52)
      const rv = Math.round(22 + (1 - ripple) * 28 + n1 * 12);
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
      rd[idx + 3] = 255;

      aod[idx] = aod[idx + 1] = aod[idx + 2] = Math.round(205 + height * 50);
      aod[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  return finalizePbrMaps(aC, hC, rC, aoC, 2.8, 0.25, anisotropy, 2, 2);
}

function createTreeBarkPbr(size: number, anisotropy: number): PbrTextureMaps {
  const [aC, aCtx] = makeCanvas(size);
  const [hC, hCtx] = makeCanvas(size);
  const [rC, rCtx] = makeCanvas(size);
  const [aoC, aoCtx] = makeCanvas(size);

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const aod = aoImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Vertically stretched bark ridges & fissures
      const fissure = ridgedGradient(u, v * 0.25, 16, 1201, 3);
      const grain = fbmGradient(u, v * 0.5, 12, 1223, 3);
      const ridge = fissure * 0.7 + grain * 0.3;

      const idx = (y * size + x) * 4;
      ad[idx] = Math.round(138 + ridge * 78);
      ad[idx + 1] = Math.round(120 + ridge * 68);
      ad[idx + 2] = Math.round(104 + ridge * 58);
      ad[idx + 3] = 255;

      const hv = Math.round(Math.max(0, Math.min(255, ridge * 255)));
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hv;
      hd[idx + 3] = 255;

      const rv = Math.round(215 + (1 - ridge) * 35);
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
      rd[idx + 3] = 255;

      const aov = Math.round(120 + ridge * 135);
      aod[idx] = aod[idx + 1] = aod[idx + 2] = aov;
      aod[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  return finalizePbrMaps(aC, hC, rC, aoC, 4.0, 0.78, anisotropy, 2, 2);
}

function createTreeFoliagePbr(size: number, anisotropy: number): PbrTextureMaps {
  const [aC, aCtx] = makeCanvas(size);
  const [hC, hCtx] = makeCanvas(size);
  const [rC, rCtx] = makeCanvas(size);
  const [aoC, aoCtx] = makeCanvas(size);

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const aod = aoImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Cellular clustered leaf canopy texture + fine leaf-vein noise
      const cluster = worleySeamless(u, v, 14, 1409);
      const leafFine = worleySeamless(u, v, 36, 1433);
      const sunDapple = fbmGradient(u, v, 6, 1471, 3);
      const leafVal = (1 - cluster.f1) * 0.55 + (1 - leafFine.f1) * 0.25 + sunDapple * 0.2;

      const idx = (y * size + x) * 4;
      // Neutral light-olive albedo multiplier (so instanceColor controls foliage hue cleanly)
      const lum = Math.round(165 + leafVal * 88);
      ad[idx] = Math.round(lum * 0.94);
      ad[idx + 1] = Math.min(255, Math.round(lum * 1.03));
      ad[idx + 2] = Math.round(lum * 0.9);
      ad[idx + 3] = 255;

      const hv = Math.round(Math.max(0, Math.min(255, leafVal * 255)));
      hd[idx] = hd[idx + 1] = hd[idx + 2] = hv;
      hd[idx + 3] = 255;

      // Waxy leaves catch subtle sunlit specular highlights (~145..220)
      const rv = Math.round(145 + cluster.f1 * 80);
      rd[idx] = rd[idx + 1] = rd[idx + 2] = rv;
      rd[idx + 3] = 255;

      // Deep crevices between leaf clusters occluded cleanly
      const aov = Math.round(Math.max(95, Math.min(255, 115 + leafVal * 140)));
      aod[idx] = aod[idx + 1] = aod[idx + 2] = aov;
      aod[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  return finalizePbrMaps(aC, hC, rC, aoC, 3.4, 0.72, anisotropy, 2, 2);
}

function createConcreteTrimPbr(size: number, anisotropy: number): PbrTextureMaps {
  const [aC, aCtx] = makeCanvas(size);
  const [hC, hCtx] = makeCanvas(size);
  const [rC, rCtx] = makeCanvas(size);
  const [aoC, aoCtx] = makeCanvas(size);

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const aod = aoImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbmGradient(u, v, 10, 1601, 4);
      const pore = worleySeamless(u, v, 28, 1619);
      const val = n * 0.75 + (1 - pore.f1) * 0.25;

      const idx = (y * size + x) * 4;
      const base = Math.round(218 + (val - 0.5) * 46);
      ad[idx] = ad[idx + 1] = ad[idx + 2] = Math.max(165, Math.min(255, base));
      ad[idx + 3] = 255;

      hd[idx] = hd[idx + 1] = hd[idx + 2] = Math.round(val * 255);
      hd[idx + 3] = 255;

      rd[idx] = rd[idx + 1] = rd[idx + 2] = Math.round(190 + (1 - val) * 52);
      rd[idx + 3] = 255;

      aod[idx] = aod[idx + 1] = aod[idx + 2] = Math.round(185 + pore.edge * 70);
      aod[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  return finalizePbrMaps(aC, hC, rC, aoC, 2.8, 0.6, anisotropy, 2, 2);
}

function createFabricDenimPbr(size: number, anisotropy: number): PbrTextureMaps {
  const [aC, aCtx] = makeCanvas(size);
  const [hC, hCtx] = makeCanvas(size);
  const [rC, rCtx] = makeCanvas(size);
  const [aoC, aoCtx] = makeCanvas(size);

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aoImg = aoCtx.createImageData(size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;
  const aod = aoImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Diagonal twill weave + organic fold wrinkles
      const weave = Math.sin((u + v) * Math.PI * 56) * 0.5 + 0.5;
      const cross = Math.sin((u - v) * Math.PI * 28) * 0.5 + 0.5;
      const fold = fbmGradient(u, v, 6, 1801, 3);
      const val = weave * 0.35 + cross * 0.2 + fold * 0.45;

      const idx = (y * size + x) * 4;
      const c = Math.round(220 + (val - 0.5) * 34);
      ad[idx] = ad[idx + 1] = ad[idx + 2] = Math.max(180, Math.min(255, c));
      ad[idx + 3] = 255;

      hd[idx] = hd[idx + 1] = hd[idx + 2] = Math.round(val * 255);
      hd[idx + 3] = 255;

      rd[idx] = rd[idx + 1] = rd[idx + 2] = Math.round(195 + (1 - val) * 50);
      rd[idx + 3] = 255;

      aod[idx] = aod[idx + 1] = aod[idx + 2] = Math.round(195 + fold * 60);
      aod[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aoCtx.putImageData(aoImg, 0, 0);

  return finalizePbrMaps(aC, hC, rC, aoC, 2.2, 0.45, anisotropy, 2, 2);
}

let cachedSet: ProceduralTextureSet | null = null;

export function getProceduralTextures(
  maxAnisotropy: number,
  quality: TextureQuality = 'standard'
): ProceduralTextureSet {
  if (cachedSet && cachedSet.quality === quality) {
    return cachedSet;
  }
  if (cachedSet) {
    cachedSet.dispose();
  }

  // Lightweight maps for all city buildings, roofs & tin sheds; further scaled down on 'low' tier
  const isLow = quality === 'low';
  const buildingFacadeSize = isLow ? 64 : 128;
  const buildingDetailSize = isLow ? 32 : 64;
  const roadSize = quality === '4k' ? 1024 : isLow ? 256 : 512;
  const detailSize = quality === '4k' ? 512 : isLow ? 128 : 256;
  const aniso = quality === '4k' ? maxAnisotropy : isLow ? 1 : Math.min(4, maxAnisotropy);

  const facades: Record<FacadeStyle, PbrTextureMaps> = {
    plaster: createLowFacade('#DDD4C4', '#B9B0A0', '#24313D', 'plaster', buildingFacadeSize, 1),
    concrete: createLowFacade('#C5C1B8', '#9D9990', '#222F3B', 'concrete', buildingFacadeSize, 1),
    brick: createLowFacade('#9A503E', '#B3ACA0', '#212D38', 'brick', buildingFacadeSize, 1),
    shopfront: createLowFacade('#D2CFC7', '#A5A096', '#24313D', 'shopfront', buildingFacadeSize, 1),
  };
  const windowEmissive = createWindowEmissiveMap(buildingFacadeSize, 1);
  const roofSlab = createLowRoofSlab(buildingDetailSize, 1);
  const mainAsphalt = createAsphaltPbr(roadSize, aniso, true, true);
  const laneAsphalt = createAsphaltPbr(roadSize, aniso, false, true);
  const plainAsphalt = createAsphaltPbr(detailSize, aniso, true, false);
  const sidewalkCurb = createSidewalkCurbPbr(detailSize, aniso);
  const groundTerrain = createGroundTerrainPbr(detailSize, aniso);
  const corrugatedTin = createLowCorrugatedTin(buildingDetailSize, 1);
  const canalWater = createCanalWaterPbr(detailSize, aniso);
  const treeBark = createTreeBarkPbr(detailSize, aniso);
  const treeFoliage = createTreeFoliagePbr(detailSize, aniso);
  const concreteTrim = createConcreteTrimPbr(detailSize, aniso);
  const fabricDenim = createFabricDenimPbr(detailSize, aniso);

  const disposePbr = (p: PbrTextureMaps) => {
    p.map.dispose();
    p.normalMap.dispose();
    p.roughnessMap.dispose();
    p.aoMap.dispose();
  };

  cachedSet = {
    quality,
    facades,
    windowEmissive,
    roofSlab,
    mainAsphalt,
    laneAsphalt,
    plainAsphalt,
    sidewalkCurb,
    groundTerrain,
    corrugatedTin,
    canalWater,
    treeBark,
    treeFoliage,
    concreteTrim,
    fabricDenim,
    dispose: () => {
      Object.values(facades).forEach(disposePbr);
      windowEmissive.dispose();
      disposePbr(roofSlab);
      disposePbr(mainAsphalt);
      disposePbr(laneAsphalt);
      disposePbr(plainAsphalt);
      disposePbr(sidewalkCurb);
      disposePbr(groundTerrain);
      disposePbr(corrugatedTin);
      disposePbr(canalWater);
      disposePbr(treeBark);
      disposePbr(treeFoliage);
      disposePbr(concreteTrim);
      disposePbr(fabricDenim);
      cachedSet = null;
    },
  };

  return cachedSet;
}
