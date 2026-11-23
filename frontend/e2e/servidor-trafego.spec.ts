import { expect, test } from '@playwright/test';

test('trafego SNMP do servidor mostra taxas, troca interface e aguarda base', async ({ page }, info) => {
  let aguardando = false;
  let falhou = false;
  const timestamp = Date.now();
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: { user: { id: 1, username: 'noc', role: 'admin' } } });
    if (path === '/api/status') return route.fulfill({ json: {
      backend: { ok: true, uptimeSeg: 600 }, db: { ok: true, latenciaMs: 2 },
      servidor: { id: 0, nome: 'Servidor de teste', ip: '192.0.2.10', status: falhou ? 'erro' : 'ok', atrasada: falhou,
        erro: falhou ? 'O agente SNMP nao respondeu. Confira as senhas.' : null,
        cpu_pct: 12, cpu_cores: 4, memoria_pct: 48, disco_pct: 35, sys_uptime_ticks: 100000,
        trafego_interfaces: [{ if_index: 1, nome: 'eth0', tipo: 6,
          entrada_bps: aguardando ? null : 12000000, saida_bps: aguardando ? null : 3000000,
          historico: Array.from({ length: 10 }, (_, i) => ({ timestamp: timestamp - (9-i)*30000, entrada_bps: i*1200000, saida_bps: i*300000 })) },
          { if_index: 2, nome: 'eth1', tipo: 6, entrada_bps: 0, saida_bps: 0, historico: [] }],
      },
    } });
    return route.fulfill({ json: path.includes('empresas') ? [] : null });
  });
  await page.goto('/');
  const trafego = page.getByRole('region', { name: 'Tráfego de rede do servidor' });
  await expect(trafego.getByText('12.00 Mbps', { exact: true })).toBeVisible();
  await expect(trafego.getByText('3.00 Mbps', { exact: true })).toBeVisible();
  await expect(trafego.getByRole('img', { name: /Tráfego de eth0/ })).toBeVisible();
  expect(await trafego.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath('servidor-trafego.png'), fullPage: true, animations: 'disabled' });
  await trafego.getByRole('combobox').selectOption('192.0.2.10:2');
  await expect(trafego.getByText('0 bps', { exact: true })).toHaveCount(2);
  aguardando = true;
  await page.reload();
  await expect(trafego.getByText('Aguardando duas coletas SNMP para calcular o tráfego.')).toBeVisible();
  falhou = true;
  await page.reload();
  await expect(page.getByText('Falha na coleta SNMP do servidor', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Centro de Comando', exact: true })).toBeVisible();
});
