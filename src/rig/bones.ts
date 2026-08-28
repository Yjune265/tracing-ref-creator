import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Vec3 } from '../types';

/**
 * Rest-pose skeleton for the artist mannequin.
 *
 * Every bone is authored in *world rest space*: `dir` is the direction the bone
 * points when the figure stands relaxed, `len` is its length in metres and
 * `offset` (when present) is the joint position relative to the parent's own
 * base joint. From that we derive, per bone, a rest frame in which
 *
 *   local +Y = along the bone,
 *   local +Z = the figure's front (so +X rotation = flexion forward),
 *   local +X = the flexion axis.
 *
 * Pose angles are therefore anatomical and identical for mirrored limbs — the
 * runtime negates `y`/`z` for left-side bones (see `mirrorSign`).
 */

export type Side = 'C' | 'L' | 'R';
export type MeshStyle =
  | 'capsule' | 'torso' | 'pelvis' | 'head' | 'foot' | 'hand'
  | 'body' | 'ear' | 'wing' | 'paw' | 'snout' | 'tail';

export interface BoneDef {
  name: string;
  parent: string | null;
  side: Side;
  /** Rest direction in world space (normalised on load). */
  dir: Vec3;
  len: number;
  radius: number;
  mesh: MeshStyle;
  /** Ball-joint sphere radius at the base of the bone. 0 hides it. */
  ball: number;
  /** Joint position relative to the parent's base joint, world rest space. */
  offset?: Vec3;
  /**
   * 'parent' reads `dir`/`offset` in the parent bone's rest frame instead of
   * world space — much easier to author for fingers, which hang off a hand
   * that is itself rotated.
   */
  frame?: 'world' | 'parent';
  /** Hidden from the joint list; posed through hand presets instead. */
  minor?: boolean;
  /** Reference vector used to build the flexion axis (horizontal bones need one). */
  xRef?: Vec3;
  /** Pose-space limits in degrees: [minX, maxX, minY, maxY, minZ, maxZ]. */
  limits: [number, number, number, number, number, number];
  /** Shown in the joint list / handle tooltips. */
  label: string;
  /** Draggable IK handle sits at the *tip* of this bone. */
  tipHandle?: boolean;
}

const FREE: [number, number, number, number, number, number] = [-180, 180, -180, 180, -180, 180];

export const HUMAN_BONES: BoneDef[] = [
  { name: 'hips',  parent: null,    side: 'C', dir: [0, 1, 0], len: 0.10, radius: 0.118, mesh: 'pelvis', ball: 0,
    limits: FREE, label: '골반' },
  { name: 'spine', parent: 'hips',  side: 'C', dir: [0, 1, 0], len: 0.16, radius: 0.100, mesh: 'torso', ball: 0.085,
    limits: [-30, 40, -35, 35, -30, 30], label: '허리' },
  { name: 'chest', parent: 'spine', side: 'C', dir: [0, 1, 0], len: 0.20, radius: 0.115, mesh: 'torso', ball: 0.088,
    limits: [-25, 30, -35, 35, -25, 25], label: '가슴' },
  { name: 'neck',  parent: 'chest', side: 'C', dir: [0, 1, 0], len: 0.10, radius: 0.043, mesh: 'capsule', ball: 0.048,
    offset: [0, 0.20, -0.012], limits: [-35, 35, -45, 45, -30, 30], label: '목' },
  { name: 'head',  parent: 'neck',  side: 'C', dir: [0, 1, 0], len: 0.20, radius: 0.093, mesh: 'head', ball: 0.05,
    limits: [-40, 45, -70, 70, -35, 35], label: '머리', tipHandle: false },

  // ---- right arm -------------------------------------------------------
  { name: 'clavicleR', parent: 'chest', side: 'R', dir: [-1, 0.06, -0.02], len: 0.135, radius: 0.05, mesh: 'capsule', ball: 0.055,
    offset: [-0.032, 0.155, 0], xRef: [0, 1, 0], limits: [-22, 22, -20, 20, -18, 32], label: '오른 어깨(쇄골)' },
  { name: 'upperArmR', parent: 'clavicleR', side: 'R', dir: [-0.14, -0.985, -0.02], len: 0.285, radius: 0.054, mesh: 'capsule', ball: 0.062,
    limits: [-95, 175, -95, 95, -35, 175], label: '오른 위팔' },
  { name: 'forearmR', parent: 'upperArmR', side: 'R', dir: [-0.05, -0.997, 0.02], len: 0.265, radius: 0.044, mesh: 'capsule', ball: 0.05,
    limits: [-3, 150, -85, 85, -3, 3], label: '오른 아래팔' },
  { name: 'handR', parent: 'forearmR', side: 'R', dir: [-0.03, -0.998, 0.03], len: 0.095, radius: 0.038, mesh: 'hand', ball: 0.04,
    limits: [-70, 75, -25, 25, -30, 30], label: '오른손', tipHandle: true },

  // ---- left arm --------------------------------------------------------
  { name: 'clavicleL', parent: 'chest', side: 'L', dir: [1, 0.06, -0.02], len: 0.135, radius: 0.05, mesh: 'capsule', ball: 0.055,
    offset: [0.032, 0.155, 0], xRef: [0, -1, 0], limits: [-22, 22, -20, 20, -18, 32], label: '왼 어깨(쇄골)' },
  { name: 'upperArmL', parent: 'clavicleL', side: 'L', dir: [0.14, -0.985, -0.02], len: 0.285, radius: 0.054, mesh: 'capsule', ball: 0.062,
    limits: [-95, 175, -95, 95, -35, 175], label: '왼 위팔' },
  { name: 'forearmL', parent: 'upperArmL', side: 'L', dir: [0.05, -0.997, 0.02], len: 0.265, radius: 0.044, mesh: 'capsule', ball: 0.05,
    limits: [-3, 150, -85, 85, -3, 3], label: '왼 아래팔' },
  { name: 'handL', parent: 'forearmL', side: 'L', dir: [0.03, -0.998, 0.03], len: 0.095, radius: 0.038, mesh: 'hand', ball: 0.04,
    limits: [-70, 75, -25, 25, -30, 30], label: '왼손', tipHandle: true },

  // ---- right leg -------------------------------------------------------
  { name: 'thighR', parent: 'hips', side: 'R', dir: [0.02, -1, 0], len: 0.44, radius: 0.076, mesh: 'capsule', ball: 0.082,
    offset: [-0.088, -0.015, 0], limits: [-35, 130, -50, 50, -35, 80], label: '오른 허벅지' },
  { name: 'shinR', parent: 'thighR', side: 'R', dir: [0, -1, 0.012], len: 0.43, radius: 0.056, mesh: 'capsule', ball: 0.062,
    limits: [-155, 2, -25, 25, -3, 3], label: '오른 정강이' },
  { name: 'footR', parent: 'shinR', side: 'R', dir: [0, -0.18, 0.984], len: 0.185, radius: 0.045, mesh: 'foot', ball: 0.05,
    limits: [-45, 40, -25, 25, -25, 25], label: '오른발', tipHandle: true },

  // ---- left leg --------------------------------------------------------
  { name: 'thighL', parent: 'hips', side: 'L', dir: [-0.02, -1, 0], len: 0.44, radius: 0.076, mesh: 'capsule', ball: 0.082,
    offset: [0.088, -0.015, 0], limits: [-35, 130, -50, 50, -35, 80], label: '왼 허벅지' },
  { name: 'shinL', parent: 'thighL', side: 'L', dir: [0, -1, 0.012], len: 0.43, radius: 0.056, mesh: 'capsule', ball: 0.062,
    limits: [-155, 2, -25, 25, -3, 3], label: '왼 정강이' },
  { name: 'footL', parent: 'shinL', side: 'L', dir: [0, -0.18, 0.984], len: 0.185, radius: 0.045, mesh: 'foot', ball: 0.05,
    limits: [-45, 40, -25, 25, -25, 25], label: '왼발', tipHandle: true },
];

/** Root joint height of the rest skeleton (hip pivot above the ground). */
export const HIP_HEIGHT = 0.95;

/**
 * Fingers, authored in the hand bone's own frame:
 *   +Y runs down the fingers, +Z is the thumb side, and the palm faces -X.
 * `xRef` puts the flexion axis across the knuckles so +x curls a finger into
 * the palm and +z spreads it, mirrored automatically on the left hand.
 */
const FINGERS: {
  name: string;
  label: string;
  base: Vec3;
  dir: Vec3;
  lengths: [number, number, number];
  radius: number;
}[] = [
  { name: 'thumb', label: '엄지', base: [-0.004, 0.024, 0.024], dir: [-0.46, 0.56, 0.69],
    lengths: [0.036, 0.030, 0.024], radius: 0.0125 },
  { name: 'index', label: '검지', base: [-0.001, 0.086, 0.025], dir: [-0.07, 0.99, 0.09],
    lengths: [0.042, 0.026, 0.020], radius: 0.0102 },
  { name: 'middle', label: '중지', base: [0.000, 0.092, 0.008], dir: [-0.06, 1, 0.02],
    lengths: [0.046, 0.029, 0.021], radius: 0.0104 },
  { name: 'ring', label: '약지', base: [0.001, 0.088, -0.009], dir: [-0.06, 0.99, -0.05],
    lengths: [0.042, 0.027, 0.020], radius: 0.0097 },
  { name: 'pinky', label: '새끼', base: [0.003, 0.079, -0.026], dir: [-0.07, 0.98, -0.14],
    lengths: [0.032, 0.021, 0.018], radius: 0.0085 },
];

const CURL: [number, number, number, number, number, number] = [-25, 110, -12, 12, -22, 22];
const CURL_TIP: [number, number, number, number, number, number] = [-10, 120, -6, 6, -6, 6];

function fingerBones(side: 'R' | 'L'): BoneDef[] {
  const bones: BoneDef[] = [];
  const tag = side === 'R' ? '오른' : '왼';
  for (const finger of FINGERS) {
    for (let i = 0; i < 3; i++) {
      const name = `${finger.name}${side}${i + 1}`;
      bones.push({
        name,
        parent: i === 0 ? `hand${side}` : `${finger.name}${side}${i}`,
        side,
        frame: 'parent',
        dir: i === 0 ? finger.dir : [0, 1, 0],
        offset: i === 0 ? finger.base : undefined,
        len: finger.lengths[i],
        radius: finger.radius * (1 - i * 0.13),
        mesh: 'capsule',
        ball: 0,
        xRef: [0, 0, side === 'R' ? 1 : -1],
        limits: i === 2 ? CURL_TIP : CURL,
        label: `${tag} ${finger.label}${i + 1}`,
        minor: true,
      });
    }
  }
  return bones;
}

export const FINGER_NAMES = FINGERS.map((f) => f.name);

HUMAN_BONES.push(...fingerBones('R'), ...fingerBones('L'));

export const BONE_BY_NAME: Record<string, BoneDef> = Object.fromEntries(
  HUMAN_BONES.map((b) => [b.name, b]),
);

/**
 * Bones whose y/z pose angles are negated so left and right mirror.
 * A figure facing +Z has its right side toward -X (right = forward × up), so
 * the right-hand bones are the mirrored ones.
 */
export function mirrorSign(side: Side): number {
  return side === 'R' ? -1 : 1;
}

/**
 * Rest frame for a bone direction: +Y along the bone, +Z toward the figure's
 * front, +X the flexion axis.
 */
export function restQuaternion(dir: Vector3, xRef?: Vec3): Quaternion {
  const y = dir.clone().normalize();
  let ref = xRef ? new Vector3(...xRef) : new Vector3(y.y >= 0 ? 1 : -1, 0, 0);
  if (Math.abs(y.dot(ref.clone().normalize())) > 0.94) {
    // Degenerate (bone parallel to the reference) — fall back to the world up axis.
    ref = new Vector3(0, y.z >= 0 ? -1 : 1, 0);
    if (Math.abs(y.dot(ref.clone().normalize())) > 0.94) ref = new Vector3(0, 0, 1);
  }
  const z = new Vector3().crossVectors(ref, y).normalize();
  const x = new Vector3().crossVectors(y, z).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

export interface RestInfo {
  /** Rest rotation relative to the parent bone. */
  local: Quaternion;
  /** Rest rotation in world space. */
  world: Quaternion;
  /** Bone base position relative to the parent's base, in the parent's frame. */
  offset: Vector3;
  /** Bone base position in world rest space. */
  worldPos: Vector3;
}

/** Resolves every bone's rest transform once, in parent-before-child order. */
export function buildRest(bones: BoneDef[] = HUMAN_BONES, rootHeight = HIP_HEIGHT): Map<string, RestInfo> {
  const rest = new Map<string, RestInfo>();
  const byName: Record<string, BoneDef> = Object.fromEntries(bones.map((b) => [b.name, b]));
  for (const b of bones) {
    const parent = b.parent ? rest.get(b.parent) : undefined;
    const parentDef = b.parent ? byName[b.parent] : undefined;
    const inParentFrame = b.frame === 'parent' && parent !== undefined;

    const dir = new Vector3(...b.dir).normalize();
    if (inParentFrame) dir.applyQuaternion(parent.world).normalize();
    const xRef: Vec3 | undefined = b.xRef;
    const world = restQuaternion(dir, xRef);

    let worldOffset: Vector3;
    if (b.offset) {
      worldOffset = new Vector3(...b.offset);
      if (inParentFrame) worldOffset.applyQuaternion(parent.world);
    } else if (parentDef && parent) {
      // Default: sit at the parent's tip. The parent's own +Y axis is its
      // direction by construction, so this works whichever frame it was
      // authored in.
      worldOffset = new Vector3(0, parentDef.len, 0).applyQuaternion(parent.world);
    } else {
      worldOffset = new Vector3(0, 0, 0);
    }

    const local = parent
      ? parent.world.clone().invert().multiply(world)
      : world.clone();
    const offset = parent
      ? worldOffset.clone().applyQuaternion(parent.world.clone().invert())
      : worldOffset.clone();
    const worldPos = parent ? parent.worldPos.clone().add(worldOffset) : new Vector3(0, rootHeight, 0);

    rest.set(b.name, { local, world, offset, worldPos });
  }
  return rest;
}

/** IK chains used when a tip handle is dragged: [effector, ...parents]. */
export const IK_CHAINS: Record<string, string[]> = {
  handR: ['forearmR', 'upperArmR'],
  handL: ['forearmL', 'upperArmL'],
  footR: ['shinR', 'thighR'],
  footL: ['shinL', 'thighL'],
};

export const HUMAN_GROUPS: { label: string; bones: string[] }[] = [
  { label: '몸통', bones: ['hips', 'spine', 'chest', 'neck', 'head'] },
  { label: '오른팔', bones: ['clavicleR', 'upperArmR', 'forearmR', 'handR'] },
  { label: '왼팔', bones: ['clavicleL', 'upperArmL', 'forearmL', 'handL'] },
  { label: '오른다리', bones: ['thighR', 'shinR', 'footR'] },
  { label: '왼다리', bones: ['thighL', 'shinL', 'footL'] },
];

/** Finger bones of one hand, grouped for the hand editor. */
export function fingerGroups(side: 'R' | 'L'): { label: string; bones: string[] }[] {
  return FINGERS.map((f) => ({
    label: f.label,
    bones: [1, 2, 3].map((i) => `${f.name}${side}${i}`),
  }));
}

export const MAIN_BONES = HUMAN_BONES.filter((b) => !b.minor).map((b) => b.name);

/** Left/right counterpart of a bone, for mirroring a pose. */
export function counterpart(name: string): string | null {
  if (name.endsWith('R')) return `${name.slice(0, -1)}L`;
  if (name.endsWith('L')) return `${name.slice(0, -1)}R`;
  return null;
}
