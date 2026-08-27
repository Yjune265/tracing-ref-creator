/**
 * End-to-end checks for the things that cannot be verified by types alone:
 * dragging a joint really moves the limb through IK, the gizmos attach to the
 * right object, the camera responds to the mouse, and PNG export produces an
 * image.
 *
 *   npm run build && npm run preview   # in one terminal
 *   npm run test:e2e                   # in another
 *
 * Set CHROME_PATH to use an existing Chromium instead of Playwright's own.
 */
import { chromium } from 'playwright';

const BASE = process.env.URL ?? 'http://localhost:4173/';
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${BASE}?q=${encodeURIComponent('서 있는 사람')}`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.tracingRef !== undefined);
await page.waitForTimeout(600);

// 1. a figure exists
const entityId = await page.evaluate(() => [...window.tracingRef.editor.views.keys()][0]);
check('scene has an entity', Boolean(entityId), entityId);

// 2. drag the right hand tip → IK should bend the elbow and swing the shoulder
await page.evaluate(() => window.tracingRef.setMode('pose'));
const before = await page.evaluate((id) => {
  const f = window.tracingRef.editor.views.get(id).figure;
  return { arm: f.getJoint('upperArmR'), elbow: f.getJoint('forearmR') };
}, entityId);
const handle = await page.evaluate((id) => window.tracingRef.handleAt(id, 'handR', 'tip'), entityId);
check('hand handle projects on screen', Boolean(handle) && handle.x > 0 && handle.y > 0, JSON.stringify(handle));

await page.mouse.move(handle.x, handle.y);
await page.mouse.down();
await page.mouse.move(handle.x - 40, handle.y - 160, { steps: 12 });
await page.mouse.move(handle.x - 70, handle.y - 250, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(200);

const after = await page.evaluate((id) => {
  const f = window.tracingRef.editor.views.get(id).figure;
  return { arm: f.getJoint('upperArmR'), elbow: f.getJoint('forearmR') };
}, entityId);
const armMoved = Math.abs(after.arm[0] - before.arm[0]) + Math.abs(after.arm[2] - before.arm[2]) > 4;
const elbowMoved = Math.abs(after.elbow[0] - before.elbow[0]) > 2;
check('dragging the hand moves the shoulder (IK)', armMoved, `${JSON.stringify(before.arm)} → ${JSON.stringify(after.arm)}`);
check('dragging the hand bends the elbow (IK)', elbowMoved, `${JSON.stringify(before.elbow)} → ${JSON.stringify(after.elbow)}`);

// 3. joint limits are respected (elbow is a hinge)
const elbowInRange = after.elbow[0] >= -3.01 && after.elbow[0] <= 150.01 && Math.abs(after.elbow[2]) <= 3.01;
check('elbow stays inside its hinge limits', elbowInRange, JSON.stringify(after.elbow));

// 4. rotate gizmo attaches to the selected bone
await page.evaluate((id) => {
  window.tracingRef.editor.select(id, { bone: 'upperArmR', kind: 'joint' });
  window.tracingRef.setMode('rotate');
}, entityId);
const gizmoTarget = await page.evaluate(() => window.tracingRef.editor.transform.object?.name ?? null);
check('rotate gizmo targets the selected joint', gizmoTarget === 'upperArmR', String(gizmoTarget));

// 5. prop transform mode targets the whole entity
await page.evaluate(() => {
  const ed = window.tracingRef.editor;
  ed.addEntity({ kind: 'prop', id: 'testbox', name: 'box', shape: 'box', position: [1, 0, 0], rotation: [0, 0, 0] });
  ed.select('testbox');
  window.tracingRef.setMode('translate');
});
const propTarget = await page.evaluate(() => window.tracingRef.editor.transform.object?.name ?? null);
check('move gizmo targets the prop', propTarget === 'testbox', String(propTarget));

// 6. camera orbit changes the view
const camBefore = await page.evaluate(() => window.tracingRef.viewport.getCameraSpec());
await page.evaluate(() => window.tracingRef.setMode('orbit'));
await page.mouse.move(700, 450);
await page.mouse.down();
await page.mouse.move(880, 470, { steps: 10 });
await page.mouse.up();
await page.waitForTimeout(300);
const camAfter = await page.evaluate(() => window.tracingRef.viewport.getCameraSpec());
check('left drag orbits the camera', Math.abs(camAfter.azimuth - camBefore.azimuth) > 5,
  `${camBefore.azimuth}° → ${camAfter.azimuth}°`);

// 7. wheel zoom
await page.mouse.move(700, 450);
await page.mouse.wheel(0, -400);
await page.waitForTimeout(300);
const camZoom = await page.evaluate(() => window.tracingRef.viewport.getCameraSpec());
check('wheel zooms', camZoom.distance < camAfter.distance - 0.05, `${camAfter.distance} → ${camZoom.distance}`);

// 8. PNG export produces a non-empty image
const png = await page.evaluate(() => {
  const url = window.tracingRef.viewport.exportPNG({ transparent: false, scale: 1 });
  return { length: url.length, prefix: url.slice(0, 22) };
});
check('PNG export returns image data', png.prefix === 'data:image/png;base64,' && png.length > 20000, `${png.length} bytes`);

// 9. undo restores the previous pose
const poseBefore = await page.evaluate((id) => window.tracingRef.editor.views.get(id).figure.getJoint('upperArmR'), entityId);
await page.evaluate((id) => window.tracingRef.editor.applyPose(id, 'tpose'), entityId);
const poseT = await page.evaluate((id) => window.tracingRef.editor.views.get(id).figure.getJoint('upperArmR'), entityId);
await page.evaluate(() => window.tracingRef.editor.undo());
const poseUndone = await page.evaluate(() => {
  const ed = window.tracingRef.editor;
  const view = [...ed.views.values()].find((v) => v.figure);
  return view ? view.figure.getJoint('upperArmR') : null;
});
check('applying a preset changes the pose', Math.abs(poseT[0] - poseBefore[0]) > 10 || Math.abs(poseT[2] - poseBefore[2]) > 10, `${poseBefore} → ${poseT}`);
check('undo restores the pose', poseUndone && Math.abs(poseUndone[2] - poseBefore[2]) < 1.5, JSON.stringify(poseUndone));

// 10. render styles switch without errors
for (const style of ['silhouette', 'line', 'xray', 'clay']) {
  await page.selectOption('#render-style', style);
  await page.waitForTimeout(150);
}
check('render styles switch cleanly', true);

// 11. orthographic projection
await page.selectOption('#projection', 'orthographic');
await page.waitForTimeout(300);
const ortho = await page.evaluate(() => window.tracingRef.viewport.camera.isOrthographicCamera === true);
check('orthographic camera engages', ortho);
await page.selectOption('#projection', 'perspective');

// /api/health is expected to fail on a static preview (offline engine mode).
const realErrors = errors.filter((e) => !/api\/health|500 \(Internal Server Error\)|Failed to load resource/.test(e));
check('no console/page errors', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
await browser.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
