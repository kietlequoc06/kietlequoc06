import * as simpleIcons from 'simple-icons';

// Maps config icon keys to exported simple-icons identifiers where available.
const SIMPLE_ICON_MAP = {
  dotnet: 'siDotnet',
  java: 'siOpenjdk',
  cplusplus: 'siCplusplus',
  javascript: 'siJavascript',
  nodedotjs: 'siNodedotjs',
  sqlite: 'siSqlite',
  html5: 'siHtml5',
  css3: 'siCss',
  apachetomcat: 'siApachetomcat',
  docker: 'siDocker',
  postman: 'siPostman',
  git: 'siGit',
  github: 'siGithub',
  githubactions: 'siGithubactions',
  codeforces: 'siCodeforces',
};

// Clean 24x24 geometric line icons for tools/links not present in simple-icons.
const CUSTOM_LINE_ICONS = {
  csharp: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 2.5L20 7v10l-8 4.5L4 17V7l8-4.5z"/>
      <path d="M11.6 9.4a3.2 3.2 0 1 0 0 5.2"/>
      <path d="M14.6 9.2v5.6M17.2 9.2v5.6M13.5 11h4.8M13.5 13h4.8"/>
    </g>
  `,
  aspnet: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="9"/>
      <ellipse cx="12" cy="12" rx="4.2" ry="9"/>
      <path d="M3.5 9h17M3.5 15h17"/>
    </g>
  `,
  sql: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <ellipse cx="12" cy="6" rx="7.5" ry="3"/>
      <path d="M4.5 6v12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3V6"/>
      <path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3"/>
    </g>
  `,
  sqlserver: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3.5" y="4" width="17" height="5.5" rx="1.5"/>
      <rect x="3.5" y="11" width="17" height="5.5" rx="1.5"/>
      <path d="M7 6.75h.01M7 13.75h.01M10.5 6.75h6M10.5 13.75h6M8 20h8M12 16.5V20"/>
    </g>
  `,
  efcore: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="4" width="7" height="6" rx="1.4"/>
      <rect x="14" y="4" width="7" height="6" rx="1.4"/>
      <rect x="8.5" y="14.5" width="7" height="5.5" rx="1.4"/>
      <path d="M10 7h4M6.5 10v2.5h5.5v2M17.5 10v2.5H12"/>
    </g>
  `,
  wpf: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="4" width="18" height="16" rx="2"/>
      <path d="M3 8.5h18M9 8.5V20M9 14h12"/>
    </g>
  `,
  visualstudio: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17.5 3.5L21 5.2v13.6l-3.5 1.7-8.2-6.8-3.8 3.2-2.5-1.2V8.3l2.5-1.2 3.8 3.2 8.2-6.8z"/>
      <path d="M17.5 3.5v17"/>
    </g>
  `,
  vscode: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17 3.5L20.5 5.2v13.6L17 20.5l-9.2-8.5L17 3.5z"/>
      <path d="M17 3.5v17M4 8.5l4.2 3.5L4 15.5"/>
    </g>
  `,
  linkedin: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3.5" y="3.5" width="17" height="17" rx="3"/>
      <path d="M8 10.5v5.5M8 7.5v.2"/>
      <path d="M11.5 16v-5.5M11.5 12.2a2.2 2.2 0 0 1 4.5 0V16"/>
    </g>
  `,
  email: (color) => `
    <g fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2"/>
      <path d="M3.5 6.5L12 13l8.5-6.5"/>
    </g>
  `,
};

/**
 * Renders a 24x24 icon scaled and placed at (x, y) with given pixel size.
 */
export function renderIcon(iconKey, { x = 0, y = 0, size = 24, color = '#C85A32' } = {}) {
  const key = String(iconKey || '').toLowerCase();
  const scale = size / 24;
  const transform = `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${scale.toFixed(4)})`;

  const siExportName = SIMPLE_ICON_MAP[key];
  if (siExportName && simpleIcons[siExportName]) {
    const icon = simpleIcons[siExportName];
    return `<g transform="${transform}"><path d="${icon.path}" fill="${color}"/></g>`;
  }

  if (CUSTOM_LINE_ICONS[key]) {
    return `<g transform="${transform}">${CUSTOM_LINE_ICONS[key](color)}</g>`;
  }

  // Fallback generic square-grid line icon
  return `<g transform="${transform}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round">
    <rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/>
    <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/>
    <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/>
    <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>
  </g>`;
}
