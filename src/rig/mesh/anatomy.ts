import type { Vec3 } from '../../types';
import { FINGER_NAMES } from '../bones';

/**
 * The body surface is described as a handful of continuous tubes that run
 * along bone chains — torso, head, arms, legs, hands, fingers, feet. Each tube
 * is a stack of cross-sections ("stations") whose half-width and half-depth
 * draw the anatomy: the waist pinches, the ribcage flares, the deltoid bulges
 * over the shoulder, the calf swells above the ankle.
 *
 * Because a limb is one tube spanning several bones (rather than one capsule
 * per bone) the surface stays continuous when the joint bends, which is what
 * makes the result traceable instead of a stack of blocks.
 */

export interface Station {
  /** Arc position along the chain: 0 = start of the first bone, 1 = end of the last. Values outside extend past the ends. */
  s: number;
  /** Half-size across the bone's local X and Z axes, in metres. */
  rx: number;
  rz: number;
  /** Ring centre offset inside the bone's cross-section (belly, heel, jaw). */
  ox?: number;
  oz?: number;
  /** Superellipse exponent: 2 is an ellipse, higher squares the section off. */
  square?: number;
  /** Overrides the automatic skin weights (used to pin a shoulder to the torso). */
  bind?: { bone: string; weight: number }[];
  /** Scales this station with the body-type girth factor. Defaults to 1. */
  girth?: number;
}

export interface LimbProfile {
  id: string;
  /** Bone chain the tube follows, root first. */
  bones: string[];
  stations: Station[];
  radial: number;
  capStart?: 'round' | 'flat' | 'none';
  capEnd?: 'round' | 'flat' | 'none';
  /** Fraction of a bone's length over which weights cross-fade at a joint. */
  blend?: number;
  /** How far a rounded cap reaches past the last ring, as a fraction of its radius. */
  capScale?: number;
}

/** Rigid detail (nose, ears) welded to a single bone. */
export interface BlobPart {
  bone: string;
  kind: 'ellipsoid' | 'wedge';
  /** Centre in the bone's local frame. */
  position: Vec3;
  /** Half-extents along the bone's local x/y/z. */
  size: Vec3;
  rotation?: Vec3;
  segments?: number;
}

const side = (s: 'R' | 'L') => s;

function torso(): LimbProfile {
  return {
    id: 'torso',
    bones: ['hips', 'spine', 'chest'],
    radial: 26,
    blend: 0.5,
    capStart: 'round',
    capEnd: 'round',
    capScale: 0.22,
    stations: [
      { s: -0.24, rx: 0.120, rz: 0.108, oz: -0.014, square: 2.5, girth: 0.9 },
      { s: -0.20, rx: 0.131, rz: 0.112, oz: -0.020, square: 2.4 },
      { s: -0.12, rx: 0.142, rz: 0.116, oz: -0.020, square: 2.4 },
      { s: -0.02, rx: 0.147, rz: 0.114, oz: -0.014, square: 2.5 },
      { s: 0.10, rx: 0.140, rz: 0.108, oz: -0.006, square: 2.4 },
      { s: 0.24, rx: 0.130, rz: 0.101, square: 2.3, girth: 1.2 },
      { s: 0.38, rx: 0.129, rz: 0.100, square: 2.3, girth: 1.3 },
      { s: 0.52, rx: 0.138, rz: 0.106, oz: 0.004, square: 2.25 },
      { s: 0.66, rx: 0.150, rz: 0.113, oz: 0.008, square: 2.35 },
      { s: 0.80, rx: 0.155, rz: 0.116, oz: 0.010, square: 2.4 },
      { s: 0.92, rx: 0.152, rz: 0.110, oz: 0.008, square: 2.35 },
      { s: 1.02, rx: 0.138, rz: 0.098, oz: 0.000, square: 2.25, girth: 0.9 },
      { s: 1.10, rx: 0.108, rz: 0.082, oz: -0.008, square: 2.3, girth: 0.85 },
      { s: 1.16, rx: 0.078, rz: 0.068, oz: -0.012, square: 2.2, girth: 0.8 },
    ],
  };
}

function headNeck(): LimbProfile {
  return {
    id: 'head',
    bones: ['neck', 'head'],
    radial: 24,
    blend: 0.5,
    capStart: 'none',
    capEnd: 'round',
    capScale: 0.55,
    stations: [
      { s: -0.42, rx: 0.088, rz: 0.086, oz: -0.010, girth: 0.9 },
      { s: -0.18, rx: 0.068, rz: 0.068, oz: -0.006, girth: 0.9 },
      { s: 0.02, rx: 0.058, rz: 0.060, girth: 0.9 },
      { s: 0.24, rx: 0.056, rz: 0.060, oz: 0.002, girth: 0.85 },
      { s: 0.36, rx: 0.062, rz: 0.074, oz: 0.014, square: 2.3, girth: 0.8 },
      { s: 0.48, rx: 0.074, rz: 0.088, oz: 0.014, square: 2.4, girth: 0.75 },
      { s: 0.60, rx: 0.081, rz: 0.096, oz: 0.008, square: 2.3, girth: 0.7 },
      { s: 0.76, rx: 0.083, rz: 0.098, oz: 0.000, square: 2.2, girth: 0.7 },
      { s: 0.88, rx: 0.080, rz: 0.092, oz: -0.006, girth: 0.7 },
      { s: 0.98, rx: 0.068, rz: 0.076, oz: -0.010, girth: 0.7 },
    ],
  };
}

function arm(s: 'R' | 'L'): LimbProfile {
  const S = side(s);
  return {
    id: `arm${S}`,
    bones: [`upperArm${S}`, `forearm${S}`],
    radial: 18,
    blend: 0.45,
    capStart: 'round',
    capEnd: 'flat',
    capScale: 0.85,
    stations: [
      { s: -0.055, rx: 0.055, rz: 0.055, girth: 1.05 },
      { s: 0.02, rx: 0.057, rz: 0.056, girth: 1.1 },
      { s: 0.08, rx: 0.055, rz: 0.054, girth: 1.1 },
      { s: 0.16, rx: 0.050, rz: 0.049, girth: 1.2 },
      { s: 0.30, rx: 0.044, rz: 0.043, girth: 1.25 },
      { s: 0.42, rx: 0.040, rz: 0.040, girth: 1.1 },
      { s: 0.50, rx: 0.038, rz: 0.039 },
      { s: 0.58, rx: 0.042, rz: 0.041, girth: 1.15 },
      { s: 0.68, rx: 0.041, rz: 0.039, girth: 1.2 },
      { s: 0.80, rx: 0.034, rz: 0.032 },
      { s: 0.92, rx: 0.028, rz: 0.024 },
      { s: 1.00, rx: 0.026, rz: 0.022, girth: 0.9 },
    ],
  };
}

function leg(s: 'R' | 'L'): LimbProfile {
  const S = side(s);
  return {
    id: `leg${S}`,
    bones: [`thigh${S}`, `shin${S}`],
    radial: 20,
    blend: 0.45,
    capStart: 'round',
    capEnd: 'flat',
    capScale: 0.5,
    stations: [
      { s: -0.16, rx: 0.086, rz: 0.088, bind: [{ bone: 'hips', weight: 0.8 }, { bone: `thigh${S}`, weight: 0.2 }] },
      { s: -0.05, rx: 0.094, rz: 0.096, bind: [{ bone: 'hips', weight: 0.45 }, { bone: `thigh${S}`, weight: 0.55 }] },
      { s: 0.08, rx: 0.092, rz: 0.094, girth: 1.25 },
      { s: 0.22, rx: 0.083, rz: 0.086, girth: 1.25 },
      { s: 0.36, rx: 0.071, rz: 0.075, girth: 1.15 },
      { s: 0.47, rx: 0.060, rz: 0.063 },
      { s: 0.53, rx: 0.056, rz: 0.060, oz: 0.004 },
      { s: 0.60, rx: 0.055, rz: 0.062, girth: 1.05 },
      { s: 0.67, rx: 0.058, rz: 0.066, oz: -0.008, girth: 1.2 },
      { s: 0.77, rx: 0.050, rz: 0.055, oz: -0.008 },
      { s: 0.88, rx: 0.039, rz: 0.042, oz: -0.005 },
      { s: 0.97, rx: 0.032, rz: 0.035 },
      { s: 1.00, rx: 0.031, rz: 0.034 },
    ],
  };
}

function foot(s: 'R' | 'L'): LimbProfile {
  const S = side(s);
  return {
    id: `foot${S}`,
    bones: [`foot${S}`],
    radial: 14,
    blend: 0.3,
    capStart: 'round',
    capEnd: 'round',
    stations: [
      { s: -0.28, rx: 0.032, rz: 0.036, oz: 0.010 },
      { s: -0.10, rx: 0.036, rz: 0.040, oz: -0.004 },
      { s: 0.12, rx: 0.038, rz: 0.037, oz: -0.012, square: 2.4 },
      { s: 0.42, rx: 0.040, rz: 0.031, oz: -0.018, square: 2.6 },
      { s: 0.70, rx: 0.043, rz: 0.026, oz: -0.023, square: 2.8 },
      { s: 0.90, rx: 0.040, rz: 0.021, oz: -0.027, square: 2.8 },
      { s: 1.00, rx: 0.031, rz: 0.016, oz: -0.030, square: 2.6 },
    ],
  };
}

function palm(s: 'R' | 'L'): LimbProfile {
  const S = side(s);
  return {
    id: `palm${S}`,
    bones: [`hand${S}`],
    radial: 16,
    blend: 0.3,
    capStart: 'round',
    capEnd: 'round',
    capScale: 0.6,
    stations: [
      { s: -0.14, rx: 0.023, rz: 0.028, girth: 0.9 },
      { s: 0.10, rx: 0.021, rz: 0.034, oz: 0.005, square: 2.6 },
      { s: 0.36, rx: 0.021, rz: 0.041, oz: 0.008, square: 2.8 },
      { s: 0.62, rx: 0.020, rz: 0.043, oz: 0.005, square: 2.9 },
      { s: 0.86, rx: 0.019, rz: 0.042, square: 2.8 },
      { s: 1.00, rx: 0.017, rz: 0.038, square: 2.6 },
    ],
  };
}

function finger(name: string, s: 'R' | 'L', radius: number): LimbProfile {
  const S = side(s);
  return {
    id: `${name}${S}`,
    bones: [`${name}${S}1`, `${name}${S}2`, `${name}${S}3`],
    radial: 10,
    blend: 0.5,
    capStart: 'none',
    capEnd: 'round',
    capScale: 0.9,
    stations: [
      { s: -0.42, rx: radius * 1.15, rz: radius * 1.25 },
      { s: -0.16, rx: radius * 1.1, rz: radius * 1.18 },
      { s: 0.06, rx: radius * 1.02, rz: radius * 1.08 },
      { s: 0.36, rx: radius * 0.92, rz: radius * 0.96 },
      { s: 0.52, rx: radius * 0.9, rz: radius * 0.94 },
      { s: 0.70, rx: radius * 0.84, rz: radius * 0.88 },
      { s: 0.86, rx: radius * 0.8, rz: radius * 0.84 },
      { s: 1.0, rx: radius * 0.7, rz: radius * 0.72 },
    ],
  };
}

const FINGER_RADII: Record<string, number> = {
  thumb: 0.0125, index: 0.0102, middle: 0.0104, ring: 0.0097, pinky: 0.0085,
};

export function humanProfiles(): LimbProfile[] {
  const parts: LimbProfile[] = [torso(), headNeck()];
  for (const s of ['R', 'L'] as const) {
    parts.push(arm(s), leg(s), foot(s), palm(s));
    for (const name of FINGER_NAMES) parts.push(finger(name, s, FINGER_RADII[name] ?? 0.01));
  }
  return parts;
}

/** Face and ear detail — enough for the head to read as a head from any angle. */
export function humanBlobs(): BlobPart[] {
  const blobs: BlobPart[] = [
    // nose
    { bone: 'head', kind: 'wedge', position: [0, 0.112, 0.078], size: [0.019, 0.036, 0.034] },
    // brow ridge
    { bone: 'head', kind: 'ellipsoid', position: [0, 0.150, 0.062], size: [0.056, 0.013, 0.030], segments: 12 },
    // chin
    { bone: 'head', kind: 'ellipsoid', position: [0, 0.058, 0.052], size: [0.030, 0.026, 0.026], segments: 12 },
  ];
  for (const s of [1, -1]) {
    blobs.push({
      bone: 'head', kind: 'ellipsoid',
      position: [s * 0.078, 0.108, -0.006], size: [0.011, 0.030, 0.022], segments: 10,
    });
  }
  return blobs;
}
