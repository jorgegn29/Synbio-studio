const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const packageJsonPath = path.join(rootDir, 'package.json');
const changelogPath = path.join(rootDir, 'CHANGELOG.md');
const releaseNotesPath = path.join(rootDir, 'release-notes.md');
const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
const version = pkg.version;
const date = new Date().toISOString().slice(0, 10);
const versionHeader = `## [${version}] - ${date}`;

function runGit(args) {
  return execFileSync('git', args, {
    cwd: rootDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function getPreviousTag() {
  try {
    const tags = runGit(['tag', '--sort=-creatordate']).split(/\r?\n/).filter(Boolean);
    return tags.find((tag) => tag !== `v${version}` && tag !== version) || null;
  } catch (_) {
    return null;
  }
}

function collectCommits(fromTag) {
  const range = fromTag ? [`${fromTag}..HEAD`] : ['HEAD'];
  try {
    const output = runGit(['log', ...range, '--pretty=format:%s']);
    return output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  } catch (_) {
    return [];
  }
}

function classifyCommit(message) {
  const lower = message.toLowerCase();
  if (/^feat(\(|:)|add|nuevo|implement/i.test(message) || lower.includes('feature')) return 'Added';
  if (/^fix(\(|:)|bug|corrige|arregla/i.test(message) || lower.includes('fix')) return 'Fixed';
  if (/^perf(\(|:)|optimi/i.test(message) || lower.includes('performance')) return 'Changed';
  if (/^refactor(\(|:)|change|update|improve/i.test(message) || lower.includes('update')) return 'Changed';
  return 'Changed';
}

function buildSection(commits) {
  const buckets = { Added: [], Changed: [], Fixed: [] };
  commits.forEach((commit) => {
    buckets[classifyCommit(commit)].push(commit);
  });

  const lines = [versionHeader, ''];
  ['Added', 'Changed', 'Fixed'].forEach((bucket) => {
    if (!buckets[bucket].length) return;
    lines.push(`### ${bucket}`);
    buckets[bucket].forEach((entry) => lines.push(`- ${entry}`));
    lines.push('');
  });

  if (lines[lines.length - 1] === '') lines.pop();
  return `${lines.join('\n')}\n`;
}

const previousTag = getPreviousTag();
const commits = collectCommits(previousTag);
const section = buildSection(commits.length ? commits : ['Release maintenance and packaging updates']);

let changelog = '';
if (fs.existsSync(changelogPath)) {
  changelog = fs.readFileSync(changelogPath, 'utf8');
}

if (!changelog.includes(versionHeader)) {
  if (changelog.startsWith('# Changelog')) {
    const firstBreak = changelog.indexOf('\n\n');
    changelog = `${changelog.slice(0, firstBreak + 2)}${section}\n${changelog.slice(firstBreak + 2)}`;
  } else {
    changelog = `# Changelog\n\n${section}\n${changelog}`.trim() + '\n';
  }
  fs.writeFileSync(changelogPath, changelog, 'utf8');
}

const releaseNotes = section
  .split(/\r?\n/)
  .slice(1)
  .join('\n')
  .trim() + '\n';
fs.writeFileSync(releaseNotesPath, releaseNotes, 'utf8');

console.log(`Release notes generated for v${version}${previousTag ? ` from ${previousTag}` : ''}.`);
