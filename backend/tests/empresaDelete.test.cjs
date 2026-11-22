const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
require('express-async-errors');
const auth = require('../dist/middleware/auth');
const db = require('../dist/db/pool');
const audit = require('../dist/services/auditService');

test('exclusao de empresa registra auditoria sem FK para empresa removida', async () => {
  const original = { auth: auth.authMiddleware, query: db.pool.query, audit: audit.registrarAuditoria };
  auth.authMiddleware = (req, _res, next) => { req.user = { id: 1, username: 'test', role: 'admin', empresaIds: [] }; next(); };
  db.pool.query = async sql => { assert.match(sql, /^DELETE FROM empresas/); return [[], { rowCount: 1 }]; };
  let registered = false;
  audit.registrarAuditoria = async (_user, action, entity, id, _details, _ip, context) => {
    assert.equal(action, 'remover'); assert.equal(entity, 'empresa'); assert.equal(id, 42);
    assert.equal(context.empresaId, null, 'a empresa excluida nao pode ser referenciada por FK');
    registered = true;
  };
  const app = express();
  app.use('/empresas', require('../dist/routes/empresas').empresasRouter);
  app.use((err, _req, res, _next) => res.status(500).json({ erro: err.message }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/empresas/42`, { method: 'DELETE' });
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ok: true });
    assert.equal(registered, true);
  } finally {
    await new Promise(resolve => server.close(resolve));
    auth.authMiddleware = original.auth; db.pool.query = original.query; audit.registrarAuditoria = original.audit;
    await db.pool.end();
  }
});
