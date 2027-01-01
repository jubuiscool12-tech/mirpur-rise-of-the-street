import * as THREE from 'three';
import type { ParkedFleetVehicle } from './drivableFleet';

export interface FirstPersonCockpitRig {
  root: THREE.Group;
  cabinLight: THREE.PointLight;
}

export function createFirstPersonCockpitRig(): FirstPersonCockpitRig {
  const root = new THREE.Group();
  root.visible = false;

  // Soft interior dome illumination only — zero custom meters, wheels, or added cabin geometry
  const cabinLight = new THREE.PointLight(0xfef3c7, 1.25, 4.2, 1.6);
  cabinLight.position.set(0.1, 1.85, 0);
  root.add(cabinLight);

  return {
    root,
    cabinLight,
  };
}

export function syncFirstPersonCockpit(
  cockpit: FirstPersonCockpitRig,
  activeVehicle: ParkedFleetVehicle | undefined,
  isFirstPerson: boolean
): void {
  if (!isFirstPerson || !activeVehicle || !activeVehicle.glbAttached) {
    cockpit.root.visible = false;
    return;
  }

  const eye = activeVehicle.cockpitInfo?.eye ??
    activeVehicle.firstPersonEye ?? { x: -0.18, y: 1.48, z: 0.36 };

  cockpit.root.visible = true;
  const roll = activeVehicle.bodyRoll ?? 0;
  const pitch = activeVehicle.bodyPitch ?? 0;
  const rollLift = Math.abs(roll) * 0.44;

  cockpit.root.rotation.order = 'YXZ';
  cockpit.root.position.set(activeVehicle.x, 0.084 + rollLift, activeVehicle.z);
  cockpit.root.rotation.y = -activeVehicle.heading;
  cockpit.root.rotation.x = roll;
  cockpit.root.rotation.z = pitch;

  cockpit.cabinLight.position.set(eye.x + 0.16, eye.y + 0.08, eye.z * 0.5);
}

export function disposeFirstPersonCockpitRig(_cockpit: FirstPersonCockpitRig): void {
  // No custom geometries or textures allocated
}
