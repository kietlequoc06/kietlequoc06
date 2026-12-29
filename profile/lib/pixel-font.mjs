// 5x7 bitmap font for uppercase letters, digits, and space.
const GLYPHS = {
  A: [' ### ', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  B: ['#### ', '#   #', '#   #', '#### ', '#   #', '#   #', '#### '],
  C: [' ### ', '#   #', '#    ', '#    ', '#    ', '#   #', ' ### '],
  D: ['#### ', '#   #', '#   #', '#   #', '#   #', '#   #', '#### '],
  E: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#####'],
  F: ['#####', '#    ', '#    ', '#### ', '#    ', '#    ', '#    '],
  G: [' ### ', '#   #', '#    ', '# ###', '#   #', '#   #', ' ### '],
  H: ['#   #', '#   #', '#   #', '#####', '#   #', '#   #', '#   #'],
  I: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '#####'],
  J: ['  ###', '   # ', '   # ', '   # ', '#  # ', '#  # ', ' ##  '],
  K: ['#   #', '#  # ', '# #  ', '##   ', '# #  ', '#  # ', '#   #'],
  L: ['#    ', '#    ', '#    ', '#    ', '#    ', '#    ', '#####'],
  M: ['#   #', '## ##', '# # #', '#   #', '#   #', '#   #', '#   #'],
  N: ['#   #', '##  #', '# # #', '#  ##', '#   #', '#   #', '#   #'],
  O: [' ### ', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  P: ['#### ', '#   #', '#   #', '#### ', '#    ', '#    ', '#    '],
  Q: [' ### ', '#   #', '#   #', '#   #', '# # #', '#  # ', ' ## #'],
  R: ['#### ', '#   #', '#   #', '#### ', '# #  ', '#  # ', '#   #'],
  S: [' ####', '#    ', '#    ', ' ### ', '    #', '    #', '#### '],
  T: ['#####', '  #  ', '  #  ', '  #  ', '  #  ', '  #  ', '  #  '],
  U: ['#   #', '#   #', '#   #', '#   #', '#   #', '#   #', ' ### '],
  V: ['#   #', '#   #', '#   #', '#   #', '#   #', ' # # ', '  #  '],
  W: ['#   #', '#   #', '#   #', '#   #', '# # #', '## ##', '#   #'],
  X: ['#   #', '#   #', ' # # ', '  #  ', ' # # ', '#   #', '#   #'],
  Y: ['#   #', '#   #', ' # # ', '  #  ', '  #  ', '  #  ', '  #  '],
  Z: ['#####', '    #', '   # ', '  #  ', ' #   ', '#    ', '#####'],
  '0': [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '],
  '1': ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', '#####'],
  '2': [' ### ', '#   #', '    #', '  ## ', ' #   ', '#    ', '#####'],
  '3': ['#### ', '    #', '    #', ' ### ', '    #', '    #', '#### '],
  '4': ['#   #', '#   #', '#   #', '#####', '    #', '    #', '    #'],
  '5': ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  '6': [' ### ', '#    ', '#### ', '#   #', '#   #', '#   #', ' ### '],
  '7': ['#####', '    #', '   # ', '  #  ', '  #  ', '  #  ', '  #  '],
  '8': [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
  '9': [' ### ', '#   #', '#   #', ' ####', '    #', '    #', ' ### '],
  '-': ['     ', '     ', '     ', '#####', '     ', '     ', '     '],
  '.': ['     ', '     ', '     ', '     ', '     ', ' ##  ', ' ##  '],
};

/**
 * Rasterizes a string into a boolean matrix (rows x cols) using the 5x7 font.
 * Compact spacing: 1 col between letters, 3 cols between words (space), plus outer padding.
 */
export function buildPixelTextGrid(text, { padX = 2, padY = 2, letterGap = 1, wordGap = 3 } = {}) {
  const upper = String(text || '').toUpperCase().trim();
  const segments = [];

  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    if (ch === ' ') {
      segments.push({ type: 'space', width: wordGap });
    } else {
      const glyph = GLYPHS[ch] || GLYPHS[' '];
      if (glyph) {
        segments.push({ type: 'glyph', glyph, width: glyph[0].length });
      }
    }
  }

  let contentWidth = 0;
  for (let i = 0; i < segments.length; i++) {
    contentWidth += segments[i].width;
    const next = segments[i + 1];
    if (segments[i].type === 'glyph' && next && next.type === 'glyph') {
      contentWidth += letterGap;
    }
  }

  const cols = contentWidth + padX * 2;
  const rows = 7 + padY * 2;
  const grid = Array.from({ length: rows }, () => Array(cols).fill(false));

  let cursorX = padX;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (seg.type === 'glyph') {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < seg.width; c++) {
          if (seg.glyph[r][c] === '#') {
            grid[padY + r][cursorX + c] = true;
          }
        }
      }
      cursorX += seg.width;
      const next = segments[i + 1];
      if (next && next.type === 'glyph') {
        cursorX += letterGap;
      }
    } else {
      cursorX += seg.width;
    }
  }

  return { rows, cols, grid };
}
