import {
  Bone,
  Box3,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  Object3D,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  Vector3,
} from 'three';
import type { HumanBuild, HumanEntity, Vec3 } from '../types';
import { materials } from '../scene/materials';
import {
  BONE_BY_NAME,
  buildRest,
  HIP_HEIGHT,
  HUMAN_BONES,
  IK_CHAINS,
  type BoneDef,
  type RestInfo,
} from './bones';
import { anglesToQuat, clampAngles, quatToAngles, roundVec } from './angles';
import { findPose } from './poses';
import { handJoints } from './handPoses';
import { solveIK } from './ik';
import { humanBlobs, humanProfiles } from './mesh/anatomy';
import { buildSkinGeometry } from './mesh/skinBuilder';

const REST: Map<string, RestInfo> = buildRest();
const BONE_ORDER = HUMAN_BONES.map((b) => b.name);
const BONE_INDEX = new Map(BONE_ORDER.map((name, i) => [name, i]));
const BONE_LENGTH = new Map(HUMAN_BONES.map((b) => [b.name, b.len]));

/** Rest world matrices, composed once — the skin is generated against these. */
const REST_MATRICES: Map<string, Matrix4> = (() => {
  const out = new Map<string, Matrix4>();
  const scale = new Vector3(1, 1, 1);
  for (const def of HUMAN_BONES) {
    const rest = REST.get(def.name)!;
    const local = new Matrix4().compose(
      def.parent ? rest.offset : new Vector3(0, HIP_HEIGHT, 0),
      rest.local,
      scale,
    );
    const parent = def.parent ? out.get(def.parent) : undefined;
    out.set(def.name, parent ? new Matrix4().multiplyMatrices(parent, local) : local);
  }
  return out;
})();

interface BuildPreset {
  girth: number;
  scale: number;
}

const BUILDS: Record<HumanBuild, BuildPreset> = {
  average: { girth: 1, scale: 1 },
  slim: { girth: 0.86, scale: 1.02 },
  muscular: { girth: 1.2, scale: 1.01 },
  heavy: { girth: 1.48, scale: 0.99 },
  child: { girth: 0.94, scale: 0.68 },
};

/** One geometry per body type, shared by every figure that uses it. */
const GEOMETRY_CACHE = new Map<HumanBuild, BufferGeometry>();

function geometryFor(build: HumanBuild): BufferGeometry {
  const cached = GEOMETRY_CACHE.get(build);
  if (cached) return cached;
  const geometry = buildSkinGeometry({
    profiles: humanProfiles(),
    blobs: humanBlobs(),
    restMatrices: REST_MATRICES,
    boneIndex: BONE_INDEX,
    boneLength: BONE_LENGTH,
    girth: (BUILDS[build] ?? BUILDS.average).girth,
  });
  GEOMETRY_CACHE.set(build, geometry);
  return geometry;
}

const _v1 = new Vector3();
const _v2 = new Vector3();
const _q = new Quaternion();

export interface JointHandle {
  mesh: Mesh;
  bone: string;
  /** 'joint' rotates the bone, 'tip' drags the end of a limb with IK. */
  kind: 'joint' | 'tip';
  finger?: 'R' | 'L';
}

/**
 * A poseable figure: one continuous skinned body over a 49-bone skeleton
 * (including five fingers per hand), click targets on every joint, and an IK
 * solver behind the hands and feet so a limb can be dragged where you want it.
 */
export class Figure {
  readonly object = new Group();
  readonly nodes = new Map<string, Bone>();
  readonly handles: JointHandle[] = [];

  private readonly angles = new Map<string, Vec3>();
  private readonly ownedGeometries: BufferGeometry[] = [];
  private readonly meshes: Mesh[] = [];
  private skeleton!: Skeleton;
  private skin!: SkinnedMesh;
  private outline!: SkinnedMesh;
  private build: HumanBuild = 'average';
  private airborne = false;
  private fingerSide: 'R' | 'L' | null = null;
  private handsVisible = true;

  limitsEnabled = true;
  id: string;
  hands: { R: string; L: string } = { R: 'relaxed', L: 'relaxed' };

  constructor(spec: HumanEntity) {
    this.id = spec.id;
    this.object.name = spec.id;
    this.object.userData.entityId = spec.id;
    this.build = spec.build ?? 'average';
    this.construct();
    this.applySpec(spec);
  }

  // ---- construction ----------------------------------------------------
  private construct(): void {
    const preset = BUILDS[this.build] ?? BUILDS.average;

    for (const def of HUMAN_BONES) {
      const rest = REST.get(def.name)!;
      const bone = new Bone();
      bone.name = def.name;
      bone.userData.bone = def.name;
      bone.userData.entityId = this.id;
      bone.position.copy(def.parent ? rest.offset : new Vector3(0, HIP_HEIGHT, 0));
      bone.quaternion.copy(rest.local);
      (def.parent ? this.nodes.get(def.parent)! : this.object).add(bone);
      this.nodes.set(def.name, bone);
      this.angles.set(def.name, [0, 0, 0]);
      this.addHandle(bone, def, preset);
    }

    this.object.updateMatrixWorld(true);
    this.skeleton = new Skeleton(BONE_ORDER.map((name) => this.nodes.get(name)!));

    const geometry = geometryFor(this.build);
    this.skin = new SkinnedMesh(geometry, materials.materialFor('body'));
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;
    this.skin.frustumCulled = false;
    this.skin.userData.entityId = this.id;
    this.object.add(this.skin);
    this.skin.bind(this.skeleton);
    materials.register(this.skin, 'body');
    this.meshes.push(this.skin);

    this.outline = new SkinnedMesh(geometry, materials.outline);
    this.outline.frustumCulled = false;
    this.outline.visible = materials.style === 'line';
    this.outline.userData.ignoreRaycast = true;
    this.object.add(this.outline);
    this.outline.bind(this.skeleton);
    materials.register(this.outline, 'outline');
    this.meshes.push(this.outline);

    this.object.scale.setScalar(preset.scale);
  }

  private addHandle(bone: Bone, def: BoneDef, preset: BuildPreset): void {
    const size = (def.minor ? 0.011 : 0.023) / preset.scale;
    const geo = new SphereGeometry(size, def.minor ? 8 : 12, def.minor ? 6 : 10);
    this.ownedGeometries.push(geo);

    const joint = new Mesh(geo, materials.handle);
    joint.renderOrder = 999;
    joint.userData = { entityId: this.id, bone: def.name, handle: 'joint' };
    joint.visible = !def.minor;
    bone.add(joint);
    this.handles.push({
      mesh: joint,
      bone: def.name,
      kind: 'joint',
      finger: def.minor ? (def.side === 'L' ? 'L' : 'R') : undefined,
    });
    this.meshes.push(joint);

    if (def.tipHandle) {
      const tip = new Mesh(geo, materials.handle);
      tip.position.set(0, def.len, 0);
      tip.renderOrder = 999;
      tip.userData = { entityId: this.id, bone: def.name, handle: 'tip' };
      bone.add(tip);
      this.handles.push({ mesh: tip, bone: def.name, kind: 'tip' });
      this.meshes.push(tip);
    }
  }

  // ---- posing ----------------------------------------------------------
  setJoint(bone: string, angles: Vec3): void {
    const def = BONE_BY_NAME[bone];
    const node = this.nodes.get(bone);
    if (!def || !node) return;
    const a = this.limitsEnabled ? clampAngles(def, angles) : angles;
    this.angles.set(bone, a);
    node.quaternion.copy(REST.get(bone)!.local).multiply(anglesToQuat(a, def.side));
  }

  getJoint(bone: string): Vec3 {
    return [...(this.angles.get(bone) ?? [0, 0, 0])] as Vec3;
  }

  /** Reads a bone's angles back out of the object graph (after IK or a gizmo). */
  syncJointFromNode(bone: string): Vec3 {
    const def = BONE_BY_NAME[bone];
    const node = this.nodes.get(bone);
    if (!def || !node) return [0, 0, 0];
    _q.copy(REST.get(bone)!.local).invert().multiply(node.quaternion);
    let a = roundVec(quatToAngles(_q, def.side));
    if (this.limitsEnabled) {
      const clamped = clampAngles(def, a);
      if (clamped[0] !== a[0] || clamped[1] !== a[1] || clamped[2] !== a[2]) {
        a = clamped;
        node.quaternion.copy(REST.get(bone)!.local).multiply(anglesToQuat(a, def.side));
      }
    }
    this.angles.set(bone, a);
    return a;
  }

  resetPose(): void {
    for (const def of HUMAN_BONES) this.setJoint(def.name, [0, 0, 0]);
    this.applyHandPose('R', this.hands.R);
    this.applyHandPose('L', this.hands.L);
  }

  applyHandPose(side: 'R' | 'L', poseId: string): void {
    this.hands[side] = poseId;
    for (const [bone, angles] of Object.entries(handJoints(poseId, side))) {
      this.setJoint(bone, angles);
    }
  }

  /** Copies every bone's angles from one side onto the other. */
  mirrorPose(from: 'L' | 'R'): void {
    const to = from === 'L' ? 'R' : 'L';
    for (const def of HUMAN_BONES) {
      if (def.side !== from) continue;
      const other = def.name.replace(new RegExp(`${from}(\\d?)$`), `${to}$1`);
      if (BONE_BY_NAME[other]) this.setJoint(other, this.getJoint(def.name));
    }
    this.hands[to] = this.hands[from];
  }

  applyPose(poseId: string): void {
    const pose = findPose(poseId);
    if (!pose) return;
    this.resetPose();
    for (const [bone, angles] of Object.entries(pose.joints)) this.setJoint(bone, angles as Vec3);
    if (pose.hands) {
      this.applyHandPose('R', pose.hands.R ?? this.hands.R);
      this.applyHandPose('L', pose.hands.L ?? this.hands.L);
    }
    this.airborne = pose.airborne === true;
    if (pose.root?.rotation) {
      this.object.rotation.set(
        (pose.root.rotation[0] * Math.PI) / 180,
        (pose.root.rotation[1] * Math.PI) / 180,
        (pose.root.rotation[2] * Math.PI) / 180,
      );
    }
    if (pose.root?.position) this.object.position.set(...pose.root.position);
  }

  applySpec(spec: HumanEntity): void {
    this.id = spec.id;
    this.object.userData.entityId = spec.id;
    this.object.position.set(...spec.position);
    this.object.rotation.set(
      (spec.rotation[0] * Math.PI) / 180,
      (spec.rotation[1] * Math.PI) / 180,
      (spec.rotation[2] * Math.PI) / 180,
    );
    const preset = BUILDS[spec.build ?? this.build] ?? BUILDS.average;
    this.object.scale.setScalar(preset.scale * (spec.scale ?? 1));
    this.object.visible = spec.visible !== false;

    const pose = spec.pose ? findPose(spec.pose) : undefined;
    this.hands = {
      R: spec.hands?.R ?? pose?.hands?.R ?? 'relaxed',
      L: spec.hands?.L ?? pose?.hands?.L ?? 'relaxed',
    };
    this.resetPose();
    this.airborne = false;
    if (pose) {
      for (const [bone, angles] of Object.entries(pose.joints)) this.setJoint(bone, angles as Vec3);
      this.airborne = pose.airborne === true;
    }
    if (spec.joints) {
      for (const [bone, angles] of Object.entries(spec.joints)) this.setJoint(bone, angles as Vec3);
    }
  }

  /** Writes the current state back into a serialisable entity. */
  toSpec(base: HumanEntity): HumanEntity {
    const joints: Record<string, Vec3> = {};
    for (const def of HUMAN_BONES) {
      const a = this.getJoint(def.name);
      if (a[0] || a[1] || a[2]) joints[def.name] = a;
    }
    return {
      ...base,
      kind: 'human',
      build: this.build,
      pose: undefined,
      hands: { ...this.hands },
      joints,
      position: [this.object.position.x, this.object.position.y, this.object.position.z],
      rotation: [
        (this.object.rotation.x * 180) / Math.PI,
        (this.object.rotation.y * 180) / Math.PI,
        (this.object.rotation.z * 180) / Math.PI,
      ],
      visible: this.object.visible,
    };
  }

  // ---- IK --------------------------------------------------------------
  /** Drags a hand/foot tip (or any joint) toward a world-space point. */
  dragTo(bone: string, kind: 'joint' | 'tip', target: Vector3): void {
    const def = BONE_BY_NAME[bone];
    const node = this.nodes.get(bone);
    if (!def || !node) return;

    let chainNames: string[];
    if (kind === 'tip') {
      chainNames = [bone, ...(IK_CHAINS[bone] ?? [])];
    } else if (IK_CHAINS[bone]) {
      // Wrists and ankles drag the whole limb.
      chainNames = IK_CHAINS[bone];
    } else {
      // Any other joint swings on its parent (and grandparent) instead.
      chainNames = [];
      let cursor: BoneDef | undefined = def;
      for (let i = 0; i < 2 && cursor?.parent; i++) {
        const parent: BoneDef | undefined = BONE_BY_NAME[cursor.parent];
        if (!parent || !parent.parent) break;
        chainNames.push(parent.name);
        cursor = parent;
      }
    }
    const chain = chainNames.map((n) => this.nodes.get(n)!).filter(Boolean);
    if (!chain.length) return;

    solveIK({
      chain,
      target,
      effector: node,
      effectorOffset: kind === 'tip' ? new Vector3(0, def.len, 0) : new Vector3(),
      iterations: 10,
      onJointChanged: (n) => {
        const name = n.userData.bone as string;
        if (name) this.syncJointFromNode(name);
      },
    });
    for (const name of chainNames) this.syncJointFromNode(name);
  }

  // ---- helpers ---------------------------------------------------------
  node(bone: string): Object3D | undefined {
    return this.nodes.get(bone);
  }

  worldJointPosition(bone: string, kind: 'joint' | 'tip', out = new Vector3()): Vector3 {
    const node = this.nodes.get(bone);
    if (!node) return out;
    node.updateMatrixWorld(true);
    const def = BONE_BY_NAME[bone];
    return out.set(0, kind === 'tip' ? def.len : 0, 0).applyMatrix4(node.matrixWorld);
  }

  setHandlesVisible(visible: boolean): void {
    this.handsVisible = visible;
    for (const h of this.handles) {
      h.mesh.visible = visible && (!h.finger || h.finger === this.fingerSide);
    }
  }

  /** Finger handles are only shown for the hand currently being worked on. */
  setFingerHandles(side: 'R' | 'L' | null): void {
    this.fingerSide = side;
    this.setHandlesVisible(this.handsVisible);
  }

  highlight(bone: string | null, kind: 'joint' | 'tip' | null): void {
    for (const h of this.handles) {
      h.mesh.material = h.bone === bone && h.kind === kind ? materials.handleActive : materials.handle;
    }
  }

  /** Drops the figure until its lowest point rests on `targetY`. */
  groundSnap(targetY = 0): void {
    if (this.airborne) return;
    this.object.updateMatrixWorld(true);
    const scale = this.object.scale.x;
    let minY = Infinity;
    for (const def of HUMAN_BONES) {
      if (def.minor) continue;
      const node = this.nodes.get(def.name)!;
      const r = (def.mesh === 'foot' ? def.radius * 0.55 : def.radius * 0.85) * scale;
      node.getWorldPosition(_v1);
      _v2.set(0, def.len, 0).applyMatrix4(node.matrixWorld);
      minY = Math.min(minY, _v1.y - r, _v2.y - r);
    }
    if (Number.isFinite(minY)) this.object.position.y += targetY - minY;
  }

  boundingBox(target = new Box3()): Box3 {
    target.makeEmpty();
    this.object.updateMatrixWorld(true);
    const scale = this.object.scale.x;
    for (const def of HUMAN_BONES) {
      const node = this.nodes.get(def.name)!;
      const r = def.radius * scale;
      node.getWorldPosition(_v1);
      target.expandByPoint(_v1.clone().addScalar(r));
      target.expandByPoint(_v1.clone().addScalar(-r));
      _v2.set(0, def.len, 0).applyMatrix4(node.matrixWorld);
      target.expandByPoint(_v2.clone().addScalar(r));
      target.expandByPoint(_v2.clone().addScalar(-r));
    }
    return target;
  }

  dispose(): void {
    for (const mesh of this.meshes) materials.unregister(mesh);
    for (const geo of this.ownedGeometries) geo.dispose();
    this.skeleton.dispose();
    this.object.removeFromParent();
    this.nodes.clear();
    this.handles.length = 0;
  }
}
