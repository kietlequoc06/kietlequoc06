import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const CARDS_DIR = path.join(ROOT, 'profile', 'cards');
const PORT = Number(process.env.PORT || 4173);

function buildColumnHtml(config, mode) {
  const card = (name, alt, width) =>
    `<img src="/cards/${name}-${mode}.svg" alt="${alt}" style="width:${width};display:block;">`;

  const projectRows = [];
  for (let i = 0; i < config.projects.length; i += 2) {
    const pair = config.projects.slice(i, i + 2);
    projectRows.push(`
      <div class="row-2">
        ${pair
          .map(
            (p) =>
              `<a href="${p.url}" target="_blank" rel="noreferrer">${card(`project-${p.slug}`, p.name, '100%')}</a>`
          )
          .join('')}
      </div>`);
  }

  const linkRow = `
    <div class="row-4">
      ${config.links
        .map(
          (l) =>
            `<a href="${l.url}" target="_blank" rel="noreferrer">${card(`link-${l.slug}`, l.label, '100%')}</a>`
        )
        .join('')}
    </div>`;

  return `
    <section class="gh-frame gh-${mode}">
      <div class="gh-bar">
        <span class="gh-title">${config.username} / README.md</span>
        <span class="gh-badge">${mode === 'light' ? 'Light theme' : 'Dark theme'} · 896px GitHub width</span>
      </div>
      <div class="gh-body">
        ${card('header', config.headerName, '100%')}
        ${card('about', 'About', '100%')}
        ${card('stack', 'Tech Stack', '100%')}
        <div class="row-2">
          ${card('stats', 'GitHub Stats', '100%')}
          ${card('languages', 'Top Languages', '100%')}
        </div>
        ${card('streak', 'Contribution Streak', '100%')}
        ${card('projects-heading', 'Projects', '100%')}
        ${projectRows.join('\n')}
        ${linkRow}
        ${card('footer', 'Footer', '100%')}
      </div>
    </section>
  `;
}

function buildHtml(config) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${config.username} — GitHub Profile README Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif;
      background: #1c1917;
      color: #f5f5f4;
      padding: 20px 24px 60px;
    }
    .toolbar {
      max-width: 1840px;
      margin: 0 auto 20px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      background: #292524;
      border: 1px solid #44403c;
      border-radius: 12px;
    }
    .toolbar h1 {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }
    .controls {
      display: flex;
      gap: 8px;
    }
    button {
      border: 1px solid #57534e;
      background: #1c1917;
      color: #f5f5f4;
      padding: 7px 14px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    button.active {
      background: #C85A32;
      border-color: #EE8456;
      color: #fff;
    }
    .stage {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 28px;
      align-items: flex-start;
    }
    .gh-frame {
      width: 100%;
      max-width: 896px;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
    }
    .gh-light {
      background: #ffffff;
      border-color: #d0d7de;
      color: #1f2328;
    }
    .gh-dark {
      background: #0d1117;
      border-color: #30363d;
      color: #e6edf3;
    }
    .gh-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 18px;
      font-size: 13px;
      font-weight: 600;
      border-bottom: 1px solid;
    }
    .gh-light .gh-bar { background: #f6f8fa; border-color: #d0d7de; }
    .gh-dark .gh-bar { background: #161b22; border-color: #30363d; }
    .gh-badge { font-weight: 500; opacity: 0.75; font-size: 12px; }
    .gh-body {
      padding: 24px 32px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .row-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
    }
    .row-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }
    a { display: block; text-decoration: none; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="toolbar">
    <h1>GitHub Profile README Preview — ${config.username}</h1>
    <div class="controls">
      <button id="btn-both" class="active" onclick="setView('both')">Light + Dark</button>
      <button id="btn-light" onclick="setView('light')">Light Only</button>
      <button id="btn-dark" onclick="setView('dark')">Dark Only</button>
    </div>
  </div>
  <main class="stage">
    <div id="pane-light" style="width:100%;max-width:896px;">${buildColumnHtml(config, 'light')}</div>
    <div id="pane-dark" style="width:100%;max-width:896px;">${buildColumnHtml(config, 'dark')}</div>
  </main>
  <script>
    function setView(mode) {
      document.getElementById('pane-light').classList.toggle('hidden', mode === 'dark');
      document.getElementById('pane-dark').classList.toggle('hidden', mode === 'light');
      for (const id of ['both', 'light', 'dark']) {
        document.getElementById('btn-' + id).classList.toggle('active', id === mode);
      }
    }
  </script>
</body>
</html>`;
}

const server = createServer(async (req, res) => {
  try {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/' || urlPath === '/index.html') {
      const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildHtml(config));
      return;
    }

    if (urlPath.startsWith('/cards/')) {
      const fileName = path.basename(urlPath);
      const filePath = path.join(CARDS_DIR, fileName);
      const svg = await readFile(filePath, 'utf8');
      res.writeHead(200, {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(svg);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end(`Server error: ${err.message}`);
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Profile README preview running at http://127.0.0.1:${PORT}/`);
});
