#!/usr/bin/env node
/**
 * Optional backend for Tracing Reference Creator.
 *
 * - serves the built front-end from ./dist
 * - POST /api/pose  → asks Claude to turn a description into a scene
 * - GET  /api/health → tells the front-end whether the AI path is available
 *
 * The site works without this server: the browser falls back to its built-in
 * keyword engine, so `npm run dev` alone is enough to use the tool offline.
 */
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REFINE_PROMPT, SCENE_TOOL, SYSTEM_PROMPT, toSceneSpec } from './schema.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const DIST = resolve(HERE, '..', 'dist');
const PORT = Number(process.env.PORT ?? 8787);
const MODEL = process.env.POSE_MODEL ?? 'claude-opus-5';
const EFFORT = process.env.POSE_EFFORT ?? 'medium';
const HAS_KEY = Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

let clientPromise = null;
async function getClient() {
  if (!HAS_KEY) return null;
  if (!clientPromise) {
    clientPromise = import('@anthropic-ai/sdk')
      .then(({ default: Anthropic }) => new Anthropic())
      .catch((err) => {
        console.error('[pose] @anthropic-ai/sdk unavailable:', err.message);
        return null;
      });
  }
  return clientPromise;
}

function json(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readBody(req, limit = 12 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('요청이 너무 큽니다');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Shared call: one tool-use request that must come back as a scene. */
async function callClaude(client, { system, content }) {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system,
    output_config: { effort: EFFORT },
    tools: [SCENE_TOOL],
    tool_choice: { type: 'tool', name: SCENE_TOOL.name },
    messages: [{ role: 'user', content }],
  });
  const call = response.content.find((b) => b.type === 'tool_use' && b.name === SCENE_TOOL.name);
  if (!call) {
    const reason = response.stop_reason === 'refusal' ? '요청이 거부되었습니다' : '장면을 만들지 못했습니다';
    const error = new Error(reason);
    error.status = 502;
    throw error;
  }
  // Tool inputs are already parsed objects; never string-match the raw JSON.
  return { scene: toSceneSpec(call.input), model: response.model };
}

/** Renders sent by the browser, as data URLs, become image blocks. */
function imageBlocks(images) {
  const blocks = [];
  for (const image of Array.isArray(images) ? images.slice(0, 3) : []) {
    const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String(image?.dataUrl ?? ''));
    if (!match) continue;
    if (image.label) blocks.push({ type: 'text', text: String(image.label).slice(0, 80) });
    blocks.push({
      type: 'image',
      source: { type: 'base64', media_type: `image/${match[1]}`, data: match[2] },
    });
  }
  return blocks;
}

async function handleRefine(req, res) {
  let payload;
  try {
    payload = JSON.parse((await readBody(req)) || '{}');
  } catch (err) {
    return json(res, 400, { error: err.message });
  }
  const prompt = String(payload.prompt ?? '').slice(0, 2000).trim();
  const images = imageBlocks(payload.images);
  if (!prompt || !images.length) return json(res, 400, { error: '설명이나 렌더 이미지가 없습니다' });

  const client = await getClient();
  if (!client) return json(res, 503, { error: 'ANTHROPIC_API_KEY가 설정되지 않았습니다' });

  try {
    const result = await callClaude(client, {
      system: REFINE_PROMPT,
      content: [
        { type: 'text', text: `요청: ${prompt}` },
        ...images,
        {
          type: 'text',
          text: `현재 장면(JSON):\n${JSON.stringify(payload.scene ?? {}).slice(0, 40000)}`,
        },
      ],
    });
    return json(res, 200, result);
  } catch (err) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    console.error('[refine] request failed:', err?.message ?? err);
    return json(res, status >= 400 && status < 600 ? status : 500, {
      error: err?.message ?? 'Claude 호출에 실패했습니다',
    });
  }
}

async function handlePose(req, res) {
  let prompt = '';
  try {
    const body = JSON.parse((await readBody(req)) || '{}');
    prompt = String(body.prompt ?? '').slice(0, 2000).trim();
  } catch (err) {
    return json(res, 400, { error: err.message });
  }
  if (!prompt) return json(res, 400, { error: '설명이 비어 있습니다' });

  const client = await getClient();
  if (!client) return json(res, 503, { error: 'ANTHROPIC_API_KEY가 설정되지 않았습니다' });

  try {
    const result = await callClaude(client, {
      system: SYSTEM_PROMPT,
      content: [{ type: 'text', text: prompt }],
    });
    return json(res, 200, result);
  } catch (err) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    console.error('[pose] request failed:', err?.message ?? err);
    return json(res, status >= 400 && status < 600 ? status : 500, {
      error: err?.message ?? 'Claude 호출에 실패했습니다',
    });
  }
}

async function serveStatic(req, res) {
  const url = new URL(req.url, 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const target = resolve(DIST, `.${normalize(pathname)}`);
  if (!target.startsWith(DIST)) {
    res.writeHead(403).end('Forbidden');
    return;
  }
  try {
    const info = await stat(target);
    if (!info.isFile()) throw new Error('not a file');
    res.writeHead(200, {
      'Content-Type': MIME[extname(target)] ?? 'application/octet-stream',
      'Content-Length': info.size,
    });
    createReadStream(target).pipe(res);
  } catch {
    try {
      const index = join(DIST, 'index.html');
      const info = await stat(index);
      res.writeHead(200, { 'Content-Type': MIME['.html'], 'Content-Length': info.size });
      createReadStream(index).pipe(res);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('빌드된 파일이 없습니다. 먼저 `npm run build`를 실행하세요.');
    }
  }
}

const server = createServer((req, res) => {
  const path = (req.url ?? '/').split('?')[0];
  if (path === '/api/health') {
    return json(res, 200, {
      ok: HAS_KEY,
      refine: HAS_KEY,
      model: HAS_KEY ? MODEL : undefined,
      reason: HAS_KEY ? undefined : 'ANTHROPIC_API_KEY가 설정되지 않았습니다',
    });
  }
  if (path === '/api/pose') {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST만 지원합니다' });
    return handlePose(req, res);
  }
  if (path === '/api/pose/refine') {
    if (req.method !== 'POST') return json(res, 405, { error: 'POST만 지원합니다' });
    return handleRefine(req, res);
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'GET만 지원합니다' });
  return serveStatic(req, res);
});

server.listen(PORT, () => {
  console.log(`▶ Tracing Reference Creator  http://localhost:${PORT}`);
  console.log(HAS_KEY ? `  AI: ${MODEL} (effort: ${EFFORT})` : '  AI: 비활성 — ANTHROPIC_API_KEY를 설정하면 켜집니다');
});
