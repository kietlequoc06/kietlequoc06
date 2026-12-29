import { seededRandom } from './svg.mjs';

function toIsoDate(d) {
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function levelFromCount(count) {
  if (count <= 0) return 'NONE';
  if (count <= 2) return 'FIRST_QUARTILE';
  if (count <= 5) return 'SECOND_QUARTILE';
  if (count <= 9) return 'THIRD_QUARTILE';
  return 'FOURTH_QUARTILE';
}

/**
 * Deterministic sample GitHub dataset used ONLY when profile/data/github.json is missing.
 * Always flagged with isSample: true so cards display a clear "Sample data" label.
 */
export function buildSampleData(username = 'kietlequoc06') {
  const rand = seededRandom(`sample-profile-${username}-2026`);

  // Build a realistic 53-week contribution calendar ending 2026-12-29
  const endDate = new Date(Date.UTC(2026, 11, 29));
  const endDow = endDate.getUTCDay(); // 0=Sun..6=Sat
  const startDate = new Date(endDate);
  startDate.setUTCDate(endDate.getUTCDate() - (52 * 7 + endDow));

  const weeks = [];
  let totalContributions = 0;

  // Deterministic highlight streak window (weeks 36..38 -> 19 days) and current streak (last 6 days)
  const cursor = new Date(startDate);
  let dayIdx = 0;
  const totalDays = Math.round((endDate - startDate) / 86400000) + 1;

  for (let w = 0; w < 53; w++) {
    const contributionDays = [];
    for (let d = 0; d < 7; d++) {
      if (cursor > endDate) break;
      let count = 0;

      // Guaranteed visible longest streak in early autumn (19 consecutive days)
      if (dayIdx >= 252 && dayIdx <= 270) {
        count = 2 + Math.floor(rand() * 9);
      } else if (dayIdx >= totalDays - 6) {
        // Active current streak of 6 days
        count = 1 + Math.floor(rand() * 7);
      } else {
        const roll = rand();
        if (roll > 0.44) {
          if (roll > 0.91) count = 8 + Math.floor(rand() * 6);
          else if (roll > 0.76) count = 4 + Math.floor(rand() * 5);
          else if (roll > 0.6) count = 2 + Math.floor(rand() * 3);
          else count = 1;
        }
      }

      totalContributions += count;
      contributionDays.push({
        date: toIsoDate(cursor),
        contributionCount: count,
        contributionLevel: levelFromCount(count),
      });

      cursor.setUTCDate(cursor.getUTCDate() + 1);
      dayIdx += 1;
    }
    if (contributionDays.length > 0) {
      weeks.push({ contributionDays });
    }
  }

  return {
    isSample: true,
    fetchedAt: null,
    username,
    stats: {
      commits: 348,
      prs: 19,
      issues: 14,
      stars: 12,
      repos: 11,
      followers: 15,
    },
    calendar: {
      totalContributions,
      weeks,
    },
    languages: [
      { name: 'C#', size: 460000, color: '#178600' },
      { name: 'Java', size: 310000, color: '#b07219' },
      { name: 'JavaScript', size: 110000, color: '#f1e05a' },
      { name: 'HTML', size: 65000, color: '#e34c26' },
      { name: 'CSS', size: 45000, color: '#563d7c' },
      { name: 'TSQL', size: 30000, color: '#e38c00' },
    ],
    repos: {
      newproject: {
        name: 'NewProject',
        primaryLanguage: 'C#',
        primaryLanguageColor: '#178600',
        stargazerCount: 5,
        isEmpty: false,
      },
      binarysearchtreevisualizer: {
        name: 'BinarySearchTreeVisualizer',
        primaryLanguage: 'Java',
        primaryLanguageColor: '#b07219',
        stargazerCount: 3,
        isEmpty: false,
      },
      dsablog: {
        name: 'DSABlog',
        primaryLanguage: 'Java',
        primaryLanguageColor: '#b07219',
        stargazerCount: 4,
        isEmpty: false,
      },
      myportfolio: {
        name: 'MyPortfolio',
        primaryLanguage: null,
        primaryLanguageColor: null,
        stargazerCount: 0,
        isEmpty: true,
      },
    },
  };
}
