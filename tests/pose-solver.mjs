/**
 * Pose authoring helper.
 *
 * Typing joint angles by hand and hoping is how poses end up with the hand
 * *near* the chin instead of on it. This drives the app's own IK instead: give
 * it a rough starting pose and the contact points a pose needs ("the right
 * hand is at the brow"), and it reads the resulting angles back out.
 *
 *   npm run build && npm run preview          # in one terminal
 *   node tests/pose-solver.mjs jobs.json out.json
 *
 * A job looks like:
 *   { "id": "salute", "base": "standing",
 *     "start": { "upperArmR": [12, 0, 86], "forearmR": [96, 10, 0] },
 *     "targets": [{ "bone": "handR", "to": [-0.048, 1.572, 0.078] }] }
 *
 * `base` is a pose id to start from, `start` nudges the limb into the right
 * configuration (IK finds the solution nearest where it starts), and each
 * target is a world-space point in metres for that bone's tip. Solve poses
 * with the body untwisted and add the hips/chest twist afterwards — joint
 * angles are local, so the contacts travel with the body.
 *
 * Copy the printed block into src/rig/poses.ts.
 */
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const jobs = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox','--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
await page.goto(`${process.env.URL ?? 'http://localhost:4173/index.html'}?handles=0`, { waitUntil: 'networkidle' });
await page.waitForFunction(() => window.tracingRef !== undefined);
await page.waitForTimeout(300);

const out = {};
for (const job of jobs) {
  const res = await page.evaluate((job) => {
    const V = (a) => new (window.tracingRef.viewport.camera.position.constructor)(a[0], a[1], a[2]);
    const ed = window.tracingRef.editor;
    ed.clear(false);
    const view = ed.addEntity({ kind: 'human', id: 'solve', name: 'solve',
      pose: job.base === '-' ? undefined : job.base, joints: job.start ?? {},
      position: [0, 0, 0], rotation: [0, 0, 0] }, false);
    const f = view.figure;
    for (let pass = 0; pass < 10; pass++) {
      for (const t of job.targets) f.dragTo(t.bone, t.kind ?? 'tip', V(t.to));
    }
    const bones = ['hips','spine','chest','neck','head',
      'clavicleR','upperArmR','forearmR','handR','clavicleL','upperArmL','forearmL','handL',
      'thighR','shinR','footR','thighL','shinL','footL'];
    const joints = {};
    for (const b of bones) {
      const a = f.getJoint(b).map((v) => Math.round(v));
      if (a.some((v) => v !== 0)) joints[b] = a;
    }
    const err = job.targets.map((t) => {
      const p = f.worldJointPosition(t.bone, t.kind ?? 'tip');
      return +(Math.hypot(p.x - t.to[0], p.y - t.to[1], p.z - t.to[2]) * 100).toFixed(1);
    });
    return { joints, err };
  }, job);
  out[job.id] = res.joints;
  console.log(`${job.id.padEnd(14)} miss ${res.err.join(', ')} cm`);
}
writeFileSync(process.argv[3], JSON.stringify(out, null, 2));
await browser.close();
