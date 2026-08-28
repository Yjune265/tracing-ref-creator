import type { Vec3 } from '../types';
import { FINGER_NAMES } from './bones';

/**
 * Hand shapes. Fingers use the same anatomical convention as every other
 * joint: +x curls the segment into the palm, +z spreads it sideways.
 * Values are listed per finger as the three segments from knuckle to tip.
 */
export interface HandPose {
  id: string;
  label: string;
  keywords: string[];
  /** finger name → [segment1, segment2, segment3] angle triples. */
  fingers: Record<string, [Vec3, Vec3, Vec3]>;
}

const curl = (a: number, b: number, c: number, spread = 0): [Vec3, Vec3, Vec3] => [
  [a, 0, spread], [b, 0, 0], [c, 0, 0],
];

function shape(
  thumb: [Vec3, Vec3, Vec3],
  index: [Vec3, Vec3, Vec3],
  middle: [Vec3, Vec3, Vec3],
  ring: [Vec3, Vec3, Vec3],
  pinky: [Vec3, Vec3, Vec3],
): Record<string, [Vec3, Vec3, Vec3]> {
  return { thumb, index, middle, ring, pinky };
}

export const HAND_POSES: HandPose[] = [
  {
    id: 'relaxed', label: '자연스럽게', keywords: ['자연', 'relaxed', 'natural'],
    fingers: shape(
      [[14, 0, -6], [16, 0, 0], [10, 0, 0]],
      curl(26, 30, 18, 1),
      curl(30, 34, 20, -1),
      curl(33, 37, 21, -3),
      curl(36, 39, 22, -6),
    ),
  },
  {
    id: 'open', label: '편 손', keywords: ['편', '펴', '쫙', 'open', 'flat', 'palm'],
    fingers: shape(
      curl(0, 0, 0),
      curl(2, 2, 0, 4),
      curl(2, 2, 0, 0),
      curl(2, 2, 0, -4),
      curl(2, 2, 0, -9),
    ),
  },
  {
    id: 'fist', label: '주먹', keywords: ['주먹', '쥔', 'fist', 'clench'],
    fingers: shape(
      [[34, 0, -14], [42, 0, 0], [26, 0, 0]],
      curl(88, 98, 62),
      curl(90, 100, 64),
      curl(90, 100, 64),
      curl(88, 98, 62),
    ),
  },
  {
    id: 'grip', label: '쥐기 (도구)', keywords: ['잡', '쥐', '들고', 'grip', 'hold', 'grasp'],
    fingers: shape(
      [[26, 0, -22], [30, 0, 0], [16, 0, 0]],
      curl(62, 72, 40),
      curl(66, 76, 42),
      curl(68, 78, 44),
      curl(68, 78, 44),
    ),
  },
  {
    id: 'point', label: '검지로 가리키기', keywords: ['가리키', '검지', 'point', 'index'],
    fingers: shape(
      [[30, 0, -10], [26, 0, 0], [14, 0, 0]],
      curl(2, 2, 0),
      curl(92, 100, 62),
      curl(92, 100, 62),
      curl(90, 98, 60),
    ),
  },
  {
    id: 'peace', label: '브이', keywords: ['브이', '피스', 'peace', 'victory'],
    fingers: shape(
      [[36, 0, -8], [40, 0, 0], [22, 0, 0]],
      curl(2, 2, 0, 12),
      curl(2, 2, 0, -10),
      curl(92, 100, 62),
      curl(90, 98, 60),
    ),
  },
  {
    id: 'pinch', label: '집기', keywords: ['집', '핀치', 'pinch', 'ok'],
    fingers: shape(
      [[28, 0, -30], [34, 0, 0], [22, 0, 0]],
      curl(46, 34, 24, 2),
      curl(28, 30, 18),
      curl(34, 36, 20, -3),
      curl(40, 40, 22, -7),
    ),
  },
  {
    id: 'thumbsup', label: '엄지 척', keywords: ['엄지', '최고', 'thumbs up', 'thumb'],
    fingers: shape(
      [[-16, 0, -10], [0, 0, 0], [0, 0, 0]],
      curl(96, 104, 66),
      curl(96, 104, 66),
      curl(94, 102, 64),
      curl(92, 100, 62),
    ),
  },
];

export const HAND_POSE_BY_ID: Record<string, HandPose> = Object.fromEntries(
  HAND_POSES.map((p) => [p.id, p]),
);

/** Expands a hand preset into `boneName → angles` for one side. */
export function handJoints(poseId: string, side: 'R' | 'L'): Record<string, Vec3> {
  const pose = HAND_POSE_BY_ID[poseId];
  if (!pose) return {};
  const out: Record<string, Vec3> = {};
  for (const finger of FINGER_NAMES) {
    const segments = pose.fingers[finger];
    if (!segments) continue;
    segments.forEach((angles, i) => {
      out[`${finger}${side}${i + 1}`] = [...angles] as Vec3;
    });
  }
  return out;
}
