import { Object3D, Quaternion, Vector3 } from 'three';

const _target = new Vector3();
const _effector = new Vector3();
const _joint = new Vector3();
const _toEffector = new Vector3();
const _toTarget = new Vector3();
const _q = new Quaternion();
const _parentQ = new Quaternion();
const _invParentQ = new Quaternion();

export interface IKOptions {
  /** Bone nodes from the end effector upward, e.g. [forearm, upperArm]. */
  chain: Object3D[];
  /** World-space point the effector should reach. */
  target: Vector3;
  /** Node whose world position is being dragged onto the target. */
  effector: Object3D;
  /** Local offset of the effector point inside `effector`. */
  effectorOffset?: Vector3;
  iterations?: number;
  /** Called after every joint tweak so bone limits stay respected. */
  onJointChanged?: (node: Object3D) => void;
}

/**
 * Cyclic-coordinate-descent IK. Each pass walks from the joint nearest the
 * effector up to the root of the chain, rotating one joint at a time so the
 * effector swings toward the target — the same thing your hand does to the
 * elbow and shoulder when you drag a doll's wrist.
 */
export function solveIK({
  chain,
  target,
  effector,
  effectorOffset,
  iterations = 12,
  onJointChanged,
}: IKOptions): void {
  if (!chain.length) return;
  const root = chain[chain.length - 1].parent ?? chain[chain.length - 1];
  root.updateMatrixWorld(true);

  for (let pass = 0; pass < iterations; pass++) {
    let moved = false;
    for (const node of chain) {
      effector.updateMatrixWorld(true);
      _effector.copy(effectorOffset ?? new Vector3()).applyMatrix4(effector.matrixWorld);
      _target.copy(target);
      node.getWorldPosition(_joint);

      _toEffector.subVectors(_effector, _joint);
      _toTarget.subVectors(_target, _joint);
      if (_toEffector.lengthSq() < 1e-8 || _toTarget.lengthSq() < 1e-8) continue;
      _toEffector.normalize();
      _toTarget.normalize();

      const dot = Math.min(1, Math.max(-1, _toEffector.dot(_toTarget)));
      if (dot > 0.99999) continue;

      _q.setFromUnitVectors(_toEffector, _toTarget);
      node.parent?.getWorldQuaternion(_parentQ);
      _invParentQ.copy(_parentQ).invert();
      // localNew = (parent⁻¹ · q · parent) · localOld
      node.quaternion.premultiply(_parentQ).premultiply(_q).premultiply(_invParentQ);
      node.quaternion.normalize();
      onJointChanged?.(node);
      node.updateMatrixWorld(true);
      moved = true;
    }
    if (!moved) break;

    effector.updateMatrixWorld(true);
    _effector.copy(effectorOffset ?? new Vector3()).applyMatrix4(effector.matrixWorld);
    if (_effector.distanceToSquared(target) < 1e-6) break;
  }
}
