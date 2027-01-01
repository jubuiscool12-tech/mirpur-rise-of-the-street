import { pointInPolygonXZ } from '../services/overpassClient';
import type {
  BuildingData,
  MovementMode,
  Player3DState,
  ZoneWorldData,
} from '../types/world';

export interface InputControls3D {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  brake: boolean;
  jump: boolean;
  joyX: number;
  joyY: number;
}

const SOLVER_ITERATIONS = 3;

function closestPointOnPolygonXZ(
  px: number,
  pz: number,
  b: BuildingData
): { cx: number; cz: number; distSq: number } {
  const ring = b.ring;
  const n = ring.length;
  let bestX = ring[0].x;
  let bestZ = ring[0].z;
  let minDistSq = Infinity;

  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const p2 = ring[(i + 1) % n];
    const vx = p2.x - a.x;
    const vz = p2.z - a.z;
    const wx = px - a.x;
    const wz = pz - a.z;
    const lenSq = vx * vx + vz * vz;
    const t =
      lenSq > 1e-8 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
    const cx = a.x + vx * t;
    const cz = a.z + vz * t;
    const dx = px - cx;
    const dz = pz - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) {
      minDistSq = dSq;
      bestX = cx;
      bestZ = cz;
    }
  }

  return { cx: bestX, cz: bestZ, distSq: minDistSq };
}

export function resolveBuildingCollisions3D(
  world: ZoneWorldData,
  player: Player3DState
): boolean {
  let collided = false;
  const radius = player.radius;
  const radiusSq = radius * radius;
  const { minX, minZ } = world.bounds;

  for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
    const c0 = Math.max(
      0,
      Math.floor((player.x - radius - minX) / world.cellSize)
    );
    const c1 = Math.min(
      world.gridCols - 1,
      Math.floor((player.x + radius - minX) / world.cellSize)
    );
    const r0 = Math.max(
      0,
      Math.floor((player.z - radius - minZ) / world.cellSize)
    );
    const r1 = Math.min(
      world.gridRows - 1,
      Math.floor((player.z + radius - minZ) / world.cellSize)
    );

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cell = world.collisionGrid[r * world.gridCols + c];
        if (!cell) continue;

        for (let i = 0; i < cell.buildings.length; i++) {
          const b = world.buildings[cell.buildings[i]];
          if (
            player.x + radius < b.minX ||
            player.x - radius > b.maxX ||
            player.z + radius < b.minZ ||
            player.z - radius > b.maxZ
          ) {
            continue;
          }

          const inside = pointInPolygonXZ(player.x, player.z, b.ring);
          const { cx, cz, distSq } = closestPointOnPolygonXZ(
            player.x,
            player.z,
            b
          );

          if (!inside && distSq >= radiusSq) continue;

          collided = true;
          const dist = Math.sqrt(distSq);
          let nx = 0;
          let nz = 0;
          let penetration = 0;

          if (inside) {
            if (dist > 1e-5) {
              nx = (cx - player.x) / dist;
              nz = (cz - player.z) / dist;
              penetration = dist + radius;
            } else {
              const dx = player.x - b.centroid.x;
              const dz = player.z - b.centroid.z;
              const d = Math.hypot(dx, dz) || 1;
              nx = dx / d;
              nz = dz / d;
              penetration = radius;
            }
          } else {
            if (dist > 1e-5) {
              nx = (player.x - cx) / dist;
              nz = (player.z - cz) / dist;
              penetration = radius - dist;
            } else {
              const dx = player.x - b.centroid.x;
              const dz = player.z - b.centroid.z;
              const d = Math.hypot(dx, dz) || 1;
              nx = dx / d;
              nz = dz / d;
              penetration = radius;
            }
          }

          player.x += nx * penetration;
          player.z += nz * penetration;

          // Wall-sliding velocity projection
          const vn = player.vx * nx + player.vz * nz;
          if (vn < 0) {
            player.vx -= vn * nx;
            player.vz -= vn * nz;
          }
        }
      }
    }
  }

  // Clamp inside playable world perimeter
  const pad = radius + 2;
  if (player.x < world.bounds.minX + pad) {
    player.x = world.bounds.minX + pad;
    if (player.vx < 0) player.vx = 0;
  } else if (player.x > world.bounds.maxX - pad) {
    player.x = world.bounds.maxX - pad;
    if (player.vx > 0) player.vx = 0;
  }
  if (player.z < world.bounds.minZ + pad) {
    player.z = world.bounds.minZ + pad;
    if (player.vz < 0) player.vz = 0;
  } else if (player.z > world.bounds.maxZ - pad) {
    player.z = world.bounds.maxZ - pad;
    if (player.vz > 0) player.vz = 0;
  }

  return collided;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export interface VehicleHandling {
  maxSpeed: number;
  boostSpeed: number;
  accel: number;
  turnRate: number;
  radius: number;
  mass?: number;
  halfL?: number;
  halfW?: number;
  wheelbase?: number;
}

export interface ObbHit {
  hit: boolean;
  /** Unit normal pointing from box B toward box A (push direction for A) */
  nx: number;
  nz: number;
  depth: number;
  contactX: number;
  contactZ: number;
}

/**
 * Exact 2D Separating Axis Theorem (SAT) oriented-bounding-box vs oriented-bounding-box test.
 * Matches real vehicle length/width (bumper-to-bumper & door-to-door) with zero phantom circle gap!
 */
export function checkObbOverlap(
  ax: number,
  az: number,
  aYaw: number,
  aHL: number,
  aHW: number,
  bx: number,
  bz: number,
  bYaw: number,
  bHL: number,
  bHW: number
): ObbHit | null {
  const ac = Math.cos(aYaw);
  const as = Math.sin(aYaw);
  const bc = Math.cos(bYaw);
  const bs = Math.sin(bYaw);

  // Local unit axes for A (forward, right) and B (forward, right)
  const axes: Array<[number, number]> = [
    [ac, as],
    [-as, ac],
    [bc, bs],
    [-bs, bc],
  ];

  const dx = ax - bx;
  const dz = az - bz;

  // Quick bounding-radius reject
  const maxR = Math.hypot(aHL, aHW) + Math.hypot(bHL, bHW);
  if (dx * dx + dz * dz > maxR * maxR) return null;

  let minOverlap = Infinity;
  let bestNx = 1;
  let bestNz = 0;

  for (let i = 0; i < 4; i++) {
    const ux = axes[i][0];
    const uz = axes[i][1];

    const ra =
      aHL * Math.abs(ac * ux + as * uz) +
      aHW * Math.abs(-as * ux + ac * uz);
    const rb =
      bHL * Math.abs(bc * ux + bs * uz) +
      bHW * Math.abs(-bs * ux + bc * uz);
    const dist = Math.abs(dx * ux + dz * uz);
    const overlap = ra + rb - dist;
    if (overlap <= 0) return null;

    if (overlap < minOverlap) {
      minOverlap = overlap;
      const sign = dx * ux + dz * uz >= 0 ? 1 : -1;
      bestNx = ux * sign;
      bestNz = uz * sign;
    }
  }

  return {
    hit: true,
    nx: bestNx,
    nz: bestNz,
    depth: minOverlap,
    contactX: (ax + bx) * 0.5,
    contactZ: (az + bz) * 0.5,
  };
}

export function stepPlayerPhysics3D(
  world: ZoneWorldData,
  player: Player3DState,
  input: InputControls3D,
  mode: MovementMode,
  dt: number,
  handling?: VehicleHandling
): void {
  const clampedDt = Math.min(dt, 0.05);

  if (mode === 'foot') {
    player.radius = 0.9;
    const fwdInput = (input.up ? 1 : 0) - (input.down ? 1 : 0) - input.joyY;
    const strInput = (input.right ? 1 : 0) - (input.left ? 1 : 0) + input.joyX;

    // Camera-relative movement direction in XZ plane
    const cfX = Math.cos(player.camYaw);
    const cfZ = Math.sin(player.camYaw);
    const crX = -cfZ;
    const crZ = cfX;

    let ix = cfX * fwdInput + crX * strInput;
    let iz = cfZ * fwdInput + crZ * strInput;
    const mag = Math.hypot(ix, iz);
    if (mag > 1) {
      ix /= mag;
      iz /= mag;
    }

    const wantsSprint = input.boost && mag > 0.15;
    if (wantsSprint && player.stamina > 2) {
      player.sprinting = true;
      player.stamina = Math.max(0, player.stamina - 22 * clampedDt);
    } else {
      player.sprinting = false;
      const regenRate = mag > 0.1 ? 14 : 26;
      player.stamina = Math.min(100, player.stamina + regenRate * clampedDt);
    }

    const maxSpeed = player.sprinting ? 16.5 : 8.8;
    const accel = player.grounded ? 72 : 24;

    if (mag > 0.05) {
      player.vx += ix * accel * clampedDt;
      player.vz += iz * accel * clampedDt;
      const curSpeed = Math.hypot(player.vx, player.vz);
      if (curSpeed > maxSpeed) {
        player.vx = (player.vx / curSpeed) * maxSpeed;
        player.vz = (player.vz / curSpeed) * maxSpeed;
      }
      const targetHeading = Math.atan2(iz, ix);
      const diff = normalizeAngle(targetHeading - player.heading);
      player.heading = normalizeAngle(
        player.heading + diff * Math.min(1, clampedDt * 13)
      );
    } else {
      const damping = Math.exp((player.grounded ? -14 : -3.5) * clampedDt);
      player.vx *= damping;
      player.vz *= damping;
      if (Math.hypot(player.vx, player.vz) < 0.08) {
        player.vx = 0;
        player.vz = 0;
      }
    }

    // Jump & gravity
    if (input.jump && player.grounded) {
      player.vy = 10.6;
      player.grounded = false;
    }
    if (!player.grounded || player.y > 0) {
      player.vy -= 28 * clampedDt;
      player.y += player.vy * clampedDt;
      if (player.y <= 0) {
        player.y = 0;
        player.vy = 0;
        player.grounded = true;
      }
    }

    player.steerAngle = 0;
  } else {
    player.y = 0;
    player.vy = 0;
    player.grounded = true;
    player.sprinting = false;
    player.stamina = Math.min(100, player.stamina + 28 * clampedDt);
    // Use tight real half-width (+0.18m mirror margin) for building corners instead of bloated length radius
    player.radius = handling?.halfW
      ? handling.halfW + 0.28
      : Math.min(1.35, handling?.radius ?? 1.25);
    let throttle = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    let steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    if (throttle === 0 && Math.abs(input.joyY) > 0.12) {
      const magY = Math.min(1, (Math.abs(input.joyY) - 0.12) / 0.72);
      throttle = -Math.sign(input.joyY) * magY;
    }
    if (steer === 0 && Math.abs(input.joyX) > 0.16) {
      const magX = Math.min(1, (Math.abs(input.joyX) - 0.16) / 0.7);
      steer = Math.sign(input.joyX) * magX;
    }

    // Smooth steering wheel turn-in & speed-dependent caster self-centering
    const curSpd = Math.hypot(player.vx, player.vz);
    const casterReturn = 6.8 + Math.min(8.5, curSpd * 0.28);
    const steerRate = steer !== 0 ? 5.6 : casterReturn;
    player.steerAngle += (steer - player.steerAngle) * Math.min(1, clampedDt * steerRate);

    const forwardX = Math.cos(player.heading);
    const forwardZ = Math.sin(player.heading);
    const rightX = -forwardZ;
    const rightZ = forwardX;

    let forwardSpeed = player.vx * forwardX + player.vz * forwardZ;
    let lateralSpeed = player.vx * rightX + player.vz * rightZ;

    const maxForward = input.boost
      ? (handling?.boostSpeed ?? 34)
      : (handling?.maxSpeed ?? 29);
    const maxReverse = Math.min(9.0, maxForward * 0.3);
    const baseAccel = handling?.accel ?? 5.2;
    const vehMass = handling?.mass ?? 2.0;
    const absFwd = Math.abs(forwardSpeed);
    const speedRatio = Math.min(1, absFwd / Math.max(1, maxForward));

    // Realistic 6-speed automatic transmission torque curve (strong 1st/2nd pull, subtle shift dip, smooth top-end taper)
    const gearRatios = [0.16, 0.31, 0.48, 0.66, 0.84, 1.0];
    let gearIdx = 0;
    while (gearIdx < gearRatios.length - 1 && speedRatio > gearRatios[gearIdx]) {
      gearIdx++;
    }
    const prevRatio = gearIdx === 0 ? 0 : gearRatios[gearIdx - 1];
    const gearPos = (speedRatio - prevRatio) / Math.max(0.08, gearRatios[gearIdx] - prevRatio);
    // Slight RPM dip near shift point feels like a real automatic shifting up
    const shiftMod = gearPos > 0.93 ? 0.78 : 0.86 + Math.sin(Math.min(1, gearPos) * Math.PI) * 0.19;
    const torqueCurve = Math.max(0.18, Math.pow(1.0 - speedRatio * 0.8, 1.15) * shiftMod);
    const engineAccel = baseAccel * torqueCurve * (input.boost ? 1.26 : 1.0);

    // Realistic aerodynamic drag (~v²) + tire rolling resistance (heavier cars carry more momentum)
    const aeroDrag = (0.00135 + 0.00055 / Math.max(0.8, vehMass)) * absFwd * absFwd;
    const rollingRes = 0.38 + (0.45 / Math.max(0.9, Math.sqrt(vehMass)));

    if (input.brake) {
      // Progressive handbrake: locks rear tires, allows controlled slide at speed
      const handbrakeDecel = Math.max(8.5, 13.5 / Math.sqrt(Math.max(0.8, vehMass * 0.45)));
      if (absFwd > 0.25) {
        forwardSpeed -= Math.sign(forwardSpeed) * handbrakeDecel * clampedDt;
        if (Math.abs(forwardSpeed) < 0.25) forwardSpeed = 0;
      } else {
        forwardSpeed = 0;
      }
    } else if (throttle > 0) {
      if (forwardSpeed < -0.5) {
        // Firm hydraulic brake from reverse to stop
        forwardSpeed += 17.5 * clampedDt;
      } else {
        forwardSpeed += throttle * engineAccel * clampedDt;
        forwardSpeed -= Math.sign(forwardSpeed) * (aeroDrag + rollingRes * 0.18) * clampedDt;
      }
    } else if (throttle < 0) {
      if (forwardSpeed > 0.65) {
        // Progressive ABS hydraulic braking (slightly firmer bite below 40 km/h, smooth modulation above)
        const absPulse = absFwd > 14 ? 0.92 + 0.08 * Math.sin(absFwd * 1.4) : 1.0;
        const footBrake = Math.max(13.5, 20.5 / Math.sqrt(Math.max(0.8, vehMass * 0.44))) * absPulse;
        forwardSpeed += throttle * footBrake * clampedDt;
      } else {
        // Smooth low-speed reverse gear
        const revAccel = 5.0 * Math.max(0.24, 1 - absFwd / Math.max(1, maxReverse));
        forwardSpeed += throttle * revAccel * clampedDt;
      }
    } else {
      // Authentic engine braking + free rolling resistance
      const engineBrake = absFwd > 3 ? 0.68 : 0.95;
      forwardSpeed -= Math.sign(forwardSpeed) * (aeroDrag + rollingRes + engineBrake) * clampedDt;
      if (Math.abs(forwardSpeed) < 0.12) forwardSpeed = 0;
    }

    forwardSpeed = Math.max(-maxReverse, Math.min(maxForward, forwardSpeed));

    // True Ackermann/bicycle wheelbase steering with speed-sensitive lock angle & tire slip
    const wheelbase = handling?.wheelbase ?? 2.8;
    const speedKmh = absFwd * 3.6;
    // Full ~31° wheel lock when parking, smoothly narrowing to ~6.5° at highway speed
    const maxWheelLockRad =
      (Math.max(6.5, 31.0 - speedKmh * 0.19) * Math.PI) / 180;
    const slipUndersteer =
      !input.brake && speedKmh > 65 ? Math.max(0.76, 1 - (speedKmh - 65) * 0.002) : 1.0;
    const wheelAngle =
      player.steerAngle *
      maxWheelLockRad *
      slipUndersteer *
      (input.brake && absFwd > 5 ? 1.32 : 1.0);

    if (absFwd > 0.08) {
      const bicycleTurnRate = (forwardSpeed / wheelbase) * Math.tan(wheelAngle);
      const clampedTurn = Math.max(-2.05, Math.min(2.05, bicycleTurnRate));
      player.heading = normalizeAngle(player.heading + clampedTurn * clampedDt);
    }

    // Tire lateral cornering stiffness: planted grip on dry tarmac, smooth slide when drifting
    const slipSpeed = Math.abs(lateralSpeed);
    const gripFactor =
      input.brake && absFwd > 5
        ? 2.25
        : input.boost && slipSpeed > 3.8
          ? 5.6
          : Math.max(6.8, 12.6 - speedRatio * 3.4);
    lateralSpeed *= Math.exp(-gripFactor * clampedDt);
    if (slipSpeed > 3.0) {
      // Scrub forward speed realistically while sliding sideways
      forwardSpeed *= Math.exp(-Math.min(0.45, slipSpeed * 0.05) * clampedDt);
    }

    const nfx = Math.cos(player.heading);
    const nfz = Math.sin(player.heading);
    const nrx = -nfz;
    const nrz = nfx;

    player.vx = nfx * forwardSpeed + nrx * lateralSpeed;
    player.vz = nfz * forwardSpeed + nrz * lateralSpeed;
    // Exact angular wheel roll matching ~0.40m real tire radius
    player.wheelSpin += (forwardSpeed * clampedDt) / 0.42;
  }

  // Sub-step integration so high speeds never tunnel through thin buildings
  const speed = Math.hypot(player.vx, player.vz);
  const subSteps = speed * clampedDt > 1.8 ? 2 : 1;
  const subDt = clampedDt / subSteps;
  let anyCollision = false;

  for (let s = 0; s < subSteps; s++) {
    player.x += player.vx * subDt;
    player.z += player.vz * subDt;
    if (resolveBuildingCollisions3D(world, player)) {
      anyCollision = true;
    }
  }

  player.speed = Math.hypot(player.vx, player.vz);
  player.colliding = anyCollision;
  player.stridePhase += player.speed * clampedDt * 0.52;
}
