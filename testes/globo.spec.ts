import { expect, test, type Page } from '@playwright/test';

const medida = (page: Page, nome: string) => page.locator(`[data-medida="${nome}"]`);
const numero = async (page: Page, nome: string) =>
  Number((await medida(page, nome).innerText()).replace(' s', '').replace(',', '.'));

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error') throw new Error(m.text()); });
  await page.goto('/');
});

test('nada é gerado sem pedir', async ({ page }) => {
  await expect(page.getByText('Escolha uma semente')).toBeVisible();
  await page.waitForTimeout(500);
  await expect(medida(page, 'previa')).toHaveText('–');
});

test('gera o planeta dentro das metas', async ({ page }, info) => {
  // Maior intervalo em que a tela deixou de responder.
  await page.evaluate(() => {
    const w = window as unknown as { pior: number };
    w.pior = 0;
    let antes = performance.now();
    setInterval(() => { const t = performance.now(); w.pior = Math.max(w.pior, t - antes); antes = t; }, 5);
  });
  await page.getByRole('button', { name: 'Gerar' }).click();
  await expect(medida(page, 'completo')).not.toHaveText('–', { timeout: 15_000 });
  const trava = await page.evaluate(() => (window as unknown as { pior: number }).pior);
  await page.waitForTimeout(3500);
  const r = {
    previa: await numero(page, 'previa'), completo: await numero(page, 'completo'),
    quadros: await numero(page, 'quadros'), trava: Math.round(trava),
    video: await page.locator('dd.longo').innerText(),
  };
  console.log(JSON.stringify(r));
  await page.screenshot({ path: info.outputPath('globo.png') });
  expect(r.previa).toBeLessThan(1);
  expect(r.completo).toBeLessThan(4);
  expect(r.trava).toBeLessThan(100);
  expect(r.quadros).toBeGreaterThanOrEqual(/intel/i.test(r.video) ? 30 : 58);
});

test('cancelar interrompe e permite gerar de novo', async ({ page }) => {
  await page.getByRole('button', { name: 'Gerar' }).click();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(medida(page, 'completo')).toHaveText('–');
  await page.getByRole('button', { name: 'Gerar' }).click();
  await expect(medida(page, 'completo')).not.toHaveText('–', { timeout: 15_000 });
});
