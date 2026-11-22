const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../dist/db/pool.js');
const crypto = require('../dist/security/secretCrypto.js');
const { carregarConfig, obterConfig } = require('../dist/services/configService.js');

test('segredo incompatível não interrompe as demais configurações nem altera o ciphertext', async () => {
  const query = db.workerQuery;
  const log = console.error;
  const key = process.env.DATA_ENCRYPTION_KEY;
  const warnings = [];
  try {
    process.env.DATA_ENCRYPTION_KEY = 'original-key-with-more-than-thirty-two-characters';
    const encrypted = crypto.criptografarSegredo('token-que-nao-pode-aparecer-no-log');
    process.env.DATA_ENCRYPTION_KEY = 'different-key-with-more-than-thirty-two-characters';
    db.workerQuery = async (sql) => {
      assert.ok(sql.startsWith('SELECT'), 'não sobrescrever segredo incompatível');
      return [[{ chave: 'telegram_bot_token', valor: encrypted }, { chave: 'alerta_atraso_seg', valor: '180' }]];
    };
    console.error = message => warnings.push(message);
    await carregarConfig();
    assert.equal(obterConfig('telegram_bot_token'), '');
    assert.equal(obterConfig('alerta_atraso_seg'), '180');
    assert.equal(warnings.length, 1);
    assert.ok(!warnings.join('').includes(encrypted));
    assert.ok(!warnings.join('').includes('token-que-nao-pode-aparecer-no-log'));
  } finally {
    db.workerQuery = query;
    console.error = log;
    if (key === undefined) delete process.env.DATA_ENCRYPTION_KEY;
    else process.env.DATA_ENCRYPTION_KEY = key;
    await db.pool.end();
  }
});
