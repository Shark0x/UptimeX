import { expect, test } from '@playwright/test';

test('mapa carrega worker e sprites relativos pelo proxy autenticado', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /worker failed|sprite|glyphs|import statement/i.test(message.text())) errors.push(message.text());
  });
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/me') return route.fulfill({ json: { user: { id: 1, username: 'noc', role: 'admin' } } });
    if (path === '/api/map/basemap/styles/dark') return route.fulfill({ json: {
      version: 8, sources: { points: { type: 'geojson', data: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [-51, -14] } }] } } }, sprite: '/api/map/basemap/sprites/test',
      layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#141a20' } }, { id: 'icons', type: 'symbol', source: 'points', layout: { 'icon-image': 'test' } }],
    } });
    if (path.startsWith('/api/map/basemap/sprites/test')) {
      if (path.endsWith('.json')) return route.fulfill({ json: { test: { x: 0, y: 0, width: 1, height: 1, pixelRatio: 1 } } });
      return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1ioAAAAASUVORK5CYII=', 'base64') });
    }
    return route.fulfill({ json: [] });
  });
  const worker = page.waitForResponse(response => response.url().includes('maplibre-gl-worker'));
  const sprite = page.waitForResponse(response => response.url().includes('/sprites/test') && response.url().includes('.json'), { timeout: 10000 });
  await page.goto('/mapa');
  expect((await worker).ok()).toBe(true);
  expect((await sprite).ok()).toBe(true);
  await expect(page.locator('.maplibregl-canvas')).toBeVisible();
  expect(errors).toEqual([]);
});
