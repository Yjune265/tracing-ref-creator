/**
 * Exercises the Claude path end to end against a stub backend, so the wiring
 * — health probe, scene request, the render-and-refine round trip, and the
 * sanitiser in between — can be regression-tested without spending credits.
 *
 *   npm run build
 *   node tests/ai-mock.mjs
 */
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const DIST = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const PORT = Number(process.env.PORT ?? 4180);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

const seen = { pose: 0, refine: 0, images: [], prompt: '' };

const scene = (pose) => ({
  version: 1,
  title: 'mock',
  notes: `mock ${pose}`,
  camera: { azimuth: 20, elevation: 6, distance: 3.6, target: [0, 1, 0] },
  entities: [{
    id: 'm1', kind: 'human', name: '인물', position: [0, 0, 0], rotation: [0, 0, 0],
    pose, joints: {}, hands: { R: 'open', L: 'open' },
  }],
});

const server = createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  const send = (code, body) => {
    const text = JSON.stringify(body);
    res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
    res.end(text);
  };

  if (path === '/api/health') return send(200, { ok: true, refine: true, model: 'mock-model' });

  if (path === '/api/pose' || path === '/api/pose/refine') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    if (path === '/api/pose') {
      seen.pose++;
      seen.prompt = body.prompt ?? '';
      return send(200, { scene: scene('tpose'), model: 'mock-model' });
    }
    seen.refine++;
    seen.images = (body.images ?? []).map((i) => ({ label: i.label, length: (i.dataUrl ?? '').length }));
    return send(200, { scene: scene('hands_up'), model: 'mock-model' });
  }

  const target = resolve(DIST, `.${normalize(path === '/' ? '/index.html' : path)}`);
  try {
    if (!target.startsWith(DIST)) throw new Error('outside');
    const info = await stat(target);
    res.writeHead(200, { 'Content-Type': MIME[extname(target)] ?? 'application/octet-stream', 'Content-Length': info.size });
    createReadStream(target).pipe(res);
  } catch {
    const index = join(DIST, 'index.html');
    const info = await stat(index);
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Length': info.size });
    createReadStream(index).pipe(res);
  }
});

await new Promise((done) => server.listen(PORT, done));

const results = [];
const check = (name, ok, detail = '') => {
  results.push(ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1300, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.tracingRef !== undefined);
await page.waitForTimeout(400);

check('health probe reports the Claude engine',
  (await page.textContent('#engine-label'))?.includes('Claude') ?? false,
  await page.textContent('#engine-label'));

await page.fill('#prompt', '만세하는 사람');
await page.click('#btn-generate');
await page.waitForFunction(() => {
  const view = [...window.tracingRef.editor.views.values()].find((v) => v.figure);
  return view && Math.abs(view.figure.getJoint('upperArmR')[2]) > 100;
}, null, { timeout: 15000 });

check('scene request sent with the prompt', seen.pose === 1 && seen.prompt.includes('만세'), seen.prompt);
check('refine pass ran with two renders', seen.refine === 1 && seen.images.length === 2,
  seen.images.map((i) => `${i.label}:${Math.round(i.length / 1024)}kB`).join(' '));
check('renders are real images', seen.images.every((i) => i.length > 5000));
check('refined scene replaced the first pass',
  Math.abs((await page.evaluate(() => {
    const view = [...window.tracingRef.editor.views.values()].find((v) => v.figure);
    return view.figure.getJoint('upperArmR')[2];
  })) - 166) < 8);
check('note mentions the second pass',
  (await page.textContent('#parse-note'))?.includes('2차 보정') ?? false);
check('no page errors', errors.length === 0, errors[0] ?? '');

await browser.close();
server.close();
const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
