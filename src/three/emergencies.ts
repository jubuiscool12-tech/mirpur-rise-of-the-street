import * as THREE from 'three';
import type { BuildingData, RoadData, ZoneWorldData } from '../types/world';
import { isRoad14, type AmbientTrafficRig } from './ambientTraffic';
import type { ParkedFleetVehicle } from './drivableFleet';

export type IncidentKind = 'genjam' | 'chor' | 'patient' | 'misil';

export interface EmergencyRadarMarker {
  kind: IncidentKind | 'hospital';
  x: number;
  z: number;
  label: string;
}

interface StreetIncidentActor {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
}

interface ActiveIncident {
  kind: 'genjam' | 'chor';
  x: number;
  z: number;
  road: RoadData;
  segIdx: number;
  t: number;
  dir: 1 | -1;
  ttl: number;
  phase: number;
  actors: StreetIncidentActor[];
  ringMesh: THREE.Mesh;
}

interface PatientPickup {
  active: boolean;
  x: number;
  z: number;
  phase: number;
  actor: StreetIncidentActor;
  ringMesh: THREE.Mesh;
}

export interface EmergencyStepResult {
  audioMode: 'none' | 'police' | 'ambulance';
  audioVolume: number;
  playerSirenLabel: string;
  toastMessage?: string;
  radarMarkers: EmergencyRadarMarker[];
}

interface MisilMarcher {
  actor: StreetIncidentActor;
  colOffset: number;
  rowOffset: number;
  scatterYaw: number;
  hasBanner?: boolean;
}

interface MisilOfficer {
  actor: StreetIncidentActor;
  isArmy: boolean;
  x: number;
  z: number;
  yaw: number;
  targetIdx: number;
}

interface ActiveMisilEvent {
  phaseState: 'marching' | 'dispersing';
  phaseTimer: number;
  road: RoadData;
  segIdx: number;
  t: number;
  dir: 1 | -1;
  x: number;
  z: number;
  heading: number;
  animPhase: number;
  marchers: MisilMarcher[];
  officers: MisilOfficer[];
  bannerGroup: THREE.Group;
  ringMesh: THREE.Mesh;
}

interface EjectedDriverNpc {
  actor: StreetIncidentActor;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  age: number;
  ttl: number;
  animPhase: number;
}

export interface EmergencyRig {
  root: THREE.Group;
  inCitySegs: Array<{ road: RoadData; segIdx: number; mx: number; mz: number }>;
  road14Segs: Array<{ road: RoadData; segIdx: number; mx: number; mz: number }>;
  hospitals: BuildingData[];
  incident: ActiveIncident | null;
  spawnCooldown: number;
  misil: ActiveMisilEvent | null;
  misilCooldown: number;
  ejectedDrivers: EjectedDriverNpc[];
  patientPickup: PatientPickup;
  hospitalRing: THREE.Mesh;
  activeHospital: BuildingData | null;
  disposables: Array<{ dispose: () => void }>;
}

function makePersonActor(
  shirtMat: THREE.Material,
  pantsMat: THREE.Material,
  skinMat: THREE.Material,
  hairMat: THREE.Material,
  torsoGeo: THREE.BufferGeometry,
  headGeo: THREE.BufferGeometry,
  hairGeo: THREE.BufferGeometry,
  limbGeo: THREE.BufferGeometry,
  armGeo: THREE.BufferGeometry,
  bagGeo?: THREE.BufferGeometry,
  bagMat?: THREE.Material
): StreetIncidentActor {
  const group = new THREE.Group();
  const torso = new THREE.Mesh(torsoGeo, shirtMat);
  torso.position.y = 1.18;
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

  group.add(torso, head, hair, leftLeg, rightLeg, leftArm, rightArm);
  if (bagGeo && bagMat) {
    const bag = new THREE.Mesh(bagGeo, bagMat);
    bag.position.set(-0.22, 1.2, 0);
    group.add(bag);
  }
  return { group, leftLeg, rightLeg, leftArm, rightArm };
}

function createMisilBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Bold green & red political procession banner with classic boat ('নৌকা') emblem
    ctx.fillStyle = '#065f46';
    ctx.fillRect(0, 0, 512, 192);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 0, 512, 34);
    ctx.fillRect(0, 158, 512, 34);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(14, 42, 484, 108);

    // Draw boat emblem on left
    ctx.fillStyle = '#065f46';
    ctx.beginPath();
    ctx.moveTo(36, 106);
    ctx.quadraticCurveTo(86, 140, 136, 106);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(83, 62, 6, 44);
    ctx.beginPath();
    ctx.moveTo(89, 64);
    ctx.lineTo(124, 88);
    ctx.lineTo(89, 98);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AWAMI LEAGUE', 308, 82);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText('14 NO. ROAD MISIL', 308, 122);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createEmergencyRig(
  world: ZoneWorldData,
  traffic: AmbientTrafficRig | null
): EmergencyRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const hospitals = world.buildings.filter(
    (b) => b.featureKind === 'hospital' || b.structureKind === 'hospital'
  );

  const inCitySegs =
    traffic && traffic.inCitySegs.length > 0
      ? traffic.inCitySegs
      : world.roads
          .filter((r) => r.points.length >= 2)
          .map((road) => {
            const a = road.points[0];
            const b = road.points[1];
            return { road, segIdx: 0, mx: (a.x + b.x) * 0.5, mz: (a.z + b.z) * 0.5 };
          });

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc28a5e, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x181512, roughness: 0.85 });
  const thiefMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.75 });
  const lootMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0x92400e,
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });
  const chaserMatA = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.75 });
  const chaserMatB = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.75 });
  const crowdMatA = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.75 });
  const crowdMatB = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
  const patientMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });

  const torsoGeo = new THREE.CapsuleGeometry(0.18, 0.34, 5, 10);
  torsoGeo.scale(0.88, 1.0, 1.24);
  const headGeo = new THREE.SphereGeometry(0.175, 14, 10);
  const hairGeo = new THREE.SphereGeometry(0.185, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const limbGeo = new THREE.CapsuleGeometry(0.068, 0.52, 4, 8);
  limbGeo.translate(0, -0.32, 0);
  const armGeo = new THREE.CapsuleGeometry(0.055, 0.42, 4, 8);
  armGeo.translate(0, -0.24, 0);
  const bagGeo = new THREE.BoxGeometry(0.22, 0.34, 0.28);

  const ringGeo = new THREE.RingGeometry(1.4, 1.85, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const incidentRingMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const patientRingMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const hospitalRingMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  disposables.push(
    skinMat,
    hairMat,
    thiefMat,
    lootMat,
    chaserMatA,
    chaserMatB,
    crowdMatA,
    crowdMatB,
    patientMat,
    pantsMat,
    torsoGeo,
    headGeo,
    hairGeo,
    limbGeo,
    armGeo,
    bagGeo,
    ringGeo,
    incidentRingMat,
    patientRingMat,
    hospitalRingMat
  );

  // Pre-build patient pickup actor + ground marker
  const pActor = makePersonActor(
    patientMat,
    pantsMat,
    skinMat,
    hairMat,
    torsoGeo,
    headGeo,
    hairGeo,
    limbGeo,
    armGeo
  );
  pActor.group.visible = false;
  const pRing = new THREE.Mesh(ringGeo, patientRingMat);
  pRing.visible = false;
  root.add(pActor.group, pRing);

  const hospitalRing = new THREE.Mesh(ringGeo, hospitalRingMat);
  hospitalRing.scale.setScalar(2.6);
  hospitalRing.visible = false;
  root.add(hospitalRing);

  const road14Segs = inCitySegs.filter((s) => isRoad14(s.road));

  const rig: EmergencyRig = {
    root,
    inCitySegs,
    road14Segs,
    hospitals,
    incident: null,
    spawnCooldown: 7.0,
    misil: null,
    misilCooldown: 15.0,
    ejectedDrivers: [],
    patientPickup: {
      active: false,
      x: 0,
      z: 0,
      phase: 0,
      actor: pActor,
      ringMesh: pRing,
    },
    hospitalRing,
    activeHospital: null,
    disposables,
  };

  void crowdMatA;
  void crowdMatB;
  void chaserMatA;
  void chaserMatB;
  void thiefMat;
  void lootMat;
  void incidentRingMat;

  return rig;
}

/**
 * Spawns an ejected NPC driver pulled out onto the road beside the opening car door
 * who stumbles out and runs away down the street when the player carjacks an NPC vehicle.
 */
export function spawnEjectedCarDriver(
  rig: EmergencyRig | null,
  carX: number,
  carZ: number,
  carHeading: number,
  doorSign: 1 | -1,
  carKind: string
): void {
  if (!rig) return;
  const shirtHex =
    carKind === 'police' || carKind === 'bd_police' || carKind === 'vip_patrol'
      ? 0x1e3a8a
      : carKind === 'army_land_cruiser'
        ? 0x3f4f28
        : 0xe2e8f0;

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc28a5e, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x181512, roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const torsoGeo = new THREE.CapsuleGeometry(0.18, 0.34, 5, 10);
  torsoGeo.scale(0.88, 1.0, 1.24);
  const headGeo = new THREE.SphereGeometry(0.175, 12, 8);
  const hairGeo = new THREE.SphereGeometry(0.185, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const limbGeo = new THREE.CapsuleGeometry(0.068, 0.52, 4, 8);
  limbGeo.translate(0, -0.32, 0);
  const armGeo = new THREE.CapsuleGeometry(0.055, 0.42, 4, 8);
  armGeo.translate(0, -0.24, 0);

  rig.disposables.push(
    skinMat,
    hairMat,
    shirtMat,
    pantsMat,
    torsoGeo,
    headGeo,
    hairGeo,
    limbGeo,
    armGeo
  );

  const actor = makePersonActor(
    shirtMat,
    pantsMat,
    skinMat,
    hairMat,
    torsoGeo,
    headGeo,
    hairGeo,
    limbGeo,
    armGeo
  );

  // Right perpendicular of carHeading is (-sin(h), cos(h)), Left is (sin(h), -cos(h))
  const outX = -Math.sin(carHeading) * doorSign;
  const outZ = Math.cos(carHeading) * doorSign;
  const startX = carX + outX * 1.15;
  const startZ = carZ + outZ * 1.15;
  const fleeYaw = Math.atan2(outZ, outX) + (Math.random() - 0.5) * 0.75;

  actor.group.position.set(startX, 0.14, startZ);
  actor.group.rotation.y = -fleeYaw;
  rig.root.add(actor.group);

  rig.ejectedDrivers.push({
    actor,
    x: startX,
    z: startZ,
    vx: Math.cos(fleeYaw) * 5.8,
    vz: Math.sin(fleeYaw) * 5.8,
    yaw: fleeYaw,
    age: 0,
    ttl: 8.5,
    animPhase: 0,
  });
}


function pickNearbyCitySegment(
  inCitySegs: EmergencyRig['inCitySegs'],
  px: number,
  pz: number,
  minDist: number,
  maxDist: number
): { road: RoadData; segIdx: number; x: number; z: number } | null {
  if (inCitySegs.length === 0) return null;
  for (let attempt = 0; attempt < 30; attempt++) {
    const pick = inCitySegs[Math.floor(Math.random() * inCitySegs.length)];
    const pts = pick.road.points;
    if (pts.length < 2) continue;
    const a = pts[pick.segIdx];
    const b = pts[pick.segIdx + 1];
    const t = 0.25 + Math.random() * 0.5;
    const sx = b.x - a.x;
    const sz = b.z - a.z;
    const sLen = Math.hypot(sx, sz) || 1;
    const side = Math.random() < 0.5 ? 1 : -1;
    const curbOff = pick.road.width * 0.5 + 0.35;
    const x = a.x + sx * t + (-sz / sLen) * side * curbOff;
    const z = a.z + sz * t + (sx / sLen) * side * curbOff;
    const d = Math.hypot(x - px, z - pz);
    if (d >= minDist && d <= maxDist) {
      return { road: pick.road, segIdx: pick.segIdx, x, z };
    }
  }
  return null;
}

function clearIncident(rig: EmergencyRig): void {
  if (!rig.incident) return;
  for (const a of rig.incident.actors) {
    rig.root.remove(a.group);
  }
  rig.root.remove(rig.incident.ringMesh);
  rig.incident = null;
}

function spawnIncident(rig: EmergencyRig, px: number, pz: number): void {
  if (rig.incident || rig.inCitySegs.length === 0) return;
  const spot = pickNearbyCitySegment(rig.inCitySegs, px, pz, 42, 125);
  if (!spot) return;

  const kind: 'genjam' | 'chor' = Math.random() < 0.5 ? 'chor' : 'genjam';

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc28a5e, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x181512, roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const torsoGeo = new THREE.CapsuleGeometry(0.18, 0.34, 5, 10);
  torsoGeo.scale(0.88, 1.0, 1.24);
  const headGeo = new THREE.SphereGeometry(0.175, 14, 10);
  const hairGeo = new THREE.SphereGeometry(0.185, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const limbGeo = new THREE.CapsuleGeometry(0.068, 0.52, 4, 8);
  limbGeo.translate(0, -0.32, 0);
  const armGeo = new THREE.CapsuleGeometry(0.055, 0.42, 4, 8);
  armGeo.translate(0, -0.24, 0);
  const bagGeo = new THREE.BoxGeometry(0.22, 0.34, 0.28);

  const ringGeo = new THREE.RingGeometry(1.5, 1.95, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: kind === 'chor' ? 0xef4444 : 0xf59e0b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.set(spot.x, 0.1, spot.z);
  rig.root.add(ringMesh);

  rig.disposables.push(
    skinMat,
    hairMat,
    pantsMat,
    torsoGeo,
    headGeo,
    hairGeo,
    limbGeo,
    armGeo,
    bagGeo,
    ringGeo,
    ringMat
  );

  const actors: StreetIncidentActor[] = [];
  if (kind === 'chor') {
    const thiefMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
    const lootMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xb45309,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    });
    const chaseMat1 = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.75 });
    const chaseMat2 = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.75 });
    rig.disposables.push(thiefMat, lootMat, chaseMat1, chaseMat2);

    const thief = makePersonActor(
      thiefMat,
      pantsMat,
      skinMat,
      hairMat,
      torsoGeo,
      headGeo,
      hairGeo,
      limbGeo,
      armGeo,
      bagGeo,
      lootMat
    );
    const chaser1 = makePersonActor(
      chaseMat1,
      pantsMat,
      skinMat,
      hairMat,
      torsoGeo,
      headGeo,
      hairGeo,
      limbGeo,
      armGeo
    );
    const chaser2 = makePersonActor(
      chaseMat2,
      pantsMat,
      skinMat,
      hairMat,
      torsoGeo,
      headGeo,
      hairGeo,
      limbGeo,
      armGeo
    );
    actors.push(thief, chaser1, chaser2);
  } else {
    const colors = [0xea580c, 0xf8fafc, 0xdc2626, 0x0284c7];
    for (let k = 0; k < 4; k++) {
      const m = new THREE.MeshStandardMaterial({ color: colors[k], roughness: 0.75 });
      rig.disposables.push(m);
      const actor = makePersonActor(
        m,
        pantsMat,
        skinMat,
        hairMat,
        torsoGeo,
        headGeo,
        hairGeo,
        limbGeo,
        armGeo
      );
      actors.push(actor);
    }
  }

  for (const a of actors) {
    a.group.position.set(spot.x, 0.14, spot.z);
    rig.root.add(a.group);
  }

  rig.incident = {
    kind,
    x: spot.x,
    z: spot.z,
    road: spot.road,
    segIdx: spot.segIdx,
    t: 0.5,
    dir: Math.random() < 0.5 ? 1 : -1,
    ttl: 45,
    phase: 0,
    actors,
    ringMesh,
  };
}

function clearMisil(rig: EmergencyRig): void {
  if (!rig.misil) return;
  for (const m of rig.misil.marchers) {
    rig.root.remove(m.actor.group);
  }
  for (const o of rig.misil.officers) {
    rig.root.remove(o.actor.group);
  }
  rig.root.remove(rig.misil.bannerGroup);
  rig.root.remove(rig.misil.ringMesh);
  rig.misil = null;
}

function spawnRoad14Misil(rig: EmergencyRig, px: number, pz: number): boolean {
  const pool = rig.road14Segs.length > 0 ? rig.road14Segs : rig.inCitySegs;
  if (rig.misil || pool.length === 0) return false;

  // Prefer a segment on 14 No. Road reasonably near player if possible
  let bestPick = pool[Math.floor(Math.random() * pool.length)];
  let bestScore = Infinity;
  for (let i = 0; i < pool.length; i++) {
    const cand = pool[i];
    const pts = cand.road.points;
    if (pts.length < 2) continue;
    const d = Math.hypot(cand.mx - px, cand.mz - pz);
    const idealDist = d >= 32 && d <= 145 ? d : d + 180;
    const udayonBoost =
      cand.road.name && /উদয়ন/i.test(cand.road.name) ? -40 : 0;
    const s = idealDist + udayonBoost + Math.random() * 25;
    if (s < bestScore) {
      bestScore = s;
      bestPick = cand;
    }
  }

  const pts = bestPick.road.points;
  const a = pts[bestPick.segIdx];
  const b = pts[bestPick.segIdx + 1];
  const sx = b.x - a.x;
  const sz = b.z - a.z;
  const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1;
  const t = 0.35 + Math.random() * 0.3;
  const x = a.x + sx * t;
  const z = a.z + sz * t;
  const heading = Math.atan2(sz * dir, sx * dir);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc28a5e, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x181512, roughness: 0.85 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const leaderGreenMat = new THREE.MeshStandardMaterial({ color: 0x059669, roughness: 0.72 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.75 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.75 });
  const policeMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.72 });
  const armyMat = new THREE.MeshStandardMaterial({ color: 0x3f4f28, roughness: 0.72 });
  const lathiMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.65 });
  const bannerTex = createMisilBannerTexture();
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, side: THREE.DoubleSide });

  const torsoGeo = new THREE.CapsuleGeometry(0.18, 0.34, 5, 10);
  torsoGeo.scale(0.88, 1.0, 1.24);
  const headGeo = new THREE.SphereGeometry(0.175, 12, 8);
  const hairGeo = new THREE.SphereGeometry(0.185, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const limbGeo = new THREE.CapsuleGeometry(0.068, 0.52, 4, 8);
  limbGeo.translate(0, -0.32, 0);
  const armGeo = new THREE.CapsuleGeometry(0.055, 0.42, 4, 8);
  armGeo.translate(0, -0.24, 0);
  const lathiGeo = new THREE.CylinderGeometry(0.024, 0.028, 1.15, 6);
  lathiGeo.translate(0, -0.52, 0);
  const poleGeo = new THREE.CylinderGeometry(0.022, 0.022, 2.35, 6);
  const bannerGeo = new THREE.PlaneGeometry(2.6, 0.96);

  const ringGeo = new THREE.RingGeometry(2.8, 3.4, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  rig.disposables.push(
    skinMat,
    hairMat,
    pantsMat,
    leaderGreenMat,
    whiteMat,
    redMat,
    policeMat,
    armyMat,
    lathiMat,
    poleMat,
    bannerTex,
    bannerMat,
    torsoGeo,
    headGeo,
    hairGeo,
    limbGeo,
    armGeo,
    lathiGeo,
    poleGeo,
    bannerGeo,
    ringGeo,
    ringMat
  );

  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.set(x, 0.1, z);
  rig.root.add(ringMesh);

  // Procession Banner carried across front row
  const bannerGroup = new THREE.Group();
  const poleL = new THREE.Mesh(poleGeo, poleMat);
  poleL.position.set(0, 1.4, -1.28);
  const poleR = new THREE.Mesh(poleGeo, poleMat);
  poleR.position.set(0, 1.4, 1.28);
  const cloth = new THREE.Mesh(bannerGeo, bannerMat);
  cloth.position.set(0.02, 2.1, 0);
  cloth.rotation.y = Math.PI / 2;
  bannerGroup.add(poleL, poleR, cloth);
  rig.root.add(bannerGroup);

  const shirtMats = [leaderGreenMat, whiteMat, redMat, leaderGreenMat];
  const marchers: MisilMarcher[] = [];
  for (let k = 0; k < 8; k++) {
    const row = Math.floor(k / 2);
    const col = k % 2 === 0 ? -0.95 : 0.95;
    const actor = makePersonActor(
      shirtMats[k % shirtMats.length],
      pantsMat,
      skinMat,
      hairMat,
      torsoGeo,
      headGeo,
      hairGeo,
      limbGeo,
      armGeo
    );
    actor.group.position.set(x, 0.14, z);
    rig.root.add(actor.group);
    marchers.push({
      actor,
      colOffset: col,
      rowOffset: -row * 1.45,
      scatterYaw: heading + (col < 0 ? -Math.PI * 0.45 : Math.PI * 0.45) + (Math.random() - 0.5) * 0.65,
      hasBanner: row === 0,
    });
  }

  // 4 Police & Army officers with wooden lathis rushing to disperse!
  const officers: MisilOfficer[] = [];
  const fx = Math.cos(heading);
  const fz = Math.sin(heading);
  const nx = -fz;
  const nz = fx;
  for (let o = 0; o < 4; o++) {
    const isArmy = o >= 2;
    const actor = makePersonActor(
      isArmy ? armyMat : policeMat,
      isArmy ? armyMat : pantsMat,
      skinMat,
      hairMat,
      torsoGeo,
      headGeo,
      hairGeo,
      limbGeo,
      armGeo
    );
    const lathi = new THREE.Mesh(lathiGeo, lathiMat);
    lathi.position.set(0.18, -0.35, 0);
    lathi.rotation.z = 0.85;
    actor.rightArm.add(lathi);

    const aheadDist = 14 + o * 2.5;
    const sideDist = (o % 2 === 0 ? -1 : 1) * 2.4;
    const ox = x + fx * aheadDist + nx * sideDist;
    const oz = z + fz * aheadDist + nz * sideDist;
    actor.group.position.set(ox, 0.14, oz);
    rig.root.add(actor.group);
    officers.push({
      actor,
      isArmy,
      x: ox,
      z: oz,
      yaw: heading + Math.PI,
      targetIdx: o * 2,
    });
  }

  rig.misil = {
    phaseState: 'marching',
    phaseTimer: 11.5,
    road: bestPick.road,
    segIdx: bestPick.segIdx,
    t,
    dir,
    x,
    z,
    heading,
    animPhase: 0,
    marchers,
    officers,
    bannerGroup,
    ringMesh,
  };
  return true;
}

export function stepEmergenciesAndSirens(
  rig: EmergencyRig | null,
  traffic: AmbientTrafficRig | null,
  activeVehicle: ParkedFleetVehicle | undefined,
  playerX: number,
  playerZ: number,
  _playerHeading: number,
  dt: number,
  elapsedSec: number,
  playerSirenMuted = false
): EmergencyStepResult {
  if (!rig) {
    return {
      audioMode: 'none',
      audioVolume: 0,
      playerSirenLabel: '',
      radarMarkers: [],
    };
  }

  const clampedDt = Math.min(dt, 0.05);
  const cars = traffic?.cars ?? [];
  const radarMarkers: EmergencyRadarMarker[] = [];
  let toastMessage: string | undefined;

  // 1) Step or spawn street incident (Alakay Genjam / Chor)
  if (!rig.incident) {
    rig.spawnCooldown -= clampedDt;
    if (rig.spawnCooldown <= 0 && Number.isFinite(playerX)) {
      spawnIncident(rig, playerX, playerZ);
      rig.spawnCooldown = 16 + Math.random() * 9;
    }
  } else {
    const inc = rig.incident;
    inc.ttl -= clampedDt;
    inc.phase += clampedDt * 9.5;

    if (inc.kind === 'chor') {
      const pts = inc.road.points;
      const a = pts[inc.segIdx];
      const b = pts[inc.segIdx + 1];
      const sx = b.x - a.x;
      const sz = b.z - a.z;
      const sLen = Math.hypot(sx, sz) || 1;
      const speed = 6.2;
      inc.t += (inc.dir * speed * clampedDt) / sLen;
      if (inc.t > 1) {
        if (inc.segIdx < pts.length - 2) {
          inc.segIdx++;
          inc.t -= 1;
        } else {
          inc.dir = -1;
          inc.t = 1;
        }
      } else if (inc.t < 0) {
        if (inc.segIdx > 0) {
          inc.segIdx--;
          inc.t += 1;
        } else {
          inc.dir = 1;
          inc.t = 0;
        }
      }
      const p0 = pts[inc.segIdx];
      const p1 = pts[inc.segIdx + 1];
      const csx = p1.x - p0.x;
      const csz = p1.z - p0.z;
      const cLen = Math.hypot(csx, csz) || 1;
      const fx = (csx / cLen) * inc.dir;
      const fz = (csz / cLen) * inc.dir;
      const nx = -fz;
      const nz = fx;
      const sideOff = inc.road.width * 0.5 + 0.35;

      inc.x = p0.x + csx * inc.t + nx * sideOff;
      inc.z = p0.z + csz * inc.t + nz * sideOff;
      const yaw = -Math.atan2(fz, fx);

      inc.ringMesh.position.set(inc.x, 0.1, inc.z);
      const pulse = 1 + Math.sin(elapsedSec * 6.5) * 0.16;
      inc.ringMesh.scale.setScalar(pulse);

      // Thief in front, 2 angry citizens chasing behind!
      for (let k = 0; k < inc.actors.length; k++) {
        const act = inc.actors[k];
        const lag = k === 0 ? 0 : k === 1 ? 3.2 : 5.1;
        const lat = k === 2 ? -0.55 : 0;
        act.group.position.set(
          inc.x - fx * lag + nx * lat,
          0.14,
          inc.z - fz * lag + nz * lat
        );
        act.group.rotation.y = yaw;
        const swing = Math.sin(inc.phase * 1.35 + k) * 0.72;
        act.leftLeg.rotation.z = swing;
        act.rightLeg.rotation.z = -swing;
        act.leftArm.rotation.z = k === 0 ? -swing * 0.85 : 0.9 + swing * 0.3;
        act.rightArm.rotation.z = k === 0 ? swing * 0.85 : 0.9 - swing * 0.3;
      }
    } else {
      // Genjam: 4 pedestrians arguing & scuffling in a tight ring on roadside
      inc.ringMesh.position.set(inc.x, 0.1, inc.z);
      const pulse = 1 + Math.sin(elapsedSec * 5.2) * 0.15;
      inc.ringMesh.scale.setScalar(pulse);
      for (let k = 0; k < inc.actors.length; k++) {
        const act = inc.actors[k];
        const ang = (k / inc.actors.length) * Math.PI * 2 + Math.sin(inc.phase * 0.25 + k) * 0.18;
        const rad = 0.82;
        const ax = inc.x + Math.cos(ang) * rad;
        const az = inc.z + Math.sin(ang) * rad;
        act.group.position.set(ax, 0.14, az);
        act.group.rotation.y = -Math.atan2(inc.z - az, inc.x - ax);
        const flail = Math.sin(inc.phase * 1.15 + k * 1.7) * 0.85;
        act.leftArm.rotation.z = 0.95 + flail * 0.5;
        act.rightArm.rotation.z = -0.95 - flail * 0.5;
        act.leftLeg.rotation.z = Math.sin(inc.phase * 0.6 + k) * 0.25;
        act.rightLeg.rotation.z = -Math.sin(inc.phase * 0.6 + k) * 0.25;
      }
    }

    // Check resolution: player (police or nearby) or patrolling NPC police catches/resolves
    const dPlayer = Math.hypot(inc.x - playerX, inc.z - playerZ);
    const isPlayerPolice =
      activeVehicle?.kind === 'bd_police' ||
      activeVehicle?.kind === 'police' ||
      activeVehicle?.kind === 'vip_patrol';
    let resolvedByNpcPolice = false;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.kind !== 'police' && c.kind !== 'bd_police') continue;
      if (Math.hypot(c.visX - inc.x, c.visZ - inc.z) < 9.0) {
        resolvedByNpcPolice = true;
        break;
      }
    }

    if (
      dPlayer < (inc.kind === 'chor' ? 6.5 : 8.0) &&
      (isPlayerPolice || activeVehicle === undefined)
    ) {
      toastMessage =
        inc.kind === 'chor' ? 'Chor Dhora Hoyeche!' : 'Alakay Genjam Shanto Hoyeche!';
      clearIncident(rig);
      rig.spawnCooldown = 16 + Math.random() * 10;
    } else if (resolvedByNpcPolice && inc.ttl < 39) {
      clearIncident(rig);
      rig.spawnCooldown = 16 + Math.random() * 10;
    } else if (inc.ttl <= 0 || dPlayer > 240) {
      clearIncident(rig);
      rig.spawnCooldown = 12 + Math.random() * 8;
    } else {
      radarMarkers.push({
        kind: inc.kind,
        x: inc.x,
        z: inc.z,
        label: inc.kind === 'chor' ? 'Chor' : 'Genjam',
      });
    }
  }

  // 1b) Step Ejected Carjacking NPC Drivers (fleeing out the door onto sidewalk/road)
  for (let i = rig.ejectedDrivers.length - 1; i >= 0; i--) {
    const ed = rig.ejectedDrivers[i];
    ed.age += clampedDt;
    ed.ttl -= clampedDt;
    ed.animPhase += clampedDt * 13.5;
    if (ed.ttl <= 0) {
      rig.root.remove(ed.actor.group);
      rig.ejectedDrivers.splice(i, 1);
      continue;
    }
    const moveScale = ed.age < 0.35 ? 0.45 : 1.0;
    ed.x += ed.vx * moveScale * clampedDt;
    ed.z += ed.vz * moveScale * clampedDt;
    ed.actor.group.position.set(ed.x, 0.14, ed.z);
    ed.actor.group.rotation.y = -ed.yaw;
    const swing = Math.sin(ed.animPhase) * 0.78;
    ed.actor.leftLeg.rotation.z = swing;
    ed.actor.rightLeg.rotation.z = -swing;
    ed.actor.leftArm.rotation.z = ed.age < 0.8 ? 1.4 : -swing * 0.85;
    ed.actor.rightArm.rotation.z = ed.age < 0.8 ? 1.4 : swing * 0.85;
  }

  // 1c) Occasional 14 No. Road Awami League Procession (Misil) + Police & Army Lathi Dispersal (Chotrobhongo)
  if (!rig.misil) {
    rig.misilCooldown -= clampedDt;
    if (rig.misilCooldown <= 0 && Number.isFinite(playerX)) {
      if (spawnRoad14Misil(rig, playerX, playerZ)) {
        toastMessage = '14 No. Road-e Awami League Misil ber hoyeche!';
      }
      rig.misilCooldown = 46 + Math.random() * 18;
    }
  } else {
    const m = rig.misil;
    m.phaseTimer -= clampedDt;
    m.animPhase += clampedDt * (m.phaseState === 'marching' ? 6.2 : 13.5);

    const pts = m.road.points;
    const p0 = pts[m.segIdx];
    const p1 = pts[m.segIdx + 1];
    const csx = p1.x - p0.x;
    const csz = p1.z - p0.z;
    const cLen = Math.hypot(csx, csz) || 1;
    const fx = (csx / cLen) * m.dir;
    const fz = (csz / cLen) * m.dir;
    const nx = -fz;
    const nz = fx;

    if (m.phaseState === 'marching') {
      const marchSpeed = 2.65;
      m.t += (m.dir * marchSpeed * clampedDt) / cLen;
      if (m.t > 0.96) {
        if (m.segIdx < pts.length - 2) {
          m.segIdx++;
          m.t = 0.04;
        } else {
          m.dir = -1;
          m.t = 0.94;
        }
      } else if (m.t < 0.04) {
        if (m.segIdx > 0) {
          m.segIdx--;
          m.t = 0.96;
        } else {
          m.dir = 1;
          m.t = 0.06;
        }
      }
      const sp0 = pts[m.segIdx];
      const sp1 = pts[m.segIdx + 1];
      m.x = sp0.x + (sp1.x - sp0.x) * m.t;
      m.z = sp0.z + (sp1.z - sp0.z) * m.t;
      m.heading = Math.atan2((sp1.z - sp0.z) * m.dir, (sp1.x - sp0.x) * m.dir);

      const mfx = Math.cos(m.heading);
      const mfz = Math.sin(m.heading);
      const mnx = -mfz;
      const mnz = mfx;

      m.bannerGroup.position.set(m.x + mfx * 0.45, 0.14, m.z + mfz * 0.45);
      m.bannerGroup.rotation.set(0, -m.heading, Math.sin(m.animPhase * 0.6) * 0.04);

      for (let k = 0; k < m.marchers.length; k++) {
        const mc = m.marchers[k];
        const mx = m.x + mfx * mc.rowOffset + mnx * mc.colOffset;
        const mz = m.z + mfz * mc.rowOffset + mnz * mc.colOffset;
        mc.actor.group.position.set(mx, 0.14, mz);
        mc.actor.group.rotation.y = -m.heading;
        const stepSwing = Math.sin(m.animPhase + k * 0.7) * 0.45;
        mc.actor.leftLeg.rotation.z = stepSwing;
        mc.actor.rightLeg.rotation.z = -stepSwing;
        // Raised slogan fist chanting while holding banner or marching
        mc.actor.leftArm.rotation.z = mc.hasBanner ? 1.15 : 1.9 + Math.sin(m.animPhase + k) * 0.45;
        mc.actor.rightArm.rotation.z = mc.hasBanner ? 1.15 : -0.35;
      }

      // Police & Army officers close in toward the front of the rally
      for (let o = 0; o < m.officers.length; o++) {
        const off = m.officers[o];
        const goalX = m.x + mfx * 3.5 + mnx * ((o - 1.5) * 1.45);
        const goalZ = m.z + mfz * 3.5 + mnz * ((o - 1.5) * 1.45);
        const dx = goalX - off.x;
        const dz = goalZ - off.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > 1.2) {
          const step = Math.min(d, 5.4 * clampedDt);
          off.x += (dx / d) * step;
          off.z += (dz / d) * step;
          off.yaw = Math.atan2(dz, dx);
        }
        off.actor.group.position.set(off.x, 0.14, off.z);
        off.actor.group.rotation.y = -off.yaw;
        const sw = Math.sin(m.animPhase * 1.2 + o) * 0.58;
        off.actor.leftLeg.rotation.z = sw;
        off.actor.rightLeg.rotation.z = -sw;
        off.actor.rightArm.rotation.z = 0.75 + Math.sin(m.animPhase * 0.8 + o) * 0.2;
      }

      // Trigger baton charge when timer expires OR Police/Army vehicle arrives nearby!
      let securityArrived = false;
      const isPlayerSecurity =
        activeVehicle?.kind === 'police' ||
        activeVehicle?.kind === 'bd_police' ||
        activeVehicle?.kind === 'vip_patrol' ||
        activeVehicle?.kind === 'army_land_cruiser';
      if (isPlayerSecurity && Math.hypot(playerX - m.x, playerZ - m.z) < 22) {
        securityArrived = true;
      } else {
        for (let c = 0; c < cars.length; c++) {
          const car = cars[c];
          if (
            car.kind !== 'police' &&
            car.kind !== 'bd_police' &&
            car.kind !== 'army_land_cruiser'
          ) {
            continue;
          }
          if (Math.hypot(car.visX - m.x, car.visZ - m.z) < 24) {
            securityArrived = true;
            break;
          }
        }
      }

      if (m.phaseTimer <= 0 || securityArrived) {
        m.phaseState = 'dispersing';
        m.phaseTimer = 7.5;
        toastMessage = '14 No. Road-e Police o Army Lathi diye Misil Chotrobhongo korche!';
      }
    } else {
      // Dispersal phase: Police & Army swing lathis chasing scattered marchers!
      m.bannerGroup.rotation.x = 0.95;
      m.bannerGroup.position.y = -0.35;

      for (let k = 0; k < m.marchers.length; k++) {
        const mc = m.marchers[k];
        const runSpd = 7.4;
        mc.actor.group.position.x += Math.cos(mc.scatterYaw) * runSpd * clampedDt;
        mc.actor.group.position.z += Math.sin(mc.scatterYaw) * runSpd * clampedDt;
        mc.actor.group.rotation.y = -mc.scatterYaw;
        const swing = Math.sin(m.animPhase + k) * 0.85;
        mc.actor.leftLeg.rotation.z = swing;
        mc.actor.rightLeg.rotation.z = -swing;
        mc.actor.leftArm.rotation.z = 1.65;
        mc.actor.rightArm.rotation.z = 1.65;
      }

      for (let o = 0; o < m.officers.length; o++) {
        const off = m.officers[o];
        const targetMarcher = m.marchers[off.targetIdx % m.marchers.length];
        const tx = targetMarcher.actor.group.position.x;
        const tz = targetMarcher.actor.group.position.z;
        const dx = tx - off.x;
        const dz = tz - off.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > 1.2) {
          const step = Math.min(d, 6.8 * clampedDt);
          off.x += (dx / d) * step;
          off.z += (dz / d) * step;
          off.yaw = Math.atan2(dz, dx);
        }
        off.actor.group.position.set(off.x, 0.14, off.z);
        off.actor.group.rotation.y = -off.yaw;
        const sw = Math.sin(m.animPhase + o) * 0.72;
        off.actor.leftLeg.rotation.z = sw;
        off.actor.rightLeg.rotation.z = -sw;
        // Rapid overhead lathi strike motion!
        off.actor.rightArm.rotation.z = 1.35 + Math.sin(m.animPhase * 1.45 + o) * 1.15;
        off.actor.leftArm.rotation.z = 0.65;
      }

      if (m.phaseTimer <= 0) {
        clearMisil(rig);
      }
    }

    if (rig.misil) {
      rig.misil.ringMesh.position.set(rig.misil.x, 0.1, rig.misil.z);
      rig.misil.ringMesh.scale.setScalar(1 + Math.sin(elapsedSec * 6.0) * 0.14);
      radarMarkers.push({
        kind: 'misil',
        x: rig.misil.x,
        z: rig.misil.z,
        label: rig.misil.phaseState === 'dispersing' ? 'Chotrobhongo' : '14 No. Misil',
      });
    }
    void nx;
    void nz;
  }

  // 2) Player Ambulance Rogi (Patient) pickup & Hospital dropoff mission
  const isPlayerAmbulance = activeVehicle?.kind === 'ambulance';
  if (!isPlayerAmbulance) {
    rig.patientPickup.active = false;
    rig.patientPickup.actor.group.visible = false;
    rig.patientPickup.ringMesh.visible = false;
    rig.hospitalRing.visible = false;
    rig.activeHospital = null;
  } else {
    if (!activeVehicle.hasPatient) {
      rig.hospitalRing.visible = false;
      rig.activeHospital = null;
      if (!rig.patientPickup.active) {
        const pSpot = pickNearbyCitySegment(rig.inCitySegs, playerX, playerZ, 40, 105);
        if (pSpot) {
          rig.patientPickup.active = true;
          rig.patientPickup.x = pSpot.x;
          rig.patientPickup.z = pSpot.z;
          rig.patientPickup.actor.group.position.set(pSpot.x, 0.14, pSpot.z);
          rig.patientPickup.actor.group.visible = true;
          rig.patientPickup.ringMesh.position.set(pSpot.x, 0.1, pSpot.z);
          rig.patientPickup.ringMesh.visible = true;
        }
      }
      if (rig.patientPickup.active) {
        rig.patientPickup.phase += clampedDt * 5.5;
        const wave = Math.sin(rig.patientPickup.phase) * 0.45;
        rig.patientPickup.actor.rightArm.rotation.z = 1.9 + wave;
        rig.patientPickup.actor.leftArm.rotation.z = -0.3;
        rig.patientPickup.ringMesh.scale.setScalar(1 + Math.sin(elapsedSec * 5) * 0.14);

        const dPat = Math.hypot(
          rig.patientPickup.x - playerX,
          rig.patientPickup.z - playerZ
        );
        if (dPat < 8.5) {
          activeVehicle.hasPatient = true;
          rig.patientPickup.active = false;
          rig.patientPickup.actor.group.visible = false;
          rig.patientPickup.ringMesh.visible = false;
          toastMessage = 'Rogi Uthano Hoyeche — Ambulance Siren ON!';
        } else {
          radarMarkers.push({
            kind: 'patient',
            x: rig.patientPickup.x,
            z: rig.patientPickup.z,
            label: 'Rogi Pickup',
          });
        }
      }
    } else {
      // Has patient -> locate nearest Hospital dropoff!
      rig.patientPickup.active = false;
      rig.patientPickup.actor.group.visible = false;
      rig.patientPickup.ringMesh.visible = false;

      if (!rig.activeHospital && rig.hospitals.length > 0) {
        let bestH = rig.hospitals[0];
        let bestD = Infinity;
        for (const h of rig.hospitals) {
          const d = Math.hypot(h.centroid.x - playerX, h.centroid.z - playerZ);
          if (d > 28 && d < bestD) {
            bestD = d;
            bestH = h;
          }
        }
        rig.activeHospital = bestH;
      }

      if (rig.activeHospital) {
        const hx = rig.activeHospital.centroid.x;
        const hz = rig.activeHospital.centroid.z;
        rig.hospitalRing.position.set(hx, 0.11, hz);
        rig.hospitalRing.scale.setScalar(2.4 + Math.sin(elapsedSec * 5) * 0.25);
        rig.hospitalRing.visible = true;

        const dHosp = Math.hypot(hx - playerX, hz - playerZ);
        if (dHosp < 18.0) {
          activeVehicle.hasPatient = false;
          rig.activeHospital = null;
          rig.hospitalRing.visible = false;
          toastMessage = 'Rogi Hospital e Pouchheche — Siren OFF!';
        } else {
          radarMarkers.push({
            kind: 'hospital',
            x: hx,
            z: hz,
            label: rig.activeHospital.name || 'Hospital',
          });
        }
      }
    }
  }

  // 3) Evaluate conditional sirens for ALL NPC Ambulances & Police cars
  let bestNpcMode: 'none' | 'police' | 'ambulance' = 'none';
  let bestNpcVol = 0;

  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.kind === 'ambulance') {
      c.patientTimer = (c.patientTimer ?? 18) - clampedDt;
      if (c.patientTimer <= 0) {
        c.hasPatient = !c.hasPatient;
        c.patientTimer = c.hasPatient ? 22 + (i % 4) * 5 : 18 + (i % 4) * 5;
      }
      c.sirenActive = Boolean(c.hasPatient);
    } else if (c.kind === 'police' || c.kind === 'bd_police' || c.kind === 'vip_patrol') {
      const nearInc =
        (rig.incident !== null &&
          Math.hypot(c.visX - rig.incident.x, c.visZ - rig.incident.z) < 78) ||
        (rig.misil !== null &&
          Math.hypot(c.visX - rig.misil.x, c.visZ - rig.misil.z) < 78);
      c.sirenActive = nearInc;
    } else {
      c.sirenActive = false;
    }

    if (c.sirenActive && Number.isFinite(playerX)) {
      const dist = Math.hypot(c.visX - playerX, c.visZ - playerZ);
      if (dist < 85) {
        const vol = Math.max(0, 1 - dist / 85) * 0.72;
        if (vol > bestNpcVol) {
          bestNpcVol = vol;
          bestNpcMode = c.kind === 'ambulance' ? 'ambulance' : 'police';
        }
      }
    }
  }

  // 4) Evaluate Player vehicle conditional siren (supports instant OFF toggle via [X] / HUD button)
  let playerSirenLabel = '';
  let audioMode = bestNpcMode;
  let audioVolume = bestNpcVol;

  if (activeVehicle) {
    const isPlayerPolice =
      activeVehicle.kind === 'bd_police' ||
      activeVehicle.kind === 'police' ||
      activeVehicle.kind === 'vip_patrol';
    if (isPlayerPolice) {
      if (playerSirenMuted) {
        activeVehicle.sirenActive = false;
        playerSirenLabel = 'Siren OFF [X]';
      } else {
        const nearInc =
          rig.incident !== null &&
          Math.hypot(playerX - rig.incident.x, playerZ - rig.incident.z) < 88;
        const nearMisil =
          rig.misil !== null &&
          Math.hypot(playerX - rig.misil.x, playerZ - rig.misil.z) < 88;
        activeVehicle.sirenActive = nearInc || nearMisil;
        if (nearMisil) {
          audioMode = 'police';
          audioVolume = 0.92;
          playerSirenLabel = 'Siren ON · 14 No. Misil [X]';
        } else if (nearInc) {
          audioMode = 'police';
          audioVolume = 0.92;
          playerSirenLabel =
            rig.incident?.kind === 'chor'
              ? 'Siren ON · Chor [X]'
              : 'Siren ON · Genjam [X]';
        } else {
          playerSirenLabel = 'Police Siren Auto [X]';
        }
      }
    } else if (activeVehicle.kind === 'ambulance') {
      if (playerSirenMuted) {
        activeVehicle.sirenActive = false;
        playerSirenLabel = 'Siren OFF [X]';
      } else {
        const hasPat = Boolean(activeVehicle.hasPatient);
        activeVehicle.sirenActive = hasPat;
        if (hasPat) {
          audioMode = 'ambulance';
          audioVolume = 0.92;
          playerSirenLabel = 'Siren ON · Rogi Onboard [X]';
        } else {
          playerSirenLabel = 'Rogi Nei · Siren OFF [X]';
        }
      }
    } else {
      activeVehicle.sirenActive = false;
    }
  }

  return {
    audioMode,
    audioVolume,
    playerSirenLabel,
    toastMessage,
    radarMarkers,
  };
}

export function disposeEmergencyRig(rig: EmergencyRig): void {
  for (const d of rig.disposables) d.dispose();
}
