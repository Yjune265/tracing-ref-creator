import { Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../types';
import { mirrorSign, type BoneDef } from './bones';

const Y_AXIS = new Vector3(0, 1, 0);
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

/**
 * Ball joints use a swing/twist decomposition rather than Euler angles:
 *
 *   swing — a single rotation built from the (x, z) pair, so "45° forward and
 *           45° out" lands on the diagonal instead of gimbal-locking;
 *   twist — rotation about the bone's own axis (y), applied first so it stays
 *           a twist no matter where the limb is swung to.
 *
 * The result is what a wooden mannequin's socket actually does, and it round
 * trips: `quatToAngles(anglesToQuat(a)) === a`.
 */
export function anglesToQuat(angles: Vec3, side: BoneDef['side']): Quaternion {
  const m = mirrorSign(side);
  const v = new Vector3(angles[0] * DEG, 0, angles[2] * m * DEG);
  const swingAngle = v.length();
  const q = new Quaternion();
  if (swingAngle > 1e-9) q.setFromAxisAngle(v.divideScalar(swingAngle), swingAngle);
  const twist = new Quaternion().setFromAxisAngle(Y_AXIS, angles[1] * m * DEG);
  return q.multiply(twist);
}

export function quatToAngles(q: Quaternion, side: BoneDef['side']): Vec3 {
  const m = mirrorSign(side);
  const dir = Y_AXIS.clone().applyQuaternion(q);
  const swing = new Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize());

  let sw = swing.clone();
  if (sw.w < 0) sw.set(-sw.x, -sw.y, -sw.z, -sw.w);
  const angle = 2 * Math.acos(Math.min(1, Math.max(-1, sw.w)));
  const s = Math.sqrt(Math.max(0, 1 - sw.w * sw.w));
  let x = 0;
  let z = 0;
  if (s > 1e-6) {
    x = (sw.x / s) * angle;
    z = (sw.z / s) * angle;
  }

  const twist = swing.clone().invert().multiply(q);
  if (twist.w < 0) twist.set(-twist.x, -twist.y, -twist.z, -twist.w);
  const y = 2 * Math.atan2(twist.y, twist.w);

  return [x * RAD, y * RAD * m, z * RAD * m];
}

export function clampAngles(def: BoneDef, a: Vec3): Vec3 {
  const [minX, maxX, minY, maxY, minZ, maxZ] = def.limits;
  return [
    Math.min(maxX, Math.max(minX, a[0])),
    Math.min(maxY, Math.max(minY, a[1])),
    Math.min(maxZ, Math.max(minZ, a[2])),
  ];
}

export const round1 = (n: number): number => Math.round(n * 10) / 10;
export const roundVec = (v: Vec3): Vec3 => [round1(v[0]), round1(v[1]), round1(v[2])];
