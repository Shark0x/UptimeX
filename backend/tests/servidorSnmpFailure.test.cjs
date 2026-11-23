const { test } = require('node:test');
const assert = require('node:assert/strict');
const { erroCredencialSnmp } = require('../dist/services/snmp/credenciais');

test('v3 exige senhas de 8 caracteres conforme o nivel, sem incluir segredos no erro', () => {
  const base = { versao: 'v3', usuario: 'uptimex', nivel: 'authPriv' };
  assert.match(erroCredencialSnmp(base), /autenticacao/);
  assert.match(erroCredencialSnmp({ ...base, authSenha: 'test-auth-secret' }), /privacidade/);
  assert.equal(erroCredencialSnmp({ ...base, authSenha: 'test-auth-secret', privSenha: 'test-priv-secret' }), null);
  assert.equal(erroCredencialSnmp({ ...base, nivel: 'noAuthNoPriv' }), null);
  assert.equal(erroCredencialSnmp({ ...base, nivel: 'authNoPriv', authSenha: 'test-auth-secret' }), null);
  assert.match(erroCredencialSnmp({ versao: 'v2c', comunidade: '' }), /comunidade/);
});

test('falha da coleta preserva a ultima leitura somente do mesmo servidor', async () => {
  const config = require('../dist/services/configService');
  const collector = require('../dist/services/snmp/collector');
  const original = { config: config.obterConfig, collector: collector.coletarSnmp };
  const values = { srv_ativo: '1', srv_host: '192.0.2.10', srv_versao: 'v3', srv_usuario: 'uptimex', srv_nivel: 'authPriv' };
  let chamadas = 0;
  config.obterConfig = k => values[k] || '';
  collector.coletarSnmp = async () => { chamadas++; return { alcancavel: true, sysUptimeTicks: 100000, interfaces: [], recursos: { cpuPct: 12, cpuCores: 2, memoriaPct: 40, discoPct: 30 } }; };
  const { coletarServidorAgora } = require('../dist/services/snmp/servidorSistema');
  try {
    let r = await coletarServidorAgora();
    assert.equal(r.status, 'erro'); assert.match(r.erro, /autenticacao/); assert.equal(chamadas, 0);
    values.srv_auth_senha = 'test-auth-secret'; values.srv_priv_senha = 'test-priv-secret';
    r = await coletarServidorAgora(); assert.equal(r.cpu_pct, 12); assert.equal(r.status, 'ok');
    collector.coletarSnmp = async () => ({ alcancavel: false, erro: 'Request timed out' });
    r = await coletarServidorAgora(); assert.equal(r.cpu_pct, 12); assert.equal(r.atrasada, true); assert.equal(r.status, 'erro'); assert.match(r.erro, /UDP 161/);
    values.srv_host = '192.0.2.11';
    r = await coletarServidorAgora(); assert.equal(r.cpu_pct, null); assert.equal(r.ip, '192.0.2.11');
  } finally { config.obterConfig = original.config; collector.coletarSnmp = original.collector; await require('../dist/db/pool').pool.end(); }
});
