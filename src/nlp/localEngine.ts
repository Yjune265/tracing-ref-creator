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
import { POSES, type PoseDef } from '../rig/poses';
import { HAND_POSES } from '../rig/handPoses';
import { ANIMAL_POSES, SPECIES, type AnimalPose } from '../rig/animals';
import { PROP_GRIP, PROP_SIZES, PROP_LABELS } from '../props/props';
import {
  ANIMAL_WORDS,
  ARM_WORDS,
  BUILD_WORDS,
  CAMERA_WORDS,
  FACING_WORDS,
  HEAD_WORDS,
  HELD_SHAPES,
  HUMAN_WORDS,
  INTENSITY_WORDS,
  LEG_WORDS,
  PROP_WORDS,
  detectCount,
  hasWord,
  matchAny,
} from './lexicon';

/** Props a figure can sit or lie on. */
const SUPPORTS: PropShape[] = ['chair', 'stool', 'bench', 'bed', 'table', 'stairs'];
const LYING_POSES = ['lying_back', 'lying_front', 'sleeping_side'];

interface ClauseResult {
  humans: HumanEntity[];
  animals: AnimalEntity[];
  props: PropEntity[];
}

function scoreKeywords(text: string, keywords: string[]): number {
  let score = 0;
  for (const k of keywords) {
    if (hasWord(text, k)) score = Math.max(score, k.length + 1);
  }
  return score;
}

/** Lower-body bones an upper-body pose must not touch when layered. */
const LOWER_BONES = /^(hips|thigh|shin|foot)/;

interface PoseMatch {
  base: PoseDef | null;
  /** Layered on top of `base` — a gesture that only uses arms and head. */
  upper: PoseDef | null;
}

/**
 * Descriptions usually name a stance and a gesture at once ("의자에 앉아 턱을
 * 괴고 생각하는"), so the best full-body pose and the best arms-only pose are
 * matched separately and then combined.
 */
function bestPose(text: string): PoseMatch {
  let base: PoseDef | null = null;
  let baseScore = 0;
  let upper: PoseDef | null = null;
  let upperScore = 0;
  for (const pose of POSES) {
    const score = scoreKeywords(text, pose.keywords);
    if (!score) continue;
    if (pose.upper) {
      if (score > upperScore) {
        upperScore = score;
        upper = pose;
      }
    } else if (score > baseScore) {
      baseScore = score;
      base = pose;
    }
  }
  if (!base && upper) {
    base = upper;
    upper = null;
  }
  return { base, upper };
}

function bestAnimalPose(text: string, species: AnimalSpecies): AnimalPose | null {
  let best: AnimalPose | null = null;
  let bestScore = 0;
  for (const pose of ANIMAL_POSES) {
    if (pose.species && !pose.species.includes(species)) continue;
    const s = scoreKeywords(text, pose.keywords);
    if (s > bestScore) {
      bestScore = s;
      best = pose;
    }
  }
  return best;
}

function scaleJoints(joints: Record<string, Vec3>, factor: number): Record<string, Vec3> {
  if (factor === 1) return joints;
  const out: Record<string, Vec3> = {};
  for (const [k, v] of Object.entries(joints)) {
    out[k] = [v[0] * factor, v[1] * factor, v[2] * factor];
  }
  return out;
}

function splitClauses(text: string): string[] {
  return text
    .split(/[,;/\n·]|\s+그리고\s+|\s+and\s+|\s+&\s+/)
    .map((c) => c.trim())
    .filter(Boolean);
}

/**
 * Turns a Korean or English description into a scene. This runs entirely in the
 * browser, so the app still works with no API key: keyword matching picks a
 * pose from the library, then modifiers (raised arms, head direction, body
 * type, camera angle) are layered on top.
 */
export function parseDescription(text: string): SceneSpec {
  const raw = text.trim();
  const lower = raw.toLowerCase();
  const clauses = splitClauses(lower);
  const notes: string[] = [];

  const intensity = INTENSITY_WORDS.find((i) => matchAny(lower, i.words))?.factor ?? 1;
  const build = BUILD_WORDS.find((b) => matchAny(lower, b.words))?.build as HumanBuild | undefined;
  const facing = FACING_WORDS.find((f) => matchAny(lower, f.words))?.rotationY ?? 0;
  const count = detectCount(lower);

  const result: ClauseResult = { humans: [], animals: [], props: [] };
  const seenProps = new Set<PropShape>();
  const seenAnimals = new Set<AnimalSpecies>();

  for (const clause of clauses) {
    const animalHits = ANIMAL_WORDS.filter((a) => matchAny(clause, a.words));
    const propHits = PROP_WORDS.filter((p) => matchAny(clause, p.words));
    const pose = bestPose(clause);
    const humanWord = matchAny(clause, HUMAN_WORDS);
    const wantsHuman = Boolean(humanWord) || (Boolean(pose.base) && animalHits.length === 0);

    if (wantsHuman) {
      result.humans.push(makeHuman(clause, pose, build, facing, intensity));
    }
    for (const hit of animalHits) {
      if (seenAnimals.has(hit.species)) continue;
      seenAnimals.add(hit.species);
      const apose = bestAnimalPose(clause, hit.species);
      result.animals.push({
        kind: 'animal',
        id: makeId('an'),
        name: hit.words[0],
        species: hit.species,
        pose: apose?.id ?? 'standing',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
      });
    }
    for (const hit of propHits) {
      if (seenProps.has(hit.shape)) continue;
      seenProps.add(hit.shape);
      result.props.push({
        kind: 'prop',
        id: makeId('pr'),
        name: PROP_LABELS[hit.shape] ?? hit.shape,
        shape: hit.shape,
        position: [0, 0, 0],
        rotation: [0, 0, 0],
      });
    }
  }

  // Nothing recognised at all — still give the artist a figure to work with.
  if (!result.humans.length && !result.animals.length && !result.props.length) {
    result.humans.push(makeHuman(lower, bestPose(lower), build, facing, intensity));
    notes.push('설명에서 구체적인 포즈를 찾지 못해 기본 서 있는 자세로 만들었습니다.');
  }

  // Extra copies of the subject ("두 사람이 …").
  const subject = result.humans[0];
  if (subject && count > result.humans.length) {
    for (let i = result.humans.length; i < count; i++) {
      result.humans.push({ ...subject, id: makeId('hu'), name: `${subject.name} ${i + 1}` });
    }
  }

  // Props implied by the pose (a chair to sit on, a sword to hold).
  const poseOfSubject = subject?.pose ? POSES.find((p) => p.id === subject.pose) : undefined;
  if (poseOfSubject?.props) {
    for (const p of poseOfSubject.props) {
      if (seenProps.has(p.shape)) continue;
      seenProps.add(p.shape);
      result.props.push({
        kind: 'prop',
        id: makeId('pr'),
        name: PROP_LABELS[p.shape] ?? p.shape,
        shape: p.shape,
        position: p.position,
        rotation: p.rotation ?? [0, 0, 0],
        size: p.size,
        attach: p.attachBone && subject ? { entityId: subject.id, bone: p.attachBone } : undefined,
      });
    }
  }

  const camera = readCamera(lower, result);
  layout(result, lower, camera);

  const entities: Entity[] = [...result.humans, ...result.animals, ...result.props];

  if (poseOfSubject) notes.push(`포즈: ${poseOfSubject.label}`);
  if (build) notes.push(`체형: ${build}`);
  if (result.animals.length) notes.push(`동물: ${result.animals.map((a) => a.name).join(', ')}`);
  if (result.props.length) notes.push(`사물: ${result.props.map((p) => p.name).join(', ')}`);
  if (count > 1) notes.push(`인원: ${count}명`);

  return {
    version: 1,
    title: raw.slice(0, 60),
    notes: notes.join(' · '),
    camera,
    entities,
  };
}

/** "주먹을 쥔", "브이", "손을 편" → an explicit hand shape. */
function readHands(clause: string): { R?: string; L?: string } | undefined {
  for (const hand of HAND_POSES) {
    if (!matchAny(clause, hand.keywords)) continue;
    if (/왼손|left hand/.test(clause)) return { L: hand.id };
    if (/오른손|right hand/.test(clause)) return { R: hand.id };
    return { R: hand.id, L: hand.id };
  }
  return undefined;
}

function makeHuman(
  clause: string,
  match: PoseMatch,
  build: HumanBuild | undefined,
  facing: number,
  intensity: number,
): HumanEntity {
  const pose = match.base;
  const joints: Record<string, Vec3> = { ...scaleJoints(pose?.joints ?? {}, intensity) };

  if (match.upper && match.upper !== pose) {
    for (const [bone, angles] of Object.entries(scaleJoints(match.upper.joints, intensity))) {
      if (LOWER_BONES.test(bone)) continue;
      joints[bone] = angles;
    }
  }

  for (const mod of HEAD_WORDS) {
    if (!matchAny(clause, mod.words)) continue;
    for (const [bone, angles] of Object.entries(mod.joints)) joints[bone] = angles as Vec3;
  }

  for (const mod of LEG_WORDS) {
    if (!matchAny(clause, mod.words)) continue;
    for (const [bone, angles] of Object.entries(mod.joints)) joints[bone] = angles as Vec3;
  }

  for (const mod of ARM_WORDS) {
    if (!matchAny(clause, mod.words)) continue;
    const sides = mod.side === 'both' ? ['R', 'L'] : [mod.side];
    for (const side of sides) {
      for (const [bone, angles] of Object.entries(mod.joints)) joints[`${bone}${side}`] = angles as Vec3;
    }
  }

  const rotation: Vec3 = [0, facing, 0];
  if (pose?.root?.rotation) {
    rotation[0] = pose.root.rotation[0];
    rotation[1] += pose.root.rotation[1];
    rotation[2] = pose.root.rotation[2];
  }

  return {
    kind: 'human',
    id: makeId('hu'),
    name: matchAny(clause, HUMAN_WORDS) ?? '인물',
    build,
    hands: readHands(clause),
    pose: pose?.id,
    // `joints` already carries the merged result; `pose` is only a label here.
    joints,
    position: pose?.root?.position ? [...pose.root.position] : [0, 0, 0],
    rotation,
  };
}

/**
 * Spreads entities out so nothing overlaps, and puts props where they belong.
 * The spread axis follows the camera: a side view lays things out in depth so
 * the second figure is not simply hidden behind the first.
 */
function layout(result: ClauseResult, text: string, camera: CameraSpec): void {
  const sideOn = Math.abs(Math.abs(((camera.azimuth % 360) + 360) % 360) - 90) < 45
    || Math.abs(Math.abs(((camera.azimuth % 360) + 360) % 360) - 270) < 45;
  const spread = (offset: number): Vec3 => (sideOn ? [0, 0, -offset] : [offset, 0, 0]);

  const humans = result.humans;
  const spacing = 1.05;
  humans.forEach((h, i) => {
    const off = spread((i - (humans.length - 1) / 2) * spacing);
    h.position = [h.position[0] + off[0], h.position[1], h.position[2] + off[2]];
  });

  const anchor = humans[0];
  const anchorX = anchor ? anchor.position[0] : 0;
  const anchorZ = anchor ? anchor.position[2] : 0;
  const place = (offset: number, depth = 0): Vec3 => {
    const off = spread(offset);
    return [anchorX + off[0] + (sideOn ? depth : 0), 0, anchorZ + off[2] + (sideOn ? 0 : depth)];
  };
  const lyingSubject = anchor?.pose ? LYING_POSES.includes(anchor.pose) : false;

  let animalOffset = 0;
  result.animals.forEach((a) => {
    const p = SPECIES[a.species];
    // Along the camera's horizontal axis an animal is as wide as its body;
    // in depth it is as long as its whole body, so the gap differs.
    const extent = sideOn
      ? p.bodyLen * 1.35 + p.neckLen * 0.6 + p.headLen + 0.35
      : p.bodyR * 2.4;
    animalOffset += 0.55 + extent / 2;
    a.position = place(animalOffset, 0.25);
    a.rotation = [0, sideOn ? 0 : 28, 0];
    animalOffset += extent / 2;
  });

  let sideSlot = 0;
  for (const prop of result.props) {
    if (prop.attach) continue;

    const holdable = HELD_SHAPES.includes(prop.shape);
    const wantsHold = holdable && anchor && /들고|쥐고|잡고|holding|with a|하고 있/.test(text);
    if (wantsHold && anchor) {
      const grip = PROP_GRIP[prop.shape] ?? { position: [0, 0.05, 0] as Vec3, rotation: [0, 0, 0] as Vec3 };
      prop.attach = { entityId: anchor.id, bone: 'handR' };
      prop.position = [...grip.position];
      prop.rotation = [...grip.rotation];
      continue;
    }

    if (SUPPORTS.includes(prop.shape) && anchor) {
      const size = prop.size ?? PROP_SIZES[prop.shape];
      if (prop.shape === 'bed' && lyingSubject) {
        prop.position = [anchorX, 0, anchorZ];
        prop.rotation = [0, 90, 0];
        anchor.groundY = size[1] * 1.02;
        anchor.position = [anchorX, anchor.position[1], anchor.position[2]];
        continue;
      }
      if (prop.shape === 'chair' || prop.shape === 'stool') {
        prop.position = [anchorX, 0, anchorZ + 0.07];
        continue;
      }
      if (prop.shape === 'table' || prop.shape === 'bench') {
        prop.position = [anchorX, 0, anchorZ + 0.75];
        continue;
      }
      prop.position = place(0.9, -0.2);
      continue;
    }

    if (prop.shape === 'wall') {
      prop.position = [anchorX, 0, anchorZ - 0.75];
      continue;
    }

    sideSlot += 1;
    prop.position = place(0.85 * (sideSlot % 2 === 1 ? 1 : -1) * Math.ceil(sideSlot / 2), -0.25);
  }
}

function readCamera(text: string, result: ClauseResult): CameraSpec {
  const camera: CameraSpec = { ...DEFAULT_CAMERA };
  for (const hint of CAMERA_WORDS) {
    if (!matchAny(text, hint.words)) continue;
    Object.assign(camera, hint.camera);
    // A framing word ("클로즈업", "상반신") is an explicit distance — keep it.
    if (hint.camera.distance !== undefined) camera.fit = false;
  }
  const subject = result.humans[0] ?? result.animals[0];
  if (subject) {
    const pose = subject.kind === 'human' && subject.pose ? POSES.find((p) => p.id === subject.pose) : undefined;
    if (pose?.camera) Object.assign(camera, pose.camera);
  }
  const wide = result.humans.length + result.animals.length + result.props.length;
  if (wide > 2) camera.distance = Math.max(camera.distance, 3.8 + wide * 0.35);
  return camera;
}
