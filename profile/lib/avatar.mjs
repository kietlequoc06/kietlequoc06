import sharp from 'sharp';

// 7 Terracotta shades for foreground avatar pixels.
// Light mode: shade 0 = brightest skin/highlights -> shade 6 = darkest hair/glasses/shirt.
// Dark mode: shade 0 = darkest hair/glasses/shirt -> shade 6 = brightest skin/highlights.
export const AVATAR_SHADES = {
  light: [
    '#F5D2BE',
    '#EEB79A',
    '#E59570',
    '#D67247',
    '#BD5129',
    '#943616',
    '#521909',
  ],
  dark: [
    '#34170E',
    '#522314',
    '#76321B',
    '#9E4523',
    '#C85A32',
    '#E67E52',
    '#F6B492',
  ],
};

function colorDistance(r1, g1, b1, r2, g2, b2) {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function medianChannel(samples, channelIdx) {
  const vals = samples.map((s) => s[channelIdx]).sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] ?? 0;
}

/**
 * Reads avatar image, resizes proportionally with fit: 'cover' (centered) to
 * gridSize x gridSize, detects the plain wall background via gradient-aware
 * border-seeded flood-fill, cleans up 1px dark-subject fringe, and quantizes
 * foreground pixels into 7 luminance levels (0 = darkest, 6 = brightest).
 */
export async function processAvatarGrid(imagePath, options = null, defaultGridSize = 48) {
  const gridSize = options?.gridSize ?? defaultGridSize;
  const crop = options?.crop ?? null;
  let pipeline = sharp(imagePath).rotate();

  // Only extract a sub-region if an explicit crop with size < 1 is configured
  if (crop && typeof crop.size === 'number' && crop.size > 0 && crop.size < 1) {
    const meta = await pipeline.metadata();
    const w = meta.width || 1000;
    const h = meta.height || 1000;
    const base = Math.min(w, h);
    const cropSize = Math.max(40, Math.min(base, Math.round(base * crop.size)));
    const left = Math.max(0, Math.min(w - cropSize, Math.round(w * (crop.x ?? 0))));
    const top = Math.max(0, Math.min(h - cropSize, Math.round(h * (crop.y ?? 0))));
    pipeline = pipeline.extract({ left, top, width: cropSize, height: cropSize });
  }

  // Mild pre-sharpen keeps thin dark features (glasses rims, eyes, lips) crisp after downsampling
  const { data } = await pipeline
    .resize(gridSize, gridSize, {
      fit: 'cover',
      position: 'centre',
      kernel: sharp.kernel.lanczos3,
    })
    .sharpen({ sigma: 0.85, m1: 0.8, m2: 1.5 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const total = gridSize * gridSize;
  const rgb = new Array(total);
  const lum = new Float64Array(total);

  for (let i = 0; i < total; i++) {
    const r = data[i * 3];
    const g = data[i * 3 + 1];
    const b = data[i * 3 + 2];
    rgb[i] = [r, g, b];
    lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }

  // Sample top row and upper half of left/right borders to estimate the plain wall background
  // (avoids shoulders/arms along the lower border skewing the wall median).
  const borderSamples = [];
  const upperLimit = Math.max(6, Math.floor(gridSize * 0.55));
  for (let x = 0; x < gridSize; x++) {
    borderSamples.push(rgb[x]);
  }
  for (let y = 1; y < upperLimit; y++) {
    borderSamples.push(rgb[y * gridSize]);
    borderSamples.push(rgb[y * gridSize + (gridSize - 1)]);
  }

  const bgR = medianChannel(borderSamples, 0);
  const bgG = medianChannel(borderSamples, 1);
  const bgB = medianChannel(borderSamples, 2);
  const bgLum = (0.299 * bgR + 0.587 * bgG + 0.114 * bgB) / 255;
  const isLightCoolNeutralBg = bgLum >= 0.68 && bgR - bgB <= 16;

  // Gradient-aware BFS flood-fill starting from outer edges
  const isBg = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = [];

  function matchesBackground(idx, parentIdx) {
    const [r, g, b] = rgb[idx];
    const distToMedian = colorDistance(r, g, b, bgR, bgG, bgB);
    if (distToMedian > 62) return false;

    if (isLightCoolNeutralBg) {
      // Never swallow dark hair/shirt or warm skin tones
      if (lum[idx] < 0.68) return false;
      if (r - b > 10) return false;
    }

    if (distToMedian <= 36) return true;

    // Allow smooth lighting gradients on the wall (e.g. subtle lower-corner shadow)
    if (parentIdx !== null) {
      const [pr, pg, pb] = rgb[parentIdx];
      return colorDistance(r, g, b, pr, pg, pb) <= 24;
    }
    return false;
  }

  function trySeed(x, y) {
    const idx = y * gridSize + x;
    if (visited[idx]) return;
    if (matchesBackground(idx, null)) {
      visited[idx] = 1;
      isBg[idx] = 1;
      queue.push([x, y, idx]);
    }
  }

  for (let x = 0; x < gridSize; x++) {
    trySeed(x, 0);
    trySeed(x, gridSize - 1);
  }
  for (let y = 0; y < gridSize; y++) {
    trySeed(0, y);
    trySeed(gridSize - 1, y);
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (queue.length > 0) {
    const [cx, cy, cIdx] = queue.shift();
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= gridSize || ny < 0 || ny >= gridSize) continue;
      const nIdx = ny * gridSize + nx;
      if (visited[nIdx]) continue;
      if (matchesBackground(nIdx, cIdx)) {
        visited[nIdx] = 1;
        isBg[nIdx] = 1;
        queue.push([nx, ny, nIdx]);
      }
    }
  }

  // Clean up 1px anti-aliased bright fringe where dark hair or navy shirt meets the light wall
  if (isLightCoolNeutralBg) {
    const fringeToBg = [];
    const fringeToDark = [];
    for (let y = 0; y < gridSize; y++) {
      for (let x = 0; x < gridSize; x++) {
        const idx = y * gridSize + x;
        if (isBg[idx]) continue;
        const touchesBg =
          (x > 0 && isBg[idx - 1]) ||
          (x < gridSize - 1 && isBg[idx + 1]) ||
          (y > 0 && isBg[idx - gridSize]) ||
          (y < gridSize - 1 && isBg[idx + gridSize]);
        if (!touchesBg) continue;
        const [r, g, b] = rgb[idx];
        // Only cool/neutral blended pixels (never warm skin tones where r - b > 10)
        if (r - b <= 10 && lum[idx] > 0.34) {
          if (lum[idx] > 0.56) {
            fringeToBg.push(idx);
          } else {
            fringeToDark.push(idx);
          }
        }
      }
    }
    for (const idx of fringeToBg) isBg[idx] = 1;
    for (const idx of fringeToDark) lum[idx] = Math.min(lum[idx], 0.22);
  }

  // Contrast stretch across foreground luminance (3rd to 97th percentile)
  const fgLums = [];
  for (let i = 0; i < total; i++) {
    if (!isBg[i]) fgLums.push(lum[i]);
  }
  fgLums.sort((a, b) => a - b);
  const pLow = fgLums[Math.floor(fgLums.length * 0.03)] ?? 0.04;
  const pHigh = fgLums[Math.floor(fgLums.length * 0.97)] ?? 0.92;
  const span = Math.max(0.15, pHigh - pLow);

  // Build gridSize x gridSize matrix of null (empty background) or 0..6 (0 = darkest, 6 = brightest)
  const grid = Array.from({ length: gridSize }, () => Array(gridSize).fill(null));
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const idx = y * gridSize + x;
      if (isBg[idx]) {
        grid[y][x] = null;
      } else {
        const norm = Math.max(0, Math.min(1, (lum[idx] - pLow) / span));
        const adjusted = Math.pow(norm, 1.08);
        const level = Math.min(6, Math.floor(adjusted * 7));
        grid[y][x] = level;
      }
    }
  }

  return { size: gridSize, grid };
}

/**
 * Maps luminance level (0 = darkest, 6 = brightest) to Terracotta shade for light or dark mode.
 * Flips direction between light and dark so dark features always look dark and highlights always look light.
 */
export function avatarShadeColor(level, mode) {
  if (level === null || level === undefined) return null;
  if (mode === 'light') {
    // Light mode: darkest features (level 0) -> shade[6] (darkest terracotta)
    return AVATAR_SHADES.light[6 - level];
  }
  // Dark mode: darkest features (level 0) -> shade[0] (darkest terracotta), brightest -> shade[6]
  return AVATAR_SHADES.dark[level];
}
