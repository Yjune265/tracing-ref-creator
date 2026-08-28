import type { CameraSpec, PropShape, Vec3 } from '../types';

export interface PoseProp {
  shape: PropShape;
  position: Vec3;
  rotation?: Vec3;
  size?: Vec3;
  /** Parent the prop to a bone of the figure instead of the world. */
  attachBone?: string;
}

export interface PoseDef {
  id: string;
  label: string;
  /** Matched by the offline language engine — Korean and English, lowercase. */
  keywords: string[];
  joints: Record<string, Vec3>;
  /** Entity transform the pose needs (airborne poses, lying down, ...). */
  root?: { position?: Vec3; rotation?: Vec3 };
  /** Skip the automatic "drop until it touches the floor" pass. */
  airborne?: boolean;
  /**
   * Only involves arms, chest and head, so it can be layered on top of a
   * stance — "의자에 앉아 턱을 괴고 생각하는" is sitting_chair + thinking.
   */
  upper?: boolean;
  /** Hand shapes this pose implies — a fist for a punch, a grip for a sword. */
  hands?: { R?: string; L?: string };
  /** Props that make the pose readable (a chair to sit on, a sword to hold). */
  props?: PoseProp[];
  camera?: Partial<CameraSpec>;
}

/**
 * Angles are anatomical degrees relative to the rest pose:
 *   x  flexion   (+ tips the bone toward the figure's front)
 *   y  twist     (+ internal rotation / turn to the figure's right)
 *   z  abduction (+ swings a limb away from the midline)
 * Left-side bones mirror automatically, so both sides share the same numbers.
 */
export const POSES: PoseDef[] = [
  {
    id: 'standing',
    label: '서 있기',
    keywords: ['서 있', '서있', '스탠딩', '차렷', '기본', '직립', 'stand', 'standing', 'idle', 'default', 'neutral'],
    joints: {
      upperArmR: [4, 0, 5], forearmR: [12, 12, 0], handR: [-4, 0, 0],
      upperArmL: [4, 0, 5], forearmL: [12, 12, 0], handL: [-4, 0, 0],
      head: [2, 0, 0],
    },
  },
  {
    id: 'contrapposto',
    label: '한쪽 다리에 체중 (콘트라포스토)',
    keywords: ['콘트라포스토', '짝다리', '기대어 서', '편하게 서', '자연스럽게 서', 'contrapposto', 'casual stand', 'relaxed stand', 'weight shift'],
    joints: {
      hips: [0, 0, 5], spine: [0, 0, -3], chest: [0, 0, -5], neck: [0, 0, 3], head: [0, -6, 2],
      thighR: [-2, 0, -1], shinR: [-3, 0, 0],
      thighL: [6, 0, 9], shinL: [-16, 0, 0], footL: [-9, 0, 0],
      upperArmR: [6, 0, 4], forearmR: [16, 14, 0],
      upperArmL: [2, 0, 8], forearmL: [10, 10, 0],
    },
  },
  {
    id: 'tpose',
    label: 'T 포즈',
    keywords: ['t포즈', 't 포즈', 'tpose', 't-pose', 't pose', '티포즈'],
    joints: { upperArmR: [0, 0, 82], upperArmL: [0, 0, 82] },
  },
  {
    id: 'apose',
    label: 'A 포즈',
    keywords: ['a포즈', 'a 포즈', 'apose', 'a-pose', 'a pose', '에이포즈'],
    joints: { upperArmR: [0, 0, 37], upperArmL: [0, 0, 37] },
  },
  {
    id: 'sitting_chair',
    label: '의자에 앉기',
    keywords: ['의자에 앉', '의자', '앉아', '앉은', '앉아있', '착석', 'sit', 'sitting', 'seated', 'chair', 'on a chair'],
    joints: {
      thighR: [88, 0, 4], shinR: [-88, 0, 0], footR: [2, 0, 0],
      thighL: [88, 0, 4], shinL: [-88, 0, 0], footL: [2, 0, 0],
      spine: [3, 0, 0], chest: [2, 0, 0],
      upperArmR: [14, 0, 6], forearmR: [24, 14, 0], handR: [-8, 0, 0],
      upperArmL: [14, 0, 6], forearmL: [24, 14, 0], handL: [-8, 0, 0],
    },
    props: [{ shape: 'chair', position: [0, 0, 0.07] }],
  },
  {
    id: 'sitting_cross',
    label: '양반다리로 앉기',
    keywords: ['양반다리', '책상다리', '바닥에 앉', '가부좌', '명상', 'cross-legged', 'crosslegged', 'sit on floor', 'lotus', 'meditat'],
    joints: {
      thighR: [58, -22, 52], shinR: [-122, 18, 0], footR: [-14, 0, 0],
      thighL: [58, -22, 52], shinL: [-122, 18, 0], footL: [-14, 0, 0],
      spine: [5, 0, 0],
      upperArmR: [10, 0, 13], forearmR: [32, 22, 0], handR: [-12, 0, 0],
      upperArmL: [10, 0, 13], forearmL: [32, 22, 0], handL: [-12, 0, 0],
    },
  },
  {
    id: 'sitting_ground',
    label: '바닥에 다리 뻗고 앉기',
    keywords: ['다리 뻗고', '바닥에 다리', '주저앉', 'sit on the ground', 'legs out', 'sitting ground'],
    joints: {
      thighR: [76, 0, 7], shinR: [-8, 0, 0], footR: [-16, 0, 0],
      thighL: [76, 0, 7], shinL: [-8, 0, 0], footL: [-16, 0, 0],
      spine: [-8, 0, 0], chest: [-4, 0, 0],
      upperArmR: [-52, 0, 14], forearmR: [14, 0, 0], handR: [30, 0, 0],
      upperArmL: [-52, 0, 14], forearmL: [14, 0, 0], handL: [30, 0, 0],
    },
  },
  {
    id: 'kneeling',
    label: '무릎 꿇기',
    keywords: ['무릎', '무릎 꿇', '꿇어', 'kneel', 'kneeling'],
    joints: {
      thighR: [-6, 0, 3], shinR: [-148, 0, 0], footR: [-32, 0, 0],
      thighL: [-6, 0, 3], shinL: [-148, 0, 0], footL: [-32, 0, 0],
      spine: [4, 0, 0],
      upperArmR: [8, 0, 5], forearmR: [22, 12, 0],
      upperArmL: [8, 0, 5], forearmL: [22, 12, 0],
    },
  },
  {
    id: 'kneel_one',
    label: '한쪽 무릎 꿇기 (프로포즈)',
    keywords: ['한쪽 무릎', '프로포즈', '기사', '한무릎', 'one knee', 'proposal', 'propose', 'kneel one'],
    joints: {
      thighR: [-8, 0, 4], shinR: [-146, 0, 0], footR: [-30, 0, 0],
      thighL: [94, 0, 6], shinL: [-86, 0, 0], footL: [4, 0, 0],
      spine: [6, 0, 0], chest: [2, 0, 0], head: [-6, 0, 0],
      upperArmR: [42, 0, 8], forearmR: [78, 25, 0], handR: [-14, 0, 0],
      upperArmL: [10, 0, 6], forearmL: [26, 14, 0],
    },
  },
  {
    id: 'crouch',
    label: '웅크리기 / 스쿼트',
    keywords: ['웅크', '쪼그', '스쿼트', '쭈그', '앉은 자세로 숨', 'crouch', 'squat', 'crouching'],
    joints: {
      thighR: [96, 0, 16], shinR: [-122, 0, 0], footR: [26, 0, 0],
      thighL: [96, 0, 16], shinL: [-122, 0, 0], footL: [26, 0, 0],
      spine: [22, 0, 0], chest: [8, 0, 0], neck: [-14, 0, 0], head: [-10, 0, 0],
      upperArmR: [26, 0, 10], forearmR: [62, 20, 0],
      upperArmL: [26, 0, 10], forearmL: [62, 20, 0],
    },
  },
  {
    id: 'lying_back',
    label: '누워 있기 (등을 대고)',
    keywords: ['누워', '누운', '눕', '드러누', 'lying', 'lie down', 'laying', 'on back', 'supine'],
    root: { rotation: [-90, 0, 0] },
    joints: {
      upperArmR: [0, 0, 28], forearmR: [10, 10, 0],
      upperArmL: [0, 0, 28], forearmL: [10, 10, 0],
      thighR: [0, 0, 6], shinR: [-10, 0, 0], footR: [-18, 0, 0],
      thighL: [0, 0, 6], shinL: [-10, 0, 0], footL: [-18, 0, 0],
      head: [-4, 0, 0],
    },
    camera: { elevation: 34, distance: 3.6 },
  },
  {
    id: 'lying_front',
    label: '엎드리기',
    keywords: ['엎드', '배를 대고', 'prone', 'lying face down', 'on stomach'],
    root: { rotation: [90, 0, 0] },
    joints: {
      upperArmR: [0, 0, 62], forearmR: [92, 30, 0],
      upperArmL: [0, 0, 62], forearmL: [92, 30, 0],
      thighR: [0, 0, 8], shinR: [-28, 0, 0], footR: [-20, 0, 0],
      thighL: [0, 0, 8], shinL: [-28, 0, 0], footL: [-20, 0, 0],
      neck: [-22, 0, 0], head: [-16, 0, 0], spine: [-8, 0, 0], chest: [-6, 0, 0],
    },
    camera: { elevation: 34, distance: 3.6 },
  },
  {
    id: 'sleeping_side',
    label: '옆으로 누워 자기',
    keywords: ['자는', '잠', '옆으로 누', '수면', 'sleep', 'sleeping', 'curled'],
    root: { rotation: [-88, 0, 78] },
    joints: {
      thighR: [62, 0, 4], shinR: [-72, 0, 0], footR: [-18, 0, 0],
      thighL: [52, 0, 2], shinL: [-64, 0, 0], footL: [-18, 0, 0],
      upperArmR: [48, 0, 14], forearmR: [86, 30, 0],
      upperArmL: [42, 0, 8], forearmL: [96, 30, 0],
      spine: [12, 0, 0], chest: [8, 0, 0], neck: [10, 0, 0], head: [6, 0, 0],
    },
    camera: { elevation: 32, distance: 3.4 },
  },
  {
    id: 'walking',
    label: '걷기',
    keywords: ['걷', '걸어', '보행', '산책', 'walk', 'walking', 'stroll'],
    hands: { R: 'relaxed', L: 'relaxed' },
    joints: {
      thighR: [26, 0, 3], shinR: [-14, 0, 0], footR: [6, 0, 0],
      thighL: [-18, 0, 3], shinL: [-24, 0, 0], footL: [-22, 0, 0],
      upperArmR: [-22, 0, 6], forearmR: [26, 14, 0],
      upperArmL: [24, 0, 6], forearmL: [32, 14, 0],
      spine: [4, 0, 0], chest: [0, 5, 0],
    },
  },
  {
    id: 'running',
    label: '달리기',
    keywords: ['달리', '뛰는', '뛰어', '조깅', '질주', 'run', 'running', 'sprint', 'jog', 'dash'],
    hands: { R: 'fist', L: 'fist' },
    joints: {
      thighR: [52, 0, 4], shinR: [-34, 0, 0], footR: [12, 0, 0],
      thighL: [-26, 0, 4], shinL: [-78, 0, 0], footL: [-28, 0, 0],
      upperArmR: [-46, 0, 9], forearmR: [88, 18, 0], handR: [-10, 0, 0],
      upperArmL: [54, 0, 9], forearmL: [96, 18, 0], handL: [-10, 0, 0],
      spine: [11, 0, 0], chest: [3, -8, 0], neck: [-9, 0, 0], head: [-5, 0, 0],
    },
  },
  {
    id: 'jumping',
    label: '점프',
    keywords: ['점프', '뛰어올', '도약', '공중', 'jump', 'jumping', 'leap', 'mid-air'],
    root: { position: [0, 0.38, 0] },
    airborne: true,
    hands: { R: 'open', L: 'open' },
    joints: {
      thighR: [46, 0, 9], shinR: [-84, 0, 0], footR: [-28, 0, 0],
      thighL: [22, 0, 7], shinL: [-52, 0, 0], footL: [-30, 0, 0],
      upperArmR: [-18, 0, 148], forearmR: [26, 0, 0],
      upperArmL: [-18, 0, 148], forearmL: [26, 0, 0],
      spine: [-6, 0, 0], chest: [-4, 0, 0], head: [-8, 0, 0],
    },
  },
  {
    id: 'hands_up',
    label: '만세 / 두 손 들기',
    keywords: ['만세', '두 손 들', '양손 들', '손들', '항복', '팔 들어올', 'hands up', 'arms up', 'raise both arms', 'surrender', 'cheer'],
    upper: true,
    hands: { R: 'open', L: 'open' },
    joints: {
      upperArmR: [-6, 0, 166], forearmR: [10, 0, 0],
      upperArmL: [-6, 0, 166], forearmL: [10, 0, 0],
      chest: [-6, 0, 0], neck: [-8, 0, 0], head: [-10, 0, 0],
    },
  },
  {
    id: 'wave',
    label: '손 흔들기',
    keywords: ['손 흔', '인사하는', '반갑', '하이', 'wave', 'waving', 'greet', 'hello'],
    upper: true,
    hands: { R: 'open', L: 'relaxed' },
    joints: {
      upperArmR: [-6, 0, 146], forearmR: [34, 0, 0], handR: [-16, 0, 22],
      upperArmL: [6, 0, 7], forearmL: [16, 14, 0],
      head: [0, -8, 4], chest: [0, -4, 0],
    },
  },
  {
    id: 'pointing',
    label: '가리키기',
    keywords: ['가리키', '지목', '손가락', 'point', 'pointing'],
    upper: true,
    hands: { R: 'point', L: 'relaxed' },
    joints: {
      upperArmR: [76, 0, 16], forearmR: [8, 0, 0], handR: [-12, 0, 0],
      upperArmL: [4, 0, 6], forearmL: [14, 12, 0],
      chest: [0, -12, 0], head: [0, -6, 0], spine: [2, 0, 0],
    },
  },
  {
    id: 'arms_crossed',
    label: '팔짱 끼기',
    keywords: ['팔짱', '팔 꼬', 'arms crossed', 'crossed arms', 'fold arms'],
    upper: true,
    joints: {
      upperArmR: [30, 0, 8], forearmR: [130, 42, 0], handR: [-8, 0, -14],
      upperArmL: [26, 0, 6], forearmL: [126, 46, 0], handL: [-8, 0, -14],
      chest: [4, 0, 0], head: [-2, 0, 0],
    },
  },
  {
    id: 'thinking',
    label: '턱 괴고 생각하기',
    keywords: ['생각', '고민', '턱을 괴', '턱 괴', '사색', 'think', 'thinking', 'ponder', 'chin'],
    upper: true,
    hands: { R: 'pinch', L: 'relaxed' },
    joints: {
      upperArmR: [14, 0, -26], forearmR: [150, 46, 0], handR: [-22, 0, -14],
      upperArmL: [26, 0, -22], forearmL: [92, 58, 0], handL: [-12, 0, 0],
      head: [14, -8, 7], neck: [8, -6, 4], spine: [6, 0, 0], chest: [4, 0, 0],
    },
  },
  {
    id: 'praying',
    label: '기도하기',
    keywords: ['기도', '두손 모', '두 손 모', '빌', 'pray', 'praying', 'hands together'],
    upper: true,
    hands: { R: 'open', L: 'open' },
    joints: {
      upperArmR: [44, 0, 9], forearmR: [104, 34, 0], handR: [-16, 0, -8],
      upperArmL: [44, 0, 9], forearmL: [104, 34, 0], handL: [-16, 0, -8],
      head: [14, 0, 0], neck: [6, 0, 0], spine: [4, 0, 0],
    },
  },
  {
    id: 'bowing',
    label: '인사 / 절하기',
    keywords: ['인사', '절하', '고개 숙', '숙여', 'bow', 'bowing', 'greeting bow'],
    joints: {
      spine: [32, 0, 0], chest: [16, 0, 0], neck: [10, 0, 0], head: [4, 0, 0],
      thighR: [-14, 0, 3], thighL: [-14, 0, 3],
      upperArmR: [10, 0, -2], forearmR: [16, 8, 0],
      upperArmL: [10, 0, -2], forearmL: [16, 8, 0],
    },
  },
  {
    id: 'stretch',
    label: '기지개 켜기',
    keywords: ['기지개', '스트레칭', '늘이', 'stretch', 'stretching', 'yawn'],
    hands: { R: 'open', L: 'open' },
    joints: {
      upperArmR: [-12, 0, 162], forearmR: [18, 0, 0],
      upperArmL: [-12, 0, 162], forearmL: [18, 0, 0],
      spine: [-14, 0, 0], chest: [-10, 0, 0], neck: [-12, 0, 0], head: [-14, 0, 0],
      thighR: [-6, 0, 4], thighL: [-6, 0, 4],
    },
  },
  {
    id: 'fighting',
    label: '파이팅 자세',
    keywords: ['파이팅', '싸움', '격투', '복싱', '가드', '전투', 'fight', 'fighting', 'combat', 'boxing', 'guard', 'stance'],
    hands: { R: 'fist', L: 'fist' },
    joints: {
      hips: [0, -28, 0], chest: [4, -6, 0], spine: [6, 0, 0], head: [0, 30, 0],
      thighR: [-16, 0, 12], shinR: [-22, 0, 0], footR: [-8, 0, 0],
      thighL: [14, 0, 14], shinL: [-30, 0, 0], footL: [4, 0, 0],
      upperArmR: [22, 0, 16], forearmR: [132, 38, 0], handR: [-14, 0, 0],
      upperArmL: [30, 0, 13], forearmL: [122, 34, 0], handL: [-14, 0, 0],
    },
  },
  {
    id: 'punch',
    label: '펀치',
    keywords: ['펀치', '주먹', '때리', '치는', 'punch', 'punching', 'strike'],
    hands: { R: 'fist', L: 'fist' },
    joints: {
      hips: [0, 16, 0], chest: [2, 26, 0], spine: [6, 6, 0], head: [0, -22, 0],
      upperArmR: [90, 0, 10], forearmR: [4, 0, 0], handR: [-6, 0, 0],
      upperArmL: [24, 0, 14], forearmL: [128, 36, 0], handL: [-12, 0, 0],
      thighR: [-16, 0, 7], shinR: [-18, 0, 0], footR: [-14, 0, 0],
      thighL: [18, 0, 10], shinL: [-24, 0, 0], footL: [6, 0, 0],
    },
  },
  {
    id: 'kick',
    label: '발차기',
    keywords: ['발차기', '차는', '킥', '태권', 'kick', 'kicking'],
    hands: { R: 'fist', L: 'fist' },
    joints: {
      thighR: [104, 0, 6], shinR: [-16, 0, 0], footR: [-26, 0, 0],
      thighL: [-10, 0, 4], shinL: [-10, 0, 0], footL: [-6, 0, 0],
      spine: [-14, 0, 0], chest: [-6, 0, 0],
      upperArmR: [-24, 0, 62], forearmR: [46, 10, 0],
      upperArmL: [26, 0, 58], forearmL: [52, 10, 0],
      hips: [0, 8, 0],
    },
  },
  {
    id: 'sword',
    label: '검 들기',
    keywords: ['검', '칼', '무사', '사무라이', '기사', 'sword', 'katana', 'blade', 'swordsman'],
    hands: { R: 'grip', L: 'grip' },
    joints: {
      hips: [0, -20, 0], spine: [6, 0, 0], chest: [2, -6, 0], head: [0, 24, 0],
      upperArmR: [34, 0, 12], forearmR: [96, 28, 0], handR: [-18, 0, 0],
      upperArmL: [30, 0, 10], forearmL: [104, 30, 0], handL: [-18, 0, 0],
      thighR: [-14, 0, 11], shinR: [-18, 0, 0],
      thighL: [12, 0, 13], shinL: [-26, 0, 0], footL: [4, 0, 0],
    },
    props: [{ shape: 'sword', position: [0, 0.06, 0.02], rotation: [-58, 0, 0], attachBone: 'handR' }],
  },
  {
    id: 'aiming',
    label: '조준하기',
    keywords: ['조준', '겨누', '총', '사격', 'aim', 'aiming', 'shoot', 'gun', 'pistol'],
    hands: { R: 'grip', L: 'grip' },
    joints: {
      hips: [0, -22, 0], chest: [0, -14, 0], head: [0, 34, 0], spine: [6, 0, 0],
      upperArmR: [84, 0, 12], forearmR: [14, 0, 0], handR: [-8, 0, 0],
      upperArmL: [78, 0, 26], forearmL: [54, -28, 0], handL: [-8, 0, 0],
      thighR: [-16, 0, 12], shinR: [-20, 0, 0],
      thighL: [14, 0, 12], shinL: [-24, 0, 0], footL: [4, 0, 0],
    },
    props: [{ shape: 'gun', position: [0, 0.05, 0.01], rotation: [-84, 0, 0], attachBone: 'handR' }],
  },
  {
    id: 'pushing',
    label: '밀기',
    keywords: ['밀는', '미는', '밀어', '밀기', 'push', 'pushing'],
    hands: { R: 'open', L: 'open' },
    joints: {
      upperArmR: [80, 0, 11], forearmR: [24, 0, 0], handR: [-24, 0, 0],
      upperArmL: [80, 0, 11], forearmL: [24, 0, 0], handL: [-24, 0, 0],
      spine: [16, 0, 0], chest: [6, 0, 0], neck: [-10, 0, 0],
      thighR: [-24, 0, 6], shinR: [-26, 0, 0], footR: [-16, 0, 0],
      thighL: [18, 0, 9], shinL: [-22, 0, 0], footL: [8, 0, 0],
    },
  },
  {
    id: 'carrying',
    label: '물건 들기',
    keywords: ['들고', '나르', '옮기', '상자', 'carry', 'carrying', 'hold box', 'lift'],
    upper: true,
    hands: { R: 'grip', L: 'grip' },
    joints: {
      upperArmR: [58, 0, 14], forearmR: [72, 28, 0], handR: [-10, 0, 0],
      upperArmL: [58, 0, 14], forearmL: [72, 28, 0], handL: [-10, 0, 0],
      spine: [-8, 0, 0], chest: [-4, 0, 0],
      thighR: [-4, 0, 4], thighL: [-4, 0, 4],
    },
    props: [{ shape: 'crate', position: [0, 0.32, 0.32], size: [0.38, 0.32, 0.32], attachBone: 'chest' }],
  },
  {
    id: 'climbing',
    label: '기어오르기',
    keywords: ['오르', '매달', '클라이밍', '등반', 'climb', 'climbing', 'hang'],
    hands: { R: 'grip', L: 'grip' },
    joints: {
      upperArmR: [8, 0, 152], forearmR: [30, 0, 0], handR: [-20, 0, 0],
      upperArmL: [34, 0, 92], forearmL: [74, 22, 0], handL: [-20, 0, 0],
      thighR: [78, 0, 26], shinR: [-74, 0, 0], footR: [-14, 0, 0],
      thighL: [-8, 0, 6], shinL: [-16, 0, 0], footL: [-24, 0, 0],
      spine: [6, 0, 0], chest: [2, -8, 0], head: [-12, 0, 0],
    },
  },
  {
    id: 'flying',
    label: '하늘을 나는 자세',
    keywords: ['날아', '비행', '하늘', '슈퍼히어로', '히어로', 'fly', 'flying', 'superhero', 'soar'],
    root: { position: [0, 1.25, 0], rotation: [58, 0, 0] },
    airborne: true,
    hands: { R: 'fist', L: 'fist' },
    joints: {
      upperArmR: [166, 0, 8], forearmR: [6, 0, 0],
      upperArmL: [40, 0, 16], forearmL: [30, 0, 0],
      thighR: [-24, 0, 8], shinR: [-32, 0, 0], footR: [-34, 0, 0],
      thighL: [-16, 0, 6], shinL: [-46, 0, 0], footL: [-34, 0, 0],
      neck: [-26, 0, 0], head: [-18, 0, 0], spine: [-8, 0, 0],
    },
    camera: { elevation: -6, distance: 4.4, azimuth: 32 },
  },
  {
    id: 'dancing',
    label: '춤추기',
    keywords: ['춤', '댄스', '무용', 'dance', 'dancing'],
    hands: { R: 'open', L: 'open' },
    joints: {
      hips: [0, 14, 7], spine: [4, 0, -4], chest: [0, -14, -6], head: [6, -12, 4],
      upperArmR: [-16, 0, 152], forearmR: [42, 0, 0], handR: [-16, 0, 0],
      upperArmL: [26, 0, 38], forearmL: [84, 44, 0], handL: [-16, 0, 0],
      thighR: [14, 0, 18], shinR: [-28, 0, 0], footR: [-22, 0, 0],
      thighL: [-8, 0, 6], shinL: [-10, 0, 0],
    },
  },
  {
    id: 'falling',
    label: '넘어지기 / 낙하',
    keywords: ['넘어지', '떨어지', '추락', '낙하', 'fall', 'falling', 'tumble'],
    root: { position: [0, 1.05, 0], rotation: [-38, 12, 18] },
    airborne: true,
    hands: { R: 'open', L: 'open' },
    joints: {
      upperArmR: [-52, 0, 96], forearmR: [58, 0, 0],
      upperArmL: [-38, 0, 128], forearmL: [42, 0, 0],
      thighR: [66, 0, 22], shinR: [-58, 0, 0], footR: [-20, 0, 0],
      thighL: [26, 0, 16], shinL: [-96, 0, 0], footL: [-20, 0, 0],
      spine: [-10, 0, 0], chest: [-6, 0, 0], head: [-16, 0, 0],
    },
    camera: { elevation: 18, distance: 4.4 },
  },
];

export const POSE_BY_ID: Record<string, PoseDef> = Object.fromEntries(POSES.map((p) => [p.id, p]));

export function findPose(id: string | undefined): PoseDef | undefined {
  if (!id) return undefined;
  return POSE_BY_ID[id];
}
