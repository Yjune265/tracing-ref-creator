import {
  DEFAULT_CAMERA,
  makeId,
  type AnimalEntity,
  type AnimalSpecies,
  type CameraSpec,
  type Entity,
  type HumanBuild,
  type HumanEntity,
  type PropEntity,
  type PropShape,
  type SceneSpec,
  type Vec3,
} from '../types';
import { BONE_BY_NAME } from '../rig/bones';
import { POSE_BY_ID } from '../rig/poses';
import { HAND_POSE_BY_ID } from '../rig/handPoses';
import { ANIMAL_POSE_BY_ID, SPECIES, animalBones } from '../rig/animals';
import { PROP_LABELS, PROP_SIZES } from '../props/props';

const BUILDS: HumanBuild[] = ['average', 'slim', 'muscular', 'heavy', 'child'];

const num = (v: unknown, fallback = 0, min = -1e4, max = 1e4): number => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};

const vec3 = (v: unknown, fallback: Vec3 = [0, 0, 0], limit = 400): Vec3 => {
  if (!Array.isArray(v)) return [...fallback];
  return [num(v[0], fallback[0], -limit, limit), num(v[1], fallback[1], -limit, limit), num(v[2], fallback[2], -limit, limit)];
};

function sanitizeJoints(raw: unknown, known: (name: string) => boolean): Record<string, Vec3> {
  const out: Record<string, Vec3> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [bone, angles] of Object.entries(raw as Record<string, unknown>)) {
    if (!known(bone)) continue;
    out[bone] = vec3(angles, [0, 0, 0], 180);
  }
  return out;
}

/**
 * Model output is never trusted directly: unknown bone names, out-of-range
 * angles and misspelled shapes are dropped or snapped to the nearest thing the
 * rig actually has, so a bad response degrades instead of breaking the scene.
 */
export function sanitizeScene(input: unknown, fallbackTitle = ''): SceneSpec {
  const raw = (input ?? {}) as Partial<SceneSpec> & Record<string, unknown>;
  const entities: Entity[] = [];

  const rawEntities: unknown[] = Array.isArray(raw.entities) ? (raw.entities as unknown[]) : [];
  for (const item of rawEntities) {
    const e = (item ?? {}) as Record<string, unknown>;
    const kind = String(e.kind ?? '').toLowerCase();
    const base = {
      id: typeof e.id === 'string' && e.id ? e.id : makeId(),
      name: typeof e.name === 'string' && e.name ? e.name.slice(0, 40) : '',
      position: vec3(e.position, [0, 0, 0], 60),
      rotation: vec3(e.rotation, [0, 0, 0], 360),
      scale: e.scale === undefined ? undefined : num(e.scale, 1, 0.05, 20),
      visible: e.visible === undefined ? true : Boolean(e.visible),
      groundY: e.groundY === undefined ? undefined : num(e.groundY, 0, -5, 20),
    };

    if (kind === 'animal') {
      const species = (String(e.species ?? 'generic') as AnimalSpecies) in SPECIES
        ? (e.species as AnimalSpecies)
        : 'generic';
      const boneNames = new Set(animalBones(species).map((b) => b.name));
      const animal: AnimalEntity = {
        ...base,
        name: base.name || SPECIES[species].label,
        kind: 'animal',
        species,
        pose: typeof e.pose === 'string' && ANIMAL_POSE_BY_ID[e.pose] ? e.pose : 'standing',
        joints: sanitizeJoints(e.joints, (n) => boneNames.has(n)),
      };
      entities.push(animal);
      continue;
    }

    if (kind === 'prop' || kind === 'object' || e.shape) {
      const shape = (String(e.shape ?? 'box') in PROP_SIZES ? e.shape : 'box') as PropShape;
      const attachRaw = e.attach as { entityId?: unknown; bone?: unknown } | undefined;
      const prop: PropEntity = {
        ...base,
        name: base.name || PROP_LABELS[shape],
        kind: 'prop',
        shape,
        size: e.size === undefined ? undefined : vec3(e.size, PROP_SIZES[shape], 20),
        color: typeof e.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(e.color) ? e.color : undefined,
        attach: attachRaw && typeof attachRaw.entityId === 'string' && typeof attachRaw.bone === 'string'
          ? { entityId: attachRaw.entityId, bone: attachRaw.bone }
          : undefined,
      };
      entities.push(prop);
      continue;
    }

    const handsRaw = e.hands as { R?: unknown; L?: unknown } | undefined;
    const handOf = (v: unknown): string | undefined =>
      typeof v === 'string' && HAND_POSE_BY_ID[v] ? v : undefined;
    const human: HumanEntity = {
      ...base,
      name: base.name || '인물',
      kind: 'human',
      hands: handsRaw ? { R: handOf(handsRaw.R), L: handOf(handsRaw.L) } : undefined,
      build: BUILDS.includes(e.build as HumanBuild) ? (e.build as HumanBuild) : undefined,
      pose: typeof e.pose === 'string' && POSE_BY_ID[e.pose] ? e.pose : undefined,
      joints: sanitizeJoints(e.joints, (n) => Boolean(BONE_BY_NAME[n])),
    };
    entities.push(human);
  }

  // Held props can only reference an entity that actually exists.
  const ids = new Set(entities.map((e) => e.id));
  for (const e of entities) {
    if (e.kind === 'prop' && e.attach && !ids.has(e.attach.entityId)) delete e.attach;
  }

  const cameraRaw = (raw.camera ?? {}) as Record<string, unknown>;
  const camera: CameraSpec = {
    azimuth: num(cameraRaw.azimuth, DEFAULT_CAMERA.azimuth, -360, 360),
    elevation: num(cameraRaw.elevation, DEFAULT_CAMERA.elevation, -85, 85),
    distance: num(cameraRaw.distance, DEFAULT_CAMERA.distance, 0.4, 40),
    target: vec3(cameraRaw.target, DEFAULT_CAMERA.target ?? [0, 0.95, 0], 40),
  };

  return {
    version: 1,
    title: typeof raw.title === 'string' ? raw.title.slice(0, 80) : fallbackTitle,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 400) : '',
    camera,
    entities,
  };
}
