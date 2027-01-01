import * as THREE from 'three';
import { isPointClearOfBuildingsXZ } from '../services/overpassClient';
import type { PointXZ, ZoneWorldData } from '../types/world';

export interface CashPickup {
  x: number;
  z: number;
  collected: boolean;
  phase: number;
  mesh: THREE.Group;
}

export interface CheckpointState {
  x: number;
  z: number;
  radius: number;
  group: THREE.Group;
  ring: THREE.Mesh;
  beam: THREE.Mesh;
  chevron: THREE.Mesh;
}

export interface GameplayObjectsRig {
  root: THREE.Group;
  cashPickups: CashPickup[];
  checkpoint: CheckpointState;
  guideArrow: THREE.Mesh;
  disposables: Array<{ dispose: () => void }>;
}

const CASH_COUNT = 42;
const CHECKPOINT_RADIUS = 7.2;

function pickRoadPointsNear(
  world: ZoneWorldData,
  cx: number,
  cz: number,
  minDist: number,
  maxDist: number
): PointXZ[] {
  const candidates: PointXZ[] = [];
  for (let i = 0; i < world.roads.length; i++) {
    const r = world.roads[i];
    for (let j = 0; j < r.points.length; j += 2) {
      const p = r.points[j];
      const d = Math.hypot(p.x - cx, p.z - cz);
      if (d >= minDist && d <= maxDist) {
        if (isPointClearOfBuildingsXZ(world, p.x, p.z, 2.2)) {
          candidates.push({ x: p.x, z: p.z });
        }
      }
    }
  }
  return candidates;
}

export function createGameplayObjects(
  world: ZoneWorldData
): GameplayObjectsRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // Shared cash bundle geometries & materials
  const billGeo = new THREE.BoxGeometry(1.15, 0.28, 0.62);
  const bandGeo = new THREE.BoxGeometry(0.24, 0.31, 0.65);
  const haloGeo = new THREE.RingGeometry(0.75, 1.05, 16);
  haloGeo.rotateX(-Math.PI / 2);

  const billMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    emissive: 0x15803d,
    emissiveIntensity: 0.75,
    roughness: 0.35,
  });
  const bandMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0xfde047,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  disposables.push(billGeo, bandGeo, haloGeo, billMat, bandMat, haloMat);

  // Gather safe road spots around Mirpur center and spawn
  let candidates = pickRoadPointsNear(
    world,
    world.spawnPoint.x,
    world.spawnPoint.z,
    18,
    380
  );
  if (candidates.length < 15) {
    candidates = pickRoadPointsNear(
      world,
      world.spawnPoint.x,
      world.spawnPoint.z,
      8,
      700
    );
  }

  const cashPickups: CashPickup[] = [];
  const used: PointXZ[] = [];

  // Place a few welcoming cash bundles right ahead/nearby spawn so players grab loot within 2 seconds!
  const starterOffsets: Array<[number, number]> = [
    [10, 0],
    [19, 0],
    [-10, 2],
  ];
  for (const [ox, oz] of starterOffsets) {
    const px = world.spawnPoint.x + ox;
    const pz = world.spawnPoint.z + oz;
    if (isPointClearOfBuildingsXZ(world, px, pz, 1.5)) {
      used.push({ x: px, z: pz });
    }
  }

  // Spread remaining pickups across Mirpur streets
  const step = Math.max(1, Math.floor(candidates.length / CASH_COUNT));
  for (
    let i = 0;
    i < candidates.length && used.length < CASH_COUNT;
    i += step
  ) {
    const c = candidates[i];
    let tooClose = false;
    for (let k = 0; k < used.length; k++) {
      if (Math.hypot(used[k].x - c.x, used[k].z - c.z) < 12) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) used.push(c);
  }

  for (let i = 0; i < used.length; i++) {
    const p = used[i];
    const g = new THREE.Group();
    const bill = new THREE.Mesh(billGeo, billMat);
    bill.position.y = 1.1;
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = 1.1;
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.position.y = 0.16;
    g.add(bill, band, halo);
    g.position.set(p.x, 0, p.z);
    root.add(g);

    cashPickups.push({
      x: p.x,
      z: p.z,
      collected: false,
      phase: i * 0.7,
      mesh: g,
    });
  }

  // =========================================================================
  // Active Checkpoint Ring + Sky Beam + Bobbing Chevron
  // =========================================================================
  const cpGroup = new THREE.Group();
  const ringGeo = new THREE.TorusGeometry(CHECKPOINT_RADIUS * 0.72, 0.42, 10, 32);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.9,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.5;

  const beamGeo = new THREE.CylinderGeometry(
    CHECKPOINT_RADIUS * 0.68,
    CHECKPOINT_RADIUS * 0.72,
    95,
    24,
    1,
    true
  );
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.y = 47.5;

  const chevGeo = new THREE.ConeGeometry(2.1, 4.2, 4);
  chevGeo.rotateX(Math.PI);
  const chevMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  const chevron = new THREE.Mesh(chevGeo, chevMat);
  chevron.position.y = 14;

  cpGroup.add(ring, beam, chevron);
  root.add(cpGroup);
  disposables.push(ringGeo, ringMat, beamGeo, beamMat, chevGeo, chevMat);

  // Subtle floating 3D waypoint arrow above player pointing to checkpoint
  const arrowGeo = new THREE.ConeGeometry(0.45, 1.35, 4);
  arrowGeo.rotateZ(-Math.PI / 2);
  const arrowMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.88,
  });
  const guideArrow = new THREE.Mesh(arrowGeo, arrowMat);
  root.add(guideArrow);
  disposables.push(arrowGeo, arrowMat);

  const checkpoint: CheckpointState = {
    x: world.spawnPoint.x + 85,
    z: world.spawnPoint.z,
    radius: CHECKPOINT_RADIUS,
    group: cpGroup,
    ring,
    beam,
    chevron,
  };

  moveCheckpointToNext(world, checkpoint, world.spawnPoint.x, world.spawnPoint.z);

  return { root, cashPickups, checkpoint, guideArrow, disposables };
}

export function moveCheckpointToNext(
  world: ZoneWorldData,
  cp: CheckpointState,
  fromX: number,
  fromZ: number
): void {
  let candidates = pickRoadPointsNear(world, fromX, fromZ, 90, 260);
  if (candidates.length === 0) {
    candidates = pickRoadPointsNear(
      world,
      world.spawnPoint.x,
      world.spawnPoint.z,
      40,
      500
    );
  }
  if (candidates.length > 0) {
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    cp.x = pick.x;
    cp.z = pick.z;
  } else {
    cp.x = world.spawnPoint.x + 90;
    cp.z = world.spawnPoint.z + 40;
  }
  cp.group.position.set(cp.x, 0, cp.z);
}

export function respawnAllCash(rig: GameplayObjectsRig): void {
  for (let i = 0; i < rig.cashPickups.length; i++) {
    rig.cashPickups[i].collected = false;
    rig.cashPickups[i].mesh.visible = true;
  }
}

export function animateGameplayObjects(
  rig: GameplayObjectsRig,
  playerX: number,
  playerY: number,
  playerZ: number,
  inVehicle: boolean,
  elapsedSec: number
): void {
  // Spin & gently bob nearby cash pickups
  for (let i = 0; i < rig.cashPickups.length; i++) {
    const c = rig.cashPickups[i];
    if (c.collected) continue;
    const dSq = (c.x - playerX) ** 2 + (c.z - playerZ) ** 2;
    if (dSq > 320 * 320) {
      c.mesh.visible = false;
      continue;
    }
    c.mesh.visible = true;
    const bob = Math.sin(elapsedSec * 3.2 + c.phase) * 0.22;
    c.mesh.children[0].position.y = 1.05 + bob;
    c.mesh.children[1].position.y = 1.05 + bob;
    c.mesh.children[0].rotation.y = elapsedSec * 2.1 + c.phase;
    c.mesh.children[1].rotation.y = elapsedSec * 2.1 + c.phase;
    const hs = 0.92 + Math.sin(elapsedSec * 4.2 + c.phase) * 0.12;
    c.mesh.children[2].scale.setScalar(hs);
  }

  // Pulse checkpoint ring & bobbing chevron
  const pulse = 1 + Math.sin(elapsedSec * 4.5) * 0.08;
  rig.checkpoint.ring.scale.set(pulse, 1, pulse);
  rig.checkpoint.chevron.position.y = 13.5 + Math.sin(elapsedSec * 3.8) * 1.4;
  rig.checkpoint.chevron.rotation.y = elapsedSec * 2.0;

  // Float subtle overhead guide arrow pointing toward checkpoint
  const dx = rig.checkpoint.x - playerX;
  const dz = rig.checkpoint.z - playerZ;
  const dist = Math.hypot(dx, dz);
  if (dist > 14) {
    rig.guideArrow.visible = true;
    const arrowY = playerY + (inVehicle ? 3.55 : 3.4) + Math.sin(elapsedSec * 4) * 0.12;
    rig.guideArrow.position.set(playerX, arrowY, playerZ);
    rig.guideArrow.rotation.y = -Math.atan2(dz, dx);
  } else {
    rig.guideArrow.visible = false;
  }
}

export function disposeGameplayObjects(rig: GameplayObjectsRig): void {
  for (const d of rig.disposables) d.dispose();
}
