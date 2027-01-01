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

// The supplied Konoha sheet is opaque and has uneven row heights.
// Use the connected backdrop key, keeping silver headbands and dark masks intact.
export function konohaAtlas(source: HTMLImageElement): HTMLCanvasElement {
  return prepareSheet(source, [175,445,714], [
    [4,212,2], [215,413,213], [420,604,417],
    [607,786,605], [789,970,787], [979,1152,976],
  ], true);
}

// Lion's six rows share a baseline across expressions but vary in height.
// Keep the detached stars and silver hair inside the outline on the last row.
export function lionAtlas(source: HTMLImageElement): HTMLCanvasElement {
  // Only the first row has pale pauldrons open to the gray backdrop.
  return prepareSheet(source, [175,446,714], [
    [8,211,5,9,102,103], [221,411,218], [424,598,421],
    [611,783,608], [793,967,790], [981,1152,978],
  ], true);
}

// Lodoss has an open silver collar in row one, pale hair in the next
// two rows and detached starbursts. Key only the connected outer grey.
export function lodossAtlas(source: HTMLImageElement): HTMLCanvasElement {
  return prepareSheet(source, centers, [
    [10,212,7,9,102,103], [223,412,219], [423,600,419],
    [606,784,603], [796,968,791], [974,1152,970],
  ], true);
}

// Original 864 × 1152 sheet supplied for FF10. The stars to the right of
// column three belong to the cheering poses. Wakka's hair touches Lulu's collar.
export function ff10Atlas(source: HTMLImageElement): HTMLCanvasElement {
  return prepareSheet(source, [174,444,713], [
    [11,211,7], [224,412,219], [417,598,414],
    [604,784,601], [793,967,789], [967,1152,967],
  ], true);
}

function prepareSheet(source: HTMLImageElement, centers: number[], rows: ReadonlyArray<readonly number[]>,
  inkEdges = false): HTMLCanvasElement {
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
  let armor: Uint8Array | undefined;
  for (const [, bottom, , depth, topW, bottomW] of rows) {
    if (!depth) continue;
    armor ??= new Uint8Array(w * h);
    for (let y = 0; y < depth; y++) {
      const radius = Math.round(topW + (bottomW - topW) * y / Math.max(1, depth - 1));
      for (const cx of centers) {
        const center = (bottom - depth + y) * w + cx;
        armor.fill(1, center - radius, center + radius + 1);
      }
    }
  }
  // Only the outer neutral backdrop is transparent. Leave white headbands,
  // gray ornaments and the shaded interiors of hair and eyes intact.
  const queue = new Uint32Array(w * h);
  let count = 0;
  function visit(i: number) {
    const p = i * 4;
    if (!data[p + 3] || armor?.[i]) return;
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
  if (inkEdges) {
    // For sheets antialiased on gray, recover partial coverage of the dark
    // outline only along the flood boundary; enclosed metal stays opaque.
    for (let i = w; i < w*(h-1); i++) {
      const p = i*4;
      if (!data[p+3] || armor?.[i] || (data[p-1] && data[p+7] && data[p-4*w+3] && data[p+4*w+3])) continue;
      const lo = Math.min(data[p],data[p+1],data[p+2]);
      const hi = Math.max(data[p],data[p+1],data[p+2]);
      if (hi-lo > 26 || lo < 38) continue;
      const coverage = Math.max(.04,(matte-lo)/(matte-25));
      for (let k=0;k<3;k++) data[p+k] = matte + (data[p+k]-matte)/coverage;
      data[p+3] = 255*coverage;
    }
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
