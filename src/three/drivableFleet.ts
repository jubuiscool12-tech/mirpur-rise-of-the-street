import * as THREE from 'three';
import {
  findSafeSpawnPointXZ,
  isPointClearOfBuildingsXZ,
} from '../services/overpassClient';
import type { CityTheme } from './themes';
import type { ZoneWorldData } from '../types/world';

import {
  createSyntheticDriverDoorPivot,
  getCockpitSpecForGlbKey,
  instantiateVehicleWithWheels,
  type GlbCockpitMeta,
  type VehicleGlbTemplates,
} from './vehicleGlbLoader';
import type { AmbientCar } from './ambientTraffic';

export type VehicleKind =
  | 'land_cruiser'
  | 'army_land_cruiser'
  | 'coupe'
  | 'cng'
  | 'cab'
  | 'racer'
  | 'hatch'
  | 'hiace'
  | 'townace'
  | 'ambulance'
  | 'patrol'
  | 'police'
  | 'bd_police'
  | 'vip_patrol'
  | 'vip_lc'
  | 'maybach'
  | 'harrier'
  | 'rav4'
  | 'allion'
  | 'bus';

export interface ParkedFleetVehicle {
  id: number;
  kind: VehicleKind;
  label: string;
  x: number;
  z: number;
  heading: number;
  steerAngle: number;
  wheelSpin: number;
  maxSpeed: number;
  boostSpeed: number;
  accel: number;
  turnRate: number;
  radius: number;
  halfL: number;
  halfW: number;
  wheelbase: number;
  mass: number;
  bodyColorHex?: number;
  group: THREE.Group;
  frontWheelHubs: THREE.Group[];
  wheelMeshes: THREE.Group[];
  headlightCones: THREE.Group;
  tailLightMat: THREE.MeshStandardMaterial;
  radarColor: string;
  glbAttached?: boolean;
  firstPersonEye?: { x: number; y: number; z: number };
  cockpitInfo?: GlbCockpitMeta;
  driverDoorPivot?: THREE.Group;
  driverDoorSign?: 1 | -1;
  doorOpenAmount?: number;
  doorTargetOpen?: number;
  bodyRoll?: number;
  rollVel?: number;
  bodyPitch?: number;
  pitchVel?: number;
  ledBlueNode?: THREE.Object3D;
  ledRedNode?: THREE.Object3D;
  sirenActive?: boolean;
  hasPatient?: boolean;
}

export interface DrivableFleetRig {
  root: THREE.Group;
  vehicles: ParkedFleetVehicle[];
  disposables: Array<{ dispose: () => void }>;
}

function createShadowTex(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
  g.addColorStop(0, 'rgba(0,0,0,0.48)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface FleetSpec {
  kind: VehicleKind;
  label: string;
  bodyHex: number;
  accentHex: number;
  maxSpeed: number;
  boostSpeed: number;
  accel: number;
  turnRate: number;
  radius: number;
  halfL: number;
  halfW: number;
  wheelbase: number;
  radarColor: string;
  offsetX: number;
  offsetZ: number;
}

const FLEET_SPECS: FleetSpec[] = [
  {
    kind: 'land_cruiser',
    label: 'Toyota Land Cruiser',
    bodyHex: 0x0c0e13,
    accentHex: 0x1e293b,
    maxSpeed: 38.9, // 140 km/h cruise
    boostSpeed: 50.0, // 180 km/h factory top speed
    accel: 5.8,
    turnRate: 2.3,
    radius: 2.4,
    halfL: 2.62,
    halfW: 1.02,
    wheelbase: 2.85,
    radarColor: '#f8fafc',
    offsetX: 4.8,
    offsetZ: 2.0,
  },
  {
    kind: 'army_land_cruiser',
    label: 'BD Army Land Cruiser',
    bodyHex: 0x3b4d2b,
    accentHex: 0x1f2818,
    maxSpeed: 39.5,
    boostSpeed: 51.0,
    accel: 6.2,
    turnRate: 2.35,
    radius: 2.4,
    halfL: 2.65,
    halfW: 1.02,
    wheelbase: 2.85,
    radarColor: '#65a30d',
    offsetX: 12.0,
    offsetZ: 2.0,
  },
  {
    kind: 'cng',
    label: 'CNG',
    bodyHex: 0x15803d,
    accentHex: 0xfacc15,
    maxSpeed: 13.9, // 50 km/h
    boostSpeed: 16.7, // 60 km/h
    accel: 2.6,
    turnRate: 3.1,
    radius: 1.4,
    halfL: 1.4,
    halfW: 0.72,
    wheelbase: 1.85,
    radarColor: '#22c55e',
    offsetX: -14,
    offsetZ: 10,
  },
  {
    kind: 'racer',
    label: 'Racer',
    bodyHex: 0xe11d48,
    accentHex: 0xffffff,
    maxSpeed: 44.4, // 160 km/h
    boostSpeed: 61.1, // 220 km/h
    accel: 8.4,
    turnRate: 2.55,
    radius: 2.2,
    halfL: 2.3,
    halfW: 0.95,
    wheelbase: 2.65,
    radarColor: '#f43f5e',
    offsetX: 46,
    offsetZ: -26,
  },
  {
    kind: 'cab',
    label: 'Cab',
    bodyHex: 0xf59e0b,
    accentHex: 0x111827,
    maxSpeed: 31.9, // 115 km/h
    boostSpeed: 38.9, // 140 km/h
    accel: 4.6,
    turnRate: 2.4,
    radius: 2.2,
    halfL: 2.25,
    halfW: 0.92,
    wheelbase: 2.55,
    radarColor: '#facc15',
    offsetX: -52,
    offsetZ: -38,
  },
  {
    kind: 'hatch',
    label: 'Hatch',
    bodyHex: 0x2563eb,
    accentHex: 0xe2e8f0,
    maxSpeed: 31.9, // 115 km/h
    boostSpeed: 38.9, // 140 km/h
    accel: 4.8,
    turnRate: 2.5,
    radius: 2.15,
    halfL: 2.18,
    halfW: 0.9,
    wheelbase: 2.48,
    radarColor: '#60a5fa',
    offsetX: 28,
    offsetZ: 64,
  },
];

interface SpawnRoadBasis {
  ux: number;
  uz: number;
  nx: number;
  nz: number;
  roadHeading: number;
}

function findSpawnRoadBasis(world: ZoneWorldData): SpawnRoadBasis {
  const sp = world.spawnPoint;
  let bestUx = 0;
  let bestUz = 1;
  let bestScore = -1;

  for (let i = 0; i < world.roads.length; i++) {
    const road = world.roads[i];
    if (road.highwayType === 'service' || road.points.length < 2) continue;
    for (let j = 0; j < road.points.length - 1; j++) {
      const a = road.points[j];
      const b = road.points[j + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 25) continue;
      const t = Math.max(
        0,
        Math.min(1, ((sp.x - a.x) * vx + (sp.z - a.z) * vz) / lenSq)
      );
      const cx = a.x + vx * t;
      const cz = a.z + vz * t;
      const dSq = (sp.x - cx) ** 2 + (sp.z - cz) ** 2;
      if (dSq > 16) continue;

      const len = Math.sqrt(lenSq);
      for (const dir of [1, -1]) {
        const ux = (vx / len) * dir;
        const uz = (vz / len) * dir;
        const tx = sp.x + ux * 8.5;
        const tz = sp.z + uz * 8.5;
        let score = 0;
        for (const r of [3.5, 5.5, 7.5, 9.0]) {
          if (isPointClearOfBuildingsXZ(world, tx, tz, r)) {
            score = r;
          } else {
            break;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestUx = ux;
          bestUz = uz;
        }
      }
    }
  }

  let nx = -bestUz;
  let nz = bestUx;
  const udayon = world.resolvedLandmarks.find(
    (lm) => lm.osmId === 'way/374964367' || lm.order === 21
  );
  if (udayon) {
    const toSchoolX = udayon.x - sp.x;
    const toSchoolZ = udayon.z - sp.z;
    if (nx * toSchoolX + nz * toSchoolZ < 0) {
      nx = -nx;
      nz = -nz;
    }
  }

  return {
    ux: bestUx,
    uz: bestUz,
    nx,
    nz,
    roadHeading: Math.atan2(bestUz, bestUx),
  };
}

export function createDrivableFleet(
  world: ZoneWorldData,
  theme: CityTheme,
  shadowsEnabled: boolean
): DrivableFleetRig {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const spawnRoad = findSpawnRoadBasis(world);

  const shadowTex = createShadowTex();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.2,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.25,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.88,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.2,
    metalness: 0.85,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const coneGeo = new THREE.ConeGeometry(4.6, 21, 10, 1, true);
  coneGeo.translate(0, -10.5, 0);
  coneGeo.rotateZ(Math.PI / 2);

  // Car hull
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.4, 0);
  hullShape.lineTo(2.4, 0);
  hullShape.lineTo(2.3, 0.62);
  hullShape.lineTo(1.2, 0.78);
  hullShape.lineTo(0.55, 1.32);
  hullShape.lineTo(-1.22, 1.32);
  hullShape.lineTo(-2.12, 0.82);
  hullShape.lineTo(-2.4, 0.58);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.94,
    bevelEnabled: true,
    bevelThickness: 0.13,
    bevelSize: 0.09,
    bevelSegments: 2,
  });
  hullGeo.translate(0, 0, -0.97);

  const carChassisGeo = new THREE.BoxGeometry(5.0, 0.34, 2.3);
  const carGlassGeo = new THREE.BoxGeometry(1.72, 0.48, 2.0);
  const carStripeGeo = new THREE.BoxGeometry(4.1, 0.08, 0.42);
  const carSpoilerGeo = new THREE.BoxGeometry(0.45, 0.18, 2.08);
  const carLampGeo = new THREE.BoxGeometry(0.14, 0.24, 0.42);
  const carTireGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.38, 12);
  carTireGeo.rotateX(Math.PI / 2);
  const carRimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.41, 8);
  carRimGeo.rotateX(Math.PI / 2);
  const carShadowGeo = new THREE.PlaneGeometry(6.4, 3.6);
  carShadowGeo.rotateX(-Math.PI / 2);

  // CNG geometries
  const cngBaseGeo = new THREE.BoxGeometry(2.95, 0.84, 1.62);
  const cngCageGeo = new THREE.BoxGeometry(2.05, 0.56, 1.56);
  const cngRoofGeo = new THREE.BoxGeometry(2.25, 0.72, 1.58);
  const cngTireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 10);
  cngTireGeo.rotateX(Math.PI / 2);
  const cngRimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.29, 8);
  cngRimGeo.rotateX(Math.PI / 2);
  const cngShadowGeo = new THREE.PlaneGeometry(3.8, 2.5);
  cngShadowGeo.rotateX(-Math.PI / 2);

  disposables.push(
    shadowTex,
    shadowMat,
    chassisMat,
    glassMat,
    tireMat,
    rimMat,
    headlightMat,
    coneMat,
    coneGeo,
    hullGeo,
    carChassisGeo,
    carGlassGeo,
    carStripeGeo,
    carSpoilerGeo,
    carLampGeo,
    carTireGeo,
    carRimGeo,
    carShadowGeo,
    cngBaseGeo,
    cngCageGeo,
    cngRoofGeo,
    cngTireGeo,
    cngRimGeo,
    cngShadowGeo
  );

  const vehicles: ParkedFleetVehicle[] = [];

  for (let i = 0; i < FLEET_SPECS.length; i++) {
    const spec = FLEET_SPECS[i];
    const bodyMat = new THREE.MeshStandardMaterial({
      color: spec.bodyHex,
      roughness: spec.kind === 'cng' ? 0.42 : 0.26,
      metalness: spec.kind === 'cng' ? 0.18 : 0.48,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: spec.accentHex,
      roughness: 0.35,
      metalness: 0.25,
    });
    const tailLightMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      emissive: 0x991b1b,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    });
    disposables.push(bodyMat, accentMat, tailLightMat);

    const group = new THREE.Group();
    const frontWheelHubs: THREE.Group[] = [];
    const wheelMeshes: THREE.Group[] = [];
    const headlightCones = new THREE.Group();

    if (spec.kind === 'cng') {
      const sh = new THREE.Mesh(cngShadowGeo, shadowMat);
      sh.position.y = 0.13;
      const base = new THREE.Mesh(cngBaseGeo, bodyMat);
      base.position.set(0, 0.72, 0);
      base.castShadow = shadowsEnabled;
      const cage = new THREE.Mesh(cngCageGeo, glassMat);
      cage.position.set(-0.22, 1.32, 0);
      const roof = new THREE.Mesh(cngRoofGeo, accentMat);
      roof.position.set(-0.2, 1.76, 0);
      roof.castShadow = shadowsEnabled;
      const hl = new THREE.Mesh(carLampGeo, headlightMat);
      hl.position.set(1.5, 0.84, 0);
      const tlL = new THREE.Mesh(carLampGeo, tailLightMat);
      tlL.scale.set(0.6, 0.7, 0.65);
      tlL.position.set(-1.5, 0.8, -0.52);
      const tlR = tlL.clone();
      tlR.position.z = 0.52;
      group.add(sh, base, cage, roof, hl, tlL, tlR);

      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(1.5, 0.68, 0);
      cone.scale.set(1, 0.32, 0.8);
      headlightCones.add(cone);

      const wPos: Array<[number, number, boolean]> = [
        [1.12, 0, true],
        [-1.02, -0.82, false],
        [-1.02, 0.82, false],
      ];
      for (const [wx, wz, isFront] of wPos) {
        const hub = new THREE.Group();
        hub.position.set(wx, 0.36, wz);
        const w = new THREE.Group();
        w.add(
          new THREE.Mesh(cngTireGeo, tireMat),
          new THREE.Mesh(cngRimGeo, rimMat)
        );
        hub.add(w);
        group.add(hub);
        wheelMeshes.push(w);
        if (isFront) frontWheelHubs.push(hub);
      }
    } else {
      const sh = new THREE.Mesh(carShadowGeo, shadowMat);
      sh.position.y = 0.13;
      const chassis = new THREE.Mesh(carChassisGeo, chassisMat);
      chassis.position.set(0, 0.55, 0);
      chassis.castShadow = shadowsEnabled;
      const hull = new THREE.Mesh(hullGeo, bodyMat);
      hull.position.set(0, 0.62, 0);
      hull.castShadow = shadowsEnabled;
      const glass = new THREE.Mesh(carGlassGeo, glassMat);
      glass.position.set(-0.28, 1.56, 0);
      const stripe = new THREE.Mesh(carStripeGeo, accentMat);
      stripe.position.set(0.05, 1.97, 0);
      group.add(sh, chassis, hull, glass, stripe);

      if (spec.kind === 'racer' || spec.kind === 'coupe') {
        const spoiler = new THREE.Mesh(carSpoilerGeo, accentMat);
        spoiler.position.set(-2.22, 1.58, 0);
        group.add(spoiler);
      }

      const hlL = new THREE.Mesh(carLampGeo, headlightMat);
      hlL.position.set(2.44, 0.96, -0.7);
      const hlR = hlL.clone();
      hlR.position.z = 0.7;
      const tlL = new THREE.Mesh(carLampGeo, tailLightMat);
      tlL.position.set(-2.44, 0.98, -0.7);
      const tlR = tlL.clone();
      tlR.position.z = 0.7;
      group.add(hlL, hlR, tlL, tlR);

      const coneL = new THREE.Mesh(coneGeo, coneMat);
      coneL.position.set(2.48, 0.65, -0.7);
      coneL.scale.set(1, 0.32, 1);
      const coneR = coneL.clone();
      coneR.position.z = 0.7;
      headlightCones.add(coneL, coneR);

      const wPos: Array<[number, number, boolean]> = [
        [1.5, -1.14, true],
        [1.5, 1.14, true],
        [-1.5, -1.14, false],
        [-1.5, 1.14, false],
      ];
      for (const [wx, wz, isFront] of wPos) {
        const hub = new THREE.Group();
        hub.position.set(wx, 0.52, wz);
        const w = new THREE.Group();
        w.add(
          new THREE.Mesh(carTireGeo, tireMat),
          new THREE.Mesh(carRimGeo, rimMat)
        );
        hub.add(w);
        group.add(hub);
        wheelMeshes.push(w);
        if (isFront) frontWheelHubs.push(hub);
      }
    }

    headlightCones.visible = false;
    group.add(headlightCones);

    let spawnX: number;
    let spawnZ: number;
    let heading: number;

    if (spec.kind === 'land_cruiser' || spec.kind === 'army_land_cruiser') {
      const s = spec.offsetX;
      const lat = spec.offsetZ;
      const candidates: Array<[number, number]> = [
        [s, lat],
        [s, 0],
        [s, -lat],
        [spec.kind === 'land_cruiser' ? 6.0 : 13.0, 0],
      ];
      let chosen: { x: number; z: number } | null = null;
      const minClear = spec.radius + 0.6;
      for (const [cs, clat] of candidates) {
        const tx = world.spawnPoint.x + spawnRoad.ux * cs + spawnRoad.nx * clat;
        const tz = world.spawnPoint.z + spawnRoad.uz * cs + spawnRoad.nz * clat;
        const farFromOthers = vehicles.every(
          (v) => Math.hypot(v.x - tx, v.z - tz) >= 5.6
        );
        if (
          farFromOthers &&
          isPointClearOfBuildingsXZ(world, tx, tz, minClear)
        ) {
          chosen = { x: tx, z: tz };
          break;
        }
      }
      if (!chosen) {
        chosen = findSafeSpawnPointXZ(
          world,
          world.spawnPoint.x + spawnRoad.ux * s + spawnRoad.nx * lat,
          world.spawnPoint.z + spawnRoad.uz * s + spawnRoad.nz * lat,
          minClear
        );
      }
      spawnX = chosen.x;
      spawnZ = chosen.z;
      heading = spawnRoad.roadHeading;
    } else {
      const safe = findSafeSpawnPointXZ(
        world,
        world.spawnPoint.x + spec.offsetX,
        world.spawnPoint.z + spec.offsetZ,
        spec.radius + 0.6
      );
      spawnX = safe.x;
      spawnZ = safe.z;
      heading = (i * 1.15) % (Math.PI * 2);
    }

    group.rotation.order = 'YXZ';
    group.position.set(spawnX, 0, spawnZ);
    group.rotation.y = -heading;
    root.add(group);

    const proceduralCockpit: GlbCockpitMeta =
      spec.kind === 'cng'
        ? {
            eye: { x: 0.08, y: 1.38, z: 0 },
            wheel: { x: 0.34, y: 1.12, z: 0, tilt: 0.45, radius: 0.24 },
            mode: 'real_cabin',
          }
        : spec.kind === 'land_cruiser'
          ? getCockpitSpecForGlbKey('land_cruiser_black')
          : spec.kind === 'army_land_cruiser'
            ? getCockpitSpecForGlbKey('army_land_cruiser')
            : {
                eye: { x: 0.06, y: 1.48, z: 0.38 },
                wheel: { x: 0.42, y: 1.14, z: 0.38, tilt: 0.42, radius: 0.18 },
                mode: 'real_cabin',
              };
    const doorSign: 1 | -1 = proceduralCockpit.eye.z < -0.05 ? -1 : 1;
    const driverDoorPivot = createSyntheticDriverDoorPivot(
      doorSign,
      spec.bodyHex,
      proceduralCockpit.wheel.x + 0.12,
      doorSign * (spec.halfW - 0.04),
      spec.kind === 'cng' ? 0.68 : 0.96,
      0.38,
      spec.kind === 'cng' ? 0.56 : 0.66,
      disposables
    );
    group.add(driverDoorPivot);

    vehicles.push({
      id: i,
      kind: spec.kind,
      label: spec.label,
      x: spawnX,
      z: spawnZ,
      heading,
      steerAngle: 0,
      wheelSpin: 0,
      maxSpeed: spec.maxSpeed,
      boostSpeed: spec.boostSpeed,
      accel: spec.accel,
      turnRate: spec.turnRate,
      radius: spec.radius,
      halfL: spec.halfL,
      halfW: spec.halfW,
      wheelbase: spec.wheelbase,
      mass:
        spec.kind === 'land_cruiser' || spec.kind === 'army_land_cruiser'
          ? 2.95
          : spec.kind === 'cng'
            ? 0.72
            : spec.kind === 'racer'
              ? 1.55
              : 1.65,
      bodyColorHex: spec.bodyHex,
      group,
      frontWheelHubs,
      wheelMeshes,
      headlightCones,
      tailLightMat,
      radarColor: spec.radarColor,
      firstPersonEye: { ...proceduralCockpit.eye },
      cockpitInfo: proceduralCockpit,
      driverDoorPivot,
      driverDoorSign: doorSign,
      doorOpenAmount: 0,
      doorTargetOpen: 0,
    });
  }

  // Ensure initial theme lights applied
  void theme;
  return { root, vehicles, disposables };
}

export function attachGlbToFleetVehicle(
  rig: DrivableFleetRig | null,
  templates: VehicleGlbTemplates
): boolean {
  if (!rig) return false;
  let anyAttached = false;

  const swapVehicle = (
    vehKind: VehicleKind,
    glbKey: 'land_cruiser_black' | 'army_land_cruiser'
  ) => {
    const tpl = templates.models[glbKey];
    if (!tpl) return;
    const v = rig.vehicles.find((veh) => veh.kind === vehKind);
    if (!v || v.glbAttached) return;
    while (v.group.children.length > 0) {
      v.group.remove(v.group.children[0]);
    }
    const rigged = instantiateVehicleWithWheels(tpl, glbKey);
    v.group.add(rigged.root);
    v.group.rotation.order = 'YXZ';
    v.frontWheelHubs = rigged.frontWheelHubs;
    v.wheelMeshes = rigged.wheelMeshes;
    v.driverDoorPivot = rigged.driverDoorPivot;
    v.driverDoorSign = rigged.driverDoorSign;
    v.doorOpenAmount = 0;
    v.doorTargetOpen = 0;
    v.headlightCones = new THREE.Group();
    v.headlightCones.visible = false;
    v.glbAttached = true;
    const meta = (rigged.root.userData?.cockpitInfo ?? tpl.userData?.cockpitInfo) as
      | GlbCockpitMeta
      | undefined;
    if (meta) {
      v.cockpitInfo = {
        eye: { ...meta.eye },
        wheel: { ...meta.wheel },
        mode: meta.mode,
        hideNodesIn1P: meta.hideNodesIn1P ? [...meta.hideNodesIn1P] : undefined,
      };
      v.firstPersonEye = { ...meta.eye };
    } else {
      const glbMeta = getCockpitSpecForGlbKey(glbKey);
      v.cockpitInfo = glbMeta;
      v.firstPersonEye = { ...glbMeta.eye };
    }
    anyAttached = true;
  };

  swapVehicle('land_cruiser', 'land_cruiser_black');
  swapVehicle('army_land_cruiser', 'army_land_cruiser');
  return anyAttached;
}

function getAdoptedVehicleSpec(car: AmbientCar): {
  kind: VehicleKind;
  label: string;
  maxSpeed: number;
  boostSpeed: number;
  accel: number;
  turnRate: number;
  wheelbase: number;
  mass: number;
} {
  switch (car.kind) {
    case 'vip_lc':
      return {
        kind: 'vip_lc',
        label: 'VIP Toyota Land Cruiser',
        maxSpeed: 38.9, // 140 km/h
        boostSpeed: 50.0, // 180 km/h real top
        accel: 5.8,
        turnRate: 2.3,
        wheelbase: 2.85,
        mass: 3.1,
      };
    case 'army_land_cruiser':
      return {
        kind: 'army_land_cruiser',
        label: 'BD Army Land Cruiser',
        maxSpeed: 39.5,
        boostSpeed: 51.0,
        accel: 6.2,
        turnRate: 2.35,
        wheelbase: 2.85,
        mass: 3.15,
      };
    case 'vip_patrol':
      return {
        kind: 'vip_patrol',
        label: 'VIP Nissan Patrol Nismo',
        maxSpeed: 40.3, // 145 km/h
        boostSpeed: 55.6, // 200 km/h real top
        accel: 7.2,
        turnRate: 2.35,
        wheelbase: 3.07,
        mass: 2.9,
      };
    case 'patrol':
      return {
        kind: 'patrol',
        label: 'Nissan Patrol Nismo',
        maxSpeed: 40.3, // 145 km/h
        boostSpeed: 55.6, // 200 km/h real top
        accel: 7.2,
        turnRate: 2.35,
        wheelbase: 3.07,
        mass: 2.75,
      };
    case 'police':
      return {
        kind: 'police',
        label: car.isVipConvoy ? 'DMP Police Escort' : 'DMP Police Pickup',
        maxSpeed: 36.1, // 130 km/h cruise
        boostSpeed: 44.4, // 160 km/h realistic pickup top speed
        accel: 5.4,
        turnRate: 2.25,
        wheelbase: 3.0,
        mass: 2.85,
      };
    case 'bd_police':
      return {
        kind: 'bd_police',
        label: 'BD Police L200',
        maxSpeed: 37.5, // 135 km/h cruise
        boostSpeed: 48.6, // 175 km/h realistic Mitsubishi L200 top speed
        accel: 6.0,
        turnRate: 2.32,
        wheelbase: 3.0,
        mass: 2.65,
      };
    case 'ambulance':
      return {
        kind: 'ambulance',
        label: 'Toyota Hiace Ambulance',
        maxSpeed: 33.3, // 120 km/h
        boostSpeed: 40.3, // 145 km/h real top
        accel: 4.2,
        turnRate: 2.15,
        wheelbase: 2.75,
        mass: 2.45,
      };
    case 'hiace':
      return {
        kind: 'hiace',
        label: 'Toyota Hiace',
        maxSpeed: 30.6, // 110 km/h
        boostSpeed: 37.5, // 135 km/h real top
        accel: 3.6,
        turnRate: 2.15,
        wheelbase: 2.57,
        mass: 2.2,
      };
    case 'townace':
      return {
        kind: 'townace',
        label: 'Toyota Townace',
        maxSpeed: 27.8, // 100 km/h
        boostSpeed: 33.3, // 120 km/h real top
        accel: 3.2,
        turnRate: 2.25,
        wheelbase: 2.28,
        mass: 1.9,
      };
    case 'cng':
      return {
        kind: 'cng',
        label: 'CNG',
        maxSpeed: 13.9,
        boostSpeed: 16.7,
        accel: 2.6,
        turnRate: 3.1,
        wheelbase: 1.85,
        mass: 0.72,
      };
    case 'cab':
      return {
        kind: 'cab',
        label: 'Cab',
        maxSpeed: 31.9,
        boostSpeed: 38.9,
        accel: 4.6,
        turnRate: 2.4,
        wheelbase: 2.55,
        mass: 1.55,
      };
    case 'maybach':
      return {
        kind: 'maybach',
        label: 'Mercedes-Maybach S680',
        maxSpeed: 43.0, // 155 km/h cruise
        boostSpeed: 58.3, // 210 km/h luxury V12 top
        accel: 7.4,
        turnRate: 2.38,
        wheelbase: 3.2,
        mass: 2.45,
      };
    case 'harrier':
      return {
        kind: 'harrier',
        label: 'Toyota Harrier Hybrid',
        maxSpeed: 36.1, // 130 km/h
        boostSpeed: 47.2, // 170 km/h
        accel: 5.8,
        turnRate: 2.42,
        wheelbase: 2.69,
        mass: 1.95,
      };
    case 'rav4':
      return {
        kind: 'rav4',
        label: 'Toyota RAV4 Hybrid',
        maxSpeed: 36.1,
        boostSpeed: 47.2,
        accel: 5.9,
        turnRate: 2.45,
        wheelbase: 2.69,
        mass: 1.92,
      };
    case 'allion':
      return {
        kind: 'allion',
        label: 'Toyota Allion A18',
        maxSpeed: 34.7, // 125 km/h
        boostSpeed: 44.4, // 160 km/h
        accel: 5.2,
        turnRate: 2.5,
        wheelbase: 2.7,
        mass: 1.48,
      };
    case 'bus':
      return {
        kind: 'bus',
        label: 'Dhaka City Bus',
        maxSpeed: 23.5,
        boostSpeed: 29.0,
        accel: 2.4,
        turnRate: 1.65,
        wheelbase: 4.8,
        mass: 6.2,
      };
    default:
      return {
        kind: 'coupe',
        label: 'Car',
        maxSpeed: 33.3,
        boostSpeed: 41.7,
        accel: 5.0,
        turnRate: 2.45,
        wheelbase: 2.55,
        mass: 1.55,
      };
  }
}

function getFallbackCockpitForKind(kind: VehicleKind): GlbCockpitMeta {
  switch (kind) {
    case 'cng':
      return {
        eye: { x: 0.08, y: 1.38, z: 0 },
        wheel: { x: 0.34, y: 1.12, z: 0, tilt: 0.45, radius: 0.24 },
        mode: 'real_cabin',
      };
    case 'bus':
      return {
        eye: { x: 3.15, y: 2.24, z: 0.62 },
        wheel: { x: 3.12, y: 1.78, z: 0.62, tilt: 0.56, radius: 0.23 },
        mode: 'real_cabin',
      };
    case 'hiace':
      return getCockpitSpecForGlbKey('hiace');
    case 'townace':
      return getCockpitSpecForGlbKey('townace');
    case 'ambulance':
      return getCockpitSpecForGlbKey('ambulance');
    case 'patrol':
    case 'vip_patrol':
      return getCockpitSpecForGlbKey('patrol_default');
    case 'police':
      return getCockpitSpecForGlbKey('police_pickup');
    case 'bd_police':
      return getCockpitSpecForGlbKey('bd_police_l200');
    case 'land_cruiser':
    case 'vip_lc':
      return getCockpitSpecForGlbKey('land_cruiser_black');
    case 'army_land_cruiser':
      return getCockpitSpecForGlbKey('army_land_cruiser');
    case 'maybach':
      return getCockpitSpecForGlbKey('maybach');
    case 'harrier':
      return getCockpitSpecForGlbKey('harrier');
    case 'rav4':
      return getCockpitSpecForGlbKey('rav4');
    case 'allion':
      return getCockpitSpecForGlbKey('allion');
    default:
      return {
        eye: { x: 0.12, y: 1.44, z: 0.38 },
        wheel: { x: 0.48, y: 1.12, z: 0.38, tilt: 0.42, radius: 0.18 },
        mode: 'real_cabin',
      };
  }
}

/**
 * Seamlessly transfers a live street NPC (or VIP escort) vehicle mesh and its
 * wheel hubs into the player's drivable fleet so any car on Mirpur streets can be driven!
 */
export function adoptTrafficCarIntoFleet(
  rig: DrivableFleetRig,
  car: AmbientCar,
  nextId: number
): ParkedFleetVehicle {
  const spec = getAdoptedVehicleSpec(car);
  car.mesh.visible = true;
  if (car.npcDriverGroup) {
    car.npcDriverGroup.visible = false;
  }
  car.mesh.rotation.order = 'YXZ';
  car.mesh.position.set(car.visX, 0.08, car.visZ);
  car.mesh.rotation.y = -car.visHeading;
  car.mesh.rotation.x = 0;
  car.mesh.rotation.z = 0;
  rig.root.add(car.mesh);

  const dummyTailMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x991b1b,
    emissiveIntensity: 0.45,
    roughness: 0.3,
  });
  rig.disposables.push(dummyTailMat);

  const glbMeta = (car.cockpitInfo ??
    car.mesh.children.find((ch) => ch.userData?.cockpitInfo)?.userData
      ?.cockpitInfo) as GlbCockpitMeta | undefined;
  const fallbackCockpit = getFallbackCockpitForKind(spec.kind);

  const resolvedMeta: GlbCockpitMeta = glbMeta
    ? {
        eye: { ...glbMeta.eye },
        wheel: { ...glbMeta.wheel },
        mode: glbMeta.mode,
        hideNodesIn1P: glbMeta.hideNodesIn1P
          ? [...glbMeta.hideNodesIn1P]
          : undefined,
      }
    : fallbackCockpit;

  const doorSign: 1 | -1 = resolvedMeta.eye.z < -0.05 ? -1 : 1;
  let driverDoorPivot = car.driverDoorPivot;
  if (!driverDoorPivot) {
    driverDoorPivot = createSyntheticDriverDoorPivot(
      doorSign,
      spec.kind === 'vip_patrol' || spec.kind === 'maybach'
        ? 0x101218
        : spec.kind === 'army_land_cruiser'
          ? 0x3b4d2b
          : 0x334155,
      resolvedMeta.wheel.x + 0.14,
      doorSign * Math.max(0.8, car.halfW - 0.04),
      0.98,
      Math.max(0.32, resolvedMeta.eye.y - 0.92),
      0.68,
      rig.disposables
    );
    car.mesh.add(driverDoorPivot);
  }

  const adoptedColor =
    spec.kind === 'vip_patrol' || spec.kind === 'maybach'
      ? 0x101218
      : spec.kind === 'patrol'
        ? 0xf1f5f9
        : spec.kind === 'cab'
          ? 0xf59e0b
          : spec.kind === 'cng'
            ? 0x15803d
            : spec.kind === 'bus'
              ? 0xdc2626
              : spec.kind === 'army_land_cruiser'
                ? 0x3b4d2b
                : 0x334155;

  const adopted: ParkedFleetVehicle = {
    id: nextId,
    kind: spec.kind,
    label: spec.label,
    x: car.visX,
    z: car.visZ,
    heading: car.visHeading,
    steerAngle: 0,
    wheelSpin: car.wheelSpin ?? 0,
    maxSpeed: spec.maxSpeed,
    boostSpeed: spec.boostSpeed,
    accel: spec.accel,
    turnRate: spec.turnRate,
    radius: car.radius,
    halfL: car.halfL,
    halfW: car.halfW,
    wheelbase: spec.wheelbase,
    mass: spec.mass,
    bodyColorHex: adoptedColor,
    group: car.mesh,
    frontWheelHubs: car.frontWheelHubs ?? [],
    wheelMeshes: car.wheelMeshes ?? [],
    headlightCones: new THREE.Group(),
    tailLightMat: dummyTailMat,
    radarColor: car.radarColor,
    glbAttached: car.glbAttached,
    firstPersonEye: { ...resolvedMeta.eye },
    cockpitInfo: resolvedMeta,
    driverDoorPivot,
    driverDoorSign: car.driverDoorSign ?? doorSign,
    doorOpenAmount: 0,
    doorTargetOpen: 0,
    bodyRoll: 0,
    bodyPitch: 0,
    ledBlueNode: car.ledBlueNode,
    ledRedNode: car.ledRedNode,
    sirenActive: Boolean(car.sirenActive),
    hasPatient: Boolean(car.hasPatient),
  };
  rig.vehicles.push(adopted);
  return adopted;
}

export interface VehicleSuspensionSpec {
  maxRoll: number;
  maxDive: number;
  maxSquat: number;
  omega: number;
  zeta: number;
  halfWidthComp: number;
}

export function getVehicleSuspensionSpec(kind: VehicleKind): VehicleSuspensionSpec {
  switch (kind) {
    case 'land_cruiser':
    case 'vip_lc':
    case 'army_land_cruiser':
    case 'patrol':
    case 'vip_patrol':
      // High-COG heavy 4x4 SUVs: pronounced, clearly visible body roll & soft long-travel springs
      return {
        maxRoll: 0.115,
        maxDive: 0.056,
        maxSquat: 0.042,
        omega: 8.8,
        zeta: 0.56,
        halfWidthComp: 0.58,
      };
    case 'harrier':
    case 'rav4':
      return {
        maxRoll: 0.068,
        maxDive: 0.036,
        maxSquat: 0.028,
        omega: 10.6,
        zeta: 0.64,
        halfWidthComp: 0.44,
      };
    case 'police':
    case 'bd_police':
    case 'hiace':
    case 'townace':
    case 'ambulance':
      // Tall pickups & vans: clear body lean and brake dive
      return {
        maxRoll: 0.098,
        maxDive: 0.048,
        maxSquat: 0.034,
        omega: 9.4,
        zeta: 0.6,
        halfWidthComp: 0.52,
      };
    case 'cng':
      return {
        maxRoll: 0.075,
        maxDive: 0.038,
        maxSquat: 0.026,
        omega: 10.5,
        zeta: 0.62,
        halfWidthComp: 0.35,
      };
    case 'maybach':
      return {
        maxRoll: 0.042,
        maxDive: 0.028,
        maxSquat: 0.022,
        omega: 11.2,
        zeta: 0.72,
        halfWidthComp: 0.34,
      };
    case 'racer':
      // Tight sport suspension: minimal crisp body roll
      return {
        maxRoll: 0.024,
        maxDive: 0.018,
        maxSquat: 0.014,
        omega: 14.2,
        zeta: 0.74,
        halfWidthComp: 0.25,
      };
    default:
      // Private sedans / cab / hatch / allion: subtle realistic roll (clearly less than SUVs)
      return {
        maxRoll: 0.034,
        maxDive: 0.024,
        maxSquat: 0.018,
        omega: 12.6,
        zeta: 0.68,
        halfWidthComp: 0.32,
      };
  }
}

export function syncDrivableFleet(
  rig: DrivableFleetRig,
  activeVehicleId: number | null,
  braking: boolean,
  theme: CityTheme,
  lateralRollInput = 0,
  longitudinalPitchInput = 0,
  dt = 0.016,
  elapsedSec = 0
): void {
  const stepDt = Math.min(dt, 0.04);
  for (let i = 0; i < rig.vehicles.length; i++) {
    const v = rig.vehicles[i];
    const isActive = v.id === activeVehicleId;
    const susp = getVehicleSuspensionSpec(v.kind);

    // lateralRollInput: -1..+1 signed lateral G (steering right > 0 -> car leans LEFT -Z -> negative rotation.x)
    const targetRoll = isActive ? -lateralRollInput * susp.maxRoll : 0;
    const targetPitch = isActive
      ? longitudinalPitchInput < 0
        ? longitudinalPitchInput * susp.maxDive
        : longitudinalPitchInput * susp.maxSquat
      : 0;

    // Second-order damped spring suspension (natural cornering lean + subtle rebound settle)
    const curRoll = v.bodyRoll ?? 0;
    let curRollVel = v.rollVel ?? 0;
    const k = susp.omega * susp.omega;
    const c = 2 * susp.zeta * susp.omega;
    curRollVel += ((targetRoll - curRoll) * k - curRollVel * c) * stepDt;
    v.rollVel = curRollVel;
    v.bodyRoll = THREE.MathUtils.clamp(curRoll + curRollVel * stepDt, -0.18, 0.18);

    const curPitch = v.bodyPitch ?? 0;
    let curPitchVel = v.pitchVel ?? 0;
    curPitchVel += ((targetPitch - curPitch) * k - curPitchVel * c) * stepDt;
    v.pitchVel = curPitchVel;
    v.bodyPitch = THREE.MathUtils.clamp(curPitch + curPitchVel * stepDt, -0.12, 0.12);

    // Compensate vertical ground height so leaning outer tires stay planted on asphalt
    const baseY = v.glbAttached ? 0.084 : 0;
    const rollLift = Math.abs(v.bodyRoll) * susp.halfWidthComp;

    v.group.rotation.order = 'YXZ';
    v.group.position.set(v.x, baseY + rollLift, v.z);
    v.group.rotation.y = -v.heading;
    v.group.rotation.x = v.bodyRoll;
    v.group.rotation.z = v.bodyPitch;

    // Smoothly articulate driver-side door during vehicle entry / carjacking / exit
    const targetDoor = v.doorTargetOpen ?? 0;
    const curDoor = v.doorOpenAmount ?? 0;
    const nextDoor = THREE.MathUtils.damp(curDoor, targetDoor, 10, stepDt);
    v.doorOpenAmount = Math.abs(nextDoor - targetDoor) < 0.005 ? targetDoor : nextDoor;
    if (v.driverDoorPivot) {
      const sign = v.driverDoorSign ?? 1;
      v.driverDoorPivot.rotation.y = sign * v.doorOpenAmount * 1.05;
      if (v.driverDoorPivot.userData.isSyntheticDoor) {
        v.driverDoorPivot.visible = v.doorOpenAmount > 0.025;
      }
    }

    // Live steering & wheel spin works on BOTH procedural cars AND straightened GLB Land Cruisers!
    for (let h = 0; h < v.frontWheelHubs.length; h++) {
      v.frontWheelHubs[h].rotation.y = -v.steerAngle * 0.58;
    }
    for (let w = 0; w < v.wheelMeshes.length; w++) {
      v.wheelMeshes[w].rotation.z = -v.wheelSpin;
    }

    // Emergency roof lightbars flash ONLY when sirenActive is true
    if (v.ledBlueNode && v.ledRedNode) {
      if (v.sirenActive) {
        const phase = Math.floor(elapsedSec * 7.5 + i) % 2;
        const redOn = phase === 0;
        const blueOn = phase === 1;
        v.ledRedNode.visible = redOn;
        v.ledRedNode.scale.setScalar(redOn ? 1 : 0.001);
        v.ledBlueNode.visible = blueOn;
        v.ledBlueNode.scale.setScalar(blueOn ? 1 : 0.001);
      } else {
        v.ledRedNode.visible = false;
        v.ledRedNode.scale.setScalar(0.001);
        v.ledBlueNode.visible = false;
        v.ledBlueNode.scale.setScalar(0.001);
      }
    }

    if (!v.glbAttached) {
      v.headlightCones.visible = theme.headlightsOn && isActive;
      v.tailLightMat.emissiveIntensity =
        isActive && braking ? 2.5 : isActive ? 1.0 : 0.3;
    }
  }
}

export function disposeDrivableFleet(rig: DrivableFleetRig): void {
  for (const d of rig.disposables) d.dispose();
}
