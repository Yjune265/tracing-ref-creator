import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { PropEntity, PropShape, Vec3 } from '../types';
import { materials } from '../scene/materials';

/** Default bounding size (width, height, depth) in metres for each shape. */
export const PROP_SIZES: Record<PropShape, Vec3> = {
  box: [0.5, 0.5, 0.5],
  crate: [0.45, 0.45, 0.45],
  sphere: [0.3, 0.3, 0.3],
  ball: [0.24, 0.24, 0.24],
  cylinder: [0.3, 0.6, 0.3],
  cone: [0.4, 0.6, 0.4],
  torus: [0.5, 0.16, 0.5],
  plane: [1.2, 0.02, 1.2],
  chair: [0.46, 0.92, 0.5],
  stool: [0.34, 0.46, 0.34],
  table: [1.2, 0.74, 0.7],
  bench: [1.4, 0.45, 0.4],
  bed: [1.4, 0.45, 2.0],
  stairs: [1.2, 0.72, 1.2],
  wall: [2.0, 2.4, 0.12],
  ladder: [0.44, 2.2, 0.1],
  sword: [0.1, 0.95, 0.06],
  staff: [0.05, 1.7, 0.05],
  shield: [0.5, 0.62, 0.09],
  bow: [0.1, 1.2, 0.16],
  gun: [0.05, 0.14, 0.24],
  umbrella: [0.9, 0.9, 0.9],
  guitar: [0.36, 1.0, 0.12],
  mug: [0.11, 0.11, 0.09],
  bottle: [0.08, 0.28, 0.08],
  book: [0.16, 0.03, 0.22],
  phone: [0.07, 0.14, 0.008],
  bag: [0.3, 0.36, 0.16],
  skateboard: [0.22, 0.1, 0.8],
};

/** Shapes whose origin sits at the grip so a hand can hold them. */
export const HANDHELD: PropShape[] = ['sword', 'staff', 'gun', 'bow', 'umbrella', 'guitar', 'phone', 'mug', 'bag'];

export const PROP_LABELS: Record<PropShape, string> = {
  box: '상자', crate: '나무 상자', sphere: '구', ball: '공', cylinder: '원기둥', cone: '원뿔',
  torus: '도넛', plane: '판', chair: '의자', stool: '스툴', table: '탁자', bench: '벤치',
  bed: '침대', stairs: '계단', wall: '벽', ladder: '사다리', sword: '검', staff: '지팡이',
  shield: '방패', bow: '활', gun: '총', umbrella: '우산', guitar: '기타', mug: '머그컵',
  bottle: '병', book: '책', phone: '휴대폰', bag: '가방', skateboard: '스케이트보드',
};

/** Where a held prop sits in the hand's local frame: [position, rotation°]. */
export const PROP_GRIP: Partial<Record<PropShape, { position: Vec3; rotation: Vec3 }>> = {
  sword: { position: [0, 0.05, 0.01], rotation: [-58, 0, 0] },
  staff: { position: [0, 0.05, 0], rotation: [-70, 0, 0] },
  gun: { position: [0, 0.05, 0.01], rotation: [-86, 0, 0] },
  bow: { position: [0, 0.05, 0], rotation: [-90, 0, 90] },
  umbrella: { position: [0, 0.05, 0], rotation: [-6, 0, 0] },
  guitar: { position: [0, 0.06, 0.02], rotation: [-70, 0, 0] },
  phone: { position: [0, 0.06, 0.01], rotation: [-80, 0, 0] },
  mug: { position: [0, 0.07, 0.02], rotation: [-90, 0, 0] },
  bottle: { position: [0, 0.06, 0.01], rotation: [-88, 0, 0] },
  book: { position: [0, 0.07, 0.02], rotation: [-90, 0, 0] },
  bag: { position: [0, 0.09, 0], rotation: [0, 0, 0] },
};

interface Part {
  geo: BufferGeometry;
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
}

const D = Math.PI / 180;

/**
 * Every prop is assembled from primitives so the whole app stays asset-free —
 * nothing to download, and each shape scales cleanly to whatever size the
 * description asks for.
 */
function buildParts(shape: PropShape, size: Vec3): Part[] {
  const [w, h, d] = size;
  switch (shape) {
    case 'box':
    case 'crate':
      return [{ geo: new BoxGeometry(w, h, d), pos: [0, h / 2, 0] }];
    case 'sphere':
    case 'ball':
      return [{ geo: new SphereGeometry(Math.min(w, h, d) / 2, 26, 18), pos: [0, h / 2, 0] }];
    case 'cylinder':
      return [{ geo: new CylinderGeometry(w / 2, w / 2, h, 24), pos: [0, h / 2, 0] }];
    case 'cone':
      return [{ geo: new ConeGeometry(w / 2, h, 24), pos: [0, h / 2, 0] }];
    case 'torus':
      return [{ geo: new TorusGeometry(w / 2 - h / 2, h / 2, 14, 32), pos: [0, h / 2, 0], rot: [90, 0, 0] }];
    case 'plane':
      return [{ geo: new BoxGeometry(w, Math.max(h, 0.01), d), pos: [0, h / 2, 0] }];

    case 'chair': {
      const seat = 0.45 * (h / 0.92);
      const leg = 0.045;
      const parts: Part[] = [
        { geo: new BoxGeometry(w, 0.05, d), pos: [0, seat, 0] },
        { geo: new BoxGeometry(w, h - seat, 0.05), pos: [0, seat + (h - seat) / 2, -d / 2 + 0.03] },
      ];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        parts.push({
          geo: new BoxGeometry(leg, seat, leg),
          pos: [sx * (w / 2 - leg), seat / 2, sz * (d / 2 - leg)],
        });
      }
      return parts;
    }
    case 'stool': {
      const parts: Part[] = [{ geo: new CylinderGeometry(w / 2, w / 2, 0.05, 20), pos: [0, h, 0] }];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        parts.push({
          geo: new CylinderGeometry(0.022, 0.018, h, 10),
          pos: [Math.cos(a) * (w / 2 - 0.05), h / 2, Math.sin(a) * (w / 2 - 0.05)],
          rot: [Math.sin(a) * 5, 0, -Math.cos(a) * 5],
        });
      }
      return parts;
    }
    case 'table':
    case 'bench': {
      const top = shape === 'bench' ? 0.06 : 0.05;
      const leg = 0.06;
      const parts: Part[] = [{ geo: new BoxGeometry(w, top, d), pos: [0, h - top / 2, 0] }];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        parts.push({
          geo: new BoxGeometry(leg, h - top, leg),
          pos: [sx * (w / 2 - leg), (h - top) / 2, sz * (d / 2 - leg)],
        });
      }
      return parts;
    }
    case 'bed':
      return [
        { geo: new BoxGeometry(w, h * 0.55, d), pos: [0, h * 0.45, 0] },
        { geo: new BoxGeometry(w * 0.98, h * 0.42, d * 0.92), pos: [0, h * 0.9, 0.02] },
        { geo: new BoxGeometry(w * 0.5, h * 0.25, d * 0.16), pos: [0, h * 1.14, -d * 0.38] },
        { geo: new BoxGeometry(w, h * 1.5, 0.06), pos: [0, h * 0.75, -d / 2] },
      ];
    case 'stairs': {
      const steps = 4;
      return Array.from({ length: steps }, (_, i) => ({
        geo: new BoxGeometry(w, h / steps, d / steps),
        pos: [0, (h / steps) * (i + 0.5), d / 2 - (d / steps) * (i + 0.5)] as [number, number, number],
      }));
    }
    case 'wall':
      return [{ geo: new BoxGeometry(w, h, d), pos: [0, h / 2, 0] }];
    case 'ladder': {
      const parts: Part[] = [];
      for (const sx of [-1, 1]) parts.push({ geo: new BoxGeometry(0.05, h, 0.05), pos: [sx * (w / 2), h / 2, 0] });
      for (let i = 0; i < 6; i++) {
        parts.push({ geo: new BoxGeometry(w, 0.035, 0.035), pos: [0, 0.18 + (h - 0.3) * (i / 5), 0] });
      }
      return parts;
    }

    case 'sword':
      return [
        { geo: new CylinderGeometry(0.019, 0.022, h * 0.16, 12), pos: [0, h * 0.08, 0] },
        { geo: new SphereGeometry(0.026, 12, 8), pos: [0, -0.005, 0] },
        { geo: new BoxGeometry(w, 0.03, 0.045), pos: [0, h * 0.17, 0] },
        { geo: new BoxGeometry(0.045, h * 0.8, 0.014), pos: [0, h * 0.58, 0], scale: [1, 1, 1] },
        { geo: new ConeGeometry(0.024, h * 0.09, 4), pos: [0, h * 0.98 + 0.02, 0], rot: [0, 45, 0] },
      ];
    case 'staff':
      return [{ geo: new CylinderGeometry(w / 2, w / 2 * 0.85, h, 12), pos: [0, h * 0.18, 0] }];
    case 'shield':
      return [
        { geo: new CylinderGeometry(w / 2, w / 2, d * 0.5, 6), pos: [0, h / 2, 0], rot: [90, 0, 0], scale: [1, 1, h / w] },
        { geo: new SphereGeometry(w * 0.13, 12, 8), pos: [0, h / 2, d * 0.28] },
      ];
    case 'bow':
      return [
        { geo: new TorusGeometry(h * 0.42, 0.014, 8, 24, Math.PI * 1.15), pos: [0, h * 0.42, 0], rot: [0, 90, -100] },
        { geo: new CylinderGeometry(0.004, 0.004, h * 0.78, 6), pos: [0, h * 0.42, -h * 0.14] },
        { geo: new CylinderGeometry(0.02, 0.02, h * 0.16, 10), pos: [0, h * 0.42, 0] },
      ];
    case 'gun':
      return [
        { geo: new BoxGeometry(w, h, 0.05), pos: [0, -h * 0.35, -0.03], rot: [12, 0, 0] },
        { geo: new BoxGeometry(w, 0.055, d), pos: [0, 0, d * 0.18] },
        { geo: new CylinderGeometry(0.011, 0.011, d * 0.5, 10), pos: [0, 0.005, d * 0.5], rot: [90, 0, 0] },
      ];
    case 'umbrella':
      return [
        { geo: new CylinderGeometry(0.012, 0.012, h * 1.0, 10), pos: [0, h * 0.28, 0] },
        { geo: new ConeGeometry(w / 2, h * 0.42, 12, 1, true), pos: [0, h * 0.86, 0] },
        { geo: new TorusGeometry(0.05, 0.011, 8, 14, Math.PI), pos: [0, -h * 0.2, 0], rot: [90, 0, 0] },
      ];
    case 'guitar':
      return [
        { geo: new SphereGeometry(w / 2, 20, 14), pos: [0, h * 0.16, 0], scale: [1, 1.25, 0.32] },
        { geo: new SphereGeometry(w * 0.42, 18, 12), pos: [0, h * 0.4, 0], scale: [1, 1.05, 0.3] },
        { geo: new BoxGeometry(w * 0.16, h * 0.5, 0.03), pos: [0, h * 0.68, 0.01] },
        { geo: new BoxGeometry(w * 0.22, h * 0.1, 0.04), pos: [0, h * 0.95, 0.01] },
      ];
    case 'mug':
      return [
        { geo: new CylinderGeometry(w / 2, w / 2 * 0.88, h, 18), pos: [0, h / 2, 0] },
        { geo: new TorusGeometry(h * 0.3, 0.011, 8, 16, Math.PI * 1.3), pos: [w / 2, h * 0.5, 0], rot: [0, 90, 20] },
      ];
    case 'bottle':
      return [
        { geo: new CylinderGeometry(w / 2, w / 2, h * 0.62, 16), pos: [0, h * 0.31, 0] },
        { geo: new CylinderGeometry(w * 0.22, w / 2, h * 0.16, 16), pos: [0, h * 0.7, 0] },
        { geo: new CylinderGeometry(w * 0.2, w * 0.2, h * 0.22, 14), pos: [0, h * 0.89, 0] },
      ];
    case 'book':
      return [
        { geo: new BoxGeometry(w, h, d), pos: [0, h / 2, 0] },
        { geo: new BoxGeometry(w * 0.94, h * 0.7, d * 0.96), pos: [0.006, h / 2, 0] },
      ];
    case 'phone':
      return [{ geo: new BoxGeometry(w, h, Math.max(d, 0.006)), pos: [0, h / 2, 0] }];
    case 'bag':
      return [
        { geo: new CapsuleGeometry(w / 2, h * 0.5, 6, 16), pos: [0, h * 0.45, 0], scale: [1, 1, d / w] },
        { geo: new TorusGeometry(w * 0.28, 0.014, 8, 18, Math.PI), pos: [0, h * 0.86, 0] },
      ];
    case 'skateboard': {
      const parts: Part[] = [{ geo: new BoxGeometry(w, 0.022, d), pos: [0, h * 0.62, 0] }];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        parts.push({
          geo: new CylinderGeometry(h * 0.28, h * 0.28, 0.03, 12),
          pos: [sx * (w / 2 - 0.01), h * 0.3, sz * (d / 2 - 0.09)],
          rot: [0, 0, 90],
        });
      }
      return parts;
    }
    default:
      return [{ geo: new BoxGeometry(w, h, d), pos: [0, h / 2, 0] }];
  }
}

/** A scene prop: primitive geometry, freely moved, rotated and scaled. */
export class Prop {
  readonly object = new Group();
  private readonly geometries: BufferGeometry[] = [];
  private readonly meshes: Mesh[] = [];
  id: string;
  shape: PropShape;

  constructor(spec: PropEntity) {
    this.id = spec.id;
    this.shape = spec.shape;
    this.object.name = spec.id;
    this.object.userData.entityId = spec.id;
    this.construct(spec);
    this.applySpec(spec);
  }

  private construct(spec: PropEntity): void {
    const size = spec.size ?? PROP_SIZES[spec.shape] ?? [0.4, 0.4, 0.4];
    for (const part of buildParts(spec.shape, size)) {
      const mesh = new Mesh(part.geo, materials.materialFor('prop', spec.color));
      if (part.pos) mesh.position.set(...part.pos);
      if (part.rot) mesh.rotation.set(part.rot[0] * D, part.rot[1] * D, part.rot[2] * D);
      if (part.scale) mesh.scale.set(...part.scale);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.entityId = spec.id;
      this.object.add(mesh);
      materials.register(mesh, 'prop', spec.color);
      this.geometries.push(part.geo);
      this.meshes.push(mesh);

      // Props need the same inverted-hull outline as the figure, or line-art
      // mode renders them white on white.
      const outline = new Mesh(part.geo, materials.outline);
      outline.position.copy(mesh.position);
      outline.rotation.copy(mesh.rotation);
      outline.scale.copy(mesh.scale);
      outline.visible = materials.style === 'line';
      outline.userData.ignoreRaycast = true;
      this.object.add(outline);
      materials.register(outline, 'outline');
      this.meshes.push(outline);
    }
  }

  applySpec(spec: PropEntity): void {
    this.id = spec.id;
    this.object.userData.entityId = spec.id;
    this.object.position.set(...spec.position);
    this.object.rotation.set(spec.rotation[0] * D, spec.rotation[1] * D, spec.rotation[2] * D);
    this.object.scale.setScalar(spec.scale ?? 1);
    this.object.visible = spec.visible !== false;
  }

  toSpec(base: PropEntity): PropEntity {
    return {
      ...base,
      position: [this.object.position.x, this.object.position.y, this.object.position.z],
      rotation: [
        (this.object.rotation.x * 180) / Math.PI,
        (this.object.rotation.y * 180) / Math.PI,
        (this.object.rotation.z * 180) / Math.PI,
      ],
      scale: this.object.scale.x,
      visible: this.object.visible,
    };
  }

  boundingBox(target = new Box3()): Box3 {
    return target.setFromObject(this.object);
  }

  /** Lowest point of the prop in world space, used to keep it on the floor. */
  groundOffset(): number {
    const box = this.boundingBox();
    return box.min.y;
  }

  center(target = new Vector3()): Vector3 {
    return this.boundingBox().getCenter(target);
  }

  dispose(): void {
    for (const mesh of this.meshes) materials.unregister(mesh);
    for (const geo of this.geometries) geo.dispose();
    this.object.removeFromParent();
  }
}
