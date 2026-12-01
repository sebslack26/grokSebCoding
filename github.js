const config = require('./config');

const { org, token } = config.github;

const gh = async (method, path, body) => {
  if (!token) throw new Error('GITHUB_TOKEN is not configured');
  const res = await fetch(`https://api.github.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (res.status === 404 && method === 'GET') return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${data.message || ''} ${JSON.stringify(data.errors || '')}`.trim());
  return data;
};

const safeName = (name) => {
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(name || '')) throw new Error('Invalid repo name');
  return name;
};

const repoPath = (repo) => `/repos/${org}/${safeName(repo)}`;

const listRepos = async () => {
  const repos = await gh('GET', `/orgs/${org}/repos?per_page=100&sort=updated`);
  return repos.map((r) => ({ name: r.name, description: r.description, default_branch: r.default_branch, url: r.html_url, private: r.private }));
};

const createRepo = async ({ name, description, private: isPrivate = true }) => {
  const repo = await gh('POST', `/orgs/${org}/repos`, { name: safeName(name), description, private: isPrivate, auto_init: true });
  return { name: repo.name, url: repo.html_url, default_branch: repo.default_branch };
};

const ensureBranch = async (repo, branch) => {
  if (await gh('GET', `${repoPath(repo)}/git/ref/heads/${encodeURIComponent(branch)}`)) return;
  const info = await gh('GET', repoPath(repo));
  const base = await gh('GET', `${repoPath(repo)}/git/ref/heads/${info.default_branch}`);
  await gh('POST', `${repoPath(repo)}/git/refs`, { ref: `refs/heads/${branch}`, sha: base.object.sha });
};

const commitFiles = async ({ repo, branch, message, files }) => {
  const info = await gh('GET', repoPath(repo));
  if (!info) throw new Error(`Repo ${org}/${repo} does not exist`);
  const target = branch || info.default_branch;
  if (target !== info.default_branch) await ensureBranch(repo, target);
  const committed = [];
  for (const file of files) {
    if (file.path.includes('..') || file.path.startsWith('/')) throw new Error(`Invalid path ${file.path}`);
    const encoded = file.path.split('/').map(encodeURIComponent).join('/');
    const existing = await gh('GET', `${repoPath(repo)}/contents/${encoded}?ref=${encodeURIComponent(target)}`);
    await gh('PUT', `${repoPath(repo)}/contents/${encoded}`, {
      message,
      branch: target,
      content: Buffer.from(file.content).toString('base64'),
      sha: existing?.sha,
    });
    committed.push(file.path);
  }
  return { repo: `${org}/${repo}`, branch: target, committed, url: `${info.html_url}/tree/${target}` };
};

const createPullRequest = async ({ repo, title, body, head, base }) => {
  const info = await gh('GET', repoPath(repo));
  const pr = await gh('POST', `${repoPath(repo)}/pulls`, { title, body, head, base: base || info.default_branch });
  return { number: pr.number, url: pr.html_url };
};

module.exports = { org, listRepos, createRepo, commitFiles, createPullRequest };
