import {
  BackSide,
  Color,
  DoubleSide,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
} from 'three';

/**
 * Line-art outlines are an inverted hull: the same geometry drawn back-faces
 * only, pushed out along its normals so it peeks past the silhouette. The push
 * happens in the vertex shader, which keeps the line an even width instead of
 * ballooning long capsules the way a scale factor would.
 */
const OUTLINE_WIDTH = 0.02;
function makeOutlineMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color: 0x11151b, side: BackSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n\ttransformed += normalize(normal) * ${OUTLINE_WIDTH.toFixed(3)};`,
    );
  };
  return material;
}

export type RenderStyle = 'clay' | 'silhouette' | 'line' | 'xray';
export type MeshRole = 'body' | 'joint' | 'prop' | 'outline';

const make = () => ({
  clay: {
    body: new MeshStandardMaterial({ color: 0xd6cabb, roughness: 0.92, metalness: 0.02 }),
    joint: new MeshStandardMaterial({ color: 0xb4a596, roughness: 0.8, metalness: 0.05 }),
    prop: new MeshStandardMaterial({ color: 0x8d9aab, roughness: 0.75, metalness: 0.06 }),
  },
  silhouette: {
    body: new MeshBasicMaterial({ color: 0x14171c }),
    joint: new MeshBasicMaterial({ color: 0x14171c }),
    prop: new MeshBasicMaterial({ color: 0x14171c }),
  },
  line: {
    body: new MeshBasicMaterial({ color: 0xffffff }),
    joint: new MeshBasicMaterial({ color: 0xffffff }),
    prop: new MeshBasicMaterial({ color: 0xffffff }),
  },
  xray: {
    body: new MeshStandardMaterial({
      color: 0xbcd2e8, roughness: 0.4, metalness: 0.1,
      transparent: true, opacity: 0.34, depthWrite: false, side: DoubleSide,
    }),
    joint: new MeshStandardMaterial({
      color: 0xffb454, roughness: 0.4, transparent: true, opacity: 0.6, depthWrite: false,
    }),
    prop: new MeshStandardMaterial({
      color: 0x93a1b3, roughness: 0.5, transparent: true, opacity: 0.28, depthWrite: false, side: DoubleSide,
    }),
  },
});

/** Background + fog colour that suits each render style. */
export const STYLE_BACKGROUND: Record<RenderStyle, number> = {
  clay: 0x0b0d10,
  silhouette: 0xffffff,
  line: 0xffffff,
  xray: 0x0b0d10,
};

/** Styles meant to be traced — grid, shadow catcher and handles get out of the way. */
export const STYLE_IS_FLAT: Record<RenderStyle, boolean> = {
  clay: false,
  silhouette: true,
  line: true,
  xray: false,
};

class MaterialLibrary {
  style: RenderStyle = 'clay';
  private readonly sets = make();
  private readonly registry = new Map<Mesh, { role: MeshRole; color?: string }>();

  private readonly tinted = new Map<string, MeshStandardMaterial>();

  readonly outline = makeOutlineMaterial();
  readonly handle = new MeshBasicMaterial({ color: 0xffb454, transparent: true, opacity: 0.55, depthTest: false });
  readonly handleHover = new MeshBasicMaterial({ color: 0x62b6ff, transparent: true, opacity: 0.95, depthTest: false });
  readonly handleActive = new MeshBasicMaterial({ color: 0xff8a3d, transparent: true, opacity: 1, depthTest: false });

  register(mesh: Mesh, role: MeshRole, color?: string): void {
    this.registry.set(mesh, { role, color });
    mesh.material = this.materialFor(role, color);
  }

  unregister(mesh: Mesh): void {
    this.registry.delete(mesh);
  }

  materialFor(role: MeshRole, color?: string): Material {
    if (role === 'outline') return this.outline;
    const base = this.sets[this.style][role];
    if (!color || this.style === 'silhouette' || this.style === 'line') return base;
    const key = `${this.style}:${role}:${color}`;
    let tinted = this.tinted.get(key);
    if (!tinted) {
      tinted = (base as MeshStandardMaterial).clone();
      tinted.color = new Color(color);
      this.tinted.set(key, tinted);
    }
    return tinted;
  }

  setStyle(style: RenderStyle): void {
    this.style = style;
    for (const [mesh, entry] of this.registry) {
      if (entry.role === 'outline') {
        mesh.visible = style === 'line';
        continue;
      }
      mesh.material = this.materialFor(entry.role, entry.color);
    }
  }

  isFlat(): boolean {
    return STYLE_IS_FLAT[this.style];
  }
}

export const materials = new MaterialLibrary();
