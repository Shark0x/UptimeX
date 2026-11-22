const { test } = require('node:test');
const assert = require('node:assert/strict');
const { inspect } = require('./check-commit-secrets.cjs');
test('blocks private environment files and keys, including nested paths', () => {
  for (const name of ['.env', 'backend/.env.local', '.env.production', 'cert.key', 'backups/data.sql']) {
    assert.ok(inspect(name, Buffer.from('')).includes('sensitive file'), name);
  }
});
test('allows example names but still scans their contents', () => {
  assert.deepEqual(inspect('backend/.env.example', Buffer.from('PASSWORD="your_password_here"')), []);
  assert.ok(inspect('.env.example', Buffer.from('PASSWORD="' + 'a9Z2b7Q4m8N1x6' + '"')).length);
});
test('detects token and private key formats without printing values', () => {
  assert.ok(inspect('config.txt', Buffer.from('ghp_' + 'a'.repeat(36))).includes('GitHub token'));
  assert.ok(inspect('config.txt', Buffer.from('-----BEGIN ' + 'PRIVATE KEY-----')).includes('private key'));
});
test('allows runtime shell references and generated secrets', () => {
  assert.deepEqual(inspect('setup.sh', Buffer.from('PASSWORD="$POSTGRES_APP_PASSWORD"\nPASSWORD="$(gerar_admin)"')), []);
});
