import {
  BackSide,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  ConeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import type { AnimalEntity, Vec3 } from '../types';
import { materials } from '../scene/materials';
import { buildRest, type BoneDef, type RestInfo } from './bones';
import { anglesToQuat, clampAngles, quatToAngles, roundVec } from './angles';
import { animalBones, ANIMAL_POSE_BY_ID, SPECIES } from './animals';
import { solveIK } from './ik';
import type { JointHandle } from './Figure';

const outlineMaterial = new MeshBasicMaterial({ color: 0x10141a, side: BackSide });
outlineMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <begin_vertex>',
    '#include <begin_vertex>\n\ttransformed += normalize(objectNormal) * 0.015;',
  );
};

const _v1 = new Vector3();
const _v2 = new Vector3();
const _q = new Quaternion();
const D = Math.PI / 180;

/** Quadrupeds and birds: same ball-joint machinery as the human figure. */
export class Animal {
  readonly object = new Group();
  readonly nodes = new Map<string, Object3D>();
  readonly handles: JointHandle[] = [];
  readonly bones: BoneDef[];
  readonly byName: Record<string, BoneDef>;

  private readonly rest: Map<string, RestInfo>;
  private readonly angles = new Map<string, Vec3>();
  private readonly geometries: BufferGeometry[] = [];
  private readonly meshes: Mesh[] = [];
  private airborne = false;

  limitsEnabled = true;
  id: string;
  species: AnimalEntity['species'];

  constructor(spec: AnimalEntity) {
    this.id = spec.id;
    this.species = spec.species;
    this.bones = animalBones(spec.species);
    this.byName = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    this.rest = buildRest(this.bones, SPECIES[spec.species].height);
    this.object.name = spec.id;
    this.object.userData.entityId = spec.id;
    this.construct();
    this.applySpec(spec);
  }

  private construct(): void {
    const p = SPECIES[this.species];
    for (const def of this.bones) {
      const rest = this.rest.get(def.name)!;
      const node = new Object3D();
      node.name = def.name;
      node.userData.bone = def.name;
      node.position.copy(def.parent ? rest.offset : new Vector3(0, p.height, -p.bodyLen * 0.45));
      node.quaternion.copy(rest.local);
      (def.parent ? this.nodes.get(def.parent)! : this.object).add(node);
      this.nodes.set(def.name, node);
      this.addBoneMesh(node, def);
      this.addHandle(node, def);
      this.angles.set(def.name, [0, 0, 0]);
    }
  }

  private addBoneMesh(node: Object3D, def: BoneDef): void {
    const r = def.radius;
    let geo: BufferGeometry;
    let pos = new Vector3(0, def.len / 2, 0);
    let scale = new Vector3(1, 1, 1);

    switch (def.mesh) {
      case 'body':
        // Narrower across than tall, so the barrel reads as a ribcage.
        geo = new CapsuleGeometry(r, Math.max(def.len - r * 1.3, 0.02), 6, 20);
        scale = new Vector3(0.78, 1, 1);
        break;
      case 'head':
        geo = new SphereGeometry(r, 20, 14);
        pos = new Vector3(0, def.len * 0.42, 0);
        scale = new Vector3(1, def.len / (r * 2.4), 1);
        break;
      case 'snout':
      case 'ear':
        geo = new ConeGeometry(r, def.len, 12);
        break;
      case 'paw':
        geo = new BoxGeometry(r * 1.5, def.len, r * 1.1);
        pos = new Vector3(0, def.len * 0.45, 0);
        break;
      case 'wing':
        geo = new CapsuleGeometry(r, Math.max(def.len - r * 2, 0.02), 4, 12);
        scale = new Vector3(1, 1, 0.22);
        break;
      case 'tail':
        geo = new CapsuleGeometry(r, Math.max(def.len - r * 2, 0.02), 4, 12);
        break;
      default:
        geo = new CapsuleGeometry(r, Math.max(def.len - r * 2, 0.02), 4, 14);
    }

    const mesh = new Mesh(geo, materials.materialFor('body'));
    mesh.position.copy(pos);
    mesh.scale.copy(scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.entityId = this.id;
    mesh.userData.bone = def.name;
    node.add(mesh);
    materials.register(mesh, 'body');
    this.geometries.push(geo);
    this.meshes.push(mesh);

    const outline = new Mesh(geo, outlineMaterial);
    outline.position.copy(pos);
    outline.scale.copy(scale);
    outline.visible = materials.style === 'line';
    outline.userData.ignoreRaycast = true;
    node.add(outline);
    materials.register(outline, 'outline');
    this.meshes.push(outline);

    if (def.ball > 0) {
      const ballGeo = new SphereGeometry(def.ball, 12, 10);
      const ball = new Mesh(ballGeo, materials.materialFor('joint'));
      ball.castShadow = true;
      ball.userData.entityId = this.id;
      ball.userData.bone = def.name;
      node.add(ball);
      materials.register(ball, 'joint');
      this.geometries.push(ballGeo);
      this.meshes.push(ball);
    }
  }

  private addHandle(node: Object3D, def: BoneDef): void {
    const size = Math.max(0.014, SPECIES[this.species].height * 0.04);
    const geo = new SphereGeometry(size, 10, 8);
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
    const def = this.byName[bone];
    const node = this.nodes.get(bone);
    if (!def || !node) return;
    const a = this.limitsEnabled ? clampAngles(def, angles) : angles;
    this.angles.set(bone, a);
    node.quaternion.copy(this.rest.get(bone)!.local).multiply(anglesToQuat(a, def.side));
  }

  getJoint(bone: string): Vec3 {
    return [...(this.angles.get(bone) ?? [0, 0, 0])] as Vec3;
  }

  syncJointFromNode(bone: string): Vec3 {
    const def = this.byName[bone];
    const node = this.nodes.get(bone);
    if (!def || !node) return [0, 0, 0];
    _q.copy(this.rest.get(bone)!.local).invert().multiply(node.quaternion);
    let a = roundVec(quatToAngles(_q, def.side));
    if (this.limitsEnabled) {
      const clamped = clampAngles(def, a);
      if (clamped.some((v, i) => v !== a[i])) {
        a = clamped;
        node.quaternion.copy(this.rest.get(bone)!.local).multiply(anglesToQuat(a, def.side));
      }
    }
    this.angles.set(bone, a);
    return a;
  }

  resetPose(): void {
    for (const def of this.bones) this.setJoint(def.name, [0, 0, 0]);
  }

  applySpec(spec: AnimalEntity): void {
    this.id = spec.id;
    this.object.userData.entityId = spec.id;
    this.object.position.set(...spec.position);
    this.object.rotation.set(spec.rotation[0] * D, spec.rotation[1] * D, spec.rotation[2] * D);
    this.object.scale.setScalar(spec.scale ?? 1);
    this.object.visible = spec.visible !== false;

    this.resetPose();
    this.airborne = false;
    const pose = spec.pose ? ANIMAL_POSE_BY_ID[spec.pose] : undefined;
    if (pose) {
      for (const [bone, angles] of Object.entries(pose.joints)) this.setJoint(bone, angles as Vec3);
      this.airborne = pose.airborne === true;
      if (pose.root?.rotation) {
        this.object.rotation.set(pose.root.rotation[0] * D, pose.root.rotation[1] * D, pose.root.rotation[2] * D);
      }
      if (pose.root?.position) this.object.position.set(...pose.root.position);
    }
    if (spec.joints) {
      for (const [bone, angles] of Object.entries(spec.joints)) this.setJoint(bone, angles as Vec3);
    }
  }

  toSpec(base: AnimalEntity): AnimalEntity {
    const joints: Record<string, Vec3> = {};
    for (const def of this.bones) {
      const a = this.getJoint(def.name);
      if (a[0] || a[1] || a[2]) joints[def.name] = a;
    }
    return {
      ...base,
      kind: 'animal',
      species: this.species,
      pose: undefined,
      joints,
      position: [this.object.position.x, this.object.position.y, this.object.position.z],
      rotation: [
        (this.object.rotation.x * 180) / Math.PI,
        (this.object.rotation.y * 180) / Math.PI,
        (this.object.rotation.z * 180) / Math.PI,
      ],
      scale: this.object.scale.x,
      visible: this.object.visible,
    };
  }

  dragTo(bone: string, kind: 'joint' | 'tip', target: Vector3): void {
    const def = this.byName[bone];
    const node = this.nodes.get(bone);
    if (!def || !node) return;
    const names: string[] = kind === 'tip' ? [bone] : [];
    let cursor: BoneDef | undefined = def;
    for (let i = 0; i < 2 && cursor?.parent; i++) {
      cursor = this.byName[cursor.parent];
      if (!cursor || !cursor.parent) break;
      names.push(cursor.name);
    }
    const chain = names.map((n) => this.nodes.get(n)!).filter(Boolean);
    if (!chain.length) return;
    solveIK({
      chain,
      target,
      effector: node,
      effectorOffset: kind === 'tip' ? new Vector3(0, def.len, 0) : new Vector3(),
      iterations: 8,
      onJointChanged: (n) => {
        const name = n.userData.bone as string;
        if (name) this.syncJointFromNode(name);
      },
    });
    for (const name of names) this.syncJointFromNode(name);
  }

  node(bone: string): Object3D | undefined {
    return this.nodes.get(bone);
  }

  worldJointPosition(bone: string, kind: 'joint' | 'tip', out = new Vector3()): Vector3 {
    const node = this.nodes.get(bone);
    const def = this.byName[bone];
    if (!node || !def) return out;
    node.updateMatrixWorld(true);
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

  groundSnap(targetY = 0): void {
    if (this.airborne) return;
    this.object.updateMatrixWorld(true);
    const scale = this.object.scale.x;
    let minY = Infinity;
    for (const def of this.bones) {
      const node = this.nodes.get(def.name)!;
      const r = (def.mesh === 'paw' ? def.radius * 0.7 : def.radius) * scale;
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
