import type { AnimalSpecies, Vec3 } from '../types';
import type { BoneDef } from './bones';

export interface SpeciesParams {
  label: string;
  /** Hip height above the ground in metres — everything scales from this. */
  height: number;
  bodyLen: number;
  bodyR: number;
  neckLen: number;
  neckR: number;
  headLen: number;
  headR: number;
  legUpper: number;
  legLower: number;
  pawLen: number;
  legR: number;
  /** Back legs are usually longer than the front ones. */
  backLegScale: number;
  tailLen: number;
  tailR: number;
  earLen: number;
  ear: 'pointy' | 'floppy' | 'round';
  bird?: boolean;
}

export const SPECIES: Record<AnimalSpecies, SpeciesParams> = {
  dog: {
    label: '개', height: 0.44, bodyLen: 0.5, bodyR: 0.115, neckLen: 0.17, neckR: 0.062,
    headLen: 0.19, headR: 0.072, legUpper: 0.2, legLower: 0.19, pawLen: 0.07, legR: 0.032,
    backLegScale: 1.05, tailLen: 0.26, tailR: 0.022, earLen: 0.09, ear: 'floppy',
  },
  cat: {
    label: '고양이', height: 0.28, bodyLen: 0.34, bodyR: 0.08, neckLen: 0.1, neckR: 0.045,
    headLen: 0.12, headR: 0.056, legUpper: 0.13, legLower: 0.12, pawLen: 0.05, legR: 0.021,
    backLegScale: 1.08, tailLen: 0.3, tailR: 0.016, earLen: 0.055, ear: 'pointy',
  },
  wolf: {
    label: '늑대', height: 0.62, bodyLen: 0.68, bodyR: 0.14, neckLen: 0.23, neckR: 0.082,
    headLen: 0.26, headR: 0.086, legUpper: 0.28, legLower: 0.27, pawLen: 0.08, legR: 0.04,
    backLegScale: 1.04, tailLen: 0.33, tailR: 0.032, earLen: 0.1, ear: 'pointy',
  },
  horse: {
    label: '말', height: 1.42, bodyLen: 1.15, bodyR: 0.29, neckLen: 0.58, neckR: 0.15,
    headLen: 0.5, headR: 0.13, legUpper: 0.55, legLower: 0.52, pawLen: 0.14, legR: 0.062,
    backLegScale: 1.0, tailLen: 0.55, tailR: 0.05, earLen: 0.13, ear: 'pointy',
  },
  deer: {
    label: '사슴', height: 1.0, bodyLen: 0.85, bodyR: 0.19, neckLen: 0.42, neckR: 0.1,
    headLen: 0.32, headR: 0.095, legUpper: 0.44, legLower: 0.42, pawLen: 0.09, legR: 0.036,
    backLegScale: 1.0, tailLen: 0.13, tailR: 0.025, earLen: 0.14, ear: 'pointy',
  },
  bear: {
    label: '곰', height: 0.82, bodyLen: 0.92, bodyR: 0.3, neckLen: 0.18, neckR: 0.15,
    headLen: 0.3, headR: 0.145, legUpper: 0.34, legLower: 0.3, pawLen: 0.14, legR: 0.078,
    backLegScale: 1.0, tailLen: 0.09, tailR: 0.03, earLen: 0.08, ear: 'round',
  },
  rabbit: {
    label: '토끼', height: 0.2, bodyLen: 0.24, bodyR: 0.085, neckLen: 0.05, neckR: 0.05,
    headLen: 0.11, headR: 0.06, legUpper: 0.09, legLower: 0.09, pawLen: 0.05, legR: 0.02,
    backLegScale: 1.45, tailLen: 0.05, tailR: 0.03, earLen: 0.17, ear: 'pointy',
  },
  generic: {
    label: '네발 동물', height: 0.44, bodyLen: 0.5, bodyR: 0.115, neckLen: 0.17, neckR: 0.062,
    headLen: 0.19, headR: 0.072, legUpper: 0.2, legLower: 0.19, pawLen: 0.07, legR: 0.032,
    backLegScale: 1.05, tailLen: 0.24, tailR: 0.022, earLen: 0.08, ear: 'pointy',
  },
  bird: {
    label: '새', height: 0.17, bodyLen: 0.22, bodyR: 0.085, neckLen: 0.07, neckR: 0.03,
    headLen: 0.085, headR: 0.05, legUpper: 0.08, legLower: 0.07, pawLen: 0.055, legR: 0.012,
    backLegScale: 1, tailLen: 0.18, tailR: 0.02, earLen: 0, ear: 'pointy', bird: true,
  },
};

const LEG_LIMITS: BoneDef['limits'] = [-130, 130, -40, 40, -45, 45];
const FREE: BoneDef['limits'] = [-180, 180, -180, 180, -180, 180];

/** Builds a rig for one species — quadrupeds and birds share the same machinery. */
export function animalBones(species: AnimalSpecies): BoneDef[] {
  const p = SPECIES[species] ?? SPECIES.generic;
  return p.bird ? birdBones(p) : quadrupedBones(p);
}

function quadrupedBones(p: SpeciesParams): BoneDef[] {
  const bones: BoneDef[] = [];
  const chestLen = p.bodyLen * 0.3;
  const legX = p.bodyR * 0.72;
  const backUpper = p.legUpper * p.backLegScale;
  const backLower = p.legLower * p.backLegScale;

  bones.push(
    { name: 'body', parent: null, side: 'C', dir: [0, 0.07, 1], len: p.bodyLen, radius: p.bodyR,
      mesh: 'body', ball: 0, limits: FREE, label: '몸통' },
    { name: 'chest', parent: 'body', side: 'C', dir: [0, 0.1, 1], len: chestLen, radius: p.bodyR * 1.03,
      mesh: 'body', ball: 0, limits: [-30, 30, -30, 30, -25, 25], label: '가슴' },
    { name: 'neck', parent: 'chest', side: 'C', dir: [0, 0.85, 0.53], len: p.neckLen, radius: p.neckR,
      mesh: 'capsule', ball: p.neckR * 1.1, limits: [-70, 70, -60, 60, -45, 45], label: '목' },
    { name: 'head', parent: 'neck', side: 'C', dir: [0, 0.1, 0.99], len: p.headLen, radius: p.headR,
      mesh: 'head', ball: p.neckR, limits: [-60, 60, -70, 70, -40, 40], label: '머리' },
    { name: 'tail', parent: 'body', side: 'C', dir: [0, 0.42, -0.91], len: p.tailLen * 0.6, radius: p.tailR,
      mesh: 'tail', ball: 0, offset: [0, p.bodyR * 0.5, 0], limits: FREE, label: '꼬리' },
    { name: 'tailTip', parent: 'tail', side: 'C', dir: [0, 0.15, -0.99], len: p.tailLen * 0.5, radius: p.tailR * 0.7,
      mesh: 'tail', ball: 0, limits: FREE, label: '꼬리 끝' },
  );

  if (p.earLen > 0) {
    const dir: Vec3 = p.ear === 'floppy' ? [0.3, -0.85, 0.1] : p.ear === 'round' ? [0.45, 0.85, -0.1] : [0.16, 0.96, -0.22];
    for (const side of ['R', 'L'] as const) {
      const s = side === 'R' ? -1 : 1;
      bones.push({
        name: `ear${side}`, parent: 'head', side, dir: [dir[0] * s, dir[1], dir[2]],
        len: p.earLen, radius: p.headR * 0.34, mesh: 'ear', ball: 0,
        offset: [s * p.headR * 0.5, p.headLen * 0.34, -p.headR * 0.25],
        limits: [-60, 60, -30, 30, -50, 50], label: side === 'R' ? '오른쪽 귀' : '왼쪽 귀',
      });
    }
  }

  for (const side of ['R', 'L'] as const) {
    const s = side === 'R' ? -1 : 1;
    const tag = side === 'R' ? '오른' : '왼';
    // front legs hang from the chest, back legs from the hips (base of `body`)
    bones.push(
      { name: `legF${side}1`, parent: 'chest', side, dir: [0, -0.99, -0.14], len: p.legUpper, radius: p.legR,
        mesh: 'capsule', ball: p.legR * 1.25, offset: [s * legX, -p.bodyR * 0.35, chestLen * 0.45],
        limits: LEG_LIMITS, label: `${tag}쪽 앞다리 위` },
      { name: `legF${side}2`, parent: `legF${side}1`, side, dir: [0, -0.99, 0.11], len: p.legLower, radius: p.legR * 0.85,
        mesh: 'capsule', ball: p.legR, limits: [-120, 20, -25, 25, -12, 12], label: `${tag}쪽 앞다리 아래` },
      { name: `legF${side}3`, parent: `legF${side}2`, side, dir: [0, -0.22, 0.97], len: p.pawLen, radius: p.legR * 1.05,
        mesh: 'paw', ball: 0, limits: [-45, 45, -20, 20, -20, 20], label: `${tag}쪽 앞발`, tipHandle: true },

      { name: `legB${side}1`, parent: 'body', side, dir: [0, -0.87, -0.49], len: backUpper, radius: p.legR * 1.3,
        mesh: 'capsule', ball: p.legR * 1.5, offset: [s * legX, -p.bodyR * 0.3, p.bodyLen * 0.08],
        limits: LEG_LIMITS, label: `${tag}쪽 뒷다리 위` },
      { name: `legB${side}2`, parent: `legB${side}1`, side, dir: [0, -0.92, 0.39], len: backLower, radius: p.legR * 0.9,
        mesh: 'capsule', ball: p.legR * 1.1, limits: [-20, 130, -25, 25, -12, 12], label: `${tag}쪽 뒷다리 아래` },
      { name: `legB${side}3`, parent: `legB${side}2`, side, dir: [0, -0.28, 0.96], len: p.pawLen, radius: p.legR * 1.05,
        mesh: 'paw', ball: 0, limits: [-45, 45, -20, 20, -20, 20], label: `${tag}쪽 뒷발`, tipHandle: true },
    );
  }
  return bones;
}

function birdBones(p: SpeciesParams): BoneDef[] {
  const bones: BoneDef[] = [
    { name: 'body', parent: null, side: 'C', dir: [0, 0.18, 0.98], len: p.bodyLen, radius: p.bodyR,
      mesh: 'body', ball: 0, limits: FREE, label: '몸통' },
    { name: 'neck', parent: 'body', side: 'C', dir: [0, 0.86, 0.5], len: p.neckLen, radius: p.neckR,
      mesh: 'capsule', ball: p.neckR, limits: [-80, 80, -70, 70, -50, 50], label: '목' },
    { name: 'head', parent: 'neck', side: 'C', dir: [0, 0.3, 0.95], len: p.headLen, radius: p.headR,
      mesh: 'head', ball: 0, limits: [-60, 60, -80, 80, -40, 40], label: '머리' },
    { name: 'beak', parent: 'head', side: 'C', dir: [0, -0.12, 0.99], len: p.headLen * 0.55, radius: p.headR * 0.42,
      mesh: 'snout', ball: 0, offset: [0, p.headLen * 0.45, p.headR * 0.55], limits: FREE, label: '부리' },
    { name: 'tail', parent: 'body', side: 'C', dir: [0, 0.22, -0.97], len: p.tailLen, radius: p.tailR,
      mesh: 'wing', ball: 0, offset: [0, p.bodyR * 0.3, 0], limits: FREE, label: '꼬리깃' },
  ];
  for (const side of ['R', 'L'] as const) {
    const s = side === 'R' ? -1 : 1;
    const tag = side === 'R' ? '오른' : '왼';
    bones.push(
      { name: `wing${side}1`, parent: 'body', side, dir: [s * 0.97, 0.16, -0.18], len: p.bodyLen * 0.85, radius: p.bodyR * 0.34,
        mesh: 'wing', ball: p.bodyR * 0.3, offset: [s * p.bodyR * 0.6, p.bodyR * 0.35, p.bodyLen * 0.42],
        xRef: [0, -s, 0], limits: FREE, label: `${tag}쪽 날개` },
      { name: `wing${side}2`, parent: `wing${side}1`, side, dir: [s * 0.9, 0.05, -0.43], len: p.bodyLen * 0.95, radius: p.bodyR * 0.26,
        mesh: 'wing', ball: 0, xRef: [0, -s, 0], limits: FREE, label: `${tag}쪽 날개 끝`, tipHandle: true },
      { name: `legB${side}1`, parent: 'body', side, dir: [0, -0.99, 0.1], len: p.legUpper, radius: p.legR,
        mesh: 'capsule', ball: p.legR * 1.4, offset: [s * p.bodyR * 0.45, -p.bodyR * 0.55, p.bodyLen * 0.3],
        limits: LEG_LIMITS, label: `${tag}쪽 다리` },
      { name: `legB${side}2`, parent: `legB${side}1`, side, dir: [0, -0.98, -0.18], len: p.legLower, radius: p.legR * 0.8,
        mesh: 'capsule', ball: p.legR, limits: [-120, 30, -25, 25, -15, 15], label: `${tag}쪽 발목` },
      { name: `legB${side}3`, parent: `legB${side}2`, side, dir: [0, -0.18, 0.98], len: p.pawLen, radius: p.legR * 1.4,
        mesh: 'paw', ball: 0, limits: [-45, 45, -20, 20, -20, 20], label: `${tag}쪽 발`, tipHandle: true },
    );
  }
  return bones;
}

export interface AnimalPose {
  id: string;
  label: string;
  keywords: string[];
  joints: Record<string, Vec3>;
  root?: { position?: Vec3; rotation?: Vec3 };
  airborne?: boolean;
  /** Only offered for these species; empty means "all". */
  species?: AnimalSpecies[];
}

/**
 * `body` is the root bone and points forward, so a positive x on it pitches the
 * nose down — the comments on each pose call out what is being tilted.
 */
export const ANIMAL_POSES: AnimalPose[] = [
  { id: 'standing', label: '서 있기', keywords: ['서 있', '서있', '스탠딩', 'stand', 'standing'], joints: {} },
  {
    id: 'sitting',
    label: '앉기',
    keywords: ['앉', '앉아', 'sit', 'sitting'],
    joints: {
      body: [-26, 0, 0], chest: [10, 0, 0], neck: [16, 0, 0], head: [-6, 0, 0],
      legBR1: [72, 0, 6], legBR2: [-118, 0, 0], legBR3: [40, 0, 0],
      legBL1: [72, 0, 6], legBL2: [-118, 0, 0], legBL3: [40, 0, 0],
      legFR1: [-24, 0, 0], legFR2: [8, 0, 0], legFL1: [-24, 0, 0], legFL2: [8, 0, 0],
      tail: [24, 0, 0],
    },
  },
  {
    id: 'lying',
    label: '엎드리기',
    keywords: ['엎드', '누워', '누운', 'lying', 'lie', 'resting'],
    joints: {
      legBR1: [86, 0, 26], legBR2: [-128, 0, 0], legBR3: [48, 0, 0],
      legBL1: [86, 0, 26], legBL2: [-128, 0, 0], legBL3: [48, 0, 0],
      legFR1: [88, 0, 10], legFR2: [-96, 0, 0], legFR3: [22, 0, 0],
      legFL1: [88, 0, 10], legFL2: [-96, 0, 0], legFL3: [22, 0, 0],
      neck: [-16, 0, 0], head: [10, 0, 0], tail: [30, 0, 0],
    },
  },
  {
    id: 'walking',
    label: '걷기',
    keywords: ['걷', '걸어', 'walk', 'walking'],
    joints: {
      legFR1: [26, 0, 0], legFR2: [-18, 0, 0], legFR3: [10, 0, 0],
      legFL1: [-20, 0, 0], legFL2: [-8, 0, 0], legFL3: [-12, 0, 0],
      legBR1: [-22, 0, 0], legBR2: [26, 0, 0], legBR3: [-10, 0, 0],
      legBL1: [24, 0, 0], legBL2: [12, 0, 0], legBL3: [14, 0, 0],
      neck: [-4, 0, 0], tail: [-10, 0, 0],
    },
  },
  {
    id: 'running',
    label: '달리기',
    keywords: ['달리', '뛰', '질주', 'run', 'running', 'gallop'],
    airborne: true,
    root: { position: [0, 0.12, 0] },
    joints: {
      body: [4, 0, 0],
      legFR1: [58, 0, 0], legFR2: [-34, 0, 0], legFR3: [16, 0, 0],
      legFL1: [40, 0, 0], legFL2: [-58, 0, 0], legFL3: [20, 0, 0],
      legBR1: [-52, 0, 0], legBR2: [40, 0, 0], legBR3: [-24, 0, 0],
      legBL1: [-34, 0, 0], legBL2: [62, 0, 0], legBL3: [-18, 0, 0],
      neck: [-14, 0, 0], head: [8, 0, 0], tail: [-34, 0, 0], tailTip: [-18, 0, 0],
    },
  },
  {
    id: 'begging',
    label: '앉아서 손 들기',
    keywords: ['손', '앉아 손', '재롱', 'beg', 'begging', 'sit up'],
    species: ['dog', 'cat', 'rabbit', 'bear', 'generic'],
    joints: {
      body: [-56, 0, 0], chest: [22, 0, 0], neck: [30, 0, 0], head: [-16, 0, 0],
      legBR1: [86, 0, 8], legBR2: [-124, 0, 0], legBR3: [44, 0, 0],
      legBL1: [86, 0, 8], legBL2: [-124, 0, 0], legBL3: [44, 0, 0],
      legFR1: [42, 0, 14], legFR2: [-72, 0, 0], legFR3: [26, 0, 0],
      legFL1: [42, 0, 14], legFL2: [-72, 0, 0], legFL3: [26, 0, 0],
      tail: [26, 0, 0],
    },
  },
  {
    id: 'flying',
    label: '나는 자세',
    keywords: ['날', '비행', 'fly', 'flying'],
    species: ['bird'],
    airborne: true,
    root: { position: [0, 1.3, 0] },
    joints: {
      wingR1: [0, 0, 34], wingR2: [0, 0, 26],
      wingL1: [0, 0, 34], wingL2: [0, 0, 26],
      legBR1: [92, 0, 0], legBR2: [-108, 0, 0], legBL1: [92, 0, 0], legBL2: [-108, 0, 0],
      neck: [-18, 0, 0], head: [14, 0, 0],
    },
  },
  {
    id: 'perched',
    label: '앉아 있기',
    keywords: ['앉', '가지', 'perch', 'perched'],
    species: ['bird'],
    joints: { neck: [-8, 0, 0], head: [6, 0, 0], tail: [-14, 0, 0] },
  },
];

export const ANIMAL_POSE_BY_ID: Record<string, AnimalPose> = Object.fromEntries(
  ANIMAL_POSES.map((p) => [p.id, p]),
);

export function animalPosesFor(species: AnimalSpecies): AnimalPose[] {
  return ANIMAL_POSES.filter((p) => !p.species || p.species.includes(species));
}
