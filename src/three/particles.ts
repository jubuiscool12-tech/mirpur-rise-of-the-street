import * as THREE from 'three';

const MAX_PARTICLES = 180;

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  gravity: number;
}

export interface ParticleRig {
  mesh: THREE.InstancedMesh;
  geo: THREE.BoxGeometry;
  mat: THREE.MeshBasicMaterial;
  slots: ParticleSlot[];
  cursor: number;
}

const _dummy = new THREE.Object3D();
const _col = new THREE.Color();

export function createParticleRig(): ParticleRig {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.9,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
  mesh.frustumCulled = false;

  const slots: ParticleSlot[] = [];
  _dummy.scale.set(0, 0, 0);
  _dummy.updateMatrix();
  _col.setHex(0xffffff);

  for (let i = 0; i < MAX_PARTICLES; i++) {
    slots.push({
      active: false,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 1,
      sizeStart: 0.2,
      sizeEnd: 0,
      gravity: 0,
    });
    mesh.setMatrixAt(i, _dummy.matrix);
    mesh.setColorAt(i, _col);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return { mesh, geo, mat, slots, cursor: 0 };
}

export function spawnParticleBurst(
  rig: ParticleRig | null,
  x: number,
  y: number,
  z: number,
  colorHex: number,
  count: number,
  options?: {
    speed?: number;
    upSpeed?: number;
    life?: number;
    sizeStart?: number;
    sizeEnd?: number;
    gravity?: number;
    spread?: number;
  }
): void {
  if (!rig) return;
  const speed = options?.speed ?? 6;
  const upSpeed = options?.upSpeed ?? 5;
  const life = options?.life ?? 0.55;
  const sizeStart = options?.sizeStart ?? 0.36;
  const sizeEnd = options?.sizeEnd ?? 0.03;
  const gravity = options?.gravity ?? 12;
  const spread = options?.spread ?? 0.35;

  _col.setHex(colorHex);

  for (let i = 0; i < count; i++) {
    const idx = rig.cursor;
    rig.cursor = (rig.cursor + 1) % MAX_PARTICLES;
    const s = rig.slots[idx];
    const angle = Math.random() * Math.PI * 2;
    const spd = (0.35 + Math.random() * 0.85) * speed;

    s.active = true;
    s.x = x + (Math.random() - 0.5) * spread;
    s.y = y + Math.random() * spread * 0.5;
    s.z = z + (Math.random() - 0.5) * spread;
    s.vx = Math.cos(angle) * spd;
    s.vy = (0.4 + Math.random() * 0.8) * upSpeed;
    s.vz = Math.sin(angle) * spd;
    s.age = 0;
    s.life = life * (0.75 + Math.random() * 0.5);
    s.sizeStart = sizeStart * (0.75 + Math.random() * 0.5);
    s.sizeEnd = sizeEnd;
    s.gravity = gravity;

    rig.mesh.setColorAt(idx, _col);
  }
  if (rig.mesh.instanceColor) rig.mesh.instanceColor.needsUpdate = true;
}

export function stepParticles(rig: ParticleRig | null, dt: number): void {
  if (!rig) return;
  const clampedDt = Math.min(dt, 0.05);
  let dirty = false;

  for (let i = 0; i < MAX_PARTICLES; i++) {
    const s = rig.slots[i];
    if (!s.active) continue;
    dirty = true;
    s.age += clampedDt;
    if (s.age >= s.life) {
      s.active = false;
      _dummy.position.set(0, -100, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      rig.mesh.setMatrixAt(i, _dummy.matrix);
      continue;
    }

    s.vy -= s.gravity * clampedDt;
    s.x += s.vx * clampedDt;
    s.y = Math.max(0.12, s.y + s.vy * clampedDt);
    s.z += s.vz * clampedDt;
    s.vx *= Math.exp(-2.2 * clampedDt);
    s.vz *= Math.exp(-2.2 * clampedDt);

    const t = s.age / s.life;
    const sz = s.sizeStart + (s.sizeEnd - s.sizeStart) * t;
    _dummy.position.set(s.x, s.y, s.z);
    _dummy.rotation.set(s.age * 4, s.age * 5, 0);
    _dummy.scale.setScalar(sz);
    _dummy.updateMatrix();
    rig.mesh.setMatrixAt(i, _dummy.matrix);
  }

  if (dirty) {
    rig.mesh.instanceMatrix.needsUpdate = true;
  }
}

export function disposeParticleRig(rig: ParticleRig): void {
  rig.geo.dispose();
  rig.mat.dispose();
}
