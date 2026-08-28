import {
  Box3,
  BoxHelper,
  Object3D,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
} from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Figure } from '../rig/Figure';
import { Animal } from '../rig/Animal';
import { Prop } from '../props/props';
import { SPECIES } from '../rig/animals';
import { PROP_LABELS } from '../props/props';
import { materials } from './materials';
import type { Viewport } from './Viewport';
import {
  emptyScene,
  isAnimal,
  isHuman,
  isProp,
  makeId,
  type Entity,
  type SceneSpec,
  type Vec3,
} from '../types';

export type EditorMode = 'orbit' | 'pose' | 'translate' | 'rotate' | 'scale';

/** Figures carry a build-dependent base scale on top of the entity scale. */
function figureBaseScale(view: EntityView): number {
  const spec = view.spec as { build?: string };
  const table: Record<string, number> = { average: 1, slim: 1.02, muscular: 1.01, heavy: 0.99, child: 0.66 };
  return table[spec.build ?? 'average'] ?? 1;
}

export interface EntityView {
  spec: Entity;
  figure?: Figure;
  animal?: Animal;
  prop?: Prop;
  object: Object3D;
}

export interface BoneSelection {
  bone: string;
  kind: 'joint' | 'tip';
}

const _pointer = new Vector2();
const _plane = new Plane();
const _hit = new Vector3();
const _normal = new Vector3();
const _world = new Vector3();

/**
 * Owns the scene contents and every direct-manipulation gesture: click to
 * select, drag a joint to pose a limb with IK, or move/rotate/scale a prop with
 * the gizmo.
 */
export class Editor {
  readonly views = new Map<string, EntityView>();
  readonly transform: TransformControls;

  mode: EditorMode = 'orbit';
  selectedId: string | null = null;
  selectedBone: BoneSelection | null = null;
  showHandles = true;
  limitsEnabled = true;
  /** Which hand's finger handles are currently exposed, if any. */
  fingerSide: 'R' | 'L' | null = null;

  onSceneChanged?: () => void;
  onSelectionChanged?: () => void;
  onJointChanged?: () => void;

  private readonly raycaster = new Raycaster();
  private readonly viewport: Viewport;
  private readonly canvas: HTMLCanvasElement;
  private readonly outline: BoxHelper;
  private dragging: { view: EntityView; bone: string; kind: 'joint' | 'tip' } | null = null;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private sceneTitle = '';
  private sceneNotes = '';

  constructor(viewport: Viewport, canvas: HTMLCanvasElement) {
    this.viewport = viewport;
    this.canvas = canvas;

    this.outline = new BoxHelper(new Object3D(), 0xffb454);
    this.outline.visible = false;
    (this.outline.material as { transparent: boolean; opacity: number }).transparent = true;
    (this.outline.material as { transparent: boolean; opacity: number }).opacity = 0.75;
    viewport.scene.add(this.outline);

    this.transform = new TransformControls(viewport.camera, canvas);
    this.transform.setSpace('local');
    this.transform.setSize(0.8);
    viewport.scene.add(this.transform.getHelper());
    this.transform.addEventListener('dragging-changed', (e) => {
      viewport.controls.enabled = !e.value;
      if (e.value) this.pushUndo();
      else this.commitTransform();
    });
    this.transform.addEventListener('objectChange', () => {
      this.syncTransform();
      viewport.invalidate();
    });

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // ---- scene contents --------------------------------------------------
  loadScene(spec: SceneSpec, mode: 'replace' | 'add' = 'replace'): void {
    this.pushUndo();
    if (mode === 'replace') this.clear(false);
    this.sceneTitle = spec.title ?? this.sceneTitle;
    this.sceneNotes = spec.notes ?? '';

    for (const entity of spec.entities) this.addEntity(entity, false);
    this.resolveAttachments();
    this.groundAll();

    if (spec.camera) {
      this.viewport.applyCameraSpec(spec.camera);
      this.viewport.fitIfNeeded(this.boundsOf(null), spec.camera);
    }
    this.select(spec.entities.find((e) => e.kind === 'human')?.id ?? spec.entities[0]?.id ?? null);
    this.onSceneChanged?.();
    this.viewport.invalidate();
  }

  addEntity(entity: Entity, notify = true): EntityView | null {
    const spec = { ...entity, id: entity.id || makeId() };
    let view: EntityView;

    if (isHuman(spec)) {
      const figure = new Figure(spec);
      figure.limitsEnabled = this.limitsEnabled;
      figure.setHandlesVisible(this.showHandles && !materials.isFlat());
      view = { spec, figure, object: figure.object };
    } else if (isAnimal(spec)) {
      const animal = new Animal(spec);
      animal.limitsEnabled = this.limitsEnabled;
      animal.setHandlesVisible(this.showHandles && !materials.isFlat());
      view = { spec, animal, object: animal.object };
    } else if (isProp(spec)) {
      const prop = new Prop(spec);
      view = { spec, prop, object: prop.object };
    } else {
      return null;
    }

    if (!spec.name) {
      spec.name = isHuman(spec) ? '인물'
        : isAnimal(spec) ? SPECIES[spec.species].label
        : PROP_LABELS[(spec as { shape: keyof typeof PROP_LABELS }).shape] ?? '사물';
    }
    this.viewport.root.add(view.object);
    this.views.set(spec.id, view);

    if (notify) {
      this.resolveAttachments();
      this.groundAll();
      this.onSceneChanged?.();
      this.viewport.invalidate();
    }
    return view;
  }

  /** Re-parents held props (a sword in a hand) onto their figure's bone. */
  private resolveAttachments(): void {
    for (const view of this.views.values()) {
      if (!view.prop) continue;
      const attach = (view.spec as { attach?: { entityId: string; bone: string } }).attach;
      if (!attach) {
        if (view.object.parent !== this.viewport.root) this.viewport.root.add(view.object);
        continue;
      }
      const host = this.views.get(attach.entityId);
      const node = host?.figure?.node(attach.bone) ?? host?.animal?.node(attach.bone);
      if (node) node.add(view.object);
      else this.viewport.root.add(view.object);
    }
  }

  private groundAll(): void {
    for (const view of this.views.values()) {
      const targetY = view.spec.groundY ?? 0;
      view.figure?.groundSnap(targetY);
      view.animal?.groundSnap(targetY);
    }
  }

  removeEntity(id: string): void {
    const view = this.views.get(id);
    if (!view) return;
    this.pushUndo();
    // Anything held by this entity goes with it.
    for (const [otherId, other] of [...this.views]) {
      const attach = (other.spec as { attach?: { entityId: string } }).attach;
      if (attach?.entityId === id) {
        other.prop?.dispose();
        this.views.delete(otherId);
      }
    }
    view.figure?.dispose();
    view.animal?.dispose();
    view.prop?.dispose();
    this.views.delete(id);
    if (this.selectedId === id) this.select(null);
    this.onSceneChanged?.();
    this.viewport.invalidate();
  }

  duplicate(id: string): void {
    const view = this.views.get(id);
    if (!view) return;
    const spec = structuredClone(this.readSpec(view)) as Entity;
    spec.id = makeId();
    spec.name = `${spec.name} 복사본`;
    spec.position = [spec.position[0] + 0.9, spec.position[1], spec.position[2]];
    delete (spec as { attach?: unknown }).attach;
    const created = this.addEntity(spec);
    if (created) this.select(created.spec.id);
  }

  clear(notify = true): void {
    if (notify) this.pushUndo();
    for (const view of this.views.values()) {
      view.figure?.dispose();
      view.animal?.dispose();
      view.prop?.dispose();
    }
    this.views.clear();
    this.select(null);
    if (notify) {
      this.onSceneChanged?.();
      this.viewport.invalidate();
    }
  }

  // ---- selection -------------------------------------------------------
  select(id: string | null, bone: BoneSelection | null = null): void {
    this.selectedId = id;
    this.selectedBone = bone;

    for (const view of this.views.values()) {
      const active = view.spec.id === id;
      view.figure?.highlight(active ? bone?.bone ?? null : null, active ? bone?.kind ?? null : null);
      view.animal?.highlight(active ? bone?.bone ?? null : null, active ? bone?.kind ?? null : null);
    }

    const view = id ? this.views.get(id) : null;
    if (view && (view.prop || !bone)) {
      this.outline.setFromObject(view.object);
      this.outline.visible = !materials.isFlat();
    } else {
      this.outline.visible = false;
    }

    this.updateGizmo();
    this.onSelectionChanged?.();
    this.viewport.invalidate();
  }

  get selected(): EntityView | null {
    return this.selectedId ? this.views.get(this.selectedId) ?? null : null;
  }

  setMode(mode: EditorMode): void {
    this.mode = mode;
    this.updateGizmo();
    this.viewport.invalidate();
  }

  private updateGizmo(): void {
    const view = this.selected;
    const gizmoMode = this.mode === 'translate' || this.mode === 'rotate' || this.mode === 'scale' ? this.mode : null;
    if (!view || !gizmoMode) {
      this.transform.detach();
      return;
    }
    this.transform.camera = this.viewport.camera;
    this.transform.setMode(gizmoMode);

    // Rotating a selected joint turns that ball joint; anything else moves the whole entity.
    const boneNode = this.selectedBone && gizmoMode === 'rotate'
      ? view.figure?.node(this.selectedBone.bone) ?? view.animal?.node(this.selectedBone.bone)
      : undefined;
    if (boneNode) {
      this.transform.setSpace('local');
      this.transform.attach(boneNode);
    } else {
      this.transform.setSpace(gizmoMode === 'rotate' ? 'local' : 'world');
      this.transform.attach(view.object);
    }
  }

  private syncTransform(): void {
    const view = this.selected;
    if (!view) return;
    const target = this.transform.object;
    if (!target) return;
    if (target === view.object) {
      this.outline.setFromObject(view.object);
    } else {
      const bone = target.userData.bone as string | undefined;
      if (bone) {
        view.figure?.syncJointFromNode(bone);
        view.animal?.syncJointFromNode(bone);
        this.onJointChanged?.();
      }
    }
  }

  private commitTransform(): void {
    const view = this.selected;
    if (!view) return;
    if (this.transform.object === view.object) {
      view.figure?.groundSnap(view.spec.groundY ?? 0);
      view.animal?.groundSnap(view.spec.groundY ?? 0);
      this.outline.setFromObject(view.object);
    }
    this.onSceneChanged?.();
    this.viewport.invalidate();
  }

  // ---- pointer ---------------------------------------------------------
  private updatePointer(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    _pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(_pointer, this.viewport.camera);
  }

  private handleMeshes(): Object3D[] {
    const list: Object3D[] = [];
    for (const view of this.views.values()) {
      for (const h of view.figure?.handles ?? []) if (h.mesh.visible) list.push(h.mesh);
      for (const h of view.animal?.handles ?? []) if (h.mesh.visible) list.push(h.mesh);
    }
    return list;
  }

  private bodyMeshes(): Object3D[] {
    const list: Object3D[] = [];
    for (const view of this.views.values()) {
      view.object.traverse((child) => {
        if ((child as { isMesh?: boolean }).isMesh && !child.userData.handle && !child.userData.ignoreRaycast) {
          list.push(child);
        }
      });
    }
    return list;
  }

  private onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    if (this.transform.dragging) return;
    this.updatePointer(event);

    if (this.mode === 'pose' || this.mode === 'rotate') {
      const hits = this.raycaster.intersectObjects(this.handleMeshes(), false);
      if (hits.length) {
        const mesh = hits[0].object;
        const entityId = mesh.userData.entityId as string;
        const bone = mesh.userData.bone as string;
        const kind = mesh.userData.handle as 'joint' | 'tip';
        const view = this.views.get(entityId);
        if (view) {
          this.select(entityId, { bone, kind });
          if (this.mode === 'pose') {
            this.pushUndo();
            this.dragging = { view, bone, kind };
            this.viewport.controls.enabled = false;
            this.canvas.setPointerCapture(event.pointerId);
          }
          return;
        }
      }
    }

    const bodyHits = this.raycaster.intersectObjects(this.bodyMeshes(), false);
    if (bodyHits.length) {
      const mesh = bodyHits[0].object;
      const entityId = mesh.userData.entityId as string;
      const bone = mesh.userData.bone as string | undefined;
      if (entityId && this.views.has(entityId)) {
        this.select(entityId, bone ? { bone, kind: 'joint' } : null);
      }
    } else if (this.mode !== 'orbit') {
      this.select(null);
    }
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.dragging) {
      if (this.mode === 'pose') this.hoverHandles(event);
      return;
    }
    this.updatePointer(event);
    const { view, bone, kind } = this.dragging;
    const rig = view.figure ?? view.animal;
    if (!rig) return;

    rig.worldJointPosition(bone, kind, _world);

    this.viewport.camera.getWorldDirection(_normal);
    _plane.setFromNormalAndCoplanarPoint(_normal, _world);
    if (!this.raycaster.ray.intersectPlane(_plane, _hit)) return;

    rig.dragTo(bone, kind, _hit);
    if (view.figure) view.figure.groundSnap(view.spec.groundY ?? 0);
    if (view.animal) view.animal.groundSnap(view.spec.groundY ?? 0);
    this.onJointChanged?.();
    this.viewport.invalidate();
  };

  private hoverHandles(event: PointerEvent): void {
    this.updatePointer(event);
    const hits = this.raycaster.intersectObjects(this.handleMeshes(), false);
    const hovered = hits[0]?.object;
    let changed = false;
    for (const view of this.views.values()) {
      for (const h of [...(view.figure?.handles ?? []), ...(view.animal?.handles ?? [])]) {
        const isSelected = view.spec.id === this.selectedId
          && this.selectedBone?.bone === h.bone && this.selectedBone.kind === h.kind;
        const want = h.mesh === hovered ? materials.handleHover
          : isSelected ? materials.handleActive : materials.handle;
        if (h.mesh.material !== want) {
          h.mesh.material = want;
          changed = true;
        }
      }
    }
    this.canvas.style.cursor = hovered ? 'grab' : '';
    if (changed) this.viewport.invalidate();
  }

  private onPointerUp = (event: PointerEvent): void => {
    if (this.dragging) {
      this.canvas.releasePointerCapture?.(event.pointerId);
      this.dragging = null;
      this.viewport.controls.enabled = true;
      this.onSceneChanged?.();
    }
  };

  // ---- state -----------------------------------------------------------
  readSpec(view: EntityView): Entity {
    if (view.figure && isHuman(view.spec)) return view.figure.toSpec(view.spec);
    if (view.animal && isAnimal(view.spec)) return view.animal.toSpec(view.spec);
    if (view.prop && isProp(view.spec)) return view.prop.toSpec(view.spec);
    return view.spec;
  }

  toSceneSpec(): SceneSpec {
    const entities: Entity[] = [];
    for (const view of this.views.values()) entities.push(this.readSpec(view));
    return {
      version: 1,
      title: this.sceneTitle,
      notes: this.sceneNotes,
      camera: this.viewport.getCameraSpec(),
      entities,
    };
  }

  /** Shows one hand's finger handles and opens its editor in the inspector. */
  setFingerEditing(side: 'R' | 'L' | null): void {
    this.fingerSide = side;
    for (const view of this.views.values()) view.figure?.setFingerHandles(side);
    this.onSelectionChanged?.();
    this.viewport.invalidate();
  }

  /** Re-reads the current state into the panels. */
  refresh(): void {
    this.onJointChanged?.();
    this.onSceneChanged?.();
    this.viewport.invalidate();
  }

  setLimitsEnabled(on: boolean): void {
    this.limitsEnabled = on;
    for (const view of this.views.values()) {
      if (view.figure) view.figure.limitsEnabled = on;
      if (view.animal) view.animal.limitsEnabled = on;
    }
  }

  setHandlesVisible(on: boolean): void {
    this.showHandles = on;
    const visible = on && !materials.isFlat();
    for (const view of this.views.values()) {
      view.figure?.setHandlesVisible(visible);
      view.animal?.setHandlesVisible(visible);
    }
    this.outline.visible = this.outline.visible && !materials.isFlat();
    this.viewport.invalidate();
  }

  /** Hides every editing overlay so an exported PNG shows only the subject. */
  setOverlaysVisible(on: boolean): void {
    const view = this.selected;
    for (const v of this.views.values()) {
      v.figure?.setHandlesVisible(on && this.showHandles && !materials.isFlat());
      v.animal?.setHandlesVisible(on && this.showHandles && !materials.isFlat());
    }
    this.outline.visible = on && Boolean(view) && !materials.isFlat() && Boolean(view?.prop || !this.selectedBone);
    this.transform.getHelper().visible = on && Boolean(this.transform.object);
    this.viewport.invalidate();
  }

  refreshStyleVisibility(): void {
    this.setHandlesVisible(this.showHandles);
    if (materials.isFlat()) this.outline.visible = false;
    else if (this.selected) this.select(this.selectedId, this.selectedBone);
  }

  /** Bounding box of the selection, or of everything when nothing is selected. */
  boundsOf(id: string | null): Box3 {
    const box = new Box3();
    const view = id ? this.views.get(id) : null;
    if (view) return box.setFromObject(view.object);
    for (const v of this.views.values()) box.expandByObject(v.object);
    return box;
  }

  // ---- undo ------------------------------------------------------------
  pushUndo(): void {
    this.undoStack.push(JSON.stringify(this.toSceneSpec()));
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(JSON.stringify(this.toSceneSpec()));
    const spec = JSON.parse(prev) as SceneSpec;
    this.restore(spec);
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(JSON.stringify(this.toSceneSpec()));
    this.restore(JSON.parse(next) as SceneSpec);
  }

  private restore(spec: SceneSpec): void {
    const keepUndo = this.undoStack.slice();
    const keepRedo = this.redoStack.slice();
    this.clear(false);
    for (const entity of spec.entities) this.addEntity(entity, false);
    this.resolveAttachments();
    this.undoStack = keepUndo;
    this.redoStack = keepRedo;
    this.select(null);
    this.onSceneChanged?.();
    this.viewport.invalidate();
  }

  /** Applies a joint value coming from the inspector sliders. */
  setJoint(bone: string, angles: Vec3): void {
    const view = this.selected;
    if (!view) return;
    view.figure?.setJoint(bone, angles);
    view.animal?.setJoint(bone, angles);
    view.figure?.groundSnap(view.spec.groundY ?? 0);
    view.animal?.groundSnap(view.spec.groundY ?? 0);
    this.viewport.invalidate();
  }

  /** Rebuilds an entity in place — used when its shape or species changes. */
  replaceEntity(id: string, patch: Partial<Entity>): void {
    const view = this.views.get(id);
    if (!view) return;
    this.pushUndo();
    const next = { ...this.readSpec(view), ...patch } as Entity;
    const held: Entity[] = [];
    for (const [otherId, other] of [...this.views]) {
      const attach = (other.spec as { attach?: { entityId: string } }).attach;
      if (attach?.entityId === id) {
        held.push(this.readSpec(other));
        other.prop?.dispose();
        this.views.delete(otherId);
      }
    }
    view.figure?.dispose();
    view.animal?.dispose();
    view.prop?.dispose();
    this.views.delete(id);
    this.addEntity(next, false);
    for (const prop of held) this.addEntity(prop, false);
    this.resolveAttachments();
    this.groundAll();
    this.select(id, null);
    this.onSceneChanged?.();
    this.viewport.invalidate();
  }

  /** Cheap updates that do not need the entity to be rebuilt. */
  updateTransform(id: string, patch: { position?: Vec3; rotation?: Vec3; scale?: number; visible?: boolean; name?: string }): void {
    const view = this.views.get(id);
    if (!view) return;
    const spec = view.spec;
    if (patch.position) {
      spec.position = patch.position;
      view.object.position.set(...patch.position);
    }
    if (patch.rotation) {
      spec.rotation = patch.rotation;
      view.object.rotation.set(
        (patch.rotation[0] * Math.PI) / 180,
        (patch.rotation[1] * Math.PI) / 180,
        (patch.rotation[2] * Math.PI) / 180,
      );
    }
    if (patch.scale !== undefined) {
      spec.scale = patch.scale;
      view.object.scale.setScalar(patch.scale * (view.figure ? figureBaseScale(view) : 1));
    }
    if (patch.visible !== undefined) {
      spec.visible = patch.visible;
      view.object.visible = patch.visible;
    }
    if (patch.name !== undefined) spec.name = patch.name;
    view.figure?.groundSnap(spec.groundY ?? 0);
    view.animal?.groundSnap(spec.groundY ?? 0);
    if (this.selectedId === id && (view.prop || !this.selectedBone)) this.outline.setFromObject(view.object);
    this.viewport.invalidate();
  }

  applyPose(id: string, poseId: string): void {
    const view = this.views.get(id);
    if (!view) return;
    this.pushUndo();
    if (view.figure && isHuman(view.spec)) {
      view.spec.pose = poseId;
      view.spec.joints = {};
      view.figure.applySpec(view.spec);
      view.figure.groundSnap(view.spec.groundY ?? 0);
    } else if (view.animal && isAnimal(view.spec)) {
      view.spec.pose = poseId;
      view.spec.joints = {};
      view.animal.applySpec(view.spec);
      view.animal.groundSnap(view.spec.groundY ?? 0);
    }
    this.onJointChanged?.();
    this.onSceneChanged?.();
    this.viewport.invalidate();
  }

  mirrorPose(id: string, from: 'L' | 'R'): void {
    const view = this.views.get(id);
    if (!view?.figure) return;
    this.pushUndo();
    view.figure.mirrorPose(from);
    view.figure.groundSnap(view.spec.groundY ?? 0);
    this.onJointChanged?.();
    this.viewport.invalidate();
  }

  resetPose(id: string): void {
    const view = this.views.get(id);
    if (!view) return;
    this.pushUndo();
    view.figure?.resetPose();
    view.animal?.resetPose();
    view.figure?.groundSnap(view.spec.groundY ?? 0);
    view.animal?.groundSnap(view.spec.groundY ?? 0);
    this.onJointChanged?.();
    this.viewport.invalidate();
  }

  reset(): void {
    this.clear(false);
    this.loadScene(emptyScene());
  }
}
