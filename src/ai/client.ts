import type { SceneSpec } from '../types';
import { parseDescription } from '../nlp/localEngine';
import { sanitizeScene } from './validate';

export interface EngineStatus {
  /** True when the Claude backend is reachable and configured. */
  remote: boolean;
  /** True when the backend can also run the look-at-the-render pass. */
  refine?: boolean;
  model?: string;
  reason?: string;
}

export interface RenderView {
  label: string;
  dataUrl: string;
}

export interface GenerateResult {
  scene: SceneSpec;
  source: 'claude' | 'local';
  error?: string;
}

let status: EngineStatus = { remote: false, reason: 'unchecked' };

export async function checkEngine(): Promise<EngineStatus> {
  try {
    const res = await fetch('/api/health', { method: 'GET' });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const data = (await res.json()) as { ok?: boolean; refine?: boolean; model?: string; reason?: string };
    status = { remote: Boolean(data.ok), refine: Boolean(data.refine), model: data.model, reason: data.reason };
  } catch (err) {
    status = { remote: false, reason: err instanceof Error ? err.message : 'offline' };
  }
  return status;
}

export function engineStatus(): EngineStatus {
  return status;
}

/**
 * Second pass: shows Claude renders of the scene it just produced so it can
 * correct what it could not see when writing the angles blind. Returns null
 * when the pass is unavailable or fails — the first-pass scene stands.
 */
export async function refineScene(
  prompt: string,
  scene: SceneSpec,
  images: RenderView[],
): Promise<SceneSpec | null> {
  if (!status.remote || !status.refine || !images.length) return null;
  try {
    const res = await fetch('/api/pose/refine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, scene, images }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { scene?: unknown; error?: string };
    if (data.error || !data.scene) return null;
    const refined = sanitizeScene(data.scene, scene.title ?? '');
    return refined.entities.length ? refined : null;
  } catch {
    return null;
  }
}

/**
 * Asks the Claude backend to build the scene and quietly falls back to the
 * offline keyword engine when it is not available — the site keeps working
 * without an API key, just with a smaller vocabulary.
 */
export async function generateScene(prompt: string, current?: SceneSpec): Promise<GenerateResult> {
  const local = () => parseDescription(prompt);
  if (!status.remote) return { scene: local(), source: 'local' };

  try {
    const res = await fetch('/api/pose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, current: current ? { entities: current.entities.length } : undefined }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(text.slice(0, 200) || `status ${res.status}`);
    }
    const data = (await res.json()) as { scene?: unknown; error?: string };
    if (data.error) throw new Error(data.error);
    const scene = sanitizeScene(data.scene, prompt.slice(0, 60));
    if (!scene.entities.length) throw new Error('빈 장면이 반환되었습니다');
    return { scene, source: 'claude' };
  } catch (err) {
    return {
      scene: local(),
      source: 'local',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
