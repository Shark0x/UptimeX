import { expect, test } from '@playwright/test';
import { APP_VERSION } from '../src/data/changelog';

const empresa = { id: 7, nome: 'Unidade com nome longo para testar o painel no celular', total: 1, online: 1, offline: 0, degradados: 0, desconhecidos: 0 };
const dispositivo = { id: 6, empresa_id: 7, nome: 'Borda principal', ip: '1.1.1.1', fabricante: 'generico', metodo_monitoramento: 'ping', porta_snmp: 161, intervalo_polling_seg: 30, status_atual: 'online', latencia_ms: 12, perda_pct: 0, ativo: true };

test.beforeEach(async ({ page }) => {
  await page.addInitScript(version => localStorage.setItem('uptimex_novidades_vista', version), APP_VERSION);
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    const json = path === '/api/auth/me' ? { user: { id: 1, username: 'noc', role: 'admin' } }
      : path === '/api/empresas' ? [empresa]
      : path === '/api/dispositivos/empresa/7' ? [dispositivo]
      : path.includes('/dashboard') ? null
      : path === '/api/status' ? { backend: { ok: true, uptimeSeg: 100 }, db: { ok: true, latenciaMs: 2 }, servidor: null }
      : [];
    return route.fulfill({ json });
  });
});

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test(`navegação e formulário SNMPv3 cabem em ${viewport.width}x${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/empresas/7/status');
    const edit = page.getByRole('button', { name: 'Editar Borda principal', exact: true });
    await expect(edit).toBeVisible();
    if (await page.evaluate(() => matchMedia('(pointer: coarse)').matches)) await expect(edit).toHaveCSS('opacity', '1');
    await edit.click();
    const dialog = page.getByRole('dialog', { name: 'Editar dispositivo' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Método de monitoramento').selectOption('snmp');
    await dialog.getByLabel('Versão SNMP').selectOption('v3');
    await expect(dialog.getByRole('button', { name: 'Salvar', exact: true })).toBeInViewport();
    await dialog.getByLabel('Senha priv').fill('exemplo-local');
    await expect(dialog.getByLabel('Senha priv')).toBeInViewport();
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Centro de Comando', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('cadastro mantém ações acessíveis com viewport reduzida e restaura o foco', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/empresas/7/status');
  const open = page.getByRole('button', { name: '+ Novo dispositivo', exact: true });
  await open.click();
  await page.setViewportSize({ width: 390, height: 390 });
  const dialog = page.getByRole('dialog', { name: 'Cadastrar dispositivo' });
  await expect(dialog.getByRole('button', { name: 'Iniciar monitoramento' })).toBeInViewport();
  await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
  await expect(open).toBeFocused();
});

test('radar cabe no celular e pode ser ocultado e reaberto', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/map/basemap/styles/dark', route => route.fulfill({ json: { version: 8, sources: {}, layers: [] } }));
  await page.goto('/mapa');
  const radar = page.locator('#mapa-tv-radar-empresas');
  await expect(radar).toBeVisible();
  await radar.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  const box = await radar.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.width).toBeGreaterThan(350);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  await page.getByRole('button', { name: 'Ocultar radar de empresas' }).click();
  await expect(radar).toHaveCount(0);
  await page.getByRole('button', { name: 'Mostrar empresas', exact: true }).click();
  await expect(radar).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('incidentes mantém uptime e duração visíveis com nomes longos', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.route('**/api/dashboard?*', route => route.fulfill({ json: {
    range: '30d', kpis: {}, quedasPorEmpresa: [], quedasNoTempo: [],
    rankingUptime: [{ empresaId: 7, nome: 'EDIFICIO CENTRO MEDICO DE IPATINGA COM NOME EXTREMAMENTE LONGO', uptimePct: 89.2, downtimeSeg: 36000 }],
    incidentesRecentes: [{ empresaId: 7, empresaNome: 'EDIFICIO CENTRO MEDICO DE IPATINGA COM NOME EXTREMAMENTE LONGO', dispositivo: 'Borda principal com descrição longa', inicio: new Date().toISOString(), emAndamento: true }],
  } }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Incidentes', exact: true }).click();
  await expect(page.getByText('89.2%', { exact: true })).toBeInViewport();
  await expect(page.getByText('10h fora', { exact: true })).toBeInViewport();
  const ranking = page.getByRole('heading', { name: 'Ranking de uptime' }).locator('..');
  expect(await ranking.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('dock desktop não tem rolagem nem indicador sobre o ícone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const dock = page.getByRole('navigation', { name: 'Views do centro de operação' });
  await expect(dock).toHaveCSS('overflow-x', 'visible');
  const active = dock.getByRole('button', { name: 'Comando', exact: true });
  const marker = active.locator('span[aria-hidden]');
  const buttonBox = await active.boundingBox(), markerBox = await marker.boundingBox();
  expect(markerBox!.x + markerBox!.width).toBeLessThanOrEqual(buttonBox!.x);
});
