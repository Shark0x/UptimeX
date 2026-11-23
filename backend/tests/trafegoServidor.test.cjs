const { test } = require('node:test');
const assert = require('node:assert/strict');
const { TrafegoServidor } = require('../dist/services/snmp/trafegoServidor');
function iface(overrides = {}) {
  return { ifIndex: 1, ifName: 'eth0', ifDescr: 'Ethernet', ifAlias: null, ifType: 6,
    capacidadeBps: 1e9, adminStatus: 1, operStatus: 1, larguraOctetos: 64,
    inOctets: 1000n, outOctets: 2000n, inErrors: null, outErrors: null, inDiscards: null, outDiscards: null, ...overrides };
}
const coleta = (interfaces, uptime = 100000) => ({ alcancavel: true, sysUptimeTicks: uptime, interfaces });
test('trafego usa deltas de octetos em bits/s e nao expoe contadores BigInt', () => {
  const t = new TrafegoServidor();
  assert.equal(t.atualizar(coleta([iface()]), 1000)[0].entrada_bps, null);
  const r = t.atualizar(coleta([iface({ inOctets: 11000n, outOctets: 22000n })], 101000), 11000);
  assert.equal(r[0].entrada_bps, 8000); assert.equal(r[0].saida_bps, 16000);
  assert.equal(r[0].historico.length, 2); assert.doesNotThrow(() => JSON.stringify(r));
});
test('nao soma bridges; ignora loopback e interfaces desligadas', () => {
  const t = new TrafegoServidor();
  const r = t.atualizar(coleta([iface(), iface({ ifIndex: 2, ifName: 'br0', ifType: 209 }), iface({ ifIndex: 3, ifType: 24 }), iface({ ifIndex: 4, operStatus: 2 })]), 1000);
  assert.equal(r.length, 2); assert.equal(r[0].nome, 'eth0'); assert.equal(r[1].nome, 'br0');
});
test('reinicio, troca de interface e falha nao geram picos ou zeros falsos', () => {
  const t = new TrafegoServidor();
  t.atualizar(coleta([iface()]), 1000);
  let r = t.atualizar(coleta([iface({ inOctets: 1n })], 10), 11000);
  assert.equal(r[0].entrada_bps, null); assert.equal(r[0].historico.length, 1);
  r = t.atualizar(coleta([iface({ ifName: 'ens0' })], 1010), 21000);
  assert.equal(r[0].entrada_bps, null);
  assert.deepEqual(t.atualizar({ alcancavel: false }, 22000), []);
  assert.equal(t.atualizar(coleta([iface()]), 31000)[0].entrada_bps, null);
  t.limpar(); assert.equal(t.atualizar(coleta([iface()]), 41000)[0].entrada_bps, null);
});
test('corrige wrap32 e limita memoria as ultimas 30 coletas', () => {
  const t = new TrafegoServidor();
  t.atualizar(coleta([iface({ larguraOctetos: 32, inOctets: 4294967290n })]), 1000);
  assert.equal(t.atualizar(coleta([iface({ larguraOctetos: 32, inOctets: 4n })], 101000), 11000)[0].entrada_bps, 8);
  let r;
  for(let i=2;i<40;i++) r=t.atualizar(coleta([iface({ larguraOctetos: 32, inOctets: BigInt(i*100) })], 100000+i*1000),1000+i*10000);
  assert.equal(r[0].historico.length,30);
});
