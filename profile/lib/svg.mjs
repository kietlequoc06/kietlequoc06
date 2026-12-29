import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import subsetFont from 'subset-font';

const fontBuffers = new Map();
const subsetCache = new Map();

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function shortHash(input) {
  return createHash('sha256').update(String(input)).digest('hex').slice(0, 7);
}

export function seededRandom(seed) {
  let state = 0;
  const str = String(seed);
  for (let i = 0; i < str.length; i++) {
    state = (Math.imul(31, state) + str.charCodeAt(i)) | 0;
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function wrapText(text, maxChars, maxLines = 4) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  // If there were leftover words, attach cleanly or ellipsize last line
  const joinedCount = lines.join(' ').split(/\s+/).length;
  if (joinedCount < words.length && lines.length === maxLines) {
    const rest = words.slice(joinedCount).join(' ');
    const combined = `${lines[maxLines - 1]} ${rest}`;
    lines[maxLines - 1] =
      combined.length > maxChars ? combined.slice(0, maxChars - 1).trimEnd() + '…' : combined;
  }

  return lines;
}

export async function buildEmbeddedFontCss(rootDir, usedText, weights = [400, 700]) {
  const uniqueChars = Array.from(new Set(String(usedText || ' ')))
    .sort()
    .join('');

  const rules = [];
  for (const weight of weights) {
    const fileName = `jetbrains-mono-latin-${weight}-normal.woff2`;
    const fontPath = path.join(rootDir, 'node_modules', '@fontsource', 'jetbrains-mono', 'files', fileName);

    let rawBuffer = fontBuffers.get(fontPath);
    if (!rawBuffer) {
      rawBuffer = await readFile(fontPath);
      fontBuffers.set(fontPath, rawBuffer);
    }

    const cacheKey = `${weight}:${uniqueChars}`;
    let base64 = subsetCache.get(cacheKey);
    if (!base64) {
      const subsetted = await subsetFont(rawBuffer, uniqueChars, { targetFormat: 'woff2' });
      base64 = Buffer.from(subsetted).toString('base64');
      subsetCache.set(cacheKey, base64);
    }

    rules.push(`@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:${weight};src:url('data:font/woff2;base64,${base64}') format('woff2');}`);
  }

  return rules.join('\n');
}

export function renderCardShell({
  width,
  height,
  title,
  theme,
  fontCss,
  styles,
  body,
  radius = 16,
}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <style>
${fontCss}
    svg { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    text { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
${styles}
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="${radius}" fill="${theme.card}" stroke="${theme.border}" stroke-width="2"/>
${body}
</svg>
`;
}

/**
 * Allocates exactly 100 integer squares across top languages using Largest Remainder Method.
 */
export function allocateHundredSquares(languages, maxBuckets = 5) {
  const valid = (languages || []).filter((l) => l.size > 0);
  if (valid.length === 0) return [];

  const totalSize = valid.reduce((sum, l) => sum + l.size, 0);
  const top = valid.slice(0, maxBuckets).map((l) => ({
    name: l.name,
    size: l.size,
  }));

  if (valid.length > maxBuckets) {
    const otherSize = valid.slice(maxBuckets).reduce((sum, l) => sum + l.size, 0);
    if (otherSize > 0) {
      top.push({ name: 'Other', size: otherSize });
    }
  }

  const exact = top.map((item) => {
    const raw = (item.size / totalSize) * 100;
    return {
      ...item,
      exactPct: raw,
      squares: Math.floor(raw),
      remainder: raw - Math.floor(raw),
    };
  });

  // Ensure every non-trivial bucket gets at least 1 square if exactPct >= 0.4
  let assigned = exact.reduce((s, x) => s + x.squares, 0);
  for (const item of exact) {
    if (item.squares === 0 && item.exactPct >= 0.4 && assigned < 100) {
      item.squares = 1;
      item.remainder = 0;
      assigned += 1;
    }
  }

  let remaining = 100 - assigned;
  if (remaining > 0) {
    const byRem = [...exact].sort((a, b) => b.remainder - a.remainder);
    for (let i = 0; i < remaining; i++) {
      byRem[i % byRem.length].squares += 1;
    }
  } else if (remaining < 0) {
    const bySquares = [...exact].sort((a, b) => b.squares - a.squares);
    let excess = -remaining;
    for (const item of bySquares) {
      if (excess <= 0) break;
      if (item.squares > 1) {
        item.squares -= 1;
        excess -= 1;
      }
    }
  }

  return exact.filter((x) => x.squares > 0);
}

/**
 * Computes total contributions, current streak, and longest streak with ISO dates.
 */
export function computeContributionStreaks(calendar) {
  const days = [];
  for (const week of calendar?.weeks || []) {
    for (const day of week.contributionDays || []) {
      days.push(day);
    }
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let total = 0;
  let longest = 0;
  let longestStart = null;
  let longestEnd = null;
  let run = 0;
  let runStart = null;

  for (const d of days) {
    const count = Number(d.contributionCount || 0);
    total += count;
    if (count > 0) {
      if (run === 0) runStart = d.date;
      run += 1;
      if (run >= longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = d.date;
      }
    } else {
      run = 0;
      runStart = null;
    }
  }

  // Current streak: walk backwards from the last day (allow today to have 0 if yesterday > 0)
  let current = 0;
  let currentStart = null;
  let currentEnd = null;
  let idx = days.length - 1;
  if (idx >= 0 && Number(days[idx].contributionCount || 0) === 0) {
    idx -= 1;
  }
  if (idx >= 0 && Number(days[idx].contributionCount || 0) > 0) {
    currentEnd = days[idx].date;
    while (idx >= 0 && Number(days[idx].contributionCount || 0) > 0) {
      current += 1;
      currentStart = days[idx].date;
      idx -= 1;
    }
  }

  const longestSet = new Set();
  const longestOrderedDates = [];
  if (longestStart && longestEnd) {
    for (const d of days) {
      if (d.date >= longestStart && d.date <= longestEnd) {
        longestSet.add(d.date);
        longestOrderedDates.push(d.date);
      }
    }
  }

  return {
    total: calendar?.totalContributions ?? total,
    firstDate: days[0]?.date || null,
    lastDate: days[days.length - 1]?.date || null,
    current: { count: current, start: currentStart, end: currentEnd },
    longest: {
      count: longest,
      start: longestStart,
      end: longestEnd,
      dateSet: longestSet,
      orderedDates: longestOrderedDates,
    },
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatShortDate(isoDate, includeYear = false) {
  if (!isoDate) return '—';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const mon = MONTHS[m - 1] || '';
  return includeYear ? `${mon} ${d}, ${y}` : `${mon} ${d}`;
}

export function formatDateRange(start, end) {
  if (!start || !end) return 'No active streak';
  if (start === end) return formatShortDate(start, true);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  if (sameYear) {
    return `${formatShortDate(start, false)} – ${formatShortDate(end, true)}`;
  }
  return `${formatShortDate(start, true)} – ${formatShortDate(end, true)}`;
}

export function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}
