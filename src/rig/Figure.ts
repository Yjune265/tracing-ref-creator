import {
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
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
import { solveIK } from './ik';

const REST: Map<string, RestInfo> = buildRest();

interface BuildPreset {
  girth: number;
  scale: number;
  head: number;
}

const BUILDS: Record<HumanBuild, BuildPreset> = {
  average: { girth: 1, scale: 1, head: 1 },
  slim: { girth: 0.84, scale: 1.02, head: 0.96 },
  muscular: { girth: 1.24, scale: 1.01, head: 0.94 },
  heavy: { girth: 1.5, scale: 0.99, head: 1.0 },
  child: { girth: 0.95, scale: 0.66, head: 1.3 },
};

const outlineMaterial = new MeshBasicMaterial({ color: 0x10141a, side: BackSide });
outlineMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\n\ttransformed += normalize(objectNormal) * 0.019;',
  );
};

const _v1 = new Vector3();
const _v2 = new Vector3();
const _q = new Quaternion();

export interface JointHandle {
  mesh: Mesh;
  bone: string;
  /** 'joint' rotates the bone, 'tip' drags the end of a limb with IK. */
  kind: 'joint' | 'tip';
}

/**
 * A poseable wooden-mannequin figure: a bone hierarchy of ball joints, capsule
 * limbs, click targets on every joint and an IK solver behind the hands and
 * feet so a limb can simply be dragged where you want it.
 */
export class Figure {
  readonly object = new Group();
  readonly nodes = new Map<string, Object3D>();
  readonly handles: JointHandle[] = [];

  private readonly angles = new Map<string, Vec3>();
  private readonly geometries: BufferGeometry[] = [];
  private readonly meshes: Mesh[] = [];
  private build: HumanBuild = 'average';
  private airborne = false;

  limitsEnabled = true;
  id: string;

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
      const node = new Object3D();
      node.name = def.name;
      node.userData.bone = def.name;
      node.position.copy(def.parent ? rest.offset : new Vector3(0, HIP_HEIGHT, 0));
      node.quaternion.copy(rest.local);

      const parent = def.parent ? this.nodes.get(def.parent) : undefined;
      (parent ?? this.object).add(node);
      this.nodes.set(def.name, node);

      this.addBoneMesh(node, def, preset);
      this.addHandles(node, def, preset);
      this.angles.set(def.name, [0, 0, 0]);
    }
    this.object.scale.setScalar(preset.scale);
  }

  private addBoneMesh(node: Object3D, def: BoneDef, preset: BuildPreset): void {
    const torsoLike = def.mesh === 'torso' || def.mesh === 'pelvis';
    const r = def.radius * (torsoLike ? preset.girth : 1 + (preset.girth - 1) * 0.55);

    let geometry: BufferGeometry;
    let position = new Vector3(0, def.len / 2, 0);
    let scale = new Vector3(1, 1, 1);

    switch (def.mesh) {
      case 'head':
        geometry = new SphereGeometry(def.radius * preset.head, 24, 18);
        position = new Vector3(0, def.len * 0.46, 0.004);
        scale = new Vector3(0.94, 1.2, 1.02);
        break;
      case 'foot':
        geometry = new BoxGeometry(r * 1.75, def.len, r * 1.15);
        position = new Vector3(0, def.len * 0.46, -r * 0.12);
        break;
      case 'hand':
        geometry = new BoxGeometry(r * 1.6, def.len, r * 0.8);
        break;
      case 'torso':
        geometry = new CapsuleGeometry(r, Math.max(def.len - r * 1.2, 0.02), 6, 20);
        scale = new Vector3(1.04, 1, 0.68);
        break;
      case 'pelvis':
        geometry = new CapsuleGeometry(r, Math.max(def.len - r * 1.1, 0.02), 6, 20);
        position = new Vector3(0, def.len * 0.42, 0);
        scale = new Vector3(1.02, 0.94, 0.72);
        break;
      default:
        geometry = new CapsuleGeometry(r, Math.max(def.len - r * 2, 0.02), 5, 16);
    }

    const mesh = new Mesh(geometry, materials.materialFor('body'));
    mesh.position.copy(position);
    mesh.scale.copy(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.entityId = this.id;
    mesh.userData.bone = def.name;
    node.add(mesh);
    materials.register(mesh, 'body');
    this.geometries.push(geometry);
    this.meshes.push(mesh);
    this.addOutline(node, geometry, position, scale);

    if (def.ball > 0) {
      const ballR = def.ball * (1 + (preset.girth - 1) * 0.4);
      const ballGeo = new SphereGeometry(ballR, 16, 12);
      const ball = new Mesh(ballGeo, materials.materialFor('joint'));
      ball.castShadow = true;
      ball.userData.entityId = this.id;
      ball.userData.bone = def.name;
      node.add(ball);
      materials.register(ball, 'joint');
      this.geometries.push(ballGeo);
      this.meshes.push(ball);
      this.addOutline(node, ballGeo, new Vector3(), new Vector3(1, 1, 1));
    }
  }

  private addOutline(node: Object3D, geometry: BufferGeometry, position: Vector3, scale: Vector3): void {
    const outline = new Mesh(geometry, outlineMaterial);
    outline.position.copy(position);
    outline.scale.copy(scale);
    outline.visible = materials.style === 'line';
    outline.userData.ignoreRaycast = true;
    node.add(outline);
    materials.register(outline, 'outline');
    this.meshes.push(outline);
  }

  private addHandles(node: Object3D, def: BoneDef, preset: BuildPreset): void {
    const size = 0.024 / preset.scale;
    const geo = new SphereGeometry(size, 12, 10);
    this.geometries.push(geo);

    const joint = new Mesh(geo, materials.handle);
    joint.renderOrder = 999;
    joint.userData = { entityId: this.id, bone: def.name, handle: 'joint' };
    node.add(joint);
    this.handles.push({ mesh: joint, bone: def.name, kind: 'joint' });
    this.meshes.push(joint);

    if (def.tipHandle) {
      const tip = new Mesh(geo, materials.handle);
      tip.position.set(0, def.len, 0);
      tip.renderOrder = 999;
      tip.userData = { entityId: this.id, bone: def.name, handle: 'tip' };
      node.add(tip);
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
  }

  /** Copies every left bone's angles onto its right counterpart (or vice versa). */
  mirrorPose(from: 'L' | 'R'): void {
    for (const def of HUMAN_BONES) {
      if (def.side !== from) continue;
      const other = `${def.name.slice(0, -1)}${from === 'L' ? 'R' : 'L'}`;
      if (BONE_BY_NAME[other]) this.setJoint(other, this.getJoint(def.name));
    }
  }

  applyPose(poseId: string): void {
    const pose = findPose(poseId);
    if (!pose) return;
    this.resetPose();
    for (const [bone, angles] of Object.entries(pose.joints)) {
      this.setJoint(bone, angles as Vec3);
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

    this.resetPose();
    this.airborne = false;
    if (spec.pose) {
      const pose = findPose(spec.pose);
      if (pose) {
        for (const [bone, angles] of Object.entries(pose.joints)) this.setJoint(bone, angles as Vec3);
        this.airborne = pose.airborne === true;
      }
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
    for (const h of this.handles) h.mesh.visible = visible;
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
      const node = this.nodes.get(def.name)!;
      const r = (def.mesh === 'foot' ? def.radius * 0.6 : def.radius) * scale;
      node.getWorldPosition(_v1);
      _v2.set(0, def.len, 0).applyMatrix4(node.matrixWorld);
      minY = Math.min(minY, _v1.y - r, _v2.y - r);
    }
    if (Number.isFinite(minY)) this.object.position.y += targetY - minY;
  }

  boundingBox(target = new Box3()): Box3 {
    return target.setFromObject(this.object);
  }

  dispose(): void {
    for (const mesh of this.meshes) materials.unregister(mesh);
    for (const geo of this.geometries) geo.dispose();
    this.object.removeFromParent();
    this.nodes.clear();
    this.handles.length = 0;
  }
}
