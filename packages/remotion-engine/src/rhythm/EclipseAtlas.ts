// The supplied WebP is a single opaque sheet. These are the actual bounds
// of the six rows, not an evenly divided grid. Preserve the external stars.
const rows = [[8, 211], [216, 411], [412, 603], [607, 785], [788, 968], [972, 1152]];
const centers = [174, 444, 714];
const cell = 256;
const headHeight = 166;

export const eclipseHeadHeights: [number, number, number][] =
  rows.map(() => [headHeight * 2, headHeight * 2, headHeight * 2]);

/** Only key the neutral matte connected to the outer edge. Gray eyes, armor
 * and hair inside an outline must remain opaque. Runs just once on load. */
export function eclipseAtlas(source: HTMLImageElement): HTMLCanvasElement {
  const w = source.naturalWidth;
  const h = source.naturalHeight;
  if (w !== 864 || h !== 1152) throw new Error('Unexpected Eclipse sprite dimensions');
  const sheet = document.createElement('canvas');
  sheet.width = w;
  sheet.height = h;
  const src = sheet.getContext('2d', { willReadFrequently: true })!;
  src.drawImage(source, 0, 0);
  const pixels = src.getImageData(0, 0, w, h);
  const data = pixels.data;
  const matte = data[0];
  const todo = new Uint32Array(w * h);
  let size = 0;
  function visit(i: number) {
    const p = i * 4;
    if (!data[p + 3]) return;
    const distance = Math.max(Math.abs(data[p] - matte), Math.abs(data[p + 1] - matte),
      Math.abs(data[p + 2] - matte));
    if (distance > 23) return;
    data[p + 3] = 0;
    todo[size++] = i;
  }
  visit(0);
  for (let next = 0; next < size; next++) {
    const i = todo[next];
    if (i % w) visit(i - 1);
    if (i % w < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i + w < w * h) visit(i + w);
  }
  src.putImageData(pixels, 0, 0);
  const target = document.createElement('canvas');
  target.width = cell * centers.length;
  target.height = cell * rows.length;
  const ctx = target.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  rows.forEach(([top, bottom], r) => {
    const scale = headHeight / (bottom - top);
    centers.forEach((center, c) => {
      const radius = Math.min(132, 114 / scale);
      ctx.drawImage(sheet, center - radius, top, radius * 2, bottom - top,
        c * cell + 117 - radius * scale, r * cell + (cell - headHeight) / 2,
        radius * 2 * scale, headHeight);
    });
  });
  return target;
}
