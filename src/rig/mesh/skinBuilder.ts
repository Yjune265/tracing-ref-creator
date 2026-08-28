import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from 'three';
import type { BlobPart, LimbProfile, Station } from './anatomy';

/**
 * Turns the anatomical profiles into one skinned mesh.
 *
 * Each tube is walked in *rest* space: for a station at arc position `s` we
 * find which bone contains it, place a ring in that bone's frame, and give the
 * ring skin weights that cross-fade into the neighbouring bone near a joint.
 * The result is a single continuous surface that bends at the elbow instead of
 * coming apart.
 */

export interface SkinInput {
  profiles: LimbProfile[];
  blobs: BlobPart[];
  /** Rest world matrix per bone. */
  restMatrices: Map<string, Matrix4>;
  /** Bone name → index in the skeleton. */
  boneIndex: Map<string, number>;
  /** Bone name → length in metres. */
  boneLength: Map<string, number>;
  /** Body-type thickness multiplier. */
  girth: number;
}

interface Accum {
  position: number[];
  skinIndex: number[];
  skinWeight: number[];
  index: number[];
}

const _v = new Vector3();

/** Superellipse point on the unit circle: exponent 2 is a plain ellipse. */
function shapePoint(theta: number, square: number): { c: number; s: number } {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  if (square === 2) return { c, s };
  const p = 2 / square;
  return {
    c: Math.sign(c) * Math.abs(c) ** p,
    s: Math.sign(s) * Math.abs(s) ** p,
  };
}

function lerpStation(a: Station, b: Station, t: number): Station {
  const mix = (x = 0, y = 0) => x + (y - x) * t;
  return {
    s: mix(a.s, b.s),
    rx: mix(a.rx, b.rx),
    rz: mix(a.rz, b.rz),
    ox: mix(a.ox, b.ox),
    oz: mix(a.oz, b.oz),
    square: mix(a.square ?? 2, b.square ?? 2),
    girth: mix(a.girth ?? 1, b.girth ?? 1),
    bind: t < 0.5 ? a.bind : b.bind,
  };
}

/** Resamples a profile so every tube has smoothly spaced rings. */
function resample(stations: Station[], perSegment: number): Station[] {
  const out: Station[] = [];
  for (let i = 0; i < stations.length - 1; i++) {
    const steps = i === stations.length - 2 ? perSegment + 1 : perSegment;
    for (let k = 0; k < steps; k++) {
      out.push(lerpStation(stations[i], stations[i + 1], k / perSegment));
    }
  }
  return out;
}

function pushWeights(acc: Accum, weights: { index: number; weight: number }[]): void {
  const top = weights
    .filter((w) => w.weight > 0.0001)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4);
  const total = top.reduce((sum, w) => sum + w.weight, 0) || 1;
  for (let i = 0; i < 4; i++) {
    acc.skinIndex.push(top[i]?.index ?? 0);
    acc.skinWeight.push(top[i] ? top[i].weight / total : 0);
  }
}

export function buildSkinGeometry(input: SkinInput): BufferGeometry {
  const acc: Accum = { position: [], skinIndex: [], skinWeight: [], index: [] };

  for (const profile of input.profiles) buildTube(acc, profile, input);
  for (const blob of input.blobs) buildBlob(acc, blob, input);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(acc.position), 3));
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(acc.skinIndex), 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(acc.skinWeight), 4));
  geometry.setIndex(acc.index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildTube(acc: Accum, profile: LimbProfile, input: SkinInput): void {
  const { restMatrices, boneIndex, boneLength, girth } = input;
  const chain = profile.bones.filter((b) => restMatrices.has(b));
  if (!chain.length) return;

  const lengths = chain.map((b) => boneLength.get(b) ?? 0.1);
  const total = lengths.reduce((a, b) => a + b, 0);
  const cum: number[] = [0];
  for (const len of lengths) cum.push(cum[cum.length - 1] + len);
  const blendFrac = profile.blend ?? 0.45;

  const stations = resample(profile.stations, 3);
  const radial = profile.radial;
  const ringStart: number[] = [];

  const axisX = new Vector3();
  const axisY = new Vector3();
  const axisZ = new Vector3();
  const centre = new Vector3();

  const place = (station: Station, scale = 1, advance = 0): number => {
    const arc = station.s * total;
    let bone = 0;
    while (bone < chain.length - 1 && arc >= cum[bone + 1]) bone++;
    const localY = arc - cum[bone];
    const matrix = restMatrices.get(chain[bone])!;
    matrix.extractBasis(axisX, axisY, axisZ);
    axisX.normalize();
    axisY.normalize();
    axisZ.normalize();
    centre.setFromMatrixPosition(matrix);
    centre.addScaledVector(axisY, localY + advance);
    centre.addScaledVector(axisX, (station.ox ?? 0) * scale);
    centre.addScaledVector(axisZ, (station.oz ?? 0) * scale);

    const thickness = 1 + (girth - 1) * (station.girth ?? 1);
    const rx = station.rx * thickness * scale;
    const rz = station.rz * thickness * scale;
    const square = station.square ?? 2;

    const first = acc.position.length / 3;
    for (let i = 0; i < radial; i++) {
      const theta = (i / radial) * Math.PI * 2;
      const { c, s } = shapePoint(theta, square);
      _v.copy(centre).addScaledVector(axisX, c * rx).addScaledVector(axisZ, s * rz);
      acc.position.push(_v.x, _v.y, _v.z);
      pushWeights(acc, station.bind
        ? station.bind.map((b) => ({ index: boneIndex.get(b.bone) ?? 0, weight: b.weight }))
        : weightsAt(chain, lengths, cum, bone, localY, blendFrac, boneIndex));
    }
    return first;
  };

  for (const station of stations) ringStart.push(place(station));

  for (let r = 0; r < ringStart.length - 1; r++) {
    const a = ringStart[r];
    const b = ringStart[r + 1];
    for (let i = 0; i < radial; i++) {
      const j = (i + 1) % radial;
      acc.index.push(a + i, b + i, a + j);
      acc.index.push(a + j, b + i, b + j);
    }
  }

  const capScale = profile.capScale ?? 1;
  capEnd(acc, profile.capEnd ?? 'round', stations[stations.length - 1], ringStart[ringStart.length - 1], radial, place, 1, capScale);
  capEnd(acc, profile.capStart ?? 'round', stations[0], ringStart[0], radial, place, -1, capScale);
}

/** Rounds off (or closes) the end of a tube. */
function capEnd(
  acc: Accum,
  mode: 'round' | 'flat' | 'none',
  station: Station,
  ring: number,
  radial: number,
  place: (station: Station, scale: number, advance: number) => number,
  direction: 1 | -1,
  capScale = 1,
): void {
  if (mode === 'none') return;
  const reach = ((station.rx + station.rz) / 2) * (mode === 'round' ? capScale : 0.001);
  const steps = mode === 'round' ? 3 : 1;
  let previous = ring;

  for (let k = 1; k <= steps; k++) {
    const angle = (k / (steps + 1)) * (Math.PI / 2);
    const next = place(station, Math.cos(angle), direction * Math.sin(angle) * reach);
    stitch(acc, previous, next, radial, direction);
    previous = next;
  }

  const tip = place(station, 0.0001, direction * reach);
  stitch(acc, previous, tip, radial, direction);
}

function stitch(acc: Accum, a: number, b: number, radial: number, direction: 1 | -1): void {
  for (let i = 0; i < radial; i++) {
    const j = (i + 1) % radial;
    if (direction === 1) {
      acc.index.push(a + i, b + i, a + j, a + j, b + i, b + j);
    } else {
      acc.index.push(a + i, a + j, b + i, a + j, b + j, b + i);
    }
  }
}

function weightsAt(
  chain: string[],
  lengths: number[],
  cum: number[],
  bone: number,
  localY: number,
  blendFrac: number,
  boneIndex: Map<string, number>,
): { index: number; weight: number }[] {
  void cum;
  const out: { index: number; weight: number }[] = [
    { index: boneIndex.get(chain[bone]) ?? 0, weight: 1 },
  ];
  const len = lengths[bone];

  if (bone > 0) {
    const window = blendFrac * Math.min(len, lengths[bone - 1]);
    if (localY < window) {
      const t = 0.5 * (1 - localY / window);
      out.push({ index: boneIndex.get(chain[bone - 1]) ?? 0, weight: t });
      out[0].weight -= t;
    }
  }
  if (bone < chain.length - 1) {
    const window = blendFrac * Math.min(len, lengths[bone + 1]);
    const d = len - localY;
    if (d < window) {
      const t = 0.5 * (1 - d / window);
      out.push({ index: boneIndex.get(chain[bone + 1]) ?? 0, weight: t });
      out[0].weight -= t;
    }
  }
  return out;
}

function buildBlob(acc: Accum, blob: BlobPart, input: SkinInput): void {
  const matrix = input.restMatrices.get(blob.bone);
  const index = input.boneIndex.get(blob.bone);
  if (!matrix || index === undefined) return;

  const segments = blob.segments ?? 12;
  const rings = Math.max(6, Math.round(segments * 0.7));
  const first = acc.position.length / 3;
  const [sx, sy, sz] = blob.size;
  const taper = blob.kind === 'wedge';

  for (let iy = 0; iy <= rings; iy++) {
    const v = iy / rings;
    const phi = v * Math.PI;
    // A wedge keeps its base and narrows to a point, which reads as a nose.
    const radius = taper ? Math.sin(phi) * (1 - v * 0.55) : Math.sin(phi);
    const y = taper ? -Math.cos(phi) * 0.8 + 0.2 : Math.cos(phi);
    for (let ix = 0; ix <= segments; ix++) {
      const u = ix / segments;
      const theta = u * Math.PI * 2;
      _v.set(
        blob.position[0] + Math.cos(theta) * radius * sx,
        blob.position[1] + y * sy,
        blob.position[2] + Math.sin(theta) * radius * sz,
      ).applyMatrix4(matrix);
      acc.position.push(_v.x, _v.y, _v.z);
      pushWeights(acc, [{ index, weight: 1 }]);
    }
  }

  const stride = segments + 1;
  for (let iy = 0; iy < rings; iy++) {
    for (let ix = 0; ix < segments; ix++) {
      const a = first + iy * stride + ix;
      const b = a + stride;
      acc.index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
}
