const { test } = require('node:test');
const assert = require('node:assert/strict');
const { servidorSnmpSchema } = require('../dist/validation/schemas');

const base = { ativo: false, host: '', porta_snmp: 161, intervalo_polling_seg: 30 };
test('servidor SNMP rejeita numeros que geram ciclos ou portas invalidas', () => {
  for (const n of [0, 9, 3601, 1e100, Infinity, NaN, 10.5]) {
    assert.equal(servidorSnmpSchema.safeParse({ ...base, intervalo_polling_seg: n }).success, false);
  }
  for (const n of [0, -1, 161.5, 65536, Infinity]) {
    assert.equal(servidorSnmpSchema.safeParse({ ...base, porta_snmp: n }).success, false);
  }
});
test('servidor SNMP bloqueia alvos locais e nivel desconhecido', () => {
  for (const host of ['127.0.0.1', '169.254.169.254', 'localhost', '224.0.0.1']) {
    assert.equal(servidorSnmpSchema.safeParse({ ...base, ativo: true, host }).success, false);
  }
  assert.equal(servidorSnmpSchema.safeParse({ ...base, snmp_nivel: 'invalid' }).success, false);
  assert.equal(servidorSnmpSchema.safeParse({ ...base, ativo: 'false' }).success, false);
});
test('servidor SNMP aceita desativar e manter segredos salvos em branco', () => {
  assert.equal(servidorSnmpSchema.safeParse({ ...base, comunidade: '', snmp_auth_senha: '', snmp_priv_senha: '' }).success, true);
});
test('servidor SNMP respeita allowlist e exige usuario v3', () => {
  const old = process.env.MONITOR_ALLOWED_CIDRS;
  try {
    process.env.MONITOR_ALLOWED_CIDRS = '10.20.0.0/24';
    const valid = { ...base, ativo: true, host: '10.20.0.10' };
    assert.equal(servidorSnmpSchema.safeParse(valid).success, true);
    assert.equal(servidorSnmpSchema.safeParse({ ...valid, host: '10.21.0.10' }).success, false);
    assert.equal(servidorSnmpSchema.safeParse({ ...valid, snmp_versao: 'v3' }).success, false);
    assert.equal(servidorSnmpSchema.safeParse({ ...valid, snmp_versao: 'v3', snmp_usuario: 'monitor' }).success, true);
  } finally {
    if (old === undefined) delete process.env.MONITOR_ALLOWED_CIDRS;
    else process.env.MONITOR_ALLOWED_CIDRS = old;
  }
});
