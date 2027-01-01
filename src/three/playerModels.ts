import * as THREE from 'three';
import { getProceduralTextures } from './textures';
import type { CityTheme } from './themes';
import type {
  MovementMode,
  ParkedVehicleState,
  Player3DState,
} from '../types/world';
import type { ParkedFleetVehicle } from './drivableFleet';

export interface SeatedDriverPose {
  vehicle: ParkedFleetVehicle;
  hideInFirstPerson: boolean;
  steerAngle: number;
  enteringProgress?: number;
}

export interface PlayerAvatarRig {
  humanRoot: THREE.Group;
  humanBody: THREE.Group;
  humanShadow: THREE.Mesh;
  torsoPivot: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  leftElbow: THREE.Group;
  rightArm: THREE.Group;
  rightElbow: THREE.Group;

  vehicleRoot: THREE.Group;
  vehicleBodyMat: THREE.MeshStandardMaterial;
  vehicleAccentMat: THREE.MeshStandardMaterial;
  tailLightMat: THREE.MeshStandardMaterial;
  headlightCones: THREE.Group;
  frontWheelHubs: THREE.Group[];
  wheelMeshes: THREE.Group[];

  disposables: Array<{ dispose: () => void }>;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    4,
    size * 0.5,
    size * 0.5,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlayerAvatarRig(
  theme: CityTheme,
  shadowsEnabled: boolean
): PlayerAvatarRig {
  const disposables: Array<{ dispose: () => void }> = [];

  const shadowTex = createContactShadowTexture();
  disposables.push(shadowTex);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  disposables.push(shadowMat);

  // =========================================================================
  // 1. ARTICULATED GTA-STYLE HUMAN PROTAGONIST (~2.25m visual height for crisp street readability)
  // =========================================================================
  const humanRoot = new THREE.Group();
  const humanBody = new THREE.Group();
  humanRoot.add(humanBody);

  const hShadowGeo = new THREE.PlaneGeometry(1.9, 1.9);
  hShadowGeo.rotateX(-Math.PI / 2);
  disposables.push(hShadowGeo);
  const humanShadow = new THREE.Mesh(hShadowGeo, shadowMat);
  humanShadow.position.y = 0.14;
  humanRoot.add(humanShadow);

  const fabric = getProceduralTextures(4, 'standard').fabricDenim;

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xc68e63,
    roughness: 0.68,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x161412,
    roughness: 0.85,
  });
  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    normalMap: fabric.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: fabric.roughnessMap,
    aoMap: fabric.aoMap,
    aoMapIntensity: 0.8,
    roughness: 0.64,
    metalness: 0.08,
  });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    normalMap: fabric.normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: fabric.roughnessMap,
    aoMap: fabric.aoMap,
    aoMapIntensity: 0.75,
    roughness: 0.78,
  });
  const jeansMat = new THREE.MeshStandardMaterial({
    color: 0x253549,
    normalMap: fabric.normalMap,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: fabric.roughnessMap,
    aoMap: fabric.aoMap,
    aoMapIntensity: 0.85,
    roughness: 0.84,
  });
  const beltMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.55,
    metalness: 0.25,
  });
  const shoeUpperMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.55,
  });
  const shoeSoleMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.72,
  });
  const glassesMat = new THREE.MeshStandardMaterial({
    color: 0x090d16,
    roughness: 0.12,
    metalness: 0.75,
  });
  disposables.push(
    skinMat,
    hairMat,
    jacketMat,
    shirtMat,
    jeansMat,
    beltMat,
    shoeUpperMat,
    shoeSoleMat,
    glassesMat
  );

  // Legs with high-poly knee articulation & sneakers (hip at y = 1.08)
  const thighGeo = new THREE.CapsuleGeometry(0.125, 0.36, 6, 14);
  thighGeo.translate(0, -0.24, 0);
  thighGeo.setAttribute('uv1', thighGeo.getAttribute('uv'));
  const shinGeo = new THREE.CapsuleGeometry(0.105, 0.34, 6, 14);
  shinGeo.translate(0, -0.24, 0);
  shinGeo.setAttribute('uv1', shinGeo.getAttribute('uv'));
  const shoeUpperGeo = new THREE.BoxGeometry(0.32, 0.11, 0.19);
  const shoeSoleGeo = new THREE.BoxGeometry(0.34, 0.05, 0.21);
  disposables.push(thighGeo, shinGeo, shoeUpperGeo, shoeSoleGeo);

  const buildLeg = (sideSign: number) => {
    const hip = new THREE.Group();
    hip.position.set(0, 1.08, sideSign * 0.16);
    const thigh = new THREE.Mesh(thighGeo, jeansMat);
    thigh.castShadow = shadowsEnabled;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.5, 0);
    const shin = new THREE.Mesh(shinGeo, jeansMat);
    shin.castShadow = shadowsEnabled;
    knee.add(shin);

    const shoe = new THREE.Mesh(shoeUpperGeo, shoeUpperMat);
    shoe.position.set(0.06, -0.5, 0);
    const sole = new THREE.Mesh(shoeSoleGeo, shoeSoleMat);
    sole.position.set(0.06, -0.56, 0);
    knee.add(shoe, sole);

    hip.add(knee);
    return { hip, knee };
  };

  const leftLegBuilt = buildLeg(-1);
  const rightLegBuilt = buildLeg(1);
  const leftLeg = leftLegBuilt.hip;
  const leftKnee = leftLegBuilt.knee;
  const rightLeg = rightLegBuilt.hip;
  const rightKnee = rightLegBuilt.knee;
  humanBody.add(leftLeg, rightLeg);

  // Pelvis / Belt
  const pelvisGeo = new THREE.BoxGeometry(0.34, 0.2, 0.5);
  const beltGeo = new THREE.BoxGeometry(0.36, 0.06, 0.52);
  disposables.push(pelvisGeo, beltGeo);
  const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
  pelvis.position.set(0, 1.08, 0);
  const belt = new THREE.Mesh(beltGeo, beltMat);
  belt.position.set(0, 1.16, 0);
  humanBody.add(pelvis, belt);

  // Torso Pivot (waist at y = 1.18)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.18, 0);
  humanBody.add(torsoPivot);

  // Inner white t-shirt core
  const teeGeo = new THREE.BoxGeometry(0.31, 0.62, 0.48);
  disposables.push(teeGeo);
  const tee = new THREE.Mesh(teeGeo, shirtMat);
  tee.position.set(0.01, 0.31, 0);
  tee.castShadow = shadowsEnabled;
  torsoPivot.add(tee);

  // Open bomber jacket back + left/right front panels + collar
  const jacketBackGeo = new THREE.BoxGeometry(0.18, 0.64, 0.55);
  const jacketPanelGeo = new THREE.BoxGeometry(0.22, 0.62, 0.17);
  const collarGeo = new THREE.BoxGeometry(0.28, 0.09, 0.32);
  disposables.push(jacketBackGeo, jacketPanelGeo, collarGeo);

  const jacketBack = new THREE.Mesh(jacketBackGeo, jacketMat);
  jacketBack.position.set(-0.09, 0.33, 0);
  jacketBack.castShadow = shadowsEnabled;
  const jacketL = new THREE.Mesh(jacketPanelGeo, jacketMat);
  jacketL.position.set(0.05, 0.32, -0.19);
  const jacketR = new THREE.Mesh(jacketPanelGeo, jacketMat);
  jacketR.position.set(0.05, 0.32, 0.19);
  const collar = new THREE.Mesh(collarGeo, jacketMat);
  collar.position.set(-0.02, 0.65, 0);
  torsoPivot.add(jacketBack, jacketL, jacketR, collar);

  // Subtle shoulder yoke
  const shoulderGeo = new THREE.BoxGeometry(0.32, 0.16, 0.64);
  disposables.push(shoulderGeo);
  const shoulders = new THREE.Mesh(shoulderGeo, jacketMat);
  shoulders.position.set(-0.01, 0.57, 0);
  shoulders.castShadow = shadowsEnabled;
  torsoPivot.add(shoulders);

  // Head & Neck
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.68, 0);
  torsoPivot.add(headGroup);

  const neckGeo = new THREE.CylinderGeometry(0.085, 0.1, 0.14, 14);
  const skullGeo = new THREE.SphereGeometry(0.195, 24, 18);
  const jawGeo = new THREE.BoxGeometry(0.22, 0.14, 0.24);
  const hairTopGeo = new THREE.SphereGeometry(
    0.205,
    22,
    14,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.56
  );
  const hairQuiffGeo = new THREE.BoxGeometry(0.19, 0.09, 0.24);
  const shadesGeo = new THREE.BoxGeometry(0.06, 0.065, 0.25);
  disposables.push(
    neckGeo,
    skullGeo,
    jawGeo,
    hairTopGeo,
    hairQuiffGeo,
    shadesGeo
  );

  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.set(0, 0.05, 0);
  const skull = new THREE.Mesh(skullGeo, skinMat);
  skull.position.set(0.02, 0.25, 0);
  skull.castShadow = shadowsEnabled;
  const jaw = new THREE.Mesh(jawGeo, skinMat);
  jaw.position.set(0.05, 0.18, 0);
  const hairTop = new THREE.Mesh(hairTopGeo, hairMat);
  hairTop.position.set(0.0, 0.28, 0);
  const hairQuiff = new THREE.Mesh(hairQuiffGeo, hairMat);
  hairQuiff.position.set(0.08, 0.43, 0);
  hairQuiff.rotation.z = -0.18;
  const shades = new THREE.Mesh(shadesGeo, glassesMat);
  shades.position.set(0.19, 0.26, 0);
  headGroup.add(neck, skull, jaw, hairTop, hairQuiff, shades);

  // Arms with high-poly elbow articulation + hands
  const upperArmGeo = new THREE.CapsuleGeometry(0.088, 0.25, 6, 14);
  upperArmGeo.translate(0, -0.16, 0);
  upperArmGeo.setAttribute('uv1', upperArmGeo.getAttribute('uv'));
  const foreArmGeo = new THREE.CapsuleGeometry(0.072, 0.23, 6, 14);
  foreArmGeo.translate(0, -0.15, 0);
  foreArmGeo.setAttribute('uv1', foreArmGeo.getAttribute('uv'));
  const handGeo = new THREE.SphereGeometry(0.072, 14, 12);
  disposables.push(upperArmGeo, foreArmGeo, handGeo);

  const buildArm = (sideSign: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(0, 0.56, sideSign * 0.35);
    const upper = new THREE.Mesh(upperArmGeo, jacketMat);
    upper.castShadow = shadowsEnabled;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.34, 0);
    const fore = new THREE.Mesh(foreArmGeo, jacketMat);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(0, -0.32, 0);
    elbow.add(fore, hand);
    shoulder.add(elbow);
    return { shoulder, elbow };
  };

  const leftArmBuilt = buildArm(-1);
  const rightArmBuilt = buildArm(1);
  const leftArm = leftArmBuilt.shoulder;
  const leftElbow = leftArmBuilt.elbow;
  const rightArm = rightArmBuilt.shoulder;
  const rightElbow = rightArmBuilt.elbow;
  torsoPivot.add(leftArm, rightArm);

  // =========================================================================
  // 2. INDEPENDENT DRIVABLE STREET CAR (stays parked on street when exited!)
  // =========================================================================
  const vehicleRoot = new THREE.Group();

  const vShadowGeo = new THREE.PlaneGeometry(6.6, 3.8);
  vShadowGeo.rotateX(-Math.PI / 2);
  disposables.push(vShadowGeo);
  const vShadow = new THREE.Mesh(vShadowGeo, shadowMat);
  vShadow.position.y = 0.13;
  vehicleRoot.add(vShadow);

  const chassisMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.78,
    metalness: 0.2,
  });
  const vehicleBodyMat = new THREE.MeshStandardMaterial({
    color: theme.vehicleBodyHex,
    roughness: 0.28,
    metalness: 0.48,
  });
  const vehicleAccentMat = new THREE.MeshStandardMaterial({
    color: theme.vehicleAccentHex,
    roughness: 0.35,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.08,
    metalness: 0.25,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.88,
    metalness: 0.05,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.2,
    metalness: 0.85,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const tailLightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: 0x991b1b,
    emissiveIntensity: 0.8,
    roughness: 0.3,
  });
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  disposables.push(
    chassisMat,
    vehicleBodyMat,
    vehicleAccentMat,
    glassMat,
    tireMat,
    rimMat,
    headlightMat,
    tailLightMat,
    coneMat
  );

  const chassisGeo = new THREE.BoxGeometry(5.1, 0.36, 2.35);
  disposables.push(chassisGeo);
  const chassis = new THREE.Mesh(chassisGeo, chassisMat);
  chassis.position.set(0, 0.56, 0);
  chassis.castShadow = shadowsEnabled;
  vehicleRoot.add(chassis);

  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.45, 0);
  hullShape.lineTo(2.45, 0);
  hullShape.lineTo(2.35, 0.62);
  hullShape.lineTo(1.25, 0.78);
  hullShape.lineTo(0.55, 1.32);
  hullShape.lineTo(-1.25, 1.32);
  hullShape.lineTo(-2.15, 0.82);
  hullShape.lineTo(-2.45, 0.58);
  hullShape.closePath();

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 1.96,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.1,
    bevelSegments: 2,
  });
  hullGeo.translate(0, 0, -0.98);
  disposables.push(hullGeo);
  const hull = new THREE.Mesh(hullGeo, vehicleBodyMat);
  hull.position.set(0, 0.62, 0);
  hull.castShadow = shadowsEnabled;
  vehicleRoot.add(hull);

  const glassGeo = new THREE.BoxGeometry(1.75, 0.48, 2.02);
  disposables.push(glassGeo);
  const glass = new THREE.Mesh(glassGeo, glassMat);
  glass.position.set(-0.28, 1.56, 0);
  vehicleRoot.add(glass);

  const stripeGeo = new THREE.BoxGeometry(4.2, 0.08, 0.42);
  const spoilerGeo = new THREE.BoxGeometry(0.45, 0.16, 2.1);
  disposables.push(stripeGeo, spoilerGeo);
  const stripe = new THREE.Mesh(stripeGeo, vehicleAccentMat);
  stripe.position.set(0.05, 1.98, 0);
  const spoiler = new THREE.Mesh(spoilerGeo, vehicleAccentMat);
  spoiler.position.set(-2.25, 1.58, 0);
  vehicleRoot.add(stripe, spoiler);

  const lampGeo = new THREE.BoxGeometry(0.14, 0.24, 0.42);
  disposables.push(lampGeo);
  const hlL = new THREE.Mesh(lampGeo, headlightMat);
  hlL.position.set(2.48, 0.96, -0.72);
  const hlR = new THREE.Mesh(lampGeo, headlightMat);
  hlR.position.set(2.48, 0.96, 0.72);
  const tlL = new THREE.Mesh(lampGeo, tailLightMat);
  tlL.position.set(-2.48, 1.0, -0.72);
  const tlR = new THREE.Mesh(lampGeo, tailLightMat);
  tlR.position.set(-2.48, 1.0, 0.72);
  vehicleRoot.add(hlL, hlR, tlL, tlR);

  const headlightCones = new THREE.Group();
  const coneGeo = new THREE.ConeGeometry(4.8, 22, 12, 1, true);
  coneGeo.translate(0, -11, 0);
  coneGeo.rotateZ(Math.PI / 2);
  disposables.push(coneGeo);
  const coneL = new THREE.Mesh(coneGeo, coneMat);
  coneL.position.set(2.5, 0.65, -0.72);
  coneL.scale.set(1, 0.32, 1);
  const coneR = new THREE.Mesh(coneGeo, coneMat);
  coneR.position.set(2.5, 0.65, 0.72);
  coneR.scale.set(1, 0.32, 1);
  headlightCones.add(coneL, coneR);
  headlightCones.visible = theme.headlightsOn;
  vehicleRoot.add(headlightCones);

  const tireGeo = new THREE.CylinderGeometry(0.54, 0.54, 0.38, 24);
  tireGeo.rotateX(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.41, 16);
  rimGeo.rotateX(Math.PI / 2);
  disposables.push(tireGeo, rimGeo);

  const wheelPositions: Array<[number, number, boolean]> = [
    [1.55, -1.16, true],
    [1.55, 1.16, true],
    [-1.55, -1.16, false],
    [-1.55, 1.16, false],
  ];

  const frontWheelHubs: THREE.Group[] = [];
  const wheelMeshes: THREE.Group[] = [];

  for (const [wx, wz, isFront] of wheelPositions) {
    const hub = new THREE.Group();
    hub.position.set(wx, 0.54, wz);
    const wheel = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, tireMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    tire.castShadow = shadowsEnabled;
    wheel.add(tire, rim);
    hub.add(wheel);
    vehicleRoot.add(hub);
    wheelMeshes.push(wheel);
    if (isFront) frontWheelHubs.push(hub);
  }

  return {
    humanRoot,
    humanBody,
    humanShadow,
    torsoPivot,
    headGroup,
    leftLeg,
    leftKnee,
    rightLeg,
    rightKnee,
    leftArm,
    leftElbow,
    rightArm,
    rightElbow,
    vehicleRoot,
    vehicleBodyMat,
    vehicleAccentMat,
    tailLightMat,
    headlightCones,
    frontWheelHubs,
    wheelMeshes,
    disposables,
  };
}

export function syncPlayerAvatarRig(
  rig: PlayerAvatarRig,
  player: Player3DState,
  parkedCar: ParkedVehicleState,
  mode: MovementMode,
  braking: boolean,
  theme: CityTheme,
  elapsedSec: number,
  seated?: SeatedDriverPose
): void {
  // Always keep the street car rendered in the world!
  if (mode === 'vehicle') {
    parkedCar.x = player.x;
    parkedCar.z = player.z;
    parkedCar.heading = player.heading;
    parkedCar.steerAngle = player.steerAngle;
    parkedCar.wheelSpin = player.wheelSpin;
  }

  rig.vehicleRoot.position.set(parkedCar.x, 0, parkedCar.z);
  rig.vehicleRoot.rotation.y = -parkedCar.heading;
  rig.headlightCones.visible = theme.headlightsOn && mode === 'vehicle';

  for (let i = 0; i < rig.frontWheelHubs.length; i++) {
    rig.frontWheelHubs[i].rotation.y = -parkedCar.steerAngle * 0.55;
  }
  for (let i = 0; i < rig.wheelMeshes.length; i++) {
    rig.wheelMeshes[i].rotation.z = -parkedCar.wheelSpin;
  }
  rig.tailLightMat.emissiveIntensity =
    mode === 'vehicle' && braking ? 2.4 : mode === 'vehicle' ? 0.9 : 0.25;
  rig.vehicleRoot.rotation.x =
    mode === 'vehicle' ? player.steerAngle * 0.035 : 0;

  // Seated driver in 3rd-person mode (hidden ONLY in 1st-person cockpit camera)
  if (mode === 'vehicle' && seated) {
    rig.humanRoot.visible = true;
    rig.humanShadow.visible = false;
    rig.humanBody.visible = !seated.hideInFirstPerson;

    const v = seated.vehicle;
    rig.humanRoot.rotation.order = 'YXZ';
    rig.humanRoot.position.copy(v.group.position);
    rig.humanRoot.rotation.y = v.group.rotation.y;
    rig.humanRoot.rotation.x = v.bodyRoll ?? 0;
    rig.humanRoot.rotation.z = v.bodyPitch ?? 0;

    const eye = v.cockpitInfo?.eye ?? v.firstPersonEye ?? { x: 0.08, y: 1.38, z: 0.36 };
    const seatScale = v.kind === 'cng' ? 0.64 : 0.68;
    const seatX = eye.x + 0.04;
    const seatY = eye.y - 2.08 * seatScale;
    const seatZ = eye.z;

    const ep = seated.enteringProgress ?? 1;
    if (ep < 1) {
      const t = Math.max(0, Math.min(1, ep));
      const smooth = t * t * (3 - 2 * t);
      const doorSign = v.driverDoorSign ?? (eye.z < -0.05 ? -1 : 1);
      const outsideX = seatX - 0.14;
      const outsideY = 0.04;
      const outsideZ = doorSign * (Math.max(0.88, v.halfW) + 0.22);
      rig.humanBody.scale.setScalar(seatScale + (1 - smooth) * 0.18);
      rig.humanBody.position.set(
        outsideX + (seatX - outsideX) * smooth,
        outsideY + (seatY - outsideY) * Math.sin(smooth * Math.PI * 0.5),
        outsideZ + (seatZ - outsideZ) * smooth
      );
      const walkSwing = (1 - smooth) * Math.sin(t * Math.PI * 2) * 0.55;
      rig.torsoPivot.position.y = 1.18;
      rig.torsoPivot.rotation.z = 0.14 * smooth;
      rig.torsoPivot.rotation.y = (1 - smooth) * doorSign * -0.55;
      rig.headGroup.rotation.y = 0;
      rig.leftLeg.rotation.z = 1.32 * smooth + walkSwing;
      rig.rightLeg.rotation.z = 1.32 * smooth - walkSwing;
      rig.leftKnee.rotation.z = -1.24 * smooth;
      rig.rightKnee.rotation.z = -1.24 * smooth;
      rig.leftArm.rotation.z = 1.02 * smooth;
      rig.rightArm.rotation.z = 1.02 * smooth;
      rig.leftElbow.rotation.z = 0.44;
      rig.rightElbow.rotation.z = 0.44;
    } else {
      rig.humanBody.scale.setScalar(seatScale);
      rig.humanBody.position.set(seatX, seatY, seatZ);
      rig.torsoPivot.position.y = 1.18;
      rig.torsoPivot.rotation.z = 0.14;
      rig.torsoPivot.rotation.y = -seated.steerAngle * 0.08;
      rig.headGroup.rotation.y = -seated.steerAngle * 0.18;

      rig.leftLeg.rotation.z = 1.32;
      rig.rightLeg.rotation.z = 1.32;
      rig.leftKnee.rotation.z = -1.24;
      rig.rightKnee.rotation.z = -1.24;

      const steerShift = seated.steerAngle * 0.24;
      rig.leftArm.rotation.z = 1.02 - steerShift;
      rig.rightArm.rotation.z = 1.02 + steerShift;
      rig.leftElbow.rotation.z = 0.44;
      rig.rightElbow.rotation.z = 0.44;
    }
    return;
  }

  // Human protagonist (visible when on foot)
  rig.humanRoot.visible = mode === 'foot';
  if (mode !== 'foot') return;

  rig.humanShadow.visible = true;
  rig.humanBody.scale.setScalar(1);
  rig.humanBody.position.x = 0;
  rig.humanBody.position.z = 0;
  rig.humanRoot.rotation.x = 0;
  rig.humanRoot.rotation.z = 0;
  rig.humanRoot.position.set(player.x, 0, player.z);
  rig.humanRoot.rotation.y = -player.heading;

  // Shadow stays on ground and gently shrinks/fades while jumping
  const jumpScale = Math.max(0.45, 1 - player.y * 0.14);
  rig.humanShadow.scale.set(jumpScale, 1, jumpScale);

  const moving = player.speed > 0.5;
  const runNorm = Math.min(1, player.speed / 16);
  const sprintFactor = player.sprinting ? 1.25 : 1.0;

  if (!player.grounded) {
    // Crisp airborne jump pose
    rig.humanBody.position.y = player.y;
    rig.torsoPivot.rotation.z = -0.18;
    rig.leftLeg.rotation.z = 0.45;
    rig.leftKnee.rotation.z = -0.75;
    rig.rightLeg.rotation.z = -0.3;
    rig.rightKnee.rotation.z = -0.55;
    rig.leftArm.rotation.z = -0.55;
    rig.leftElbow.rotation.z = 0.45;
    rig.rightArm.rotation.z = 0.65;
    rig.rightElbow.rotation.z = 0.55;
  } else if (moving) {
    const phase = player.stridePhase;
    const bounce = Math.abs(Math.sin(phase)) * (0.09 * runNorm * sprintFactor);
    rig.humanBody.position.y = player.y + bounce;

    const swingAmp = (0.45 + 0.36 * runNorm) * (player.sprinting ? 1.15 : 1.0);
    const swing = Math.sin(phase) * swingAmp;

    rig.leftLeg.rotation.z = swing;
    rig.rightLeg.rotation.z = -swing;
    rig.leftKnee.rotation.z = -Math.max(0, -Math.cos(phase)) * 0.85 * runNorm;
    rig.rightKnee.rotation.z = -Math.max(0, Math.cos(phase)) * 0.85 * runNorm;

    rig.leftArm.rotation.z = -swing * 0.9;
    rig.rightArm.rotation.z = swing * 0.9;
    rig.leftElbow.rotation.z = 0.25 + Math.max(0, -swing) * 0.85;
    rig.rightElbow.rotation.z = 0.25 + Math.max(0, swing) * 0.85;

    // Athletic forward lean when sprinting
    rig.torsoPivot.rotation.z = -(0.06 + 0.14 * runNorm) * sprintFactor;
    rig.torsoPivot.rotation.y = -swing * 0.16;
    rig.headGroup.rotation.y = swing * 0.12;
  } else {
    // Relaxed GTA idle breathing stance
    const breath = Math.sin(elapsedSec * 2.1);
    rig.humanBody.position.y = player.y;
    rig.torsoPivot.position.y = 1.18 + breath * 0.015;
    rig.torsoPivot.rotation.z = 0;
    rig.torsoPivot.rotation.y = 0;
    rig.headGroup.rotation.y = Math.sin(elapsedSec * 0.7) * 0.08;

    rig.leftLeg.rotation.z = 0.03;
    rig.rightLeg.rotation.z = -0.03;
    rig.leftKnee.rotation.z = -0.04;
    rig.rightKnee.rotation.z = -0.04;

    rig.leftArm.rotation.z = 0.06 + breath * 0.02;
    rig.rightArm.rotation.z = -0.06 - breath * 0.02;
    rig.leftElbow.rotation.z = 0.18;
    rig.rightElbow.rotation.z = 0.18;
  }
}

export function applyThemeToPlayerRig(
  rig: PlayerAvatarRig,
  theme: CityTheme
): void {
  rig.vehicleBodyMat.color.setHex(theme.vehicleBodyHex);
  rig.vehicleAccentMat.color.setHex(theme.vehicleAccentHex);
  rig.headlightCones.visible = theme.headlightsOn;
}

export function disposePlayerAvatarRig(rig: PlayerAvatarRig): void {
  for (const d of rig.disposables) {
    d.dispose();
  }
}
