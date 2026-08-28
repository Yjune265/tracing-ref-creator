/**
 * Tool schema and prompt for the optional Claude backend.
 *
 * Keep the identifier lists in sync with the front-end source of truth:
 *   bones     → src/rig/bones.ts        poses   → src/rig/poses.ts
 *   props     → src/props/props.ts      animals → src/rig/animals.ts
 * The client sanitises anything it does not recognise (src/ai/validate.ts), so
 * drift degrades gracefully rather than breaking a scene.
 */

export const HUMAN_BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'clavicleR', 'upperArmR', 'forearmR', 'handR',
  'clavicleL', 'upperArmL', 'forearmL', 'handL',
  'thighR', 'shinR', 'footR',
  'thighL', 'shinL', 'footL',
];

/** Finger bones exist too, but hands are normally posed with a preset. */
export const FINGER_BONES = '<finger><side><1-3>, e.g. indexR1, thumbL3 — thumb, index, middle, ring, pinky';
export const HAND_POSES = ['relaxed', 'open', 'fist', 'grip', 'point', 'peace', 'pinch', 'thumbsup'];

export const HUMAN_POSES = [
  'standing', 'contrapposto', 'tpose', 'apose', 'sitting_chair', 'sitting_cross',
  'sitting_ground', 'kneeling', 'kneel_one', 'crouch', 'lying_back', 'lying_front',
  'sleeping_side', 'walking', 'running', 'jumping', 'hands_up', 'wave', 'pointing',
  'arms_crossed', 'thinking', 'praying', 'bowing', 'stretch', 'fighting', 'punch',
  'kick', 'sword', 'aiming', 'pushing', 'carrying', 'climbing', 'flying', 'dancing', 'falling',
];

export const PROP_SHAPES = [
  'box', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'chair', 'stool', 'table',
  'bench', 'bed', 'stairs', 'wall', 'ladder', 'sword', 'staff', 'shield', 'bow', 'gun',
  'umbrella', 'guitar', 'mug', 'bottle', 'book', 'phone', 'bag', 'crate', 'ball', 'skateboard',
];

export const ANIMAL_SPECIES = ['dog', 'cat', 'horse', 'bird', 'rabbit', 'wolf', 'deer', 'bear', 'generic'];
export const ANIMAL_POSES = ['standing', 'sitting', 'lying', 'walking', 'running', 'begging', 'flying', 'perched'];

export const ANIMAL_BONES = [
  'body', 'chest', 'neck', 'head', 'tail', 'tailTip', 'earR', 'earL',
  'legFR1', 'legFR2', 'legFR3', 'legFL1', 'legFL2', 'legFL3',
  'legBR1', 'legBR2', 'legBR3', 'legBL1', 'legBL2', 'legBL3',
  'beak', 'wingR1', 'wingR2', 'wingL1', 'wingL2',
];

const vec3 = (description) => ({
  type: 'array',
  description,
  items: { type: 'number' },
});

const jointArray = {
  type: 'array',
  description:
    'Per-bone angle overrides in degrees, applied on top of `pose`. Leave empty to use the library pose as-is.',
  items: {
    type: 'object',
    properties: {
      bone: { type: 'string', description: `Bone name. Humans: ${HUMAN_BONES.join(', ')}. Animals: ${ANIMAL_BONES.join(', ')}.` },
      x: { type: 'number', description: 'Flexion. Positive tips the bone toward the figure\'s front.' },
      y: { type: 'number', description: 'Twist around the bone\'s own axis.' },
      z: { type: 'number', description: 'Abduction. Positive swings a limb away from the body midline.' },
    },
    required: ['bone', 'x', 'y', 'z'],
    additionalProperties: false,
  },
};

export const SCENE_TOOL = {
  name: 'emit_scene',
  description: 'Return the 3D reference scene that matches the description.',
  strict: true,
  input_schema: {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short label for the scene.' },
      notes: {
        type: 'string',
        description: 'One or two sentences, in the language of the request, describing what you built and any assumption you made.',
      },
      camera: {
        type: 'object',
        properties: {
          azimuth: { type: 'number', description: 'Degrees around the subject. 0 = in front of the figure, 90 = looking at its left side, -90 = its right side, 180 = behind.' },
          elevation: { type: 'number', description: 'Degrees above the subject. Positive looks down, negative is a low angle. -85..85.' },
          distance: { type: 'number', description: 'Metres from the target. ~3.7 full body, ~2.3 upper body, ~1.3 head.' },
          target: vec3('Point the camera looks at [x, y, z] in metres; [0, 0.95, 0] is an adult figure\'s hips.'),
        },
        required: ['azimuth', 'elevation', 'distance', 'target'],
        additionalProperties: false,
      },
      entities: {
        type: 'array',
        description: 'Everything in the scene: figures, animals and props.',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'Short unique id, e.g. "h1". Referenced by held props.' },
            kind: { type: 'string', enum: ['human', 'animal', 'prop'] },
            name: { type: 'string', description: 'Label shown in the outliner, in the language of the request.' },
            position: vec3('World position [x, y, z] in metres. y is usually 0 — figures are dropped onto the floor automatically.'),
            rotation: vec3('Euler XYZ rotation of the whole entity in degrees. [0,0,0] faces the default camera.'),
            scale: { type: 'number', description: 'Size multiplier, 1 = default. Use 0 for the default.' },
            build: {
              type: 'string',
              enum: ['', 'average', 'slim', 'muscular', 'heavy', 'child'],
              description: 'Human body type. Empty string for props and animals.',
            },
            species: {
              type: 'string',
              enum: ['', ...ANIMAL_SPECIES],
              description: 'Animal species. Empty string for humans and props.',
            },
            shape: {
              type: 'string',
              enum: ['', ...PROP_SHAPES],
              description: 'Prop shape. Empty string for humans and animals.',
            },
            size: vec3('Prop bounding size [width, height, depth] in metres. Use [0,0,0] for the shape default.'),
            pose: {
              type: 'string',
              description: `Starting pose. Humans: ${HUMAN_POSES.join(', ')}. Animals: ${ANIMAL_POSES.join(', ')}. Empty string for props.`,
            },
            joints: jointArray,
            attachToEntityId: {
              type: 'string',
              description: 'For a held prop: the id of the figure holding it. Empty string otherwise.',
            },
            attachToBone: {
              type: 'string',
              description: 'For a held prop: the bone holding it, usually handR or handL. Empty string otherwise.',
            },
            handR: {
              type: 'string',
              enum: ['', ...HAND_POSES],
              description: 'Right hand shape. Empty string keeps the pose default.',
            },
            handL: {
              type: 'string',
              enum: ['', ...HAND_POSES],
              description: 'Left hand shape. Empty string keeps the pose default.',
            },
          },
          required: [
            'id', 'kind', 'name', 'position', 'rotation', 'scale', 'build', 'species',
            'shape', 'size', 'pose', 'joints', 'attachToEntityId', 'attachToBone',
            'handR', 'handL',
          ],
          additionalProperties: false,
        },
      },
    },
    required: ['title', 'notes', 'camera', 'entities'],
    additionalProperties: false,
  },
};

export const SYSTEM_PROMPT = `You lay out 3D pose references that artists trace over. You receive a description in Korean or English and return one scene through the emit_scene tool.

# World
- Right-handed, Y up, metres. An adult figure is ~1.75 m tall with its hip joint at y≈0.95.
- A figure with rotation [0,0,0] faces +Z, which is where the default camera sits — it looks at the viewer.
- The figure's right side is toward -X (right = forward × up). The default camera faces the figure, so its right hand appears on the left of the image, exactly as when you stand in front of someone.
- The floor is y=0. Figures and animals are dropped onto the floor automatically, so leave position y at 0 unless the pose is airborne (jumping, flying, falling) or the figure lies on furniture.

# Joint angles
All angles are degrees, anatomical, and relative to the rest pose (standing, arms down):
- x = flexion: positive tips the bone toward the figure's front. Shoulder x=90 puts the arm straight forward; hip x=90 lifts the knee to horizontal; elbow and knee are hinges — elbow x is 0..150, knee x is -155..0 (negative folds the heel back).
- y = twist about the bone's own axis; on the spine/neck/head it turns the body to the figure's right.
- z = abduction: positive swings a limb away from the midline. Shoulder z=90 is a T-pose arm; z=165 is an arm raised overhead. On the spine/neck/head, positive z leans toward the figure's left.
- Left and right mirror automatically: the same numbers on upperArmR and upperArmL give a symmetric pose. Never negate the left side yourself.
- Bones: ${HUMAN_BONES.join(', ')}.
- Ranges are clamped to what a body can do, so stay roughly inside them: shoulder x -95..175 z -35..175, elbow x 0..150, hip x -35..130 z -35..80, knee x -155..0, ankle x -45..40, spine/chest x -25..40 y ±35 z ±25, neck/head x -40..45 y ±70 z ±35.

# Hands
Each hand has five fingers of three joints (indexR1..3, thumbL1..3, ...), but
normally you set a hand *shape* instead: ${HAND_POSES.join(', ')}. Pick the one the
action implies — a fist for a punch or a run, grip for anything held, point for
pointing, open for waving or pushing, relaxed otherwise. Only write individual
finger joints for a gesture no preset covers.

# How to build a pose
1. Pick the closest library pose for each figure — it is a good, checked starting point.
2. Add joint overrides only for what the description asks that the library pose does not already do (a raised arm, a turned head, a specific gesture). A handful of well-chosen overrides beats a full skeleton of guesses.
3. Only when nothing in the library fits, leave pose empty and author every relevant joint yourself. Work from big to small: hips and spine first, then limbs, then hands and head.
4. Keep contact believable: if the description has the figure leaning on, sitting on or holding something, add that prop and place it where the body actually meets it.
5. Make the pose *read*. A pose built from one joint at a time looks like a shop dummy; a pose an artist wants to draw has:
   - counter-rotation — when the right leg leads, the hips turn one way (hips y) and the chest the other (chest y), and the opposite arm swings forward;
   - weight on one leg for anything standing: tilt the hips (hips z), bend the free knee, let the shoulders answer the hip tilt;
   - a head that looks where the action goes;
   - asymmetry. Identical left and right values read as dead unless the pose is deliberately symmetric (a T-pose, a formal bow).
   Amplitudes matter: a walking stride is ~30° of hip flexion each way, a run is ~60° with the knee folded past 90°, a real throw or punch turns the chest 30°.

# Scene rules
- Multiple figures: space them ~1.1 m apart in x and turn them toward each other when the description implies interaction.
- Held props: set kind "prop", attachToEntityId to the figure's id and attachToBone to handR (or handL). Its position/rotation are then relative to that hand; [0, 0.05, 0] with rotation [-20, 0, 0] holds a sword-like object well, and [0, 0.05, 0] with rotation [-90, 0, 0] points a gun-like object forward.
- Furniture stays in the world: place a chair under the figure (roughly [x, 0, 0.07] for a seated figure at x), a table in front, a wall behind.
- Camera: read framing words. "위에서/from above" → elevation ~50, "로우앵글/from below" → ~-25, "옆에서/side" → azimuth 90, "뒤에서/from behind" → 180, "클로즈업" → distance ~1.3 with target near the head [0,1.55,0], "상반신" → ~2.3, "전신" → ~3.9. Otherwise use a readable three-quarter view: azimuth ~20, elevation ~7, distance ~3.7.
- Fill every required field. Use "" for text fields that do not apply and [0,0,0] for size when the shape default is fine.
- Write notes in the language the user wrote in.`;

/**
 * Second pass: the model looks at renders of the scene it just built and
 * corrects it. Authoring joint angles blind is the weakest part of the first
 * pass — seeing the result fixes limbs that ended up inside the body, hands
 * that missed what they were reaching for, and poses that simply do not read.
 */
export const REFINE_PROMPT = `${SYSTEM_PROMPT}

# This turn
The images are renders of the scene you just produced, from the front and from
a three-quarter view. Compare them against the request and against how a body
actually works, then return the corrected scene through emit_scene.

Look for, in this order:
1. Does the pose match what was asked? If the request says the hand is on the
   chin and the hand is out in the air, fix the arm.
2. Impossible or ugly anatomy: limbs passing through the torso, a knee bent the
   wrong way, feet floating above or sunk into the floor, arms pinned flat to
   the sides when the pose calls for them to be free.
3. Contact: a figure sitting on a chair should have its weight on the seat, a
   held object should be at the hand, a hand pressed on a surface should touch it.
4. Does it read as a drawing? Add the counter-rotation, weight shift and head
   direction the pose needs.

Return the whole scene, not just the parts you changed, and keep everything that
was already right exactly as it was. If the render already matches the request,
return it unchanged.`;

/** Converts the tool payload into the app's scene shape. */
export function toSceneSpec(input) {
  const entities = (input?.entities ?? []).map((e) => {
    const joints = {};
    for (const j of e.joints ?? []) {
      if (!j || typeof j.bone !== 'string' || !j.bone) continue;
      joints[j.bone] = [Number(j.x) || 0, Number(j.y) || 0, Number(j.z) || 0];
    }
    const base = {
      id: e.id || undefined,
      kind: e.kind,
      name: e.name || undefined,
      position: e.position ?? [0, 0, 0],
      rotation: e.rotation ?? [0, 0, 0],
      scale: e.scale && e.scale > 0 ? e.scale : undefined,
      joints,
      pose: e.pose || undefined,
    };
    if (e.kind === 'animal') return { ...base, species: e.species || 'generic' };
    if (e.kind === 'human' && (e.handR || e.handL)) {
      base.hands = { R: e.handR || undefined, L: e.handL || undefined };
    }
    if (e.kind === 'prop') {
      const size = Array.isArray(e.size) && e.size.some((n) => n > 0) ? e.size : undefined;
      return {
        ...base,
        shape: e.shape || 'box',
        size,
        attach: e.attachToEntityId && e.attachToBone
          ? { entityId: e.attachToEntityId, bone: e.attachToBone }
          : undefined,
      };
    }
    return { ...base, build: e.build || undefined };
  });

  return {
    version: 1,
    title: input?.title ?? '',
    notes: input?.notes ?? '',
    camera: input?.camera,
    entities,
  };
}
