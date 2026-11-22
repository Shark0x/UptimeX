import { expect, test } from '@playwright/test';

test('página institucional pública carrega imagens e permite voltar ao login', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: null } }));
  await page.goto('/sobre');
  await expect(page.locator('#qs-titulo')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navegação da página' })).toBeVisible();
  const image = await page.request.get('/sobre/noc.jpg');
  expect(image.ok()).toBe(true);
  expect(image.headers()['content-type']).toContain('image/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Entrar na central', exact: true }).first().click();
  await expect(page.locator('#login-usuario')).toBeVisible();
  expect(errors).toEqual([]);
});
