import './style.css';
import { Viewport } from './scene/Viewport';
import { Editor, type EditorMode } from './scene/Editor';
import { materials, type RenderStyle } from './scene/materials';
import { renderInspector } from './ui/inspector';
import { el, qs } from './ui/dom';
import { checkEngine, generateScene, refineScene, type EngineStatus, type RenderView } from './ai/client';
import { parseDescription } from './nlp/localEngine';
import { emptyScene, makeId, type SceneSpec } from './types';

const canvas = qs<HTMLCanvasElement>('#viewport');
const stage = qs<HTMLElement>('#stage');
const viewport = new Viewport(canvas, stage);
const editor = new Editor(viewport, canvas);

const promptInput = qs<HTMLTextAreaElement>('#prompt');
const outliner = qs<HTMLUListElement>('#outliner');
const inspectorBody = qs<HTMLElement>('#inspector-body');
const inspectorName = qs<HTMLElement>('#inspector-name');
const parseNote = qs<HTMLElement>('#parse-note');
const engineDot = qs<HTMLElement>('#engine-dot');
const engineLabel = qs<HTMLElement>('#engine-label');
const hint = qs<HTMLElement>('#hint');
const stageBadge = qs<HTMLElement>('#stage-badge');
const entityCount = qs<HTMLElement>('#entity-count');
const guides = qs<SVGSVGElement>('#guides');

const EXAMPLES = [
  '의자에 앉아 턱을 괴고 생각하는 여자',
  '달리는 남자, 옆에 강아지',
  '칼을 들고 있는 무사, 로우앵글',
  '만세하며 점프하는 아이',
  '양반다리로 앉아 명상하는 사람, 위에서',
  '한쪽 무릎 꿇고 프로포즈하는 남자',
  '누워서 자는 사람과 침대',
  '말 옆에 서 있는 사람, 측면',
  'two people fighting, low angle',
];

const HINTS: Record<EditorMode, string> = {
  orbit: '좌드래그 회전 · 휠 줌 · 우드래그 이동',
  pose: '관절(구슬)을 드래그해 포즈를 잡으세요 · 관절 선택 후 E 키로 회전 기즈모',
  translate: '선택한 대상을 화살표로 이동',
  rotate: '관절이나 대상을 회전 · 관절을 먼저 클릭하면 그 관절만 돌아갑니다',
  scale: '선택한 사물의 크기를 조절',
};

// ---- panels ---------------------------------------------------------------
let inspectorQueued = false;
function refreshInspector(): void {
  if (inspectorQueued) return;
  inspectorQueued = true;
  requestAnimationFrame(() => {
    inspectorQueued = false;
    renderInspector(inspectorBody, inspectorName, editor);
  });
}

function refreshOutliner(): void {
  outliner.replaceChildren();
  const views = [...editor.views.values()];
  entityCount.textContent = views.length ? `${views.length}개` : '';
  if (!views.length) {
    outliner.append(el('li', { text: '비어 있음' }));
    return;
  }
  for (const view of views) {
    const kindIcon = view.figure ? '🧍' : view.animal ? '🐾' : '📦';
    const item = el('li', { class: view.spec.id === editor.selectedId ? 'selected' : '' }, [
      el('span', { class: 'kind', text: kindIcon }),
      el('span', { class: 'name', text: view.spec.name }),
      el('span', { class: 'vis', text: view.spec.visible === false ? '🚫' : '👁' }),
    ]);
    if (view.spec.visible === false) item.classList.add('hidden-entity');
    item.addEventListener('click', (event) => {
      if ((event.target as HTMLElement).classList.contains('vis')) {
        editor.updateTransform(view.spec.id, { visible: view.spec.visible === false });
        refreshOutliner();
        return;
      }
      editor.select(view.spec.id);
    });
    outliner.append(item);
  }
}

editor.onSceneChanged = () => {
  refreshOutliner();
  refreshInspector();
};
editor.onSelectionChanged = () => {
  refreshOutliner();
  refreshInspector();
};
editor.onJointChanged = refreshInspector;

// ---- generation -----------------------------------------------------------
let busy = false;
async function generate(mode: 'replace' | 'add'): Promise<void> {
  const text = promptInput.value.trim();
  if (!text || busy) return;
  busy = true;
  stage.classList.add('loading');
  engineDot.className = 'dot busy';
  engineLabel.textContent = '포즈를 만드는 중…';
  qs<HTMLButtonElement>('#btn-generate').disabled = true;

  try {
    const { scene, source, error } = await generateScene(text, editor.toSceneSpec());
    if (mode === 'add') offsetScene(scene, editor.views.size);
    editor.loadScene(scene, mode);
    const label = source === 'claude' ? 'Claude가 해석' : '내장 엔진이 해석';
    parseNote.replaceChildren(
      el('b', { text: `${label}` }),
      document.createTextNode(scene.notes ? ` — ${scene.notes}` : ''),
      ...(error ? [el('br'), document.createTextNode(`AI 호출 실패로 내장 엔진 사용: ${error}`)] : []),
    );

    if (source === 'claude' && qs<HTMLInputElement>('#opt-refine').checked) {
      engineLabel.textContent = 'AI가 결과를 보고 다듬는 중…';
      const refined = await refineScene(text, editor.toSceneSpec(), captureViews());
      if (refined) {
        editor.loadScene(refined, 'replace');
        parseNote.append(el('br'), document.createTextNode(`2차 보정 완료 — ${refined.notes ?? ''}`));
      }
    }
  } catch (err) {
    parseNote.textContent = `생성 실패: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    busy = false;
    stage.classList.remove('loading');
    qs<HTMLButtonElement>('#btn-generate').disabled = false;
    updateEngineLabel();
  }
}

/** Renders the scene from two angles so the AI can check its own work. */
function captureViews(): RenderView[] {
  const box = editor.boundsOf(null);
  if (box.isEmpty()) return [];
  editor.setOverlaysVisible(false);
  const views: RenderView[] = [
    { label: '정면 (front view)', dataUrl: viewport.captureView(viewport.frameSpecFor(box, 0, 4)) },
    { label: '3/4 측면 (three-quarter view)', dataUrl: viewport.captureView(viewport.frameSpecFor(box, 45, 10)) },
  ];
  editor.setOverlaysVisible(true);
  return views;
}

/** Keeps added entities from landing on top of what is already there. */
function offsetScene(scene: SceneSpec, existing: number): void {
  if (!existing) return;
  const dx = 1.3 * existing;
  for (const entity of scene.entities) {
    entity.id = makeId();
    entity.position = [entity.position[0] + dx, entity.position[1], entity.position[2]];
  }
  scene.camera = undefined;
}

function updateEngineLabel(): void {
  const status = engineStatusCache;
  const refineBox = qs<HTMLInputElement>('#opt-refine');
  refineBox.disabled = !status.refine;
  refineBox.parentElement?.classList.toggle('disabled', !status.refine);
  engineDot.className = `dot ${status.remote ? 'on' : 'local'}`;
  engineLabel.textContent = status.remote
    ? `Claude 엔진 연결됨 (${status.model ?? 'claude'})`
    : '내장 오프라인 엔진 사용 중';
  engineLabel.title = status.remote ? '' : status.reason ?? '';
}

let engineStatusCache: EngineStatus = { remote: false };
void checkEngine().then((status) => {
  engineStatusCache = status;
  updateEngineLabel();
});

qs('#btn-generate').addEventListener('click', () => void generate('replace'));
qs('#btn-add').addEventListener('click', () => void generate('add'));
promptInput.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') void generate('replace');
});

const examplesHost = qs('#examples');
for (const example of EXAMPLES) {
  const chip = el('button', { text: example });
  chip.addEventListener('click', () => {
    promptInput.value = example;
    void generate('replace');
  });
  examplesHost.append(chip);
}

// ---- toolbar --------------------------------------------------------------
function setMode(mode: EditorMode): void {
  editor.setMode(mode);
  for (const button of document.querySelectorAll<HTMLElement>('.tool[data-mode]')) {
    button.classList.toggle('active', button.dataset.mode === mode);
  }
  hint.textContent = HINTS[mode];
  stageBadge.textContent = mode === 'pose' ? '포즈 편집 모드' : '';
}

for (const button of document.querySelectorAll<HTMLElement>('.tool[data-mode]')) {
  button.addEventListener('click', () => setMode(button.dataset.mode as EditorMode));
}

const VIEWS: Record<string, { azimuth: number; elevation: number }> = {
  front: { azimuth: 0, elevation: 4 },
  'three-quarter': { azimuth: 34, elevation: 10 },
  side: { azimuth: 90, elevation: 4 },
  back: { azimuth: 180, elevation: 6 },
  top: { azimuth: 20, elevation: 62 },
  low: { azimuth: 24, elevation: -22 },
};

for (const button of document.querySelectorAll<HTMLElement>('.chip[data-view]')) {
  button.addEventListener('click', () => {
    const preset = VIEWS[button.dataset.view ?? 'front'];
    const current = viewport.getCameraSpec();
    viewport.applyCameraSpec({ ...current, ...preset });
  });
}

qs('#btn-undo').addEventListener('click', () => editor.undo());
qs('#btn-help').addEventListener('click', () => qs('#help-modal').removeAttribute('hidden'));
qs('#help-close').addEventListener('click', () => qs('#help-modal').setAttribute('hidden', ''));
qs('#help-modal').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) qs('#help-modal').setAttribute('hidden', '');
});

qs('#btn-export').addEventListener('click', () => {
  const transparent = qs<HTMLInputElement>('#opt-transparent').checked;
  const url = viewport.exportPNG({
    transparent,
    scale: 2,
    hide: () => editor.setOverlaysVisible(false),
    restore: () => editor.setOverlaysVisible(true),
  });
  const name = `pose-reference-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
  const link = el('a', { href: url, title: name });
  link.download = name;
  link.click();

  // Embedded previews (an iframe, a sandboxed viewer) block downloads the page
  // starts itself, so show the image instead — it can be saved from there.
  if (window.self !== window.top) showImageFallback(url, name);
});

function showImageFallback(url: string, name: string): void {
  const image = el('img', { src: url, alt: name });
  image.style.cssText = 'max-width:100%;max-height:62vh;border-radius:8px;background:#fff';
  const close = el('button', { class: 'primary', text: '닫기' });
  const card = el('div', { class: 'modal-card' }, [
    el('h3', { text: 'PNG 저장' }),
    el('p', { class: 'sub', text: '미리보기에서는 자동 다운로드가 차단됩니다. 아래 이미지를 우클릭(모바일에서는 길게 눌러) 저장하세요.' }),
    image,
    close,
  ]);
  const modal = el('div', { class: 'modal' }, [card]);
  const dismiss = () => modal.remove();
  close.addEventListener('click', dismiss);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) dismiss();
  });
  document.body.append(modal);
}

// ---- view options ---------------------------------------------------------
qs<HTMLSelectElement>('#render-style').addEventListener('change', (event) => {
  const style = (event.target as HTMLSelectElement).value as RenderStyle;
  viewport.setStyle(style);
  editor.refreshStyleVisibility();
});

qs<HTMLSelectElement>('#projection').addEventListener('change', (event) => {
  viewport.setProjection((event.target as HTMLSelectElement).value as 'perspective' | 'orthographic');
  editor.transform.camera = viewport.camera;
});

const fov = qs<HTMLInputElement>('#fov');
fov.addEventListener('input', () => {
  viewport.setFov(Number(fov.value));
  qs('#fov-val').textContent = `${fov.value}°`;
});

const lightAzimuth = qs<HTMLInputElement>('#light-azimuth');
lightAzimuth.addEventListener('input', () => {
  viewport.setLightAzimuth(Number(lightAzimuth.value));
  qs('#light-val').textContent = `${lightAzimuth.value}°`;
});

qs<HTMLInputElement>('#opt-grid').addEventListener('change', (e) => viewport.setGrid((e.target as HTMLInputElement).checked));
qs<HTMLInputElement>('#opt-shadow').addEventListener('change', (e) => viewport.setShadow((e.target as HTMLInputElement).checked));
qs<HTMLInputElement>('#opt-joints').addEventListener('change', (e) => editor.setHandlesVisible((e.target as HTMLInputElement).checked));
qs<HTMLInputElement>('#opt-limits').addEventListener('change', (e) => editor.setLimitsEnabled((e.target as HTMLInputElement).checked));
qs<HTMLInputElement>('#opt-guides').addEventListener('change', (e) => {
  guides.classList.toggle('on', (e.target as HTMLInputElement).checked);
});

// Composition guides: thirds plus a centre line.
guides.setAttribute('viewBox', '0 0 100 100');
guides.setAttribute('preserveAspectRatio', 'none');
const NS = 'http://www.w3.org/2000/svg';
for (const [x1, y1, x2, y2, w] of [
  [33.33, 0, 33.33, 100, 0.16], [66.66, 0, 66.66, 100, 0.16],
  [0, 33.33, 100, 33.33, 0.16], [0, 66.66, 100, 66.66, 0.16],
  [50, 0, 50, 100, 0.3], [0, 50, 100, 50, 0.3],
] as const) {
  const line = document.createElementNS(NS, 'line');
  line.setAttribute('x1', String(x1));
  line.setAttribute('y1', String(y1));
  line.setAttribute('x2', String(x2));
  line.setAttribute('y2', String(y2));
  line.setAttribute('stroke', '#ffb454');
  line.setAttribute('stroke-width', String(w));
  line.setAttribute('vector-effect', 'non-scaling-stroke');
  guides.append(line);
}

// ---- outliner actions -----------------------------------------------------
qs('#btn-duplicate').addEventListener('click', () => editor.selectedId && editor.duplicate(editor.selectedId));
qs('#btn-delete').addEventListener('click', () => editor.selectedId && editor.removeEntity(editor.selectedId));
qs('#btn-clear').addEventListener('click', () => editor.clear());

// ---- keyboard -------------------------------------------------------------
window.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement;
  if (target.matches('input, textarea, select')) {
    if (event.key === 'Escape') target.blur();
    return;
  }
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && key === 'z') {
    event.preventDefault();
    if (event.shiftKey) editor.redo();
    else editor.undo();
    return;
  }
  switch (key) {
    case 'q': setMode('orbit'); break;
    case 'a': setMode('pose'); break;
    case 'w': setMode('translate'); break;
    case 'e': setMode('rotate'); break;
    case 'r': setMode('scale'); break;
    case 'f': viewport.frame(editor.boundsOf(editor.selectedId)); break;
    case 'delete':
    case 'backspace':
      if (editor.selectedId) editor.removeEntity(editor.selectedId);
      break;
    case ' ':
      event.preventDefault();
      promptInput.focus();
      promptInput.select();
      break;
    default:
      break;
  }
});

// ---- boot -----------------------------------------------------------------
/**
 * `?q=...` builds a scene straight from the URL (shareable links, and how the
 * screenshot checks drive the app); `&style=` and `&view=` set the look.
 */
function applyUrlParams(): boolean {
  const params = new URLSearchParams(location.search);
  const style = params.get('style') as RenderStyle | null;
  if (style && ['clay', 'silhouette', 'line', 'xray'].includes(style)) {
    qs<HTMLSelectElement>('#render-style').value = style;
    viewport.setStyle(style);
    editor.refreshStyleVisibility();
  }
  const q = params.get('q');
  if (!q) return false;
  promptInput.value = q;
  const scene = parseDescription(q);
  editor.loadScene(scene);
  parseNote.textContent = scene.notes ?? '';
  const view = params.get('view');
  if (view && VIEWS[view]) viewport.applyCameraSpec({ ...viewport.getCameraSpec(), ...VIEWS[view] });
  if (params.get('handles') === '0') {
    qs<HTMLInputElement>('#opt-joints').checked = false;
    editor.setHandlesVisible(false);
    editor.select(null);
  }
  return true;
}

function boot(): void {
  materials.setStyle('clay');
  if (!applyUrlParams()) {
    const scene = parseDescription('편하게 서 있는 사람');
    scene.notes = '';
    editor.loadScene(scene.entities.length ? scene : emptyScene());
  }
  setMode('orbit');
  refreshOutliner();
  refreshInspector();
  parseNote.replaceChildren(
    document.createTextNode('포즈를 한국어나 영어로 설명하고 '),
    el('b', { text: '3D로 생성' }),
    document.createTextNode('을 누르세요. 만들어진 뒤에는 관절을 직접 드래그해 다듬을 수 있습니다.'),
  );
}

boot();

/**
 * Small automation handle: lets scripts (and power users in the console) drive
 * the same objects the UI drives — used by the end-to-end checks.
 */
declare global {
  interface Window {
    tracingRef: {
      editor: Editor;
      viewport: Viewport;
      setMode: (mode: EditorMode) => void;
      /** Pixel position of a joint handle inside the canvas. */
      handleAt: (entityId: string, bone: string, kind?: 'joint' | 'tip') => { x: number; y: number } | null;
    };
  }
}

window.tracingRef = {
  editor,
  viewport,
  setMode,
  handleAt(entityId, bone, kind = 'joint') {
    const view = editor.views.get(entityId);
    const rig = view?.figure ?? view?.animal;
    if (!rig) return null;
    const world = rig.worldJointPosition(bone, kind);
    const projected = viewport.project(world);
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + projected.x * rect.width, y: rect.top + projected.y * rect.height };
  },
};
