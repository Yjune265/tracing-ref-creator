#!/usr/bin/env node
/**
 * Folds the Vite build into one self-contained HTML file — no external CSS,
 * JS or assets — so the tool can be dropped on any static host, opened
 * straight off disk, or embedded in a page.
 *
 *   npm run build:single             → dist/standalone.html
 *   npm run build:single -- --body   → dist/standalone.body.html (no <html>/<head>
 *                                      wrapper, for embedding inside another page)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = resolve(ROOT, 'dist');
const bodyOnly = process.argv.includes('--body');

const html = await readFile(resolve(DIST, 'index.html'), 'utf8');
const asset = (href) => readFile(resolve(DIST, href.replace(/^\.?\//, '')), 'utf8');

const styles = [];
const scripts = [];

let out = html;
for (const [tag, href] of html.matchAll(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+)"[^>]*>/g)) {
  const block = `<style>\n${await asset(href)}\n</style>`;
  styles.push(block);
  // A replacer function, never a string: minified bundles contain `$&`-style
  // sequences that String.replace would expand and corrupt the output.
  out = out.replace(tag, () => block);
}
for (const [tag, src] of html.matchAll(/<script[^>]+src="([^"]+)"[^>]*><\/script>/g)) {
  const code = (await asset(src)).replace(/<\/script/gi, '<\\/script');
  const block = `<script type="module">\n${code}\n</script>`;
  scripts.push(block);
  out = out.replace(tag, () => block);
}

if (bodyOnly) {
  const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '';
  const body = (html.match(/<body>([\s\S]*?)<\/body>/)?.[1] ?? '')
    .replace(/<script[^>]*><\/script>/g, '');
  // Scripts go after the markup they drive, so the app finds its elements.
  out = [`<title>${title}</title>`, ...styles, body, ...scripts].join('\n');
}

const target = resolve(DIST, bodyOnly ? 'standalone.body.html' : 'standalone.html');
await writeFile(target, out, 'utf8');
console.log(`${target}  ${(Buffer.byteLength(out) / 1024).toFixed(0)} kB`);
