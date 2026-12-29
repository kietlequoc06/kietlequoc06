import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { avatarShadeColor, processAvatarGrid } from './lib/avatar.mjs';
import { renderIcon } from './lib/icons.mjs';
import { buildPixelTextGrid } from './lib/pixel-font.mjs';
import { buildSampleData } from './lib/sample-data.mjs';
import {
  allocateHundredSquares,
  buildEmbeddedFontCss,
  computeContributionStreaks,
  escapeXml,
  formatDateRange,
  formatNumber,
  renderCardShell,
  seededRandom,
  shortHash,
  wrapText,
} from './lib/svg.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const DATA_PATH = path.join(ROOT, 'profile', 'data', 'github.json');
const CARDS_DIR = path.join(ROOT, 'profile', 'cards');
const README_PATH = path.join(ROOT, 'README.md');

// Harmonized warm-terracotta palette for the 10x10 languages grid
const LANG_PALETTE = {
  light: ['#C85A32', '#8F3416', '#E58C64', '#CFA052', '#6C7D67', '#9A7D72'],
  dark: ['#EE8456', '#C85A32', '#F2C3AC', '#E0B162', '#8EA487', '#8E7166'],
};

const LANG_DOT_COLORS = {
  'C#': '#178600',
  Java: '#B07219',
  JavaScript: '#F1E05A',
  TypeScript: '#3178C6',
  HTML: '#E34C26',
  CSS: '#563D7C',
  Python: '#3572A5',
  'C++': '#F34B7D',
  SQL: '#E38C00',
};

function levelIndex(contributionLevel) {
  switch (contributionLevel) {
    case 'FIRST_QUARTILE':
      return 1;
    case 'SECOND_QUARTILE':
      return 2;
    case 'THIRD_QUARTILE':
      return 3;
    case 'FOURTH_QUARTILE':
      return 4;
    default:
      return 0;
  }
}

function renderPixelMark(x, y, theme) {
  const s = 6;
  const g = 2;
  return `
    <g>
      <rect x="${x}" y="${y}" width="${s}" height="${s}" rx="1.5" fill="${theme.squares[4]}"/>
      <rect x="${x + s + g}" y="${y}" width="${s}" height="${s}" rx="1.5" fill="${theme.squares[2]}"/>
      <rect x="${x}" y="${y + s + g}" width="${s}" height="${s}" rx="1.5" fill="${theme.squares[3]}"/>
      <rect x="${x + s + g}" y="${y + s + g}" width="${s}" height="${s}" rx="1.5" fill="${theme.squares[1]}"/>
    </g>`;
}

function renderSampleBadge(rightX, y, theme) {
  const w = 104;
  const h = 24;
  const x = rightX - w;
  return `
    <g>
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.2"/>
      <rect x="${x + 9}" y="${y + 9}" width="6" height="6" rx="1.5" fill="${theme.squares[3]}"/>
      <text x="${x + 21}" y="${y + 16}" font-size="11" font-weight="700" fill="${theme.secondary}">Sample data</text>
    </g>`;
}

// ---------------------------------------------------------------------------
// 1. HEADER CARD (1280 x 420)
// ---------------------------------------------------------------------------
async function renderHeaderCard(config, avatarData, mode) {
  const theme = config.palette[mode];
  const width = 1280;
  const height = 420;

  const roleLines = wrapText(config.role, 50, 2);
  const handleText = `@${config.username}`;
  const locationText = config.location;
  const usedText = [config.headerName, ...roleLines, locationText, handleText, '·'].join(' ');
  const fontCss = await buildEmbeddedFontCss(ROOT, usedText, [400, 700]);

  // Avatar pixel grid on the left (scales cleanly inside the 366x366 frame for 40x40, 48x48, etc.)
  const avFrameInner = 344;
  const avPitch = avFrameInner / avatarData.size;
  const avGap = Math.max(1.2, Number((avPitch * 0.21).toFixed(2)));
  const avSize = Number((avPitch - avGap).toFixed(2));
  const avRx = Number(Math.max(1.1, avSize * 0.23).toFixed(2));
  const avTotalSpan = (avatarData.size - 1) * avPitch + avSize;
  const avStartX = 28 + (366 - avTotalSpan) / 2;
  const avStartY = 26 + (366 - avTotalSpan) / 2;
  const avDelayStep = 1.44 / Math.max(1, (avatarData.size - 1) * 2);
  const avRects = [];

  for (let r = 0; r < avatarData.size; r++) {
    for (let c = 0; c < avatarData.size; c++) {
      const level = avatarData.grid[r][c];
      const x = (avStartX + c * avPitch).toFixed(1);
      const y = (avStartY + r * avPitch).toFixed(1);
      if (level === null) {
        avRects.push(
          `<rect x="${x}" y="${y}" width="${avSize}" height="${avSize}" rx="${avRx}" fill="${theme.squares[0]}" opacity="0.55"/>`
        );
      } else {
        const fill = avatarShadeColor(level, mode);
        const delay = ((r + c) * avDelayStep).toFixed(3);
        avRects.push(
          `<rect class="av" x="${x}" y="${y}" width="${avSize}" height="${avSize}" rx="${avRx}" fill="${fill}" style="animation-delay:${delay}s"/>`
        );
      }
    }
  }

  // Pixel name grid on the right (5x7 compact spacing)
  const { rows, cols, grid: nameGrid } = buildPixelTextGrid(config.headerName, {
    padX: 2,
    padY: 2,
    letterGap: 1,
    wordGap: 3,
  });

  const maxGridWidth = 796;
  const cellPitch = Math.min(15, Math.floor((maxGridWidth / cols) * 10) / 10);
  const cellGap = Math.max(2.2, Number((cellPitch * 0.2).toFixed(1)));
  const cellSize = Number((cellPitch - cellGap).toFixed(1));
  const gridPixelW = cols * cellPitch - cellGap;
  const gridStartX = Math.round(432 + (maxGridWidth - gridPixelW) / 2);
  const gridStartY = 54;
  const gridPixelH = rows * cellPitch - cellGap;

  const rand = seededRandom(`header-graph-${config.username}`);
  const baseGridRects = [];
  const randomGraphRects = [];
  const nameRects = [];
  const sweepRects = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (gridStartX + c * cellPitch).toFixed(1);
      const y = (gridStartY + r * cellPitch).toFixed(1);
      baseGridRects.push(
        `<rect x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.4" fill="${theme.squares[0]}"/>`
      );

      // Random contribution graph cell (appears at start & end of each loop)
      const roll = rand();
      let randLvl = 0;
      if (roll > 0.86) randLvl = 3;
      else if (roll > 0.68) randLvl = 2;
      else if (roll > 0.45) randLvl = 1;

      if (randLvl > 0) {
        const rgDelay = (c * 0.022).toFixed(3);
        randomGraphRects.push(
          `<rect class="rg" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.4" fill="${theme.squares[randLvl]}" style="animation-delay:${rgDelay}s"/>`
        );
      }

      if (nameGrid[r][c]) {
        const nmDelay = (c * 0.028 + r * 0.01).toFixed(3);
        const swDelay = (c * 0.022 + r * 0.018).toFixed(3);
        nameRects.push(
          `<rect class="nm" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.4" fill="${theme.squares[4]}" style="animation-delay:${nmDelay}s"/>`
        );
        sweepRects.push(
          `<rect class="sw" x="${x}" y="${y}" width="${cellSize}" height="${cellSize}" rx="2.4" fill="${mode === 'light' ? '#FFF5EE' : '#FFFFFF'}" style="animation-delay:${swDelay}s"/>`
        );
      }
    }
  }

  const infoY = Math.round(gridStartY + gridPixelH + 34);
  const roleSvg = roleLines
    .map(
      (line, idx) =>
        `<text class="meta" x="${gridStartX}" y="${infoY + 28 + idx * 30}" font-size="18.5" font-weight="400" fill="${theme.text}" style="animation-delay:${(0.8 + idx * 0.14).toFixed(2)}s">${escapeXml(line)}</text>`
    )
    .join('\n    ');

  const locY = infoY + 28 + roleLines.length * 30 + 26;
  const paletteKeyStart = gridStartX + gridPixelW - 5 * 14 + 4;
  const paletteKey = theme.squares
    .map(
      (sq, idx) =>
        `<rect x="${(paletteKeyStart + idx * 14).toFixed(1)}" y="${locY - 11}" width="10" height="10" rx="2" fill="${sq}"/>`
    )
    .join('');

  const styles = `
    .av {
      transform-box: fill-box;
      transform-origin: center;
      animation: av-pop 13s ease-in-out infinite;
    }
    .rg {
      opacity: 0;
      animation: rg-fade 13s ease-in-out infinite;
    }
    .nm {
      transform-box: fill-box;
      transform-origin: center;
      animation: nm-reveal 13s ease-in-out infinite;
    }
    .sw {
      opacity: 0;
      animation: nm-sweep 13s ease-in-out infinite;
    }
    .meta {
      animation: meta-fade 13s ease-in-out infinite;
    }
    @keyframes av-pop {
      0%, 2% { opacity: 0; transform: scale(0.35); }
      6% { opacity: 1; transform: scale(1.06); }
      8%, 84% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.35); }
    }
    @keyframes rg-fade {
      0%, 8% { opacity: 0.92; }
      14%, 84% { opacity: 0; }
      91%, 100% { opacity: 0.92; }
    }
    @keyframes nm-reveal {
      0%, 8% { opacity: 0; transform: scale(0.4); }
      13% { opacity: 1; transform: scale(1.1); }
      16%, 84% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes nm-sweep {
      0%, 34% { opacity: 0; }
      38% { opacity: ${mode === 'light' ? '0.45' : '0.52'}; }
      44%, 63% { opacity: 0; }
      67% { opacity: ${mode === 'light' ? '0.35' : '0.42'}; }
      73%, 100% { opacity: 0; }
    }
    @keyframes meta-fade {
      0%, 5% { opacity: 0; transform: translateY(4px); }
      12%, 85% { opacity: 1; transform: translateY(0); }
      91%, 100% { opacity: 0; transform: translateY(4px); }
    }
  `;

  const body = `
  <!-- Avatar frame -->
  <rect x="28" y="26" width="366" height="366" rx="12" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.5"/>
  <g>
    ${avRects.join('\n    ')}
  </g>

  <!-- Pixel Name Contribution Grid -->
  <g>
    ${baseGridRects.join('\n    ')}
    ${randomGraphRects.join('\n    ')}
    ${nameRects.join('\n    ')}
    ${sweepRects.join('\n    ')}
  </g>

  <!-- Divider & Role / Location -->
  <line x1="${gridStartX}" y1="${infoY}" x2="${(gridStartX + gridPixelW).toFixed(1)}" y2="${infoY}" stroke="${theme.border}" stroke-width="1.5"/>
  <g>
    ${roleSvg}
  </g>

  <!-- Location & Handle -->
  <g class="meta" style="animation-delay:1.1s">
    <rect x="${gridStartX}" y="${locY - 12}" width="10" height="10" rx="2.5" fill="${theme.squares[3]}"/>
    <rect x="${gridStartX + 3}" y="${locY - 9}" width="4" height="4" rx="1" fill="${theme.card}"/>
    <text x="${gridStartX + 18}" y="${locY - 2}" font-size="14" font-weight="700" fill="${theme.secondary}">${escapeXml(locationText)}</text>
    <text x="${gridStartX + 18 + locationText.length * 8.6 + 14}" y="${locY - 2}" font-size="14" font-weight="400" fill="${theme.secondary}">·  ${escapeXml(handleText)}</text>
    ${paletteKey}
  </g>`;

  return renderCardShell({
    width,
    height,
    title: `${config.headerName} — ${config.role}`,
    theme,
    fontCss,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (git log --graph panel, 1280 x 336)
// ---------------------------------------------------------------------------
async function renderAboutCard(config, mode) {
  const theme = config.palette[mode];
  const commits = config.about || [];
  const width = 1280;
  const rowPitch = 48;
  const firstRowY = 104;
  const height = Math.max(240, firstRowY + Math.max(0, commits.length - 1) * rowPitch + 46);

  const enriched = commits.map((c, idx) => ({
    ...c,
    hash: shortHash(`${c.date}|${c.message}`),
    isHead: idx === 0,
  }));

  const headerCmd = '$ git log --graph --oneline';
  const countLabel = `${commits.length} commits`;
  const headLabel = '(HEAD -> main)';
  const usedText = [
    headerCmd,
    countLabel,
    headLabel,
    ...enriched.flatMap((c) => [c.hash, c.message, c.date]),
  ].join(' ');
  const fontCss = await buildEmbeddedFontCss(ROOT, usedText, [400, 700]);

  const branchX = 58;
  const lastRowY = firstRowY + Math.max(0, enriched.length - 1) * rowPitch;
  const branchLen = Math.max(1, lastRowY - firstRowY);

  const rowsSvg = enriched
    .map((c, idx) => {
      const y = firstRowY + idx * rowPitch;
      const delay = (0.25 + idx * 0.32).toFixed(2);
      const nodeColor = c.isHead ? theme.squares[4] : idx === 1 ? theme.squares[3] : theme.squares[2];
      const msgX = c.isHead ? 316 : 174;
      const headBadge = c.isHead
        ? `
      <rect x="172" y="${y - 16}" width="132" height="24" rx="6" fill="${theme.squares[0]}" stroke="${theme.squares[3]}" stroke-width="1.2"/>
      <text x="238" y="${y + 1}" text-anchor="middle" font-size="12.5" font-weight="700" fill="${theme.squares[4]}">${escapeXml(headLabel)}</text>`
        : '';

      const headHalo = c.isHead
        ? `<rect x="${branchX - 9}" y="${y - 9}" width="18" height="18" rx="4.5" fill="none" stroke="${theme.squares[3]}" stroke-width="1.6" opacity="0.65"/>`
        : '';

      return `
    <g class="cnode" style="animation-delay:${delay}s">
      ${headHalo}
      <rect x="${branchX - 6}" y="${y - 6}" width="12" height="12" rx="3" fill="${nodeColor}" stroke="${theme.card}" stroke-width="1.5"/>
    </g>
    <g class="crow" style="animation-delay:${delay}s">
      <text x="86" y="${y + 5}" font-size="14" font-weight="700" fill="${theme.squares[4]}">${escapeXml(c.hash)}</text>${headBadge}
      <text x="${msgX}" y="${y + 5}" font-size="14.5" font-weight="400" fill="${theme.text}">${escapeXml(c.message)}</text>
      <text x="1236" y="${y + 5}" text-anchor="end" font-size="13.5" font-weight="700" fill="${theme.secondary}">${escapeXml(c.date)}</text>
    </g>`;
    })
    .join('\n');

  const styles = `
    .branch-line {
      stroke-dasharray: ${branchLen};
      stroke-dashoffset: 0;
      animation: draw-branch 12s ease-in-out infinite;
    }
    .cnode {
      transform-box: fill-box;
      transform-origin: center;
      animation: node-pop 12s ease-in-out infinite;
    }
    .crow {
      animation: row-in 12s ease-in-out infinite;
    }
    @keyframes draw-branch {
      0%, 2% { stroke-dashoffset: ${branchLen}; }
      18%, 84% { stroke-dashoffset: 0; }
      90%, 100% { stroke-dashoffset: ${branchLen}; }
    }
    @keyframes node-pop {
      0%, 2% { opacity: 0; transform: scale(0.25); }
      6% { opacity: 1; transform: scale(1.15); }
      9%, 84% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.25); }
    }
    @keyframes row-in {
      0%, 2% { opacity: 0; transform: translateX(-8px); }
      8%, 84% { opacity: 1; transform: translateX(0); }
      89%, 100% { opacity: 0; transform: translateX(-8px); }
    }
  `;

  const body = `
  <!-- Terminal header -->
  <g>
    <rect x="40" y="29" width="10" height="10" rx="2.5" fill="${theme.squares[4]}"/>
    <rect x="56" y="29" width="10" height="10" rx="2.5" fill="${theme.squares[3]}"/>
    <rect x="72" y="29" width="10" height="10" rx="2.5" fill="${theme.squares[2]}"/>
    <text x="98" y="39" font-size="14.5" font-weight="700" fill="${theme.text}">${escapeXml(headerCmd)}</text>
    <text x="1236" y="39" text-anchor="end" font-size="12.5" font-weight="700" fill="${theme.secondary}">${escapeXml(countLabel)}</text>
  </g>
  <line x1="36" y1="60" x2="1244" y2="60" stroke="${theme.border}" stroke-width="1.5"/>

  <!-- Commit graph -->
  <line class="branch-line" x1="${branchX}" y1="${firstRowY}" x2="${branchX}" y2="${lastRowY}" stroke="${theme.squares[3]}" stroke-width="3" stroke-linecap="round"/>
  ${rowsSvg}`;

  return renderCardShell({
    width,
    height,
    title: 'About — git log timeline',
    theme,
    fontCss,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (8 square tiles/row, final row of 6 centered, 1280 x 556)
// ---------------------------------------------------------------------------
async function renderStackCard(config, mode) {
  const theme = config.palette[mode];
  const tools = config.stack || [];
  const width = 1280;
  const perRow = 8;
  const tileSize = 134;
  const gap = 16;
  const pitch = tileSize + gap;
  const startY = 78;

  const rowCount = Math.ceil(tools.length / perRow);
  const height = startY + rowCount * tileSize + Math.max(0, rowCount - 1) * gap + 44;

  const titleLabel = 'TECH STACK';
  const countLabel = `${tools.length} tools`;
  const usedText = [titleLabel, countLabel, ...tools.map((t) => t.name)].join(' ');
  const fontCss = await buildEmbeddedFontCss(ROOT, usedText, [400, 700]);

  const iconColor = mode === 'light' ? theme.squares[4] : theme.squares[4];
  const tilesSvg = [];

  for (let i = 0; i < tools.length; i++) {
    const tool = tools[i];
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const itemsInRow = Math.min(perRow, tools.length - row * perRow);
    const rowPixelW = itemsInRow * tileSize + (itemsInRow - 1) * gap;
    const rowStartX = (width - rowPixelW) / 2;

    const tx = rowStartX + col * pitch;
    const ty = startY + row * pitch;
    const delay = (0.1 + i * 0.085).toFixed(3);
    const fontSize = tool.name.length >= 13 ? 11.5 : 12.8;
    const iconMarkup = renderIcon(tool.icon, {
      x: tx + (tileSize - 34) / 2,
      y: ty + 28,
      size: 34,
      color: iconColor,
    });

    tilesSvg.push(`
    <g class="tile" style="animation-delay:${delay}s">
      <rect x="${tx}" y="${ty}" width="${tileSize}" height="${tileSize}" rx="12" fill="${theme.squares[0]}" fill-opacity="0.55" stroke="${theme.border}" stroke-width="1.5"/>
      <rect x="${tx + tileSize - 16}" y="${ty + 10}" width="6" height="6" rx="1.5" fill="${theme.squares[2]}"/>
      <rect x="${tx + (tileSize - 56) / 2}" y="${ty + 17}" width="56" height="56" rx="10" fill="${theme.card}" stroke="${theme.border}" stroke-width="1.2"/>
      ${iconMarkup}
      <text x="${tx + tileSize / 2}" y="${ty + 106}" text-anchor="middle" font-size="${fontSize}" font-weight="700" fill="${theme.text}">${escapeXml(tool.name)}</text>
    </g>`);
  }

  const styles = `
    .tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: tile-flip 13s ease-in-out infinite;
    }
    @keyframes tile-flip {
      0%, 2% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
      6% { opacity: 1; transform: scaleX(1.04) scaleY(1); }
      9%, 83% { opacity: 1; transform: scaleX(1) scaleY(1); }
      88%, 100% { opacity: 0; transform: scaleX(0.05) scaleY(0.92); }
    }
  `;

  const body = `
  <!-- Header -->
  <g>
    ${renderPixelMark(48, 28, theme)}
    <text x="72" y="40" font-size="14.5" font-weight="700" letter-spacing="1.2" fill="${theme.text}">${titleLabel}</text>
    <text x="1232" y="40" text-anchor="end" font-size="12.5" font-weight="700" fill="${theme.secondary}">${escapeXml(countLabel)}</text>
  </g>
  <line x1="48" y1="58" x2="1232" y2="58" stroke="${theme.border}" stroke-width="1.5"/>

  <!-- Tiles -->
  ${tilesSvg.join('\n')}`;

  return renderCardShell({
    width,
    height,
    title: `Tech Stack (${tools.length} tools)`,
    theme,
    fontCss,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 4. STATS CARD (half width, 630 x 340)
// ---------------------------------------------------------------------------
async function renderStatsCard(config, data, mode) {
  const theme = config.palette[mode];
  const width = 630;
  const height = 340;
  const stats = data.stats || { commits: 0, prs: 0, issues: 0, stars: 0, repos: 0, followers: 0 };

  const metrics = [
    { label: 'Commits', value: stats.commits || 0 },
    { label: 'PRs', value: stats.prs || 0 },
    { label: 'Issues', value: stats.issues || 0 },
    { label: 'Stars', value: stats.stars || 0 },
    { label: 'Repos', value: stats.repos || 0 },
  ];

  const titleLabel = 'GITHUB STATS';
  const rightMeta = data.isSample
    ? 'Sample data'
    : `${formatNumber(stats.followers || 0)} followers`;

  const usedText = [
    titleLabel,
    rightMeta,
    'log scale',
    ...metrics.flatMap((m) => [m.label, formatNumber(m.value)]),
  ].join(' ');
  const fontCss = await buildEmbeddedFontCss(ROOT, usedText, [400, 700]);

  const maxVal = Math.max(...metrics.map((m) => m.value), 1);
  const maxLog = Math.max(Math.log10(maxVal + 1), 1.5);
  const maxTiers = 8;

  const blockSize = 16;
  const blockGap = 4;
  const tierPitch = blockSize + blockGap; // 20px
  const baseY = 276;
  const towerWidth = blockSize * 2 + blockGap; // 36px
  const centers = [96, 205, 315, 425, 534];

  const towersSvg = metrics
    .map((m, idx) => {
      const cx = centers[idx];
      const leftX = cx - towerWidth / 2;
      const tiers =
        m.value > 0
          ? Math.max(1, Math.min(maxTiers, Math.round((Math.log10(m.value + 1) / maxLog) * maxTiers)))
          : 0;

      const slots = [];
      for (let t = 0; t < maxTiers; t++) {
        // Leave the slot row directly behind the floating number clear so digits stay crisp
        if (t === tiers) continue;
        const y = baseY - (t + 1) * tierPitch + blockGap;
        slots.push(
          `<rect x="${leftX}" y="${y}" width="${blockSize}" height="${blockSize}" rx="3" fill="${theme.squares[0]}" opacity="0.45"/>`,
          `<rect x="${leftX + blockSize + blockGap}" y="${y}" width="${blockSize}" height="${blockSize}" rx="3" fill="${theme.squares[0]}" opacity="0.45"/>`
        );
      }

      const blocks = [];
      for (let t = 0; t < tiers; t++) {
        const y = baseY - (t + 1) * tierPitch + blockGap;
        const shadeIdx = Math.min(4, 1 + Math.floor((t / Math.max(1, maxTiers - 1)) * 3.5));
        const fill = theme.squares[shadeIdx];
        const delayL = (0.15 + idx * 0.22 + t * 0.085).toFixed(3);
        const delayR = (0.15 + idx * 0.22 + t * 0.085 + 0.035).toFixed(3);
        blocks.push(
          `<rect class="blk" x="${leftX}" y="${y}" width="${blockSize}" height="${blockSize}" rx="3" fill="${fill}" style="animation-delay:${delayL}s"/>`,
          `<rect class="blk" x="${leftX + blockSize + blockGap}" y="${y}" width="${blockSize}" height="${blockSize}" rx="3" fill="${fill}" style="animation-delay:${delayR}s"/>`
        );
      }

      const numY = baseY - tiers * tierPitch - 10;
      const numDelay = (0.25 + idx * 0.22 + tiers * 0.085).toFixed(3);

      return `
    <g>
      ${slots.join('\n      ')}
      ${blocks.join('\n      ')}
      <text class="num" x="${cx}" y="${numY}" text-anchor="middle" font-size="18" font-weight="700" fill="${theme.text}" style="animation-delay:${numDelay}s">${escapeXml(formatNumber(m.value))}</text>
      <text x="${cx}" y="304" text-anchor="middle" font-size="13" font-weight="700" fill="${theme.secondary}">${escapeXml(m.label)}</text>
    </g>`;
    })
    .join('\n');

  const styles = `
    .blk {
      transform-box: fill-box;
      transform-origin: center;
      animation: block-drop 11.5s cubic-bezier(0.22, 1, 0.36, 1) infinite;
    }
    .num {
      animation: num-pop 11.5s ease-in-out infinite;
    }
    @keyframes block-drop {
      0%, 2% { opacity: 0; transform: translateY(-28px) scale(0.8); }
      7% { opacity: 1; transform: translateY(2px) scale(1); }
      9%, 84% { opacity: 1; transform: translateY(0) scale(1); }
      89%, 100% { opacity: 0; transform: translateY(10px) scale(0.75); }
    }
    @keyframes num-pop {
      0%, 2% { opacity: 0; transform: translateY(-8px); }
      8%, 84% { opacity: 1; transform: translateY(0); }
      89%, 100% { opacity: 0; transform: translateY(-6px); }
    }
  `;

  const rightHeader = data.isSample
    ? renderSampleBadge(594, 22, theme)
    : `<text x="594" y="39" text-anchor="end" font-size="12.5" font-weight="700" fill="${theme.secondary}">${escapeXml(rightMeta)}</text>`;

  const body = `
  <!-- Header -->
  <g>
    ${renderPixelMark(36, 27, theme)}
    <text x="60" y="39" font-size="14.5" font-weight="700" letter-spacing="1.2" fill="${theme.text}">${titleLabel}</text>
    ${rightHeader}
  </g>
  <line x1="36" y1="58" x2="594" y2="58" stroke="${theme.border}" stroke-width="1.5"/>

  <!-- Baseline -->
  <line x1="48" y1="${baseY + 6}" x2="582" y2="${baseY + 6}" stroke="${theme.border}" stroke-width="1.5"/>

  <!-- Log-scale Towers -->
  ${towersSvg}`;

  return renderCardShell({
    width,
    height,
    title: 'GitHub Stats',
    theme,
    fontCss,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 5. LANGUAGES CARD (half width, 10x10 1% grid + legend, 630 x 340)
// ---------------------------------------------------------------------------
async function renderLanguagesCard(config, data, mode) {
  const theme = config.palette[mode];
  const width = 630;
  const height = 340;
  const palette = LANG_PALETTE[mode];

  const buckets = allocateHundredSquares(data.languages, 5).map((b, idx) => ({
    ...b,
    color: palette[idx % palette.length],
  }));

  const titleLabel = 'TOP LANGUAGES';
  const rightMeta = data.isSample ? 'Sample data' : '1 square = 1%';
  const usedText = [
    titleLabel,
    rightMeta,
    ...buckets.flatMap((b) => [b.name, `${b.squares}%`]),
  ].join(' ');
  const fontCss = await buildEmbeddedFontCss(ROOT, usedText, [400, 700]);

  // Expand buckets into 100 cells
  const cells = [];
  for (let bi = 0; bi < buckets.length; bi++) {
    const b = buckets[bi];
    b.startIndex = cells.length;
    for (let k = 0; k < b.squares; k++) {
      cells.push({ color: b.color, bucketIdx: bi });
    }
  }
  while (cells.length < 100) {
    cells.push({ color: theme.squares[0], bucketIdx: -1 });
  }

  const gridX = 40;
  const gridY = 82;
  const sqSize = 19;
  const sqGap = 4;
  const sqPitch = sqSize + sqGap; // 23px -> 10x10 = 226x226

  const baseRects = [];
  const fillRects = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const c = i % 10;
    const x = gridX + c * sqPitch;
    const y = gridY + r * sqPitch;
    baseRects.push(
      `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${theme.squares[0]}" opacity="0.6"/>`
    );
    const delay = (0.1 + i * 0.022).toFixed(3);
    fillRects.push(
      `<rect class="lsq" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="3.5" fill="${cells[i].color}" style="animation-delay:${delay}s"/>`
    );
  }

  // Legend on the right
  const legX = 298;
  const legW = 294;
  const legRowH = Math.min(36, Math.floor(220 / Math.max(1, buckets.length)));
  const legTotalH = buckets.length * legRowH;
  const legStartY = Math.round(gridY + (226 - legTotalH) / 2 + 12);

  const legendSvg = buckets
    .map((b, idx) => {
      const y = legStartY + idx * legRowH;
      const delay = (0.12 + (b.startIndex || 0) * 0.022).toFixed(3);
      return `
    <g class="lrow" style="animation-delay:${delay}s">
      <rect x="${legX}" y="${y - 11}" width="14" height="14" rx="3" fill="${b.color}"/>
      <text x="${legX + 24}" y="${y + 1}" font-size="14" font-weight="700" fill="${theme.text}">${escapeXml(b.name)}</text>
      <text x="${legX + legW}" y="${y + 1}" text-anchor="end" font-size="14" font-weight="700" fill="${theme.secondary}">${b.squares}%</text>
      <line x1="${legX}" y1="${y + 12}" x2="${legX + legW}" y2="${y + 12}" stroke="${theme.border}" stroke-width="1" opacity="0.6"/>
    </g>`;
    })
    .join('\n');

  const styles = `
    .lsq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sq-fill 12s ease-in-out infinite;
    }
    .lrow {
      animation: leg-in 12s ease-in-out infinite;
    }
    @keyframes sq-fill {
      0%, 1.5% { opacity: 0; transform: scale(0.3); }
      4.5% { opacity: 1; transform: scale(1.08); }
      6.5%, 83% { opacity: 1; transform: scale(1); }
      88%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes leg-in {
      0%, 1.5% { opacity: 0; transform: translateX(6px); }
      6%, 83% { opacity: 1; transform: translateX(0); }
      88%, 100% { opacity: 0; transform: translateX(6px); }
    }
  `;

  const rightHeader = data.isSample
    ? renderSampleBadge(594, 22, theme)
    : `<text x="594" y="39" text-anchor="end" font-size="12.5" font-weight="700" fill="${theme.secondary}">${escapeXml(rightMeta)}</text>`;

  const body = `
  <!-- Header -->
  <g>
    ${renderPixelMark(36, 27, theme)}
    <text x="60" y="39" font-size="14.5" font-weight="700" letter-spacing="1.2" fill="${theme.text}">${titleLabel}</text>
    ${rightHeader}
  </g>
  <line x1="36" y1="58" x2="594" y2="58" stroke="${theme.border}" stroke-width="1.5"/>

  <!-- 10x10 Grid -->
  <g>
    ${baseRects.join('\n    ')}
    ${fillRects.join('\n    ')}
  </g>

  <!-- Legend -->
  ${legendSvg}`;

  return renderCardShell({
    width,
    height,
    title: 'Top Languages',
    theme,
    fontCss,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 6. STREAK CARD (Full year graph + longest streak highlight + stats, 1280 x 268)
// ---------------------------------------------------------------------------
async function renderStreakCard(config, data, mode) {
  const theme = config.palette[mode];
  const width = 1280;
  const height = 268;
  const weeks = (data.calendar?.weeks || []).slice(-53);
  const streaks = computeContributionStreaks(data.calendar);

  const titleLabel = 'CONTRIBUTION GRAPH & STREAK';
  const yearRange = formatDateRange(streaks.firstDate, streaks.lastDate);
  const currentRange =
    streaks.current.count > 0
      ? formatDateRange(streaks.current.start, streaks.current.end)
      : 'No active streak';
  const longestRange =
    streaks.longest.count > 0
      ? formatDateRange(streaks.longest.start, streaks.longest.end)
      : 'None yet';

  const totalVal = formatNumber(streaks.total);
  const currVal = `${streaks.current.count}d`;
  const longVal = `${streaks.longest.count}d`;

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const usedText = [
    titleLabel,
    data.isSample ? 'Sample data' : yearRange,
    'Mon Wed Fri Less More Longest streak',
    'TOTAL CONTRIBUTIONS CURRENT STREAK LONGEST STREAK',
    totalVal,
    currVal,
    longVal,
    yearRange,
    currentRange,
    longestRange,
    ...monthNames,
  ].join(' ');
  const fontCss = await buildEmbeddedFontCss(ROOT, usedText, [400, 700]);

  const graphX = 72;
  const graphY = 86;
  const sqSize = 11.5;
  const sqPitch = 14.5;

  const monthLabelsSvg = [];
  let lastMonth = -1;
  let lastLabelWeek = -5;

  const dayRects = [];
  const streakRects = [];
  const longestOrderMap = new Map(streaks.longest.orderedDates.map((d, i) => [d, i]));
  const streakStep = Math.min(0.11, 2.0 / Math.max(1, streaks.longest.count));

  for (let w = 0; w < weeks.length; w++) {
    const days = weeks[w].contributionDays || [];
    if (days.length > 0) {
      const m = Number(days[0].date.slice(5, 7)) - 1;
      if (m !== lastMonth && w - lastLabelWeek >= 3) {
        monthLabelsSvg.push(
          `<text x="${(graphX + w * sqPitch).toFixed(1)}" y="74" font-size="11" font-weight="700" fill="${theme.secondary}">${monthNames[m]}</text>`
        );
        lastMonth = m;
        lastLabelWeek = w;
      }
    }

    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      const x = (graphX + w * sqPitch).toFixed(1);
      const y = (graphY + d * sqPitch).toFixed(1);
      const lvl = levelIndex(day.contributionLevel);
      const fill = theme.squares[lvl];
      const weekDelay = (0.08 + w * 0.026).toFixed(3);

      dayRects.push(
        `<rect class="gd" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" rx="2.4" fill="${fill}" style="animation-delay:${weekDelay}s"/>`
      );

      if (longestOrderMap.has(day.date)) {
        const orderIdx = longestOrderMap.get(day.date);
        const sDelay = (1.85 + orderIdx * streakStep).toFixed(3);
        streakRects.push(
          `<rect class="gs" x="${(Number(x) - 0.6).toFixed(1)}" y="${(Number(y) - 0.6).toFixed(1)}" width="${(sqSize + 1.2).toFixed(1)}" height="${(sqSize + 1.2).toFixed(1)}" rx="2.8" fill="${theme.squares[4]}" stroke="${theme.text}" stroke-width="1.6" style="animation-delay:${sDelay}s"/>`
        );
      }
    }
  }

  // Legend below graph
  const legendY = 208;
  const legendSquares = theme.squares
    .map(
      (c, i) =>
        `<rect x="${graphX + 38 + i * 15}" y="${legendY - 10}" width="11" height="11" rx="2.2" fill="${c}"/>`
    )
    .join('');

  const rightHeader = data.isSample
    ? renderSampleBadge(1240, 20, theme)
    : `<text x="1240" y="37" text-anchor="end" font-size="12.5" font-weight="700" fill="${theme.secondary}">${escapeXml(yearRange)}</text>`;

  const styles = `
    .gd {
      transform-box: fill-box;
      transform-origin: center;
      animation: day-in 13.5s ease-in-out infinite;
    }
    .gs {
      transform-box: fill-box;
      transform-origin: center;
      animation: streak-light 13.5s ease-in-out infinite;
    }
    .scard {
      animation: stat-in 13.5s ease-in-out infinite;
    }
    @keyframes day-in {
      0%, 1.5% { opacity: 0; transform: scale(0.35); }
      4.5%, 85% { opacity: 1; transform: scale(1); }
      90%, 100% { opacity: 0; transform: scale(0.35); }
    }
    @keyframes streak-light {
      0%, 2% { opacity: 0; transform: scale(0.4); }
      5% { opacity: 1; transform: scale(1.25); }
      8%, 85% { opacity: 1; transform: scale(1); }
      90%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes stat-in {
      0%, 2% { opacity: 0; transform: translateX(8px); }
      8%, 85% { opacity: 1; transform: translateX(0); }
      90%, 100% { opacity: 0; transform: translateX(8px); }
    }
  `;

  const statBoxX = 884;
  const statBoxW = 356;

  const body = `
  <!-- Header -->
  <g>
    ${renderPixelMark(38, 25, theme)}
    <text x="62" y="37" font-size="14.5" font-weight="700" letter-spacing="1.2" fill="${theme.text}">${escapeXml(titleLabel)}</text>
    ${rightHeader}
  </g>
  <line x1="38" y1="54" x2="1240" y2="54" stroke="${theme.border}" stroke-width="1.5"/>

  <!-- Day & Month Labels -->
  <g>
    <text x="38" y="${(graphY + 1 * sqPitch + 9.5).toFixed(1)}" font-size="11" font-weight="700" fill="${theme.secondary}">Mon</text>
    <text x="38" y="${(graphY + 3 * sqPitch + 9.5).toFixed(1)}" font-size="11" font-weight="700" fill="${theme.secondary}">Wed</text>
    <text x="38" y="${(graphY + 5 * sqPitch + 9.5).toFixed(1)}" font-size="11" font-weight="700" fill="${theme.secondary}">Fri</text>
    ${monthLabelsSvg.join('\n    ')}
  </g>

  <!-- Full-Year Contribution Graph & Longest Streak Highlight -->
  <g>
    ${dayRects.join('\n    ')}
    ${streakRects.join('\n    ')}
  </g>

  <!-- Graph Legend -->
  <g>
    <text x="${graphX}" y="${legendY}" font-size="11" font-weight="700" fill="${theme.secondary}">Less</text>
    ${legendSquares}
    <text x="${graphX + 118}" y="${legendY}" font-size="11" font-weight="700" fill="${theme.secondary}">More</text>
    <rect x="${graphX + 178}" y="${legendY - 10}" width="11" height="11" rx="2.4" fill="${theme.squares[4]}" stroke="${theme.text}" stroke-width="1.5"/>
    <text x="${graphX + 196}" y="${legendY}" font-size="11" font-weight="700" fill="${theme.secondary}">Longest streak</text>
  </g>

  <!-- Vertical Divider -->
  <line x1="864" y1="68" x2="864" y2="244" stroke="${theme.border}" stroke-width="1.5"/>

  <!-- Right Side Stat Panels -->
  <g class="scard" style="animation-delay:0.45s">
    <rect x="${statBoxX}" y="68" width="${statBoxW}" height="52" rx="10" fill="${theme.squares[0]}" fill-opacity="0.55" stroke="${theme.border}" stroke-width="1.3"/>
    <text x="${statBoxX + 16}" y="101" font-size="22" font-weight="700" fill="${theme.text}">${escapeXml(totalVal)}</text>
    <text x="${statBoxX + statBoxW - 14}" y="89" text-anchor="end" font-size="11" font-weight="700" letter-spacing="0.6" fill="${theme.secondary}">TOTAL CONTRIBUTIONS</text>
    <text x="${statBoxX + statBoxW - 14}" y="108" text-anchor="end" font-size="11.5" font-weight="400" fill="${theme.secondary}">${escapeXml(yearRange)}</text>
  </g>

  <g class="scard" style="animation-delay:0.85s">
    <rect x="${statBoxX}" y="130" width="${statBoxW}" height="52" rx="10" fill="${theme.squares[0]}" fill-opacity="0.55" stroke="${theme.border}" stroke-width="1.3"/>
    <text x="${statBoxX + 16}" y="163" font-size="22" font-weight="700" fill="${theme.text}">${escapeXml(currVal)}</text>
    <text x="${statBoxX + statBoxW - 14}" y="151" text-anchor="end" font-size="11" font-weight="700" letter-spacing="0.6" fill="${theme.secondary}">CURRENT STREAK</text>
    <text x="${statBoxX + statBoxW - 14}" y="170" text-anchor="end" font-size="11.5" font-weight="400" fill="${theme.secondary}">${escapeXml(currentRange)}</text>
  </g>

  <g class="scard" style="animation-delay:1.85s">
    <rect x="${statBoxX}" y="192" width="${statBoxW}" height="52" rx="10" fill="${theme.squares[0]}" fill-opacity="0.72" stroke="${theme.squares[4]}" stroke-width="1.6"/>
    <text x="${statBoxX + 16}" y="225" font-size="22" font-weight="700" fill="${theme.squares[4]}">${escapeXml(longVal)}</text>
    <text x="${statBoxX + statBoxW - 14}" y="213" text-anchor="end" font-size="11" font-weight="700" letter-spacing="0.6" fill="${theme.squares[4]}">LONGEST STREAK</text>
    <text x="${statBoxX + statBoxW - 14}" y="232" text-anchor="end" font-size="11.5" font-weight="700" fill="${theme.text}">${escapeXml(longestRange)}</text>
  </g>`;

  return renderCardShell({
    width,
    height,
    title: 'GitHub Contribution Graph & Streak',
    theme,
    fontCss,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 7a. PROJECTS HEADING CARD (1280 x 72)
// ---------------------------------------------------------------------------
async function renderProjectsHeadingCard(config, mode) {
  const theme = config.palette[mode];
  const width = 1280;
  const height = 72;
  const count = (config.projects || []).length;
  const titleLabel = 'PROJECTS';
  const subLabel = `${count} featured repositories`;
  const fontCss = await buildEmbeddedFontCss(ROOT, `${titleLabel} ${subLabel}`, [400, 700]);

  const deco = [];
  for (let i = 0; i < 16; i++) {
    const x = 830 + i * 14;
    const shade = theme.squares[1 + (i % 4)];
    const delay = (0.1 + i * 0.06).toFixed(2);
    deco.push(
      `<rect class="dsq" x="${x}" y="31" width="9" height="9" rx="2" fill="${shade}" style="animation-delay:${delay}s"/>`
    );
  }

  const styles = `
    .dsq {
      transform-box: fill-box;
      transform-origin: center;
      animation: deco-pop 11s ease-in-out infinite;
    }
    @keyframes deco-pop {
      0%, 2% { opacity: 0; transform: scale(0.3); }
      7%, 84% { opacity: 1; transform: scale(1); }
      90%, 100% { opacity: 0; transform: scale(0.3); }
    }
  `;

  const body = `
  <g>
    ${renderPixelMark(38, 29, theme)}
    <text x="64" y="42" font-size="16" font-weight="700" letter-spacing="1.4" fill="${theme.text}">${titleLabel}</text>
    ${deco.join('\n    ')}
    <text x="1240" y="41" text-anchor="end" font-size="13" font-weight="700" fill="${theme.secondary}">${escapeXml(subLabel)}</text>
  </g>`;

  return renderCardShell({
    width,
    height,
    title: 'Featured Projects',
    theme,
    fontCss,
    styles,
    body,
    radius: 14,
  });
}

// ---------------------------------------------------------------------------
// 7b. PROJECT CARD (half width, 630 x 236)
// ---------------------------------------------------------------------------
async function renderProjectCard(config, project, idx, data, mode) {
  const theme = config.palette[mode];
  const width = 630;
  const height = 236;
  const cycle = (11.2 + idx * 0.45).toFixed(2);

  const repoMeta = data.repos?.[String(project.repo || '').toLowerCase()] || null;
  let resolvedLang = project.language;
  let resolvedLangColor = null;

  if (resolvedLang === 'auto') {
    if (repoMeta && !repoMeta.isEmpty && repoMeta.primaryLanguage) {
      resolvedLang = repoMeta.primaryLanguage;
      resolvedLangColor = repoMeta.primaryLanguageColor || LANG_DOT_COLORS[resolvedLang] || theme.squares[4];
    } else {
      resolvedLang = null;
    }
  } else if (resolvedLang) {
    resolvedLangColor =
      repoMeta?.primaryLanguageColor || LANG_DOT_COLORS[resolvedLang] || theme.squares[4];
  }

  const repoSubtitle =
    project.repo && project.repo !== project.name ? `/${project.repo}` : '';
  const statusText = resolvedLang || project.fallbackStatus || 'In progress';
  const descLines = wrapText(project.description, 66, 4);
  const tags = project.tags || [];

  const usedText = [
    project.name,
    repoSubtitle,
    ...descLines,
    statusText,
    ...tags,
  ].join(' ');
  const fontCss = await buildEmbeddedFontCss(ROOT, usedText, [400, 700]);

  const descSvg = descLines
    .map(
      (line, lIdx) =>
        `<text class="pdesc" x="32" y="${84 + lIdx * 21}" font-size="13.2" font-weight="400" fill="${theme.secondary}" style="animation-delay:${(0.28 + lIdx * 0.08).toFixed(2)}s">${escapeXml(line)}</text>`
    )
    .join('\n    ');

  // Language indicator (left) — omit dot if auto & empty ("In progress")
  const footerY = 190;
  const langSvg = resolvedLang
    ? `
    <g class="pfoot" style="animation-delay:0.55s">
      <rect x="32" y="${footerY - 10}" width="11" height="11" rx="3" fill="${resolvedLangColor}"/>
      <text x="50" y="${footerY}" font-size="13" font-weight="700" fill="${theme.text}">${escapeXml(resolvedLang)}</text>
    </g>`
    : `
    <g class="pfoot" style="animation-delay:0.55s">
      <text x="32" y="${footerY}" font-size="12.5" font-weight="700" fill="${theme.secondary}">${escapeXml(statusText)}</text>
    </g>`;

  // Tags right-aligned from x = 598 backwards
  const tagNodes = [];
  let cursorRight = 598;
  for (let ti = tags.length - 1; ti >= 0; ti--) {
    const tag = tags[ti];
    const pillW = Math.round(tag.length * 7.6 + 20);
    const pillX = cursorRight - pillW;
    const delay = (0.62 + ti * 0.1).toFixed(2);
    tagNodes.unshift(`
    <g class="ptag" style="animation-delay:${delay}s">
      <rect x="${pillX}" y="${footerY - 17}" width="${pillW}" height="24" rx="6" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.2"/>
      <text x="${pillX + pillW / 2}" y="${footerY - 1}" text-anchor="middle" font-size="11.5" font-weight="700" fill="${theme.text}">${escapeXml(tag)}</text>
    </g>`);
    cursorRight = pillX - 8;
  }

  // Bottom decorative square strip (ripples in)
  const stripSq = [];
  for (let s = 0; s < 32; s++) {
    const sx = 32 + s * 18;
    const shade = theme.squares[1 + ((s + idx) % 4)];
    const delay = (0.15 + s * 0.032).toFixed(3);
    stripSq.push(
      `<rect class="pbar" x="${sx}" y="216" width="12" height="5" rx="1.5" fill="${shade}" style="animation-delay:${delay}s"/>`
    );
  }

  const titleX = 60;
  const subX = titleX + Math.round(project.name.length * 10.6) + 10;
  const repoSubSvg = repoSubtitle
    ? `<text x="${subX}" y="44" font-size="12.5" font-weight="400" fill="${theme.secondary}">${escapeXml(repoSubtitle)}</text>`
    : '';

  const styles = `
    .phead {
      animation: p-in ${cycle}s ease-in-out infinite;
    }
    .pdesc {
      animation: p-in ${cycle}s ease-in-out infinite;
    }
    .pfoot, .ptag {
      transform-box: fill-box;
      transform-origin: center;
      animation: p-pop ${cycle}s ease-in-out infinite;
    }
    .pbar {
      transform-box: fill-box;
      transform-origin: center;
      animation: p-pop ${cycle}s ease-in-out infinite;
    }
    @keyframes p-in {
      0%, 2% { opacity: 0; transform: translateY(5px); }
      8%, 84% { opacity: 1; transform: translateY(0); }
      90%, 100% { opacity: 0; transform: translateY(5px); }
    }
    @keyframes p-pop {
      0%, 2% { opacity: 0; transform: scale(0.45); }
      7% { opacity: 1; transform: scale(1.06); }
      10%, 84% { opacity: 1; transform: scale(1); }
      90%, 100% { opacity: 0; transform: scale(0.45); }
    }
  `;

  const body = `
  <!-- Top row: pixel repo icon, title, external arrow -->
  <g class="phead" style="animation-delay:0.08s">
    <rect x="32" y="29" width="18" height="18" rx="4.5" fill="${theme.squares[0]}" stroke="${theme.squares[3]}" stroke-width="1.4"/>
    <rect x="37" y="34" width="8" height="8" rx="1.8" fill="${theme.squares[4]}"/>
    <text x="${titleX}" y="44" font-size="17.5" font-weight="700" fill="${theme.text}">${escapeXml(project.name)}</text>
    ${repoSubSvg}
    <!-- Minimal square arrow-up-right -->
    <g fill="none" stroke="${theme.secondary}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M585 43L596 32M588 32h8v8"/>
    </g>
  </g>
  <line x1="32" y1="58" x2="598" y2="58" stroke="${theme.border}" stroke-width="1.2"/>

  <!-- Description -->
  <g>
    ${descSvg}
  </g>

  <!-- Language & Tags -->
  ${langSvg}
  ${tagNodes.join('\n')}

  <!-- Bottom pixel ripple bar -->
  <g>
    ${stripSq.join('\n    ')}
  </g>`;

  return renderCardShell({
    width,
    height,
    title: `${project.name} — ${project.description}`,
    theme,
    fontCss,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// 8. LINK BUTTON CARD (304 x 84, 4 across at 23%)
// ---------------------------------------------------------------------------
async function renderLinkCard(config, link, idx, mode) {
  const theme = config.palette[mode];
  const width = 304;
  const height = 84;
  const cycle = (10.6 + idx * 0.35).toFixed(2);

  const usedText = `${link.label} ${link.display}`;
  const fontCss = await buildEmbeddedFontCss(ROOT, usedText, [400, 700]);

  const iconMarkup = renderIcon(link.icon, {
    x: 29,
    y: 30,
    size: 24,
    color: theme.squares[4],
  });

  const displayFontSize = link.display.length > 20 ? 10.6 : 11.8;

  const styles = `
    .lbox {
      transform-box: fill-box;
      transform-origin: center;
      animation: lk-pop ${cycle}s ease-in-out infinite;
    }
    .ltxt {
      animation: lk-slide ${cycle}s ease-in-out infinite;
    }
    .ldot {
      transform-box: fill-box;
      transform-origin: center;
      animation: lk-pop ${cycle}s ease-in-out infinite;
    }
    @keyframes lk-pop {
      0%, 2% { opacity: 0; transform: scale(0.4); }
      7% { opacity: 1; transform: scale(1.06); }
      10%, 84% { opacity: 1; transform: scale(1); }
      90%, 100% { opacity: 0; transform: scale(0.4); }
    }
    @keyframes lk-slide {
      0%, 2% { opacity: 0; transform: translateX(-6px); }
      9%, 84% { opacity: 1; transform: translateX(0); }
      90%, 100% { opacity: 0; transform: translateX(-6px); }
    }
  `;

  const body = `
  <g class="lbox" style="animation-delay:0.08s">
    <rect x="18" y="19" width="46" height="46" rx="10" fill="${theme.squares[0]}" stroke="${theme.border}" stroke-width="1.4"/>
    ${iconMarkup}
  </g>
  <g class="ltxt" style="animation-delay:0.22s">
    <text x="78" y="38" font-size="15" font-weight="700" fill="${theme.text}">${escapeXml(link.label)}</text>
    <text x="78" y="57" font-size="${displayFontSize}" font-weight="400" fill="${theme.secondary}">${escapeXml(link.display)}</text>
  </g>
  <!-- Top-right corner pixel accent -->
  <rect class="ldot" x="278" y="14" width="6" height="6" rx="1.5" fill="${theme.squares[4]}" style="animation-delay:0.35s"/>
  <rect class="ldot" x="269" y="14" width="6" height="6" rx="1.5" fill="${theme.squares[2]}" style="animation-delay:0.45s"/>
  <rect class="ldot" x="278" y="23" width="6" height="6" rx="1.5" fill="${theme.squares[3]}" style="animation-delay:0.55s"/>`;

  return renderCardShell({
    width,
    height,
    title: `${link.label} — ${link.display}`,
    theme,
    fontCss,
    styles,
    body,
    radius: 14,
  });
}

// ---------------------------------------------------------------------------
// 9. FOOTER CARD (git push origin main -> bar of squares -> Everything up-to-date, 1280 x 110)
// ---------------------------------------------------------------------------
async function renderFooterCard(config, mode) {
  const theme = config.palette[mode];
  const width = 1280;
  const height = 110;
  const cmdText = 'git push origin main';
  const doneText = 'Everything up-to-date';
  const fontCss = await buildEmbeddedFontCss(ROOT, `$ ${cmdText} ${doneText}`, [400, 700]);

  const count = 60;
  const startX = 40;
  const barY = 64;
  const sqSize = 15;
  const pitch = 20;

  const trackRects = [];
  const fillRects = [];
  for (let i = 0; i < count; i++) {
    const x = startX + i * pitch;
    trackRects.push(
      `<rect x="${x}" y="${barY}" width="${sqSize}" height="${sqSize}" rx="3" fill="${theme.squares[0]}"/>`
    );
    const shadeIdx = Math.min(4, 1 + Math.floor((i / count) * 4));
    const delay = (0.3 + i * 0.032).toFixed(3);
    fillRects.push(
      `<rect class="fsq" x="${x}" y="${barY}" width="${sqSize}" height="${sqSize}" rx="3" fill="${theme.squares[shadeIdx]}" style="animation-delay:${delay}s"/>`
    );
  }

  const styles = `
    .fsq {
      transform-box: fill-box;
      transform-origin: center;
      animation: bar-sq 11.5s ease-in-out infinite;
    }
    .fdone {
      animation: done-in 11.5s ease-in-out infinite;
    }
    @keyframes bar-sq {
      0%, 1.5% { opacity: 0; transform: scale(0.3); }
      4.5% { opacity: 1; transform: scale(1.1); }
      7%, 83% { opacity: 1; transform: scale(1); }
      89%, 100% { opacity: 0; transform: scale(0.3); }
    }
    @keyframes done-in {
      0%, 20% { opacity: 0; transform: translateX(8px); }
      26%, 84% { opacity: 1; transform: translateX(0); }
      90%, 100% { opacity: 0; transform: translateX(8px); }
    }
  `;

  const body = `
  <g>
    <text x="40" y="42" font-size="16" font-weight="700" fill="${theme.squares[4]}">$</text>
    <text x="58" y="42" font-size="16" font-weight="700" fill="${theme.text}">${escapeXml(cmdText)}</text>
    <g class="fdone">
      <rect x="1032" y="30" width="12" height="12" rx="3" fill="${theme.squares[4]}"/>
      <path d="M1035 36.2l2.1 2.1 3.9-4.1" fill="none" stroke="${theme.card}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="1240" y="42" text-anchor="end" font-size="15" font-weight="700" fill="${theme.squares[4]}">${escapeXml(doneText)}</text>
    </g>
  </g>
  <g>
    ${trackRects.join('\n    ')}
    ${fillRects.join('\n    ')}
  </g>`;

  return renderCardShell({
    width,
    height,
    title: 'git push origin main — Everything up-to-date',
    theme,
    fontCss,
    styles,
    body,
  });
}

// ---------------------------------------------------------------------------
// README.md GENERATOR
// ---------------------------------------------------------------------------
function pictureTag(name, alt, widthAttr) {
  return `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img alt="${escapeXml(alt)}" src="profile/cards/${name}-light.svg" width="${widthAttr}"></picture>`;
}

function buildReadme(config) {
  const projectPairs = [];
  for (let i = 0; i < config.projects.length; i += 2) {
    const pair = config.projects.slice(i, i + 2);
    const links = pair
      .map(
        (p) =>
          `<a href="${p.url}">${pictureTag(`project-${p.slug}`, `${p.name} — ${p.description}`, '49%')}</a>`
      )
      .join('&nbsp;');
    projectPairs.push(`<p align="center">\n  ${links}\n</p>`);
  }

  const linkButtons = config.links
    .map(
      (l) =>
        `<a href="${l.url}">${pictureTag(`link-${l.slug}`, `${l.label}: ${l.display}`, '23%')}</a>`
    )
    .join('&nbsp;');

  return `<p align="center">
  ${pictureTag('header', `${config.headerName} — ${config.role}`, '100%')}
</p>

<p align="center">
  ${pictureTag('about', 'About timeline styled as git log --graph', '100%')}
</p>

<p align="center">
  ${pictureTag('stack', `Tech stack: ${config.stack.map((t) => t.name).join(', ')}`, '100%')}
</p>

<p align="center">
  ${pictureTag('stats', 'GitHub stats shown as stacked block towers on a log scale', '49%')}&nbsp;${pictureTag('languages', 'Top languages shown as a 10x10 percentage grid', '49%')}
</p>

<p align="center">
  ${pictureTag('streak', 'GitHub full-year contribution graph and longest streak', '100%')}
</p>

<p align="center">
  ${pictureTag('projects-heading', 'Featured projects heading', '100%')}
</p>

${projectPairs.join('\n\n')}

<p align="center">
  ${linkButtons}
</p>

<p align="center">
  ${pictureTag('footer', 'git push origin main — Everything up-to-date', '100%')}
</p>
`;
}

// ---------------------------------------------------------------------------
// MAIN RENDER PIPELINE
// ---------------------------------------------------------------------------
async function loadGitHubData(config) {
  try {
    const raw = await readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...parsed, isSample: false };
  } catch {
    console.log('No profile/data/github.json found — rendering with sample data ("Sample data" labels enabled).');
    return buildSampleData(config.username);
  }
}

async function main() {
  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  const data = await loadGitHubData(config);
  const avatarPath = path.resolve(ROOT, config.avatar?.path || 'profile/avatar.jpg');
  const avatarData = await processAvatarGrid(avatarPath, config.avatar, 48);

  await mkdir(CARDS_DIR, { recursive: true });

  const outputs = [];
  for (const mode of ['light', 'dark']) {
    outputs.push([`header-${mode}.svg`, await renderHeaderCard(config, avatarData, mode)]);
    outputs.push([`about-${mode}.svg`, await renderAboutCard(config, mode)]);
    outputs.push([`stack-${mode}.svg`, await renderStackCard(config, mode)]);
    outputs.push([`stats-${mode}.svg`, await renderStatsCard(config, data, mode)]);
    outputs.push([`languages-${mode}.svg`, await renderLanguagesCard(config, data, mode)]);
    outputs.push([`streak-${mode}.svg`, await renderStreakCard(config, data, mode)]);
    outputs.push([`projects-heading-${mode}.svg`, await renderProjectsHeadingCard(config, mode)]);

    for (let i = 0; i < config.projects.length; i++) {
      const proj = config.projects[i];
      outputs.push([
        `project-${proj.slug}-${mode}.svg`,
        await renderProjectCard(config, proj, i, data, mode),
      ]);
    }

    for (let i = 0; i < config.links.length; i++) {
      const link = config.links[i];
      outputs.push([
        `link-${link.slug}-${mode}.svg`,
        await renderLinkCard(config, link, i, mode),
      ]);
    }

    outputs.push([`footer-${mode}.svg`, await renderFooterCard(config, mode)]);
  }

  await Promise.all(
    outputs.map(([fileName, svg]) => writeFile(path.join(CARDS_DIR, fileName), svg, 'utf8'))
  );

  const readme = buildReadme(config);
  await writeFile(README_PATH, readme, 'utf8');

  console.log(
    `Rendered ${outputs.length} SVG cards into profile/cards/ and updated README.md (${data.isSample ? 'sample data' : 'live GitHub data'}).`
  );
}

main().catch((err) => {
  console.error('Render failed:', err);
  process.exit(1);
});
