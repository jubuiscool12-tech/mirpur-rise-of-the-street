import type { AmbientCar } from './ambientTraffic';
import type { ParkedFleetVehicle } from './drivableFleet';
import type { EmergencyRadarMarker } from './emergencies';
import type { PedestrianNpc } from './pedestrians';
import type { CityTheme } from './themes';
import type { Player3DState, ZoneWorldData } from '../types/world';

const BASE_TEX_SIZE = 1024;
const RADAR_VIEW_RADIUS_M = 230;

export function radarTransform(world: ZoneWorldData, cssSize: number) {
  const pad = 6;
  const drawSize = cssSize - pad * 2;
  const scale = Math.min(
    drawSize / world.bounds.width,
    drawSize / world.bounds.depth
  );
  const offsetX =
    pad +
    (drawSize - world.bounds.width * scale) * 0.5 -
    world.bounds.minX * scale;
  const offsetZ =
    pad +
    (drawSize - world.bounds.depth * scale) * 0.5 -
    world.bounds.minZ * scale;
  return { scale, offsetX, offsetZ };
}

export function renderRadarBase(
  world: ZoneWorldData,
  theme: CityTheme
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = BASE_TEX_SIZE;
  canvas.height = BASE_TEX_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.fillStyle = theme.radarBg;
  ctx.fillRect(0, 0, BASE_TEX_SIZE, BASE_TEX_SIZE);

  const { scale, offsetX, offsetZ } = radarTransform(world, BASE_TEX_SIZE);

  ctx.save();
  ctx.translate(offsetX, offsetZ);
  ctx.scale(scale, scale);

  // Parks
  ctx.fillStyle = 'rgba(77, 153, 84, 0.45)';
  for (let i = 0; i < world.parks.length; i++) {
    const ring = world.parks[i].ring;
    if (ring.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(ring[0].x, ring[0].z);
    for (let j = 1; j < ring.length; j++) ctx.lineTo(ring[j].x, ring[j].z);
    ctx.closePath();
    ctx.fill();
  }

  // Canals / water
  ctx.fillStyle = 'rgba(20, 118, 145, 0.7)';
  for (let i = 0; i < world.waters.length; i++) {
    const ring = world.waters[i].ring;
    if (ring.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(ring[0].x, ring[0].z);
    for (let j = 1; j < ring.length; j++) ctx.lineTo(ring[j].x, ring[j].z);
    ctx.closePath();
    ctx.fill();
  }

  // Buildings tinted subtly by featureKind
  for (let i = 0; i < world.buildings.length; i++) {
    const b = world.buildings[i];
    const ring = b.ring;
    if (ring.length < 3) continue;
    if (b.structureKind === 'mosque') {
      ctx.fillStyle = 'rgba(5, 150, 105, 0.85)';
    } else if (b.structureKind === 'church') {
      ctx.fillStyle = 'rgba(139, 92, 246, 0.85)';
    } else if (b.structureKind === 'market') {
      ctx.fillStyle = 'rgba(217, 119, 6, 0.8)';
    } else if (b.structureKind === 'civic') {
      ctx.fillStyle = 'rgba(37, 99, 235, 0.8)';
    } else if (b.featureKind === 'hospital' || b.structureKind === 'hospital') {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.82)';
    } else if (b.featureKind === 'school' || b.structureKind === 'school') {
      ctx.fillStyle = 'rgba(234, 88, 12, 0.78)';
    } else if (b.featureKind === 'tin_shed') {
      ctx.fillStyle = 'rgba(126, 147, 168, 0.6)';
    } else {
      ctx.fillStyle = theme.radarBuilding;
    }
    ctx.beginPath();
    ctx.moveTo(ring[0].x, ring[0].z);
    for (let j = 1; j < ring.length; j++) {
      ctx.lineTo(ring[j].x, ring[j].z);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Neighborhood lanes (matching wider real proportions)
  ctx.strokeStyle = theme.radarLane;
  ctx.lineWidth = Math.max(2.0 / scale, 12.8);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < world.roads.length; i++) {
    const road = world.roads[i];
    if (road.kind !== 'lane') continue;
    const pts = road.points;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].z);
    for (let j = 1; j < pts.length; j++) {
      ctx.lineTo(pts[j].x, pts[j].z);
    }
    ctx.stroke();
  }

  // Main arterial avenues (grand wide boulevards)
  ctx.strokeStyle = theme.radarMainRoad;
  ctx.lineWidth = Math.max(3.4 / scale, 26.5);
  for (let i = 0; i < world.roads.length; i++) {
    const road = world.roads[i];
    if (road.kind !== 'main') continue;
    const pts = road.points;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].z);
    for (let j = 1; j < pts.length; j++) {
      ctx.lineTo(pts[j].x, pts[j].z);
    }
    ctx.stroke();
  }

  ctx.restore();
  return canvas;
}

export function renderGtaMinimap(
  ctx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  world: ZoneWorldData,
  theme: CityTheme,
  player: Player3DState,
  fleet: ParkedFleetVehicle[],
  activeVehicleId: number | null,
  traffic: AmbientCar[],
  pedestrians: PedestrianNpc[],
  cssSize: number,
  dpr: number,
  emergencyMarkers: EmergencyRadarMarker[] = []
): void {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = theme.radarBg;
  ctx.fillRect(0, 0, cssSize, cssSize);

  const baseTf = radarTransform(world, BASE_TEX_SIZE);
  const pxScale = cssSize / (RADAR_VIEW_RADIUS_M * 2);
  const rotAngle = -player.camYaw - Math.PI * 0.5;
  const half = cssSize * 0.5;

  // Transform world coordinates relative to player, rotated so camera forward is UP
  ctx.save();
  ctx.translate(half, half);
  ctx.rotate(rotAngle);

  const destX = (world.bounds.minX - player.x) * pxScale;
  const destZ = (world.bounds.minZ - player.z) * pxScale;
  const srcX = baseTf.offsetX + world.bounds.minX * baseTf.scale;
  const srcZ = baseTf.offsetZ + world.bounds.minZ * baseTf.scale;
  const srcW = world.bounds.width * baseTf.scale;
  const srcH = world.bounds.depth * baseTf.scale;
  const destW = world.bounds.width * pxScale;
  const destH = world.bounds.depth * pxScale;
  ctx.drawImage(baseCanvas, srcX, srcZ, srcW, srcH, destX, destZ, destW, destH);

  // Subtle pedestrian NPC dots near player
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  for (let i = 0; i < pedestrians.length; i++) {
    const p = pedestrians[i];
    const px = (p.x - player.x) * pxScale;
    const pz = (p.z - player.z) * pxScale;
    if (Math.hypot(px, pz) > half * 1.15) continue;
    ctx.beginPath();
    ctx.arc(px, pz, p.stunTimer > 0 ? 1.9 : 1.35, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ambient traffic blips (green CNGs, red buses, orange cabs, slate sedans; flashing ring if crashed/stopped)
  for (let i = 0; i < traffic.length; i++) {
    const c = traffic[i];
    const tx = (c.x - player.x) * pxScale;
    const tz = (c.z - player.z) * pxScale;
    if (Math.hypot(tx, tz) > half * 1.25) continue;
    if (c.hazardTimer > 0) {
      ctx.strokeStyle = '#ff5a1f';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(tx, tz, c.kind === 'bus' ? 4.8 : 3.7, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (c.isVipConvoy) {
      ctx.save();
      ctx.translate(tx, tz);
      ctx.rotate(c.heading);
      const s = c.kind === 'vip_lc' ? 4.1 : 3.4;
      ctx.fillStyle = '#090b10';
      ctx.strokeStyle = c.kind === 'vip_lc' ? '#f8fafc' : '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(s * 1.2, 0);
      ctx.lineTo(0, -s * 0.85);
      ctx.lineTo(-s, 0);
      ctx.lineTo(0, s * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      continue;
    }
    ctx.fillStyle = c.radarColor;
    ctx.beginPath();
    ctx.arc(tx, tz, c.kind === 'bus' ? 3.2 : c.kind === 'ambulance' ? 2.6 : 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drivable parked fleet vehicles
  for (let i = 0; i < fleet.length; i++) {
    const v = fleet[i];
    if (v.id === activeVehicleId) continue;
    const vx = (v.x - player.x) * pxScale;
    const vz = (v.z - player.z) * pxScale;
    if (Math.hypot(vx, vz) > half * 1.25) continue;
    ctx.fillStyle = v.radarColor;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.fillRect(vx - 3.3, vz - 3.3, 6.6, 6.6);
    ctx.strokeRect(vx - 3.3, vz - 3.3, 6.6, 6.6);
  }

  // Emergency / street incident / patient / hospital markers
  for (let i = 0; i < emergencyMarkers.length; i++) {
    const m = emergencyMarkers[i];
    const mx = (m.x - player.x) * pxScale;
    const mz = (m.z - player.z) * pxScale;
    const d = Math.hypot(mx, mz);
    const maxR = half - 8;
    const clampedX = d > maxR && d > 0.001 ? (mx / d) * maxR : mx;
    const clampedZ = d > maxR && d > 0.001 ? (mz / d) * maxR : mz;

    ctx.save();
    ctx.translate(clampedX, clampedZ);
    if (m.kind === 'hospital') {
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2.6, -0.9, 5.2, 1.8);
      ctx.fillRect(-0.9, -2.6, 1.8, 5.2);
    } else if (m.kind === 'patient') {
      ctx.fillStyle = '#10b981';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-2.2, -0.8, 4.4, 1.6);
      ctx.fillRect(-0.8, -2.2, 1.6, 4.4);
    } else {
      ctx.fillStyle =
        m.kind === 'misil' ? '#f97316' : m.kind === 'chor' ? '#ef4444' : '#f59e0b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, 0, m.kind === 'misil' ? 5.2 : 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(0, 0, m.kind === 'misil' ? 7.4 : 6.6, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  ctx.restore();

  // Subtle North indicator badge on rotating rim
  const northAngle = -player.camYaw - Math.PI;
  const nr = half - 10;
  const nx = half + Math.cos(northAngle) * nr;
  const ny = half + Math.sin(northAngle) * nr;
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', nx, ny + 0.5);

  // Center Player Arrow (white on foot, crisp sky-blue in vehicle — NO yellow marker!)
  const relHeading = player.heading - player.camYaw - Math.PI * 0.5;
  ctx.save();
  ctx.translate(half, half);
  ctx.rotate(relHeading);
  ctx.fillStyle = activeVehicleId !== null ? '#38bdf8' : '#ffffff';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(7.5, 0);
  ctx.lineTo(-5.2, -5.0);
  ctx.lineTo(-2.6, 0);
  ctx.lineTo(-5.2, 5.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

export function renderFullInteractiveMap(
  ctx: CanvasRenderingContext2D,
  baseCanvas: HTMLCanvasElement,
  world: ZoneWorldData,
  theme: CityTheme,
  player: Player3DState,
  fleet: ParkedFleetVehicle[],
  activeVehicleId: number | null,
  traffic: AmbientCar[],
  pedestrians: PedestrianNpc[],
  viewCenterX: number,
  viewCenterZ: number,
  zoom: number,
  cssW: number,
  cssH: number,
  dpr: number,
  emergencyMarkers: EmergencyRadarMarker[] = []
): { pxPerMeter: number } {
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = theme.radarBg;
  ctx.fillRect(0, 0, cssW, cssH);

  const fitScale = Math.min(
    (cssW - 36) / world.bounds.width,
    (cssH - 36) / world.bounds.depth
  );
  const pxPerMeter = fitScale * zoom;
  const cx = cssW * 0.5;
  const cy = cssH * 0.5;

  const worldToScreen = (wx: number, wz: number) => ({
    sx: cx + (wx - viewCenterX) * pxPerMeter,
    sy: cy + (wz - viewCenterZ) * pxPerMeter,
  });

  // Draw cached high-res base map
  const baseTf = radarTransform(world, BASE_TEX_SIZE);
  const srcX = baseTf.offsetX + world.bounds.minX * baseTf.scale;
  const srcZ = baseTf.offsetZ + world.bounds.minZ * baseTf.scale;
  const srcW = world.bounds.width * baseTf.scale;
  const srcH = world.bounds.depth * baseTf.scale;
  const topLeft = worldToScreen(world.bounds.minX, world.bounds.minZ);
  ctx.drawImage(
    baseCanvas,
    srcX,
    srcZ,
    srcW,
    srcH,
    topLeft.sx,
    topLeft.sy,
    world.bounds.width * pxPerMeter,
    world.bounds.depth * pxPerMeter
  );

  // Subtle street/landmark labels when zoomed in enough
  if (zoom >= 1.35) {
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    const drawn = new Set<string>();
    for (let i = 0; i < world.buildings.length; i++) {
      const b = world.buildings[i];
      if (!b.name || (!b.isFeaturedLandmark && b.featureKind !== 'hospital' && b.featureKind !== 'school')) continue;
      if (drawn.has(b.name)) continue;
      const { sx, sy } = worldToScreen(b.centroid.x, b.centroid.z);
      if (sx < -40 || sy < -20 || sx > cssW + 40 || sy > cssH + 20) continue;
      drawn.add(b.name);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      const w = ctx.measureText(b.name).width;
      ctx.fillRect(sx - w * 0.5 - 3, sy - 16, w + 6, 13);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(b.name, sx, sy - 5);
    }
  }

  // Pedestrians
  ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
  for (let i = 0; i < pedestrians.length; i++) {
    const p = pedestrians[i];
    const { sx, sy } = worldToScreen(p.x, p.z);
    if (sx < -5 || sy < -5 || sx > cssW + 5 || sy > cssH + 5) continue;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.5, Math.min(3, zoom * 1.4)), 0, Math.PI * 2);
    ctx.fill();
  }

  // Ambient traffic
  for (let i = 0; i < traffic.length; i++) {
    const c = traffic[i];
    const { sx, sy } = worldToScreen(c.x, c.z);
    if (sx < -10 || sy < -10 || sx > cssW + 10 || sy > cssH + 10) continue;
    if (c.hazardTimer > 0) {
      ctx.strokeStyle = '#ff5a1f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(sx, sy, 6.2, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (c.isVipConvoy) {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(c.heading);
      const s = c.kind === 'vip_lc' ? 5.6 : 4.6;
      ctx.fillStyle = '#090b10';
      ctx.strokeStyle = c.kind === 'vip_lc' ? '#f8fafc' : '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(s * 1.2, 0);
      ctx.lineTo(0, -s * 0.85);
      ctx.lineTo(-s, 0);
      ctx.lineTo(0, s * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      continue;
    }
    ctx.fillStyle = c.radarColor;
    ctx.beginPath();
    ctx.arc(sx, sy, c.kind === 'bus' ? 4.2 : c.kind === 'ambulance' ? 3.5 : 2.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Drivable fleet vehicles
  for (let i = 0; i < fleet.length; i++) {
    const v = fleet[i];
    if (v.id === activeVehicleId) continue;
    const { sx, sy } = worldToScreen(v.x, v.z);
    ctx.fillStyle = v.radarColor;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.fillRect(sx - 4.5, sy - 4.5, 9, 9);
    ctx.strokeRect(sx - 4.5, sy - 4.5, 9, 9);
  }

  // Emergency markers on full map
  for (let i = 0; i < emergencyMarkers.length; i++) {
    const m = emergencyMarkers[i];
    const { sx, sy } = worldToScreen(m.x, m.z);
    if (sx < -20 || sy < -20 || sx > cssW + 20 || sy > cssH + 20) continue;
    ctx.save();
    ctx.translate(sx, sy);
    if (m.kind === 'hospital' || m.kind === 'patient') {
      ctx.fillStyle = m.kind === 'hospital' ? '#dc2626' : '#10b981';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-3.6, -1.2, 7.2, 2.4);
      ctx.fillRect(-1.2, -3.6, 2.4, 7.2);
    } else {
      ctx.fillStyle =
        m.kind === 'misil' ? '#f97316' : m.kind === 'chor' ? '#ef4444' : '#f59e0b';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, m.kind === 'misil' ? 7.4 : 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(m.label, 0, -9);
    ctx.restore();
  }

  // Player marker
  const pPos = worldToScreen(player.x, player.z);
  ctx.save();
  ctx.translate(pPos.sx, pPos.sy);
  ctx.rotate(player.heading);
  ctx.fillStyle = activeVehicleId !== null ? '#38bdf8' : '#ffffff';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.lineTo(-6.5, -6);
  ctx.lineTo(-3.2, 0);
  ctx.lineTo(-6.5, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.restore();
  return { pxPerMeter };
}
