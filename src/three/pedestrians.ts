import * as THREE from 'three';
import { getProceduralTextures } from './textures';
import type { RoadData, ZoneWorldData } from '../types/world';

export interface PedestrianNpc {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  road: RoadData;
  segIdx: number;
  t: number;
  dir: 1 | -1;
  side: 1 | -1;
  speed: number;
  phase: number;
  x: number;
  z: number;
  baseLaneDist: number;
  knockX: number;
  knockZ: number;
  knockVx: number;
  knockVz: number;
  fallAngle: number;
  stunTimer: number;
  radius: number;
  crossState: 'walk' | 'wait_curb' | 'cross';
  crossCooldown: number;
  crossStartDist: number;
  crossTargetDist: number;
  crossProgress: number;
}

export interface PedestriansRig {
  root: THREE.Group;
  npcs: PedestrianNpc[];
  roads: RoadData[];
  inCitySegs: Array<{ road: RoadData; segIdx: number }>;
  isSegInCity: (road: RoadData, segIdx: number) => boolean;
  disposables: Array<{ dispose: () => void }>;
}

const SHIRT_COLORS = [
  0xe11d48, // vibrant red-pink
  0x0284c7, // sky blue
  0x16a34a, // emerald green
  0xd97706, // warm amber/ochre
  0x7c3aed, // purple
  0xf8fafc, // white panjabi
  0xea580c, // orange
  0x0d9488, // teal
  0xbe185d, // magenta kameez
  0x1e40af, // navy shirt
  0xf1f5f9, // cream cotton
];

const PANTS_COLORS = [0x1e293b, 0x334155, 0x1e3a5f, 0x3f3f46, 0x4b5563];

function buildPedCityOccupancy(world: ZoneWorldData): {
  isSegInCity: (road: RoadData, segIdx: number) => boolean;
} {
  const CELL = 52;
  const cells = new Set<string>();
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < world.buildings.length; i++) {
    const c = world.buildings[i].centroid;
    if (c.x < minX) minX = c.x;
    if (c.x > maxX) maxX = c.x;
    if (c.z < minZ) minZ = c.z;
    if (c.z > maxZ) maxZ = c.z;
    cells.add(`${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`);
  }

  const isPointInCity = (x: number, z: number): boolean => {
    if (cells.size === 0) return true;
    if (x < minX - 18 || x > maxX + 18 || z < minZ - 18 || z > maxZ + 18) {
      return false;
    }
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (cells.has(`${gx + dx},${gz + dz}`)) return true;
      }
    }
    return false;
  };

  const isSegInCity = (road: RoadData, segIdx: number): boolean => {
    const pts = road.points;
    if (segIdx < 0 || segIdx >= pts.length - 1) return false;
    const a = pts[segIdx];
    const b = pts[segIdx + 1];
    return isPointInCity((a.x + b.x) * 0.5, (a.z + b.z) * 0.5);
  };

  return { isSegInCity };
}

export function createPedestrians(
  world: ZoneWorldData,
  count = 72
): PedestriansRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const usableRoads = world.roads.filter((r) => r.points.length >= 2);
  const { isSegInCity } = buildPedCityOccupancy(world);
  const inCitySegs: Array<{ road: RoadData; segIdx: number }> = [];
  for (let i = 0; i < usableRoads.length; i++) {
    const r = usableRoads[i];
    for (let s = 0; s < r.points.length - 1; s++) {
      if (isSegInCity(r, s)) {
        inCitySegs.push({ road: r, segIdx: s });
      }
    }
  }

  const npcs: PedestrianNpc[] = [];
  if (usableRoads.length === 0) {
    return { root, npcs, roads: usableRoads, inCitySegs, isSegInCity, disposables };
  }

  const inCityPool =
    inCitySegs.length > 0
      ? inCitySegs
      : usableRoads.map((road) => ({ road, segIdx: 0 }));

  // Sort closest to spawn first so Mirpur core sidewalks feel instantly lively
  const sortedSegs = [...inCityPool].sort((a, b) => {
    const ap = a.road.points[a.segIdx];
    const bp = b.road.points[b.segIdx];
    return (
      Math.hypot(ap.x - world.spawnPoint.x, ap.z - world.spawnPoint.z) -
      Math.hypot(bp.x - world.spawnPoint.x, bp.z - world.spawnPoint.z)
    );
  });

  const fabric = getProceduralTextures(4, 'standard').fabricDenim;

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc28a5e,
    roughness: 0.72,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x181512,
    roughness: 0.85,
  });
  const torsoGeo = new THREE.CapsuleGeometry(0.18, 0.34, 5, 12);
  torsoGeo.scale(0.88, 1.0, 1.24);
  torsoGeo.setAttribute('uv1', torsoGeo.getAttribute('uv'));

  const tunicGeo = new THREE.CylinderGeometry(0.185, 0.25, 0.9, 14, 2);
  tunicGeo.scale(0.92, 1.0, 1.22);
  tunicGeo.setAttribute('uv1', tunicGeo.getAttribute('uv'));

  const headGeo = new THREE.SphereGeometry(0.175, 16, 12);
  const hairGeo = new THREE.SphereGeometry(
    0.185,
    16,
    10,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.52
  );
  const limbGeo = new THREE.CapsuleGeometry(0.068, 0.52, 5, 10);
  limbGeo.translate(0, -0.32, 0);
  limbGeo.setAttribute('uv1', limbGeo.getAttribute('uv'));

  const armGeo = new THREE.CapsuleGeometry(0.055, 0.42, 5, 10);
  armGeo.translate(0, -0.24, 0);
  armGeo.setAttribute('uv1', armGeo.getAttribute('uv'));

  disposables.push(
    skinMat,
    hairMat,
    torsoGeo,
    tunicGeo,
    headGeo,
    hairGeo,
    limbGeo,
    armGeo
  );

  // Cache shared PBR clothing materials to keep GPU draw overhead low
  const shirtMats = SHIRT_COLORS.map((c) => {
    const m = new THREE.MeshStandardMaterial({
      color: c,
      normalMap: fabric.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: fabric.roughnessMap,
      aoMap: fabric.aoMap,
      aoMapIntensity: 0.75,
      roughness: 0.78,
    });
    disposables.push(m);
    return m;
  });
  const pantsMats = PANTS_COLORS.map((c) => {
    const m = new THREE.MeshStandardMaterial({
      color: c,
      normalMap: fabric.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: fabric.roughnessMap,
      aoMap: fabric.aoMap,
      aoMapIntensity: 0.8,
      roughness: 0.86,
    });
    disposables.push(m);
    return m;
  });

  for (let i = 0; i < count; i++) {
    // Spawn STRICTLY on populated IN-CITY sidewalk segments (zero NPCs outside Mirpur!)
    const segPick =
      i < Math.floor(count * 0.4)
        ? sortedSegs[(i * 3) % Math.min(sortedSegs.length, 48)]
        : inCityPool[(i * 17) % inCityPool.length];
    const road = segPick.road;
    const segIdx = segPick.segIdx;
    const shirtMat = shirtMats[i % shirtMats.length];
    const pantsMat = pantsMats[i % pantsMats.length];
    const wearTunic = i % 5 === 0 || i % 5 === 2;

    const g = new THREE.Group();
    const heightScale = 0.92 + (i % 7) * 0.028;
    g.scale.set(1, heightScale, 1);

    const torso = new THREE.Mesh(wearTunic ? tunicGeo : torsoGeo, shirtMat);
    torso.position.y = wearTunic ? 1.06 : 1.18;
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.72;
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.y = 1.75;

    const leftLeg = new THREE.Mesh(limbGeo, pantsMat);
    leftLeg.position.set(0, 0.82, -0.12);
    const rightLeg = new THREE.Mesh(limbGeo, pantsMat);
    rightLeg.position.set(0, 0.82, 0.12);

    const leftArm = new THREE.Mesh(armGeo, shirtMat);
    leftArm.position.set(0, 1.44, -0.28);
    const rightArm = new THREE.Mesh(armGeo, shirtMat);
    rightArm.position.set(0, 1.44, 0.28);

    g.add(torso, head, hair, leftLeg, rightLeg, leftArm, rightArm);

    const t = ((i * 0.23) % 0.84) + 0.08;
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const side: 1 | -1 = i % 3 === 0 ? -1 : 1;

    // Place most pedestrians on the widened sidewalks, and some along the inner road shoulder
    const onShoulder = i % 6 === 4;
    const baseLaneDist = onShoulder
      ? Math.max(1.2, road.width * 0.5 - 0.85)
      : road.width * 0.5 + (road.kind === 'main' ? 1.15 : 0.72);

    const p0 = road.points[segIdx];
    const p1 = road.points[segIdx + 1];
    const sx = p1.x - p0.x;
    const sz = p1.z - p0.z;
    const sLen = Math.hypot(sx, sz) || 1;
    const nx = (-sz / sLen) * side;
    const nz = (sx / sLen) * side;
    const x = p0.x + sx * t + nx * baseLaneDist;
    const z = p0.z + sz * t + nz * baseLaneDist;

    g.position.set(x, onShoulder ? 0.08 : 0.15, z);
    root.add(g);

    npcs.push({
      group: g,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      road,
      segIdx,
      t,
      dir,
      side,
      speed: 1.7 + (i % 5) * 0.36,
      phase: i * 1.17,
      x,
      z,
      baseLaneDist,
      knockX: 0,
      knockZ: 0,
      knockVx: 0,
      knockVz: 0,
      fallAngle: 0,
      stunTimer: 0,
      radius: 0.52,
      crossState: 'walk',
      crossCooldown: 4 + (i % 9) * 1.8,
      crossStartDist: baseLaneDist * side,
      crossTargetDist: baseLaneDist * side,
      crossProgress: 0,
    });
  }

  return { root, npcs, roads: usableRoads, inCitySegs, isSegInCity, disposables };
}

/**
 * Triggers a realistic stumble/knockback reaction when bumped by the player or a vehicle.
 */
export function hitPedestrian(
  npc: PedestrianNpc,
  nx: number,
  nz: number,
  impactSpeed: number
): void {
  const push = Math.min(11, Math.max(2.6, impactSpeed * 0.55));
  npc.knockVx = nx * push;
  npc.knockVz = nz * push;
  npc.stunTimer = impactSpeed > 11 ? 3.2 : 1.4;
  npc.fallAngle = impactSpeed > 11 ? Math.PI * 0.46 : 0.38;
}

export interface CrossingTrafficCar {
  visX: number;
  visZ: number;
  visHeading: number;
  speed: number;
}

export function stepPedestrians(
  rig: PedestriansRig | null,
  dt: number,
  playerX = Infinity,
  playerZ = Infinity,
  trafficCars: CrossingTrafficCar[] = [],
  playerSpeed = 0,
  playerHeading = 0
): void {
  if (!rig) return;
  const clampedDt = Math.min(dt, 0.05);
  const PED_CULL_SQ = 195 * 195;
  const PED_RECYCLE_SQ = 380 * 380;
  const inCitySegs = rig.inCitySegs;

  const isTrafficClearAt = (
    cx: number,
    cz: number,
    lookDist: number
  ): boolean => {
    // Check player car if driving fast toward the crossing spot
    if (playerSpeed > 1.8 && Number.isFinite(playerX)) {
      const dx = cx - playerX;
      const dz = cz - playerZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < lookDist * lookDist) {
        const fx = Math.cos(playerHeading);
        const fz = Math.sin(playerHeading);
        const along = dx * fx + dz * fz;
        const lat = Math.abs(-dx * fz + dz * fx);
        if (along > -2 && along < lookDist && lat < 4.5) return false;
      }
    }
    for (let j = 0; j < trafficCars.length; j++) {
      const c = trafficCars[j];
      const dx = cx - c.visX;
      const dz = cz - c.visZ;
      const dSq = dx * dx + dz * dz;
      if (dSq > lookDist * lookDist) continue;
      if (dSq < 6.5 * 6.5) return false;
      if (c.speed > 0.6) {
        const fx = Math.cos(c.visHeading);
        const fz = Math.sin(c.visHeading);
        const along = dx * fx + dz * fz;
        const lat = Math.abs(-dx * fz + dz * fx);
        if (along > -1.5 && along < lookDist && lat < 4.8) {
          return false;
        }
      }
    }
    return true;
  };

  // Recycle pedestrians ONLY when far out of view (> 380m) onto distant (> 185m) IN-CITY sidewalks
  const recyclePedInCity = (npc: PedestrianNpc): void => {
    if (!Number.isFinite(playerX) || inCitySegs.length === 0) return;
    for (let attempt = 0; attempt < 18; attempt++) {
      const pick = inCitySegs[Math.floor(Math.random() * inCitySegs.length)];
      const { road, segIdx } = pick;
      const a = road.points[segIdx];
      const b = road.points[segIdx + 1];
      const t = 0.1 + Math.random() * 0.8;
      const px = a.x + (b.x - a.x) * t;
      const pz = a.z + (b.z - a.z) * t;
      const dSq = (px - playerX) ** 2 + (pz - playerZ) ** 2;
      if (dSq < 185 * 185 || dSq > 340 * 340) continue;

      npc.road = road;
      npc.segIdx = segIdx;
      npc.t = t;
      npc.dir = Math.random() < 0.5 ? 1 : -1;
      npc.side = Math.random() < 0.5 ? -1 : 1;
      const onShoulder = Math.random() < 0.16;
      npc.baseLaneDist = onShoulder
        ? Math.max(1.2, road.width * 0.5 - 0.85)
        : road.width * 0.5 + (road.kind === 'main' ? 1.15 : 0.72);
      npc.knockX = 0;
      npc.knockZ = 0;
      npc.knockVx = 0;
      npc.knockVz = 0;
      npc.fallAngle = 0;
      npc.stunTimer = 0;
      npc.crossState = 'walk';
      npc.crossCooldown = 4 + Math.random() * 10;
      npc.crossProgress = 0;
      return;
    }
  };

  for (let i = 0; i < rig.npcs.length; i++) {
    const npc = rig.npcs[i];
    if (
      npc.stunTimer <= 0 &&
      Number.isFinite(playerX) &&
      (npc.x - playerX) ** 2 + (npc.z - playerZ) ** 2 > PED_RECYCLE_SQ
    ) {
      recyclePedInCity(npc);
    }
    const pts = npc.road.points;
    if (pts.length < 2) continue;

    let heading = 0;
    let isWaiting = false;
    let lateralOffset = npc.baseLaneDist * npc.side;

    const p0Seg = pts[npc.segIdx];
    const p1Seg = pts[npc.segIdx + 1];
    const sx = p1Seg.x - p0Seg.x;
    const sz = p1Seg.z - p0Seg.z;
    const sLen = Math.hypot(sx, sz) || 1;
    // Consistent left/right normal relative to road segment direction
    const segNx = -sz / sLen;
    const segNz = sx / sLen;

    // Smoothly decay knockback displacement & stun recovery
    if (npc.stunTimer > 0) {
      npc.stunTimer = Math.max(0, npc.stunTimer - clampedDt);
      npc.knockX += npc.knockVx * clampedDt;
      npc.knockZ += npc.knockVz * clampedDt;
      const damp = Math.exp(-5.5 * clampedDt);
      npc.knockVx *= damp;
      npc.knockVz *= damp;
      if (npc.stunTimer <= 0.6) {
        npc.fallAngle *= Math.exp(-6.0 * clampedDt);
      }
      heading = Math.atan2(sz * npc.dir, sx * npc.dir);
    } else {
      npc.knockX *= Math.exp(-3.5 * clampedDt);
      npc.knockZ *= Math.exp(-3.5 * clampedDt);
      npc.fallAngle *= Math.exp(-8.0 * clampedDt);

      const centerOnSegX = p0Seg.x + sx * npc.t;
      const centerOnSegZ = p0Seg.z + sz * npc.t;

      if (npc.crossState === 'walk') {
        npc.crossCooldown -= clampedDt;
        if (npc.crossCooldown <= 0 && npc.t > 0.18 && npc.t < 0.82 && i % 4 === 0) {
          npc.crossState = 'wait_curb';
          npc.crossStartDist = npc.baseLaneDist * npc.side;
          npc.crossTargetDist = -npc.crossStartDist;
          npc.crossProgress = 0;
        } else {
          npc.t += (npc.dir * npc.speed * clampedDt) / sLen;
          if (npc.t > 1) {
            if (npc.segIdx < pts.length - 2 && rig.isSegInCity(npc.road, npc.segIdx + 1)) {
              npc.segIdx += 1;
              npc.t -= 1;
            } else {
              npc.dir = -1;
              npc.t = 1;
            }
          } else if (npc.t < 0) {
            if (npc.segIdx > 0 && rig.isSegInCity(npc.road, npc.segIdx - 1)) {
              npc.segIdx -= 1;
              npc.t += 1;
            } else {
              npc.dir = 1;
              npc.t = 0;
            }
          }
          npc.phase += npc.speed * clampedDt * 3.1;
          heading = Math.atan2(sz * npc.dir, sx * npc.dir);
        }
      }

      if (npc.crossState === 'wait_curb') {
        isWaiting = true;
        lateralOffset = npc.crossStartDist;
        const targetSign = Math.sign(npc.crossTargetDist - npc.crossStartDist) || 1;
        heading = Math.atan2(segNz * targetSign, segNx * targetSign);
        // Look both ways before stepping off the curb!
        if (isTrafficClearAt(centerOnSegX, centerOnSegZ, 22)) {
          npc.crossState = 'cross';
          npc.crossProgress = 0;
        }
      } else if (npc.crossState === 'cross') {
        const span = Math.abs(npc.crossTargetDist - npc.crossStartDist) || 1;
        const curLat =
          npc.crossStartDist +
          (npc.crossTargetDist - npc.crossStartDist) * npc.crossProgress;
        const targetSign = Math.sign(npc.crossTargetDist - npc.crossStartDist) || 1;
        heading = Math.atan2(segNz * targetSign, segNx * targetSign);

        // Look ahead into the next step of the road before walking into a moving car
        const aheadLat = curLat + targetSign * 2.2;
        const aheadX = centerOnSegX + segNx * aheadLat;
        const aheadZ = centerOnSegZ + segNz * aheadLat;
        const inCarriageway = Math.abs(curLat) < npc.road.width * 0.5;
        if (
          !inCarriageway &&
          !isTrafficClearAt(aheadX, aheadZ, 18)
        ) {
          isWaiting = true;
          lateralOffset = curLat;
        } else {
          const crossSpeed = npc.speed * 1.15;
          npc.crossProgress += (crossSpeed * clampedDt) / span;
          npc.phase += crossSpeed * clampedDt * 3.2;
          if (npc.crossProgress >= 1) {
            npc.side = npc.side === 1 ? -1 : 1;
            npc.crossState = 'walk';
            npc.crossCooldown = 9 + (i % 7) * 2.5;
            lateralOffset = npc.baseLaneDist * npc.side;
          } else {
            lateralOffset =
              npc.crossStartDist +
              (npc.crossTargetDist - npc.crossStartDist) * npc.crossProgress;
          }
        }
      }
    }

    const p0 = pts[npc.segIdx];
    const p1 = pts[npc.segIdx + 1];
    const fsx = p1.x - p0.x;
    const fsz = p1.z - p0.z;
    const fsLen = Math.hypot(fsx, fsz) || 1;
    const fnx = -fsz / fsLen;
    const fnz = fsx / fsLen;

    npc.x = p0.x + fsx * npc.t + fnx * lateralOffset + npc.knockX;
    npc.z = p0.z + fsz * npc.t + fnz * lateralOffset + npc.knockZ;
    const dxp = npc.x - playerX;
    const dzp = npc.z - playerZ;
    const isNear =
      !Number.isFinite(playerX) || dxp * dxp + dzp * dzp <= PED_CULL_SQ;
    npc.group.visible = isNear;
    if (!isNear) continue;

    const onSidewalk = Math.abs(lateralOffset) > npc.road.width * 0.5;
    npc.group.position.set(
      npc.x,
      (onSidewalk ? 0.15 : 0.08) + (npc.fallAngle > 0.7 ? 0.25 : 0),
      npc.z
    );
    npc.group.rotation.set(0, -heading, -npc.fallAngle);

    if (npc.stunTimer > 0) {
      npc.leftLeg.rotation.z = 0.12;
      npc.rightLeg.rotation.z = -0.12;
      npc.leftArm.rotation.z = 0.65;
      npc.rightArm.rotation.z = -0.65;
    } else if (isWaiting) {
      npc.leftLeg.rotation.z *= 0.78;
      npc.rightLeg.rotation.z *= 0.78;
      npc.leftArm.rotation.z *= 0.78;
      npc.rightArm.rotation.z *= 0.78;
    } else {
      const swing = Math.sin(npc.phase) * 0.55;
      npc.leftLeg.rotation.z = swing;
      npc.rightLeg.rotation.z = -swing;
      npc.leftArm.rotation.z = -swing * 0.7;
      npc.rightArm.rotation.z = swing * 0.7;
    }
  }
}

export function disposePedestrians(rig: PedestriansRig): void {
  for (const d of rig.disposables) d.dispose();
}
