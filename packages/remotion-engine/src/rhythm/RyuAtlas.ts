// Coordinates of the six portraits on the supplied 864 x 1152 sheet.
// The third column's detached stars are outside the head bounds.
const centers = [175, 446, 714];
const rows = [
  // Hairline, bottom (exclusive), upper edge including decorations
  [9, 211, 7],
  [218, 411, 216],
  [428, 605, 422],
  [612, 784, 610],
  [790, 969, 788],
  [970, 1152, 969],
] as const;
const cell = 256;
const headHeight = 166;

// ChibiHihatLayer measures its sprites in a logical 512 x 512 cell.
export const ryuHeadHeights: [number, number, number][] =
  rows.map(() => [headHeight * 2, headHeight * 2, headHeight * 2]);

/** Convert the opaque source to a GPU texture once during asset loading. */
export function ryuAtlas(source: HTMLImageElement): HTMLCanvasElement {
  return prepareSheet(source, centers, rows);
}

// The supplied Champloo sheet shares the same 3-expression format, with
// different cell margins. Reserve space above Fuu for the squirrel.
export function champlooAtlas(source: HTMLImageElement): HTMLCanvasElement {
  return prepareSheet(source, [174,445,714], [
    [6,212,2], [219,411,215], [440,604,416],
    [611,784,608], [791,969,788], [974,1152,971],
  ]);
}

export function devilsAtlas(source: HTMLImageElement): HTMLCanvasElement {
  return prepareSheet(source, [174,444,713], [
    [10,211,5], [213,410,211], [415,603,413],
    [616,784,611], [793,967,790], [974,1152,970],
  ]);
}

function prepareSheet(source: HTMLImageElement, centers: number[], rows: ReadonlyArray<readonly number[]>): HTMLCanvasElement {
  const w = source.naturalWidth;
  const h = source.naturalHeight;
  if (w !== 864 || h !== 1152) throw new Error('Unexpected portrait sheet dimensions');
  const sheet = document.createElement('canvas');
  sheet.width = w;
  sheet.height = h;
  const src = sheet.getContext('2d', { willReadFrequently: true })!;
  src.drawImage(source, 0, 0);
  const pixels = src.getImageData(0, 0, w, h);
  const data = pixels.data;
  const matte = data[0];
  // Only the outer neutral backdrop is transparent. Leave white headbands,
  // gray ornaments and the shaded interiors of hair and eyes intact.
  const queue = new Uint32Array(w * h);
  let count = 0;
  function visit(i: number) {
    const p = i * 4;
    if (!data[p + 3]) return;
    const d = Math.max(Math.abs(data[p] - matte), Math.abs(data[p + 1] - matte),
      Math.abs(data[p + 2] - matte));
    if (d > 21) return;
    data[p + 3] = 0;
    queue[count++] = i;
  }
  visit(0);
  for (let n = 0; n < count; n++) {
    const i = queue[n];
    if (i % w) visit(i - 1);
    if (i % w < w - 1) visit(i + 1);
    if (i >= w) visit(i - w);
    if (i + w < w * h) visit(i + w);
  }
  src.putImageData(pixels, 0, 0);
  const atlas = document.createElement('canvas');
  atlas.width = cell * centers.length;
  atlas.height = cell * rows.length;
  const ctx = atlas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  rows.forEach(([hair, bottom, top], row) => {
    const scale = headHeight / (bottom - hair);
    const height = (bottom - top) * scale;
    centers.forEach((center, col) => {
      // Chun-Li's star extends 134 px to the right, the buns 98 px left.
      ctx.drawImage(sheet, center - 108, top, 246, bottom - top,
        col * cell + 117 - 108 * scale, row * cell + 128 + headHeight / 2 - height,
        246 * scale, height);
    });
  });
  return atlas;
}
