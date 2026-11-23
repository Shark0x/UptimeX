import { expect, test } from '@playwright/test';
import { APP_VERSION } from '../src/data/changelog';

const empresas = [
  { id: 1, nome: 'Backbone Norte', endereco: 'PoP Centro · Fortaleza', foto_url: null, total: 6, online: 3, offline: 3, degradados: 0, desconhecidos: 0, links_dedicados: 2, offline_desde: new Date(Date.now() - 86 * 60_000).toISOString() },
  { id: 2, nome: 'Hospital São Lucas', endereco: 'Aldeota · Fortaleza', foto_url: null, total: 5, online: 4, offline: 1, degradados: 0, desconhecidos: 0, links_dedicados: 1, offline_desde: new Date(Date.now() - 22 * 60_000).toISOString() },
  { id: 3, nome: 'Distribuidora Atlântico', endereco: 'Maracanaú · Ceará', foto_url: null, total: 4, online: 2, offline: 2, degradados: 0, desconhecidos: 0, links_dedicados: 1, offline_desde: new Date(Date.now() - 7 * 60_000).toISOString() },
  { id: 4, nome: 'Shopping Beira Mar', endereco: 'Meireles · Fortaleza', foto_url: null, total: 8, online: 6, offline: 0, degradados: 2, desconhecidos: 0, links_dedicados: 2, offline_desde: null },
  { id: 5, nome: 'Indústria Horizonte', endereco: 'Distrito Industrial', foto_url: null, total: 5, online: 4, offline: 0, degradados: 1, desconhecidos: 0, links_dedicados: 1, offline_desde: null },
  { id: 6, nome: 'Escritório Regional Sul', endereco: 'Messejana · Fortaleza', foto_url: null, total: 3, online: 0, offline: 0, degradados: 0, desconhecidos: 3, links_dedicados: 0, offline_desde: null },
  { id: 7, nome: 'Nova sede em implantação', endereco: 'Caucaia · Ceará', foto_url: null, total: 0, online: 0, offline: 0, degradados: 0, desconhecidos: 0, links_dedicados: 0, offline_desde: null },
  { id: 8, nome: 'Clínica Vida', endereco: 'Centro · Fortaleza', foto_url: null, total: 4, online: 4, offline: 0, degradados: 0, desconhecidos: 0, links_dedicados: 1, offline_desde: null },
  { id: 9, nome: 'Faculdade Integração', endereco: 'Benfica · Fortaleza', foto_url: null, total: 7, online: 7, offline: 0, degradados: 0, desconhecidos: 0, links_dedicados: 2, offline_desde: null },
  { id: 10, nome: 'Grupo Meridian', endereco: 'Papicu · Fortaleza', foto_url: null, total: 3, online: 3, offline: 0, degradados: 0, desconhecidos: 0, links_dedicados: 1, offline_desde: null },
  { id: 11, nome: 'Logística Nordeste', endereco: 'Eusébio · Ceará', foto_url: null, total: 5, online: 5, offline: 0, degradados: 0, desconhecidos: 0, links_dedicados: 1, offline_desde: null },
  { id: 12, nome: 'Prefeitura Municipal', endereco: 'Centro Administrativo', foto_url: null, total: 9, online: 9, offline: 0, degradados: 0, desconhecidos: 0, links_dedicados: 3, offline_desde: null },
];

test('visão macro prioriza incidentes e mantém o layout responsivo', async ({ page }, testInfo) => {
  const errosDoConsole: string[] = [];
  let chamadasResumo = 0;
  page.on('console', (mensagem) => {
    if (mensagem.type() === 'error') errosDoConsole.push(mensagem.text());
  });

  await page.route('**/api/auth/login', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ user: { id: 1, username: 'noc.visual', role: 'admin' } }),
    });
  });
  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ user: null }) });
  });
  await page.route('**/api/empresas/resumo-status', async (route) => {
    chamadasResumo++;
    // A primeira carga abastece o snapshot. A seguinte simula uma rede lenta:
    // a navegação deve continuar mostrando imediatamente o retrato anterior.
    if (chamadasResumo > 1) await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(empresas) });
  });
  await page.route('**/api/empresas', async (route) => {
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify([]) });
  });
  await page.route('**/socket.io/**', async (route) => {
    const headers = { 'access-control-allow-origin': 'http://127.0.0.1:5173', 'access-control-allow-credentials': 'true' };
    if (route.request().method() === 'POST') {
      await route.fulfill({ status: 200, headers, contentType: 'text/plain', body: 'ok' });
      return;
    }
    await route.fulfill({
      status: 200,
      headers,
      contentType: 'text/plain',
      body: '0{"sid":"e2e-socket","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}',
    });
  });

  await page.route('**/api/status', r => r.fulfill({ json: { backend: { ok: true, uptimeSeg: 100 }, db: { ok: true, latenciaMs: 2 }, servidor: null } }));
  await page.route('**/api/dashboard?*', r => r.fulfill({ json: null }));
  await page.addInitScript(v => localStorage.setItem('uptimex_novidades_vista', v), APP_VERSION);
  await page.goto('/macro');
  await page.locator('#login-usuario').fill('noc.visual');
  await page.locator('#login-senha').fill('teste-visual-seguro');
  const primeiroResumo = page.waitForResponse(r => r.url().includes('/api/empresas/resumo-status'));
  await page.getByRole('button', { name: 'Acessar a central' }).click();
  await primeiroResumo;
  await expect(page.getByRole('heading', { name: 'Centro de Comando', exact: true })).toBeVisible();
  await expect(page.getByText('Saúde da frota', { exact: true })).toBeVisible();
  await expect(page.getByText('Acabaram de cair', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Abrir Backbone Norte', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Menu de ações para Backbone Norte', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Abrir empresa', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  const abrirQuedas = page.getByRole('button', { name: 'Ver todas as empresas em queda', exact: true });
  await abrirQuedas.click();
  const quedas = page.getByRole('dialog', { name: 'Empresas em queda' });
  await expect(quedas).toBeVisible();
  await expect(quedas.getByRole('button')).toHaveCount(3);
  await expect(quedas.getByRole('button').first()).toContainText('Distribuidora Atlântico');
  await page.keyboard.press('Escape');
  await expect(quedas).not.toBeVisible();
  await page.getByTitle('Meu perfil', { exact: true }).click();
  const perfil = page.getByRole('menu', { name: 'Meu perfil', exact: true });
  await expect(perfil.getByRole('button', { name: 'Alterar senha', exact: true })).toBeVisible();
  const medidasPerfil = await perfil.evaluate(el => ({
    width: el.getBoundingClientRect().width,
    right: el.getBoundingClientRect().right,
    viewport: innerWidth,
    background: getComputedStyle(el).backgroundColor,
    avatarHeight: Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Trocar avatar'))?.getBoundingClientRect().height ?? 0,
  }));
  expect(medidasPerfil.width).toBeGreaterThanOrEqual(Math.min(320, medidasPerfil.viewport - 32));
  expect(medidasPerfil.right).toBeLessThanOrEqual(medidasPerfil.viewport);
  expect(medidasPerfil.background).not.toContain('rgba');
  expect(medidasPerfil.avatarHeight).toBeGreaterThanOrEqual(44);
  await page.screenshot({ path: testInfo.outputPath('perfil-legivel.png'), fullPage: true });
  await page.keyboard.press('Escape');
  await expect(perfil).not.toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('comando-empresas.png'), fullPage: true });
  await page.getByRole('button', { name: 'Frota', exact: true }).click();
  await expect(page.locator('.macro-company-card')).toHaveCount(12);
  const filtro = page.getByRole('group', { name: 'Filtrar por estado' });
  await filtro.getByRole('button', { name: /queda/i }).click();
  await expect(page.locator('.macro-company-card')).toHaveCount(3);
  await expect(page.locator('.macro-company-card').first()).toContainText('Backbone Norte');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('centro-operacao.png'), fullPage: true });
  expect(errosDoConsole).toEqual([]);
});
