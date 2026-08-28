/**
 * Scene interchange format.
 *
 * Everything in this app — the offline natural-language engine, the Claude
 * backend, the editor UI and the PNG exporter — speaks this one shape. Angles
 * are always **degrees**, distances are **metres** (an adult figure is ~1.75).
 *
 * Joint angles are *anatomical* and relative to the rig's rest pose:
 *   x  flexion   — positive tips the bone toward the figure's front
 *   y  twist     — rotation around the bone's own axis
 *   z  abduction — positive swings a limb away from the body midline
 * Left-side bones automatically mirror y/z, so the same numbers on `armR` and
 * `armL` produce a symmetric pose.
 */

export type Vec3 = [number, number, number];

export interface CameraSpec {
  /** Horizontal orbit angle in degrees. 0 = in front of the figure. */
  azimuth: number;
  /** Vertical orbit angle in degrees. Positive looks down at the subject. */
  elevation: number;
  /** Distance from the orbit target, in metres. */
  distance: number;
  /** Orbit target (what the camera looks at). */
  target?: Vec3;
  /**
   * `false` keeps the distance exactly as given (a deliberate close-up).
   * Otherwise the viewport widens the shot if the subject would not fit.
   */
  fit?: boolean;
}

export interface EntityBase {
  id: string;
  /** Label shown in the outliner. */
  name: string;
  /** World position of the entity origin (feet / base for figures). */
  position: Vec3;
  /** Euler XYZ rotation of the whole entity, in degrees. */
  rotation: Vec3;
  /** Uniform scale multiplier. 1 = default size. */
  scale?: number;
  visible?: boolean;
  /** Floor height this entity rests on — e.g. the top of a bed it lies on. */
  groundY?: number;
}

export type HumanBuild = 'average' | 'slim' | 'muscular' | 'heavy' | 'child';

export interface HumanEntity extends EntityBase {
  kind: 'human';
  build?: HumanBuild;
  /** Named pose from the built-in library, applied before `joints`. */
  pose?: string;
  /** Hand shape per side: an id from the hand-pose library. */
  hands?: { R?: string; L?: string };
  /** Per-bone euler overrides, in degrees. Keys are bone names. */
  joints?: Record<string, Vec3>;
}

export type PropShape =
  | 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'plane'
  | 'chair' | 'stool' | 'table' | 'bench' | 'bed' | 'stairs' | 'wall' | 'ladder'
  | 'sword' | 'staff' | 'shield' | 'bow' | 'gun' | 'umbrella' | 'guitar'
  | 'mug' | 'bottle' | 'book' | 'phone' | 'bag' | 'crate' | 'ball' | 'skateboard';

export interface PropEntity extends EntityBase {
  kind: 'prop';
  shape: PropShape;
  /**
   * Parent the prop to a figure's bone so it is held instead of standing in
   * the world. `position`/`rotation` are then relative to that bone.
   */
  attach?: { entityId: string; bone: string };
  /** Bounding size in metres (w, h, d). Optional — each shape has a default. */
  size?: Vec3;
  color?: string;
}

export type AnimalSpecies =
  | 'dog' | 'cat' | 'horse' | 'bird' | 'rabbit' | 'wolf' | 'deer' | 'bear' | 'generic';

export interface AnimalEntity extends EntityBase {
  kind: 'animal';
  species: AnimalSpecies;
  pose?: string;
  joints?: Record<string, Vec3>;
}

export type Entity = HumanEntity | PropEntity | AnimalEntity;

export interface SceneSpec {
  version: 1;
  title?: string;
  /** Short human-readable explanation of what was understood. */
  notes?: string;
  camera?: CameraSpec;
  entities: Entity[];
}

export const DEFAULT_CAMERA: CameraSpec = {
  azimuth: 20,
  elevation: 7,
  distance: 3.7,
  target: [0, 1.0, 0],
};

export function emptyScene(): SceneSpec {
  return { version: 1, entities: [], camera: { ...DEFAULT_CAMERA } };
}

let idCounter = 0;
export function makeId(prefix = 'e'): string {
  idCounter += 1;
  return `${prefix}${idCounter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function isHuman(e: Entity): e is HumanEntity { return e.kind === 'human'; }
export function isProp(e: Entity): e is PropEntity { return e.kind === 'prop'; }
export function isAnimal(e: Entity): e is AnimalEntity { return e.kind === 'animal'; }
