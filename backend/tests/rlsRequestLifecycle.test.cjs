const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const express = require('express');
const db = require('../dist/db/pool.js');
const sessions = require('../dist/services/sessionService.js');
const { authMiddleware } = require('../dist/middleware/auth.js');

test('POST autenticado continua após o corpo JSON ser completamente recebido', async () => {
  const originalConnect = db.appPool.connect;
  const originalSession = sessions.carregarSessao;
  const queries = [];
  let committed = false;
  let rejectCommit = false;
  let releases = 0;
  const client = new EventEmitter();
  client.query = async (sql) => {
    queries.push(sql);
    if (sql === 'COMMIT') {
      if (rejectCommit) throw new Error('commit-failure-test');
      await new Promise(resolve => setTimeout(resolve, 75));
      committed = true;
    }
    return { rows: [], rowCount: 0, command: 'SELECT', fields: [] };
  };
  client.release = () => releases++;
  db.appPool.connect = async () => client;
  sessions.carregarSessao = async () => ({ id: 1, username: 'test', role: 'admin', empresaIds: [] });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    // Node pode marcar IncomingMessage como destroyed após consumir o corpo,
    // mantendo a resposta/socket utilizável. Isso não é um aborto do cliente.
    assert.equal(req.complete, true);
    Object.defineProperty(req, 'destroyed', { value: true });
    next();
  });
  app.post('/nodes', authMiddleware, async (req, res) => {
    await db.pool.query('SELECT 1');
    res.status(201).json({ label: req.body.label });
  });
  app.use((err, _req, res, _next) => res.status(500).json({ erro: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/nodes`, {
      method: 'POST', headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'Roteador' }), signal: AbortSignal.timeout(3000),
    });
    assert.equal(response.status, 201);
    assert.equal(committed, true, 'não confirmar sucesso HTTP antes do COMMIT');
    assert.deepEqual(await response.json(), { label: 'Roteador' });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(queries.includes('BEGIN'));
    assert.ok(queries.includes('COMMIT'));
    assert.equal(releases, 1);
    rejectCommit = true;
    const failed = await fetch(`http://127.0.0.1:${server.address().port}/nodes`, {
      method: 'POST', headers: { Authorization: 'Bearer test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'Não confirmar' }), signal: AbortSignal.timeout(3000),
    });
    assert.equal(failed.status, 500, 'falha no COMMIT deve retornar erro, não 201');
    assert.deepEqual(await failed.json(), { erro: 'commit-failure-test' });
    assert.equal(releases, 2);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    db.appPool.connect = originalConnect;
    sessions.carregarSessao = originalSession;
    await db.pool.end();
  }
});
