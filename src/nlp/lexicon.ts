import type { AnimalSpecies, HumanBuild, PropShape } from '../types';

/**
 * Word lists for the offline engine. Korean first (that is what most
 * descriptions are written in here) with English synonyms alongside, so the
 * tool still understands a prompt when the Claude backend is not configured.
 */

const PARTICLE = '(?:을|를|이|가|은|는|과|와|에|에서|에게|한테|로|으로|의|도|랑|이랑|께|만|부터|까지)?';

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Single-syllable Korean nouns need boundaries or they match inside other words. */
function matcher(word: string): RegExp {
  if (/^[\x20-\x7f]+$/.test(word)) return new RegExp(`(^|[^a-z])${escapeRe(word)}`, 'i');
  if (word.length === 1) {
    return new RegExp(`(^|[^가-힣])${escapeRe(word)}${PARTICLE}(?![가-힣])`);
  }
  return new RegExp(escapeRe(word));
}

const cache = new Map<string, RegExp>();
export function hasWord(text: string, word: string): boolean {
  let re = cache.get(word);
  if (!re) {
    re = matcher(word);
    cache.set(word, re);
  }
  return re.test(text);
}

export function matchAny(text: string, words: string[]): string | null {
  let best: string | null = null;
  for (const w of words) {
    if (hasWord(text, w) && (!best || w.length > best.length)) best = w;
  }
  return best;
}

export const HUMAN_WORDS = [
  '사람', '인물', '인체', '남자', '여자', '남성', '여성', '소년', '소녀', '아이', '어린이', '아기',
  '캐릭터', '모델', '청년', '노인', '전사', '기사', '무사', '학생', '군인',
  '할머니', '할아버지', '아저씨', '아줌마', '누나', '언니', '형', '오빠', '동생', '친구',
  '선수', '댄서', '가수', '마법사', '닌자', '해적', '경찰', '의사', '요리사',
  'person', 'people', 'man', 'woman', 'human', 'figure', 'character', 'model',
  'boy', 'girl', 'child', 'kid', 'guy', 'lady', 'male', 'female', 'warrior', 'knight', 'soldier',
];

export const BUILD_WORDS: { words: string[]; build: HumanBuild }[] = [
  { words: ['마른', '슬림', '날씬', '가녀', 'slim', 'skinny', 'slender', 'thin'], build: 'slim' },
  { words: ['근육', '건장', '우람', '탄탄', 'muscular', 'athletic', 'buff', 'muscled'], build: 'muscular' },
  { words: ['뚱뚱', '통통', '덩치', '거구', 'heavy', 'fat', 'chubby', 'large build'], build: 'heavy' },
  { words: ['아이', '어린이', '아기', '소년', '소녀', '유아', 'child', 'kid', 'boy', 'girl', 'toddler'], build: 'child' },
];

export const ANIMAL_WORDS: { words: string[]; species: AnimalSpecies }[] = [
  { words: ['강아지', '멍멍', '개', 'dog', 'puppy'], species: 'dog' },
  { words: ['고양이', '야옹', '냐옹', '고냥', 'cat', 'kitten'], species: 'cat' },
  { words: ['늑대', 'wolf'], species: 'wolf' },
  { words: ['말', '조랑말', 'horse', 'pony'], species: 'horse' },
  { words: ['사슴', 'deer', 'stag'], species: 'deer' },
  { words: ['곰', 'bear'], species: 'bear' },
  { words: ['토끼', 'rabbit', 'bunny'], species: 'rabbit' },
  { words: ['새', '참새', '비둘기', '까마귀', 'bird', 'sparrow', 'crow', 'pigeon'], species: 'bird' },
  { words: ['동물', 'animal', 'creature'], species: 'generic' },
];

export const PROP_WORDS: { words: string[]; shape: PropShape }[] = [
  { words: ['의자', '체어', 'chair', 'seat'], shape: 'chair' },
  { words: ['스툴', '등받이 없', 'stool'], shape: 'stool' },
  { words: ['책상', '탁자', '테이블', 'desk', 'table'], shape: 'table' },
  { words: ['벤치', 'bench'], shape: 'bench' },
  { words: ['침대', '매트리스', 'bed', 'mattress'], shape: 'bed' },
  { words: ['계단', 'stairs', 'steps'], shape: 'stairs' },
  { words: ['벽', 'wall'], shape: 'wall' },
  { words: ['사다리', 'ladder'], shape: 'ladder' },
  { words: ['나무 상자', '木', 'crate'], shape: 'crate' },
  { words: ['상자', '박스', 'box'], shape: 'box' },
  { words: ['공', '구슬', 'ball'], shape: 'ball' },
  { words: ['원기둥', '기둥', 'cylinder', 'pillar'], shape: 'cylinder' },
  { words: ['원뿔', 'cone'], shape: 'cone' },
  { words: ['도넛', 'torus', 'donut'], shape: 'torus' },
  { words: ['검', '칼', '카타나', '장검', 'sword', 'katana', 'blade'], shape: 'sword' },
  { words: ['지팡이', '막대기', '창', 'staff', 'stick', 'spear', 'cane'], shape: 'staff' },
  { words: ['방패', 'shield'], shape: 'shield' },
  { words: ['활', '양궁', 'bow', 'archery'], shape: 'bow' },
  { words: ['총', '권총', '소총', 'gun', 'pistol', 'rifle'], shape: 'gun' },
  { words: ['우산', 'umbrella', 'parasol'], shape: 'umbrella' },
  { words: ['기타', '통기타', 'guitar'], shape: 'guitar' },
  { words: ['머그', '머그컵', '컵', '찻잔', 'mug', 'cup'], shape: 'mug' },
  { words: ['물병', '병', '보틀', 'bottle'], shape: 'bottle' },
  { words: ['책', '노트', 'book', 'notebook'], shape: 'book' },
  { words: ['휴대폰', '스마트폰', '핸드폰', '폰', 'phone', 'smartphone'], shape: 'phone' },
  { words: ['가방', '백팩', '배낭', 'bag', 'backpack'], shape: 'bag' },
  { words: ['스케이트보드', '보드', 'skateboard'], shape: 'skateboard' },
];

/** Props a figure holds in its hand rather than standing next to. */
export const HELD_SHAPES: PropShape[] = ['sword', 'staff', 'gun', 'bow', 'umbrella', 'guitar', 'phone', 'mug', 'bottle', 'book', 'bag'];

export const CAMERA_WORDS: { words: string[]; camera: { azimuth?: number; elevation?: number; distance?: number; target?: [number, number, number] } }[] = [
  { words: ['위에서', '부감', '하이앵글', '내려다', 'from above', 'top view', 'high angle', 'birds eye'], camera: { elevation: 52 } },
  { words: ['아래에서', '앙각', '로우앵글', '올려다', 'from below', 'low angle', 'worm'], camera: { elevation: -26 } },
  { words: ['옆에서', '측면', '옆모습', '프로필', 'side view', 'from the side', 'profile'], camera: { azimuth: 90, elevation: 4 } },
  { words: ['뒤에서', '뒷모습', '후면', 'from behind', 'back view', 'rear view'], camera: { azimuth: 180, elevation: 6 } },
  { words: ['정면', '앞에서', 'front view', 'from the front'], camera: { azimuth: 0, elevation: 4 } },
  { words: ['3/4', '사분의 삼', '비스듬', 'three quarter', '3 quarter'], camera: { azimuth: 36, elevation: 8 } },
  { words: ['클로즈업', '얼굴', '두상', 'close up', 'closeup', 'face', 'head shot'], camera: { distance: 1.3, target: [0, 1.55, 0] } },
  { words: ['상반신', '반신', '흉상', 'bust', 'upper body', 'half body'], camera: { distance: 2.3, target: [0, 1.3, 0] } },
  { words: ['전신', '풀샷', 'full body', 'full shot'], camera: { distance: 3.9, target: [0, 1.0, 0] } },
];

export const PLACEMENT_WORDS: { words: string[]; offset: [number, number, number] }[] = [
  { words: ['옆에', '옆', 'beside', 'next to', 'by the side'], offset: [0.95, 0, 0] },
  { words: ['앞에', '앞', 'in front', 'ahead'], offset: [0, 0, 0.9] },
  { words: ['뒤에', '뒤', 'behind'], offset: [0, 0, -0.9] },
  { words: ['위에', '위', 'on top', 'above'], offset: [0, 0, 0] },
];

export const NUMBER_WORDS: Record<string, number> = {
  한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, single: 1, couple: 2,
};

/** "두 명", "3명", "two people" → how many figures to create. */
export function detectCount(text: string): number {
  const digit = text.match(/(\d+)\s*(?:명|사람|인|people|persons|figures|characters)/);
  if (digit) return Math.min(6, Math.max(1, parseInt(digit[1], 10)));
  for (const [word, n] of Object.entries(NUMBER_WORDS)) {
    const re = /^[a-z]+$/.test(word)
      ? new RegExp(`\\b${word}\\s+(?:people|persons|figures|characters|men|women)`, 'i')
      : new RegExp(`${word}\\s*(?:명|사람|인)`);
    if (re.test(text)) return Math.min(6, n);
  }
  return 1;
}

export const INTENSITY_WORDS: { words: string[]; factor: number }[] = [
  { words: ['살짝', '약간', '조금', '가볍게', 'slightly', 'a little', 'subtle'], factor: 0.55 },
  { words: ['크게', '많이', '깊게', '과장', '힘껏', 'deeply', 'exaggerated', 'strongly', 'a lot'], factor: 1.35 },
];

export const FACING_WORDS: { words: string[]; rotationY: number }[] = [
  { words: ['뒤돌아', '등을 보', '돌아선', 'facing away', 'turned around', 'back turned'], rotationY: 180 },
  { words: ['왼쪽을 보', '왼쪽으로', 'facing left', 'turned left'], rotationY: 60 },
  { words: ['오른쪽을 보', '오른쪽으로', 'facing right', 'turned right'], rotationY: -60 },
];

export const LEG_WORDS: { words: string[]; joints: Record<string, [number, number, number]> }[] = [
  { words: ['다리를 꼬', '다리 꼬', 'crossed legs', 'legs crossed'],
    joints: { thighR: [8, -22, -12], shinR: [-16, 0, 0], thighL: [4, 14, 6], shinL: [-10, 0, 0], footL: [-6, 0, 0] } },
  { words: ['다리를 벌', '다리 벌', 'legs apart', 'wide stance'],
    joints: { thighR: [0, -6, 20], thighL: [0, 6, 20], footR: [0, 0, -8], footL: [0, 0, -8] } },
  { words: ['까치발', '발끝으로', 'tiptoe', 'on toes'],
    joints: { footR: [-34, 0, 0], footL: [-34, 0, 0], thighR: [-4, 0, 2], thighL: [-4, 0, 2] } },
  { words: ['무릎을 굽', '무릎 굽', 'knees bent'],
    joints: { thighR: [26, 0, 8], shinR: [-42, 0, 0], footR: [14, 0, 0], thighL: [24, 0, 7], shinL: [-40, 0, 0], footL: [14, 0, 0] } },
];

export const HEAD_WORDS: { words: string[]; joints: Record<string, [number, number, number]> }[] = [
  { words: ['고개를 들', '위를 보', '하늘을 보', '올려다보', 'looking up', 'head up'], joints: { neck: [-18, 0, 0], head: [-22, 0, 0] } },
  { words: ['고개를 숙', '아래를 보', '내려다보', '땅을 보', 'looking down', 'head down'], joints: { neck: [16, 0, 0], head: [20, 0, 0] } },
  { words: ['옆을 보', '고개를 돌', 'looking sideways', 'head turned'], joints: { neck: [0, -22, 0], head: [0, -26, 0] } },
  { words: ['고개를 기울', '갸웃', 'head tilted', 'tilting head'], joints: { neck: [0, 0, 14], head: [0, 0, 12] } },
];

export const ARM_WORDS: { words: string[]; side: 'R' | 'L' | 'both'; joints: Record<string, [number, number, number]> }[] = [
  { words: ['오른팔을 들', '오른손을 들', '오른손 들', 'right arm up', 'right hand up'], side: 'R', joints: { upperArm: [-6, 0, 158], forearm: [12, 0, 0] } },
  { words: ['왼팔을 들', '왼손을 들', '왼손 들', 'left arm up', 'left hand up'], side: 'L', joints: { upperArm: [-6, 0, 158], forearm: [12, 0, 0] } },
  { words: ['팔을 벌', '양팔을 벌', '팔 벌려', 'arms out', 'arms spread', 'open arms'], side: 'both', joints: { upperArm: [0, 0, 86], forearm: [6, 0, 0] } },
  { words: ['팔짱', 'arms folded'], side: 'both', joints: { upperArm: [28, 0, 7], forearm: [128, 44, 0] } },
  { words: ['허리에 손', '손을 허리', 'hands on hips', 'akimbo'], side: 'both', joints: { upperArm: [10, 0, 42], forearm: [86, 62, 0], hand: [-16, 0, 0] } },
  { words: ['주머니에 손', 'hands in pockets'], side: 'both', joints: { upperArm: [8, 0, 12], forearm: [34, 26, 0] } },
  { words: ['앞으로 뻗', '손을 내밀', 'reaching forward', 'arm forward'], side: 'both', joints: { upperArm: [82, 0, 8], forearm: [10, 0, 0] } },
  { words: ['위로 뻗', '손을 뻗어 올', 'reaching up', 'arm overhead'], side: 'both', joints: { upperArm: [-8, 0, 162], forearm: [12, 0, 0] } },
  { words: ['뒷짐', '손을 뒤로', 'hands behind back'], side: 'both', joints: { upperArm: [-24, 0, 6], forearm: [46, 40, 0], hand: [12, 0, 0] } },
  { words: ['머리를 감싸', '머리를 짚', 'hands on head'], side: 'both', joints: { upperArm: [16, 0, 96], forearm: [124, 30, 0], hand: [-18, 0, 0] } },
  { words: ['어깨동무', 'arm over shoulder'], side: 'R', joints: { upperArm: [10, 0, 82], forearm: [46, 20, 0] } },
];
