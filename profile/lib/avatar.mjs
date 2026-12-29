import sharp from 'sharp';

// 7 Terracotta shades for foreground avatar pixels.
// Light mode: shade 0 = brightest skin/highlights -> shade 6 = darkest hair/glasses.
// Dark mode: shade 0 = darkest hair/glasses -> shade 6 = brightest skin/highlights.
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

/**
 * Reads avatar image, crops to face, resizes to gridSize x gridSize,
 * identifies plain background pixels via border flood-fill, and quantizes
 * foreground pixels into 7 luminance levels (0 = darkest, 6 = brightest).
 */
export async function processAvatarGrid(imagePath, crop = { x: 0, y: 0, size: 0.78 }, gridSize = 40) {
  const img = sharp(imagePath).rotate();
  const meta = await img.metadata();
  const w = meta.width || 1000;
  const h = meta.height || 1000;
  const base = Math.min(w, h);

  const cropSize = Math.max(40, Math.min(base, Math.round(base * (crop.size ?? 0.78))));
  const left = Math.max(0, Math.min(w - cropSize, Math.round(w * (crop.x ?? 0))));
  const top = Math.max(0, Math.min(h - cropSize, Math.round(h * (crop.y ?? 0))));

  const { data } = await img
    .extract({ left, top, width: cropSize, height: cropSize })
    .resize(gridSize, gridSize, { fit: 'cover', kernel: sharp.kernel.lanczos3 })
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

  // Estimate plain wall background color from the right edge (upper/middle rows)
  const rightSamples = [];
  for (let y = 0; y < Math.floor(gridSize * 0.85); y++) {
    for (let x = gridSize - 3; x < gridSize; x++) {
      const [r, g, b] = rgb[y * gridSize + x];
      // Plain green wall or neutral wall samples
      if (g >= r - 5) {
        rightSamples.push([r, g, b]);
      }
    }
  }

  let wallR = 115;
  let wallG = 160;
  let wallB = 132;
  if (rightSamples.length > 0) {
    rightSamples.sort((a, b) => a[1] - b[1]);
    const mid = rightSamples[Math.floor(rightSamples.length / 2)];
    [wallR, wallG, wallB] = mid;
  }

  // Flood-fill plain background starting from outer image borders
  const isBg = new Uint8Array(total);
  const visited = new Uint8Array(total);
  const queue = [];

  function isPlainBackgroundPixel(idx, x, y) {
    const [r, g, b] = rgb[idx];
    // Green wall match (close to sampled wall color OR clearly greenish wall hue)
    const distToWall = colorDistance(r, g, b, wallR, wallG, wallB);
    const isGreenWall = distToWall < 46 || (g > r + 14 && g > b + 6 && r < 155);
    // Far-left window background strip (yellow-olive slats near x <= 5, upper 70%)
    const isLeftWindow =
      x <= 5 &&
      y < Math.floor(gridSize * 0.78) &&
      ((r > b + 38 && g > b + 34 && b < 110) || (g > r - 8 && g > b + 12 && r < 175));
    return isGreenWall || isLeftWindow;
  }

  function enqueueIfBg(x, y) {
    if (x < 0 || x >= gridSize || y < 0 || y >= gridSize) return;
    const idx = y * gridSize + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    if (isPlainBackgroundPixel(idx, x, y)) {
      isBg[idx] = 1;
      queue.push([x, y]);
    }
  }

  for (let x = 0; x < gridSize; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, gridSize - 1);
  }
  for (let y = 0; y < gridSize; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(gridSize - 1, y);
  }

  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    enqueueIfBg(cx + 1, cy);
    enqueueIfBg(cx - 1, cy);
    enqueueIfBg(cx, cy + 1);
    enqueueIfBg(cx, cy - 1);
  }

  // Contrast stretch across foreground luminance (3rd to 97th percentile)
  const fgLums = [];
  for (let i = 0; i < total; i++) {
    if (!isBg[i]) fgLums.push(lum[i]);
  }
  fgLums.sort((a, b) => a - b);
  const pLow = fgLums[Math.floor(fgLums.length * 0.04)] ?? 0.05;
  const pHigh = fgLums[Math.floor(fgLums.length * 0.96)] ?? 0.95;
  const span = Math.max(0.15, pHigh - pLow);

  // Build 40x40 matrix of null (empty background) or 0..6 (0=darkest, 6=brightest)
  const grid = Array.from({ length: gridSize }, () => Array(gridSize).fill(null));
  for (let y = 0; y < gridSize; y++) {
    for (let x = 0; x < gridSize; x++) {
      const idx = y * gridSize + x;
      if (isBg[idx]) {
        grid[y][x] = null;
      } else {
        const norm = Math.max(0, Math.min(1, (lum[idx] - pLow) / span));
        // Slight S-curve / gamma boost so facial features (eyes, glasses, skin shading) pop
        const adjusted = Math.pow(norm, 0.92);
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
