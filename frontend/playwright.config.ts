import { defineConfig, devices } from '@playwright/test';
import { APP_VERSION } from './src/data/changelog';

export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  // Sequencial (1 worker): a suíte usa mapas WebGL (MapLibre) sobre o vite dev;
  // rodar vários Chromium em paralelo contra o mesmo dev server dá timeouts flaky
  // (os testes passam todos sozinhos). São poucos testes (~26s), não compensa paralelizar.
  fullyParallel: false,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:5173', localStorage: [{ name: 'uptimex_novidades_vista', value: APP_VERSION }] }] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  webServer: {
    // Vite efêmero só pros testes e2e (localhost, backend mockado) — não há mais
    // script `dev`/app em :5173. Serve pra dar à SPA um host durante os testes.
    command: 'npx vite --host 127.0.0.1 --port 5173',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] } },
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'mobile-chromium',
      use: { ...devices['Pixel 5'] },
    },
  ],
});
