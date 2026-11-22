// Inspect Git blobs, never the working copy; do not print matched values.
const { execFileSync } = require('node:child_process');
const git = (...args) => execFileSync('git', args, { maxBuffer: 128 * 1024 * 1024 });
const patterns = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----/],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['Telegram token', /\b\d{8,12}:[A-Za-z0-9_-]{35}\b/],
  ['credential in URL', /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s:/]+:([^\s@]+)@/i],
  ['literal credential', /(?:password|passwd|secret|api[_-]?key|access[_-]?token|bot[_-]?token)\s*[=:]\s*["']([^\s"'][^"'\r\n]{11,})["']/i],
];
const placeholder = /^(?:\$\{.*\}|<.*>|.*(?:example|placeholder|changeme|change-me|your[_-]|replace[_-]|test[_-]|process\.env|seu[_-]|sua[_-]|troque|senha[_-]|dummy).*)$/i;
function inspect(name, data) {
  const reasons = [];
  const base = name.split('/').at(-1);
  if ((/^\.env(?:\.|$)/i.test(base) && !/^\.env(?:\.[\w-]+)*\.example$/.test(base)) ||
      /\.(?:pem|key|p12|pfx|jks|sqlite3?|db|dump|sql\.gz)$/i.test(base) ||
      /^(?:id_rsa|id_ed25519|credentials|\.netrc|\.npmrc)$/i.test(base) ||
      /^(?:backend\/uploads\/|backups?\/)/i.test(name)) reasons.push('sensitive file');
  if (data.includes(0)) return reasons;
  for (const line of data.toString('utf8').split(/\r?\n/)) {
    for (const [label, regex] of patterns) {
      if (label === 'literal credential' && /\bPASSWORD\s+:'[a-z_][a-z0-9_]*'/i.test(line)) continue;
      const match = regex.exec(line);
      const reference = match && match[1] && (/^\$[A-Z_][A-Z0-9_]*$/i.test(match[1]) || /^\$\([^\r\n]*\)$/.test(match[1]));
      if (match && !reference && (!match[1] || !placeholder.test(match[1]))) reasons.push(label);
    }
  }
  return [...new Set(reasons)];
}
function main() {
  const all = process.argv.includes('--all');
  const names = git(...(all ? ['ls-files', '-z'] : ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'])).toString('utf8').split('\0').filter(Boolean);
  let blocked = false;
  for (const name of names) {
    const reasons = inspect(name, git('show', `:${name}`));
    if (reasons.length) { blocked = true; console.error(`${name}: ${reasons.join(', ')}`); }
  }
  if (blocked) { console.error('BLOCKED: remove sensitive data from the Git index. Matched values are never printed. See COMMIT_SECURITY.md.'); process.exitCode = 1; }
  else console.log(`Security check passed (${names.length} indexed files).`);
}
if (require.main === module) main();
module.exports = { inspect };
