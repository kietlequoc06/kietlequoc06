import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const OUTPUT_PATH = path.join(ROOT, 'profile', 'data', 'github.json');
const GRAPHQL_ENDPOINT = 'https://api.github.com/graphql';

async function graphql(token, query, variables = {}) {
  const res = await fetch(GRAPHQL_ENDPOINT, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'kietlequoc06-profile-cards',
    },
    body: JSON.stringify({ query, variables }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${body.slice(0, 300)}`);
  }

  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${json.errors.map((e) => e.message).join('; ')}`);
  }
  return json.data;
}

const USER_SUMMARY_QUERY = `
  query ($login: String!) {
    user(login: $login) {
      login
      followers {
        totalCount
      }
      pullRequests(states: [OPEN, CLOSED, MERGED]) {
        totalCount
      }
      issues(states: [OPEN, CLOSED]) {
        totalCount
      }
      contributionsCollection {
        contributionYears
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
              contributionLevel
            }
          }
        }
      }
    }
  }
`;

const REPOS_PAGE_QUERY = `
  query ($login: String!, $cursor: String) {
    user(login: $login) {
      repositories(
        first: 100
        after: $cursor
        ownerAffiliations: OWNER
        privacy: PUBLIC
        isFork: false
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        totalCount
        pageInfo {
          hasNextPage
          endCursor
        }
        nodes {
          name
          description
          url
          isEmpty
          stargazerCount
          primaryLanguage {
            name
            color
          }
          languages(first: 15, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
    }
  }
`;

async function fetchAllTimeCommits(token, login, years) {
  if (!years?.length) return 0;
  const fields = years
    .map((year) => {
      const from = `${year}-01-01T00:00:00Z`;
      const to = `${year}-12-31T23:59:59Z`;
      return `y${year}: contributionsCollection(from: "${from}", to: "${to}") { totalCommitContributions restrictedContributionsCount }`;
    })
    .join('\n');

  const query = `
    query ($login: String!) {
      user(login: $login) {
        ${fields}
      }
    }
  `;

  const data = await graphql(token, query, { login });
  let total = 0;
  for (const year of years) {
    const col = data.user?.[`y${year}`];
    if (col) {
      total += (col.totalCommitContributions || 0) + (col.restrictedContributionsCount || 0);
    }
  }
  return total;
}

async function fetchRepositories(token, login) {
  const nodes = [];
  let cursor = null;
  let totalCount = 0;

  while (true) {
    const data = await graphql(token, REPOS_PAGE_QUERY, { login, cursor });
    const connection = data.user?.repositories;
    if (!connection) break;
    totalCount = connection.totalCount;
    nodes.push(...(connection.nodes || []));
    if (!connection.pageInfo?.hasNextPage) break;
    cursor = connection.pageInfo.endCursor;
  }

  return { totalCount, nodes };
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.log('GITHUB_TOKEN is not set; skipping GitHub API fetch (cards will use sample data if no cached data exists).');
    process.exit(0);
  }

  const config = JSON.parse(await readFile(CONFIG_PATH, 'utf8'));
  const login = config.username;

  console.log(`Fetching public GitHub data for ${login}...`);
  const summaryData = await graphql(token, USER_SUMMARY_QUERY, { login });
  const user = summaryData.user;
  if (!user) {
    throw new Error(`GitHub user "${login}" not found.`);
  }

  const years = user.contributionsCollection.contributionYears || [];
  const [allTimeCommits, reposData] = await Promise.all([
    fetchAllTimeCommits(token, login, years),
    fetchRepositories(token, login),
  ]);

  let totalStars = 0;
  const languageMap = new Map();
  const projectRepos = {};

  for (const repo of reposData.nodes) {
    totalStars += repo.stargazerCount || 0;
    projectRepos[repo.name.toLowerCase()] = {
      name: repo.name,
      description: repo.description,
      url: repo.url,
      isEmpty: Boolean(repo.isEmpty),
      stargazerCount: repo.stargazerCount || 0,
      primaryLanguage: repo.primaryLanguage?.name || null,
      primaryLanguageColor: repo.primaryLanguage?.color || null,
    };

    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name || !edge.size) continue;
      const prev = languageMap.get(name) || {
        name,
        size: 0,
        color: edge.node.color || null,
      };
      prev.size += edge.size;
      if (!prev.color && edge.node.color) prev.color = edge.node.color;
      languageMap.set(name, prev);
    }
  }

  const languages = Array.from(languageMap.values()).sort((a, b) => b.size - a.size);
  const totalLangBytes = languages.reduce((sum, l) => sum + l.size, 0);
  const languagesWithPct = languages.map((l) => ({
    ...l,
    percentage: totalLangBytes > 0 ? Number(((l.size / totalLangBytes) * 100).toFixed(2)) : 0,
  }));

  const recentCommits =
    (user.contributionsCollection.totalCommitContributions || 0) +
    (user.contributionsCollection.restrictedContributionsCount || 0);

  const payload = {
    isSample: false,
    fetchedAt: new Date().toISOString(),
    username: user.login,
    stats: {
      commits: Math.max(allTimeCommits, recentCommits),
      prs: user.pullRequests?.totalCount ?? user.contributionsCollection.totalPullRequestContributions ?? 0,
      issues: user.issues?.totalCount ?? user.contributionsCollection.totalIssueContributions ?? 0,
      stars: totalStars,
      repos: reposData.totalCount,
      followers: user.followers?.totalCount ?? 0,
    },
    calendar: user.contributionsCollection.contributionCalendar,
    languages: languagesWithPct,
    repos: projectRepos,
  };

  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  console.log(`Saved GitHub data to ${path.relative(ROOT, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error('Failed to fetch GitHub data:', err.message);
  process.exit(1);
});
