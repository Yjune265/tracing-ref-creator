import type { Editor, EntityView } from '../scene/Editor';
import { BONE_BY_NAME, fingerGroups, HUMAN_GROUPS } from '../rig/bones';
import { HAND_POSES } from '../rig/handPoses';
import { POSES } from '../rig/poses';
import { SPECIES, animalPosesFor } from '../rig/animals';
import { PROP_GRIP, PROP_LABELS, PROP_SIZES } from '../props/props';
import { isAnimal, isHuman, isProp, type PropShape, type Vec3 } from '../types';
import { buttonRow, el, numberField, selectField } from './dom';

const BUILD_OPTIONS = [
  { value: 'average', label: '보통' },
  { value: 'slim', label: '마른' },
  { value: 'muscular', label: '근육질' },
  { value: 'heavy', label: '덩치 큰' },
  { value: 'child', label: '어린이' },
];

/**
 * Right-hand properties panel. For a figure it lists every ball joint with its
 * angles; picking one exposes the three anatomical axes as sliders, which is
 * the precise counterpart to dragging the joint in the viewport.
 */
export function renderInspector(host: HTMLElement, nameHost: HTMLElement, editor: Editor): void {
  host.replaceChildren();
  const view = editor.selected;
  if (!view) {
    nameHost.textContent = '선택 없음';
    host.append(el('p', { class: 'empty', text: '장면에서 대상을 클릭하거나 오른쪽 목록에서 고르세요.' }));
    return;
  }
  nameHost.textContent = view.spec.name;

  if (isHuman(view.spec)) renderHuman(host, editor, view);
  else if (isAnimal(view.spec)) renderAnimal(host, editor, view);
  else if (isProp(view.spec)) renderProp(host, editor, view);

  host.append(transformBlock(editor, view));
}

function transformBlock(editor: Editor, view: EntityView): HTMLElement {
  const spec = editor.readSpec(view);
  const box = el('div', {}, [el('p', { class: 'sub', text: '위치 / 회전' })]);
  const axes: ('x' | 'y' | 'z')[] = ['x', 'y', 'z'];

  axes.forEach((axis, i) => {
    box.append(
      numberField({
        label: axis.toUpperCase(),
        value: spec.position[i],
        min: -12,
        max: 12,
        step: 0.05,
        onInput: (v) => {
          const p = [...editor.readSpec(view).position] as Vec3;
          p[i] = v;
          editor.updateTransform(view.spec.id, { position: p });
        },
      }),
    );
  });

  box.append(el('p', { class: 'sub', text: '회전 (도)' }));
  axes.forEach((axis, i) => {
    box.append(
      numberField({
        label: axis.toUpperCase(),
        value: spec.rotation[i],
        min: -180,
        max: 180,
        onInput: (v) => {
          const r = [...editor.readSpec(view).rotation] as Vec3;
          r[i] = v;
          editor.updateTransform(view.spec.id, { rotation: r });
        },
      }),
    );
  });

  box.append(
    numberField({
      label: '크기',
      value: spec.scale ?? 1,
      min: 0.2,
      max: 4,
      step: 0.05,
      onInput: (v) => editor.updateTransform(view.spec.id, { scale: v }),
    }),
  );
  return box;
}

function renderHuman(host: HTMLElement, editor: Editor, view: EntityView): void {
  const spec = view.spec;
  if (!isHuman(spec)) return;

  host.append(
    selectField(
      '포즈 프리셋',
      [{ value: '', label: '— 선택 —' }, ...POSES.map((p) => ({ value: p.id, label: p.label }))],
      spec.pose ?? '',
      (value) => {
        if (value) editor.applyPose(spec.id, value);
      },
    ),
    selectField('체형', BUILD_OPTIONS, spec.build ?? 'average', (value) => {
      editor.replaceEntity(spec.id, { build: value } as Partial<typeof spec>);
    }),
    buttonRow([
      { label: '포즈 초기화', onClick: () => editor.resetPose(spec.id) },
      { label: '오른쪽→왼쪽', title: '오른쪽 팔·다리 각도를 왼쪽에 복사', onClick: () => editor.mirrorPose(spec.id, 'R') },
      { label: '왼쪽→오른쪽', onClick: () => editor.mirrorPose(spec.id, 'L') },
    ]),
  );

  const rig = view.figure;
  if (!rig) return;

  // ---- hands -----------------------------------------------------------
  host.append(el('p', { class: 'sub', text: '손 모양' }));
  const handOptions = HAND_POSES.map((p) => ({ value: p.id, label: p.label }));
  for (const side of ['R', 'L'] as const) {
    host.append(
      selectField(side === 'R' ? '오른손' : '왼손', handOptions, rig.hands[side], (value) => {
        editor.pushUndo();
        rig.applyHandPose(side, value);
        editor.refresh();
      }),
    );
  }
  const fingerSide = editor.fingerSide;
  host.append(
    buttonRow([
      {
        label: fingerSide === 'R' ? '오른손 손가락 닫기' : '오른손 손가락 편집',
        onClick: () => editor.setFingerEditing(fingerSide === 'R' ? null : 'R'),
      },
      {
        label: fingerSide === 'L' ? '왼손 손가락 닫기' : '왼손 손가락 편집',
        onClick: () => editor.setFingerEditing(fingerSide === 'L' ? null : 'L'),
      },
    ]),
  );

  if (fingerSide) {
    host.append(el('p', { class: 'sub', text: `${fingerSide === 'R' ? '오른' : '왼'}손 손가락` }));
    const fingers = el('div', { class: 'joint-list' });
    for (const group of fingerGroups(fingerSide)) {
      fingers.append(el('p', { class: 'sub', text: group.label }));
      for (const bone of group.bones) appendJointRow(fingers, editor, rig, spec.id, bone);
    }
    host.append(fingers);
  }

  host.append(el('p', { class: 'sub', text: '관절 (클릭해서 선택 · 뷰포트에서 드래그)' }));
  const list = el('div', { class: 'joint-list' });
  for (const group of HUMAN_GROUPS) {
    list.append(el('p', { class: 'sub', text: group.label }));
    for (const bone of group.bones) appendJointRow(list, editor, rig, spec.id, bone);
  }
  host.append(list);
}

/** One clickable joint row, plus its three axis sliders when selected. */
function appendJointRow(
  host: HTMLElement,
  editor: Editor,
  rig: { getJoint: (bone: string) => Vec3 },
  entityId: string,
  bone: string,
): void {
  const def = BONE_BY_NAME[bone] ?? editor.selected?.animal?.byName[bone];
  const angles = rig.getJoint(bone);
  const active = editor.selectedBone?.bone === bone;
  const row = el('div', { class: `joint-row${active ? ' selected' : ''}` }, [
    el('span', { text: def?.label ?? bone }),
    el('span', { class: 'angles', text: angles.map((a) => Math.round(a)).join(' / ') }),
  ]);
  row.addEventListener('click', () => editor.select(entityId, { bone, kind: 'joint' }));
  host.append(row);
  if (active) host.append(jointAxes(editor, bone, angles));
}

function jointAxes(editor: Editor, bone: string, angles: Vec3): HTMLElement {
  const def = BONE_BY_NAME[bone] ?? editor.selected?.animal?.byName[bone];
  const limits = def?.limits ?? [-180, 180, -180, 180, -180, 180];
  const labels: [string, string, string] = ['굽힘 X', '비틀림 Y', '벌림 Z'];
  const box = el('div', { class: 'joint-axes' });
  ([0, 1, 2] as const).forEach((i) => {
    box.append(
      numberField({
        label: labels[i],
        value: angles[i],
        min: editor.limitsEnabled ? limits[i * 2] : -180,
        max: editor.limitsEnabled ? limits[i * 2 + 1] : 180,
        onInput: (v) => {
          const next = [...angles] as Vec3;
          next[i] = v;
          angles[i] = v;
          editor.setJoint(bone, next);
        },
      }),
    );
  });
  return box;
}

function renderAnimal(host: HTMLElement, editor: Editor, view: EntityView): void {
  const spec = view.spec;
  if (!isAnimal(spec)) return;

  host.append(
    selectField(
      '종류',
      Object.entries(SPECIES).map(([value, p]) => ({ value, label: p.label })),
      spec.species,
      (value) => editor.replaceEntity(spec.id, { species: value } as Partial<typeof spec>),
    ),
    selectField(
      '포즈',
      animalPosesFor(spec.species).map((p) => ({ value: p.id, label: p.label })),
      spec.pose ?? 'standing',
      (value) => editor.applyPose(spec.id, value),
    ),
    buttonRow([{ label: '포즈 초기화', onClick: () => editor.resetPose(spec.id) }]),
  );

  const rig = view.animal;
  if (!rig) return;
  host.append(el('p', { class: 'sub', text: '관절' }));
  const list = el('div', { class: 'joint-list' });
  for (const def of rig.bones) {
    const angles = rig.getJoint(def.name);
    const active = editor.selectedBone?.bone === def.name;
    const row = el('div', { class: `joint-row${active ? ' selected' : ''}` }, [
      el('span', { text: def.label }),
      el('span', { class: 'angles', text: angles.map((a) => Math.round(a)).join(' / ') }),
    ]);
    row.addEventListener('click', () => editor.select(spec.id, { bone: def.name, kind: 'joint' }));
    list.append(row);
    if (active) list.append(jointAxes(editor, def.name, angles));
  }
  host.append(list);
}

function renderProp(host: HTMLElement, editor: Editor, view: EntityView): void {
  const spec = view.spec;
  if (!isProp(spec)) return;

  host.append(
    selectField(
      '모양',
      (Object.keys(PROP_SIZES) as PropShape[]).map((shape) => ({ value: shape, label: PROP_LABELS[shape] })),
      spec.shape,
      (value) => editor.replaceEntity(spec.id, { shape: value as PropShape, size: undefined } as Partial<typeof spec>),
    ),
  );

  const size = spec.size ?? PROP_SIZES[spec.shape];
  host.append(el('p', { class: 'sub', text: '크기 (m)' }));
  (['가로', '높이', '깊이'] as const).forEach((label, i) => {
    host.append(
      numberField({
        label,
        value: size[i],
        min: 0.02,
        max: 6,
        step: 0.02,
        onInput: (v) => {
          const next = [...(spec.size ?? PROP_SIZES[spec.shape])] as Vec3;
          next[i] = v;
          editor.replaceEntity(spec.id, { size: next } as Partial<typeof spec>);
        },
      }),
    );
  });

  const color = el('input', { type: 'color', value: spec.color ?? '#8d9aab' });
  color.addEventListener('change', () => editor.replaceEntity(spec.id, { color: color.value } as Partial<typeof spec>));
  host.append(el('label', { class: 'field' }, [el('span', {}, ['색상']), color]));

  if (spec.attach) {
    host.append(
      el('p', { class: 'sub', text: `손에 들려 있음 (${spec.attach.bone})` }),
      buttonRow([
        {
          label: '손에서 내려놓기',
          onClick: () => editor.replaceEntity(spec.id, { attach: undefined, position: [0, 0, 0], rotation: [0, 0, 0] } as Partial<typeof spec>),
        },
      ]),
    );
  } else {
    const humans = [...editor.views.values()].filter((v) => v.figure);
    if (humans.length) {
      host.append(
        buttonRow([
          {
            label: '오른손에 들리기',
            onClick: () => {
              const grip = PROP_GRIP[spec.shape] ?? { position: [0, 0.05, 0] as Vec3, rotation: [0, 0, 0] as Vec3 };
              editor.replaceEntity(spec.id, {
                attach: { entityId: humans[0].spec.id, bone: 'handR' },
                position: [...grip.position] as Vec3,
                rotation: [...grip.rotation] as Vec3,
              } as Partial<typeof spec>);
            },
          },
        ]),
      );
    }
  }
}
