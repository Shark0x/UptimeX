import { expect, test } from '@playwright/test';

test('cria nó, recarrega a topologia e mostra erro de gravação sem perder o nome', async ({ page }) => {
  const nodes: object[] = [];
  let fail = false;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    let json: unknown = [];
    if (path === '/api/auth/me') json = { user: { id: 1, username: 'noc', role: 'admin' } };
    else if (path === '/api/empresas') json = [{ id: 7, nome: 'Empresa de teste' }];
    else if (path === '/api/topologia/empresa/7') json = { nodes, edges: [], viewport: null };
    else if (path === '/api/topologia/nodes' && route.request().method() === 'POST') {
      if (fail) return route.fulfill({ status: 500, json: { erro: 'Falha de gravação simulada' } });
      nodes.push({ ...route.request().postDataJSON(), id: 1 });
      return route.fulfill({ status: 201, json: { id: 1 } });
    }
    return route.fulfill({ json });
  });
  await page.goto('/empresas/7/topologia');
  const name = page.getByPlaceholder('ex: Roteador Borda');
  await name.fill('Roteador criado');
  await page.getByRole('button', { name: '+ Adicionar ao mapa' }).click();
  await expect(page.locator('.react-flow__node')).toContainText('Roteador criado');
  await expect(name).toHaveValue('');
  await page.reload();
  await expect(page.locator('.react-flow__node')).toContainText('Roteador criado');
  fail = true;
  await name.fill('Nome preservado');
  await page.getByRole('button', { name: '+ Adicionar ao mapa' }).click();
  await expect(page.getByText('Falha de gravação simulada', { exact: true })).toBeVisible();
  await expect(name).toHaveValue('Nome preservado');
  await expect(page.getByRole('button', { name: '+ Adicionar ao mapa' })).toBeEnabled();
  await expect(page.locator('.react-flow__node')).toHaveCount(1);
  expect(errors).toEqual([]);
});
