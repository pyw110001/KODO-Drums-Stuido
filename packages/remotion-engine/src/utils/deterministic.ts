/**
 * 100% deterministic math, hash, noise, and color utilities for frame-reproducible
 * Remotion rendering. NEVER uses Math.random().
 */

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const span = edge1 - edge0;
  if (Math.abs(span) < 1e-6) {
    return x >= edge1 ? 1 : 0;
  }
  const t = clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Deterministic 32-bit FNV-1a string hash */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic integer hash -> [0, 1) */
export function seededRandom(seed: number): number {
  let x = (Math.imul(Math.floor(seed) | 0, 0x27d4eb2d) ^ 0x165667b1) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** Deterministic integer hash -> [-1, 1] */
export function seededSigned(seed: number): number {
  return seededRandom(seed) * 2 - 1;
}

/** Smooth 1D value noise for deterministic organic camera micro-shake & drift -> [-1, 1] */
export function seededNoise(x: number, seed = 101): number {
  const xi = Math.floor(x);
  const xf = x - xi;
  const u = xf * xf * (3 - 2 * xf);
  const a = seededSigned(xi * 374761393 + seed * 668265263);
  const b = seededSigned((xi + 1) * 374761393 + seed * 668265263);
  return lerp(a, b, u);
}

/** Multi-octave deterministic noise -> [-1, 1] */
export function seededFbm(x: number, seed = 101): number {
  const n1 = seededNoise(x, seed);
  const n2 = seededNoise(x * 2.17 + 13.7, seed + 31) * 0.5;
  const n3 = seededNoise(x * 4.41 + 29.3, seed + 79) * 0.25;
  return (n1 + n2 + n3) / 1.75;
}

/** Safely convert #RGB / #RRGGBB / rgb() / rgba() to rgba(r,g,b,alpha) */
export function hexToRgba(color: string, alpha: number): string {
  const a = clamp(alpha, 0, 1);
  const trimmed = (color || '#ffffff').trim();
  if (trimmed.startsWith('rgba(')) {
    const inner = trimmed.slice(5, -1).split(',').map((s) => s.trim());
    if (inner.length >= 3) {
      return `rgba(${inner[0]}, ${inner[1]}, ${inner[2]}, ${a.toFixed(4)})`;
    }
  }
  if (trimmed.startsWith('rgb(')) {
    const inner = trimmed.slice(4, -1).split(',').map((s) => s.trim());
    if (inner.length >= 3) {
      return `rgba(${inner[0]}, ${inner[1]}, ${inner[2]}, ${a.toFixed(4)})`;
    }
  }
  let hex = trimmed.replace('#', '');
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (hex.length !== 6 || Number.isNaN(Number.parseInt(hex, 16))) {
    return `rgba(255, 255, 255, ${a.toFixed(4)})`;
  }
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(4)})`;
}
