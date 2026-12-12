import { expect, test, type Page } from '@playwright/test';

const medida = (page: Page, nome: string) => page.locator(`[data-medida="${nome}"]`);
const numero = async (page: Page, nome: string) =>
  Number((await medida(page, nome).innerText()).replace(' s', '').replace(',', '.'));
const botao = (page: Page, nome: string) => page.getByRole('button', { name: nome });
const placas = (page: Page) => page.locator('[data-placas]').getAttribute('data-placas').then(Number);
const mar = (page: Page) => page.locator('[data-mar]').getAttribute('data-mar').then(Number);
const salvo = (page: Page) => expect(page.locator('[data-salvamento="salvo"]')).toBeVisible();

/** Centro do planeta na tela de 1920 × 1080, com o painel à direita. */
const CENTRO = { x: (1920 - 356) / 2, y: 540 };

async function arrastar(page: Page, pontos: [number, number][]) {
  await page.mouse.move(CENTRO.x + pontos[0]![0], CENTRO.y + pontos[0]![1]);
  await page.mouse.down();
  for (const [x, y] of pontos.slice(1)) await page.mouse.move(CENTRO.x + x, CENTRO.y + y, { steps: 3 });
  await page.mouse.up();
}
const circulo = (raio: number, voltas = 1): [number, number][] =>
  Array.from({ length: 25 }, (_, i) => {
    const a = (voltas * 2 * Math.PI * i) / 24;
    return [raio * Math.cos(a), raio * Math.sin(a)];
  });

async function sortearTudo(page: Page) {
  await botao(page, 'Sortear placas').click();
  await expect.poll(() => placas(page)).toBeGreaterThan(5);
  await botao(page, 'Continentes').click();
  await botao(page, 'Sortear terras').click();
  await expect.poll(() => mar(page)).toBeLessThan(0.8);
  await botao(page, 'Relevo').click();
}
const gerado = (page: Page) =>
  expect(medida(page, 'completo')).not.toHaveText('–', { timeout: 15_000 });

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error') throw new Error(m.text()); });
  await page.goto('./');
});

test('nada é gerado sem pedir', async ({ page }) => {
  await page.waitForTimeout(500);
  expect(await placas(page)).toBe(0);
  await botao(page, 'Continentes').click();
  expect(await mar(page)).toBe(1);
  await botao(page, 'Relevo').click();
  await expect(botao(page, 'Gerar relevo e rios')).toBeDisabled();
});

test('desenha placas com o lápis, edita o movimento, junta e desfaz', async ({ page }) => {
  await arrastar(page, circulo(230, 0.85)); // a linha aberta é completada
  await expect.poll(() => placas(page)).toBe(2);
  await arrastar(page, [[-300, 0], [0, 10], [300, 0]]);
  await expect.poll(() => placas(page)).toBeGreaterThan(2);
  const total = await placas(page);
  await page.screenshot({ path: test.info().outputPath('placas.png') });

  await arrastar(page, [[-200, -300], [-195, -300]]);
  await expect(page.getByRole('alert')).toContainText('não separou');

  await page.getByRole('radio', { name: 'Movimento', exact: true }).check();
  await arrastar(page, [[0, -80], [0, -180]]);
  await expect(page.locator('label[for="velocidade"] output')).toContainText('cm/ano');
  await page.locator('#velocidade').fill('7.5');
  await expect(page.locator('label[for="velocidade"] output')).toHaveText('7,5 cm/ano');

  await page.getByRole('radio', { name: 'Juntar', exact: true }).check();
  await arrastar(page, [[0, -80], [0, 90]]);
  await expect.poll(() => placas(page)).toBe(total - 1);
  await botao(page, 'Desfazer').click();
  await expect.poll(() => placas(page)).toBe(total);
  await page.keyboard.press('Control+y');
  await expect.poll(() => placas(page)).toBe(total - 1);
});

test('pinta e apaga continentes, e avisa quando a água não combina', async ({ page }) => {
  await page.getByRole('radio', { name: 'Crosta única', exact: true }).check();
  await botao(page, 'Continentes').click();
  await arrastar(page, [[-150, -100], [150, 100]]);
  await expect.poll(() => mar(page)).toBeLessThan(0.99);
  const comTerra = await mar(page);
  await expect(page.locator('[data-aviso="agua"]')).toBeVisible();
  await botao(page, 'Ignorar').click();
  await expect(page.locator('[data-aviso="agua"]')).toBeHidden();

  await page.getByRole('radio', { name: 'Mar', exact: true }).check();
  await arrastar(page, [[-20, -20], [20, 20]]);
  await expect.poll(() => mar(page)).toBeGreaterThan(comTerra);
  await expect(page.locator('[data-aviso="agua"]')).toBeVisible();
  await botao(page, 'Ajustar a água').click();
  await expect(page.locator('[data-aviso="agua"]')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('continentes.png') });

  await botao(page, 'Relevo').click();
  await botao(page, 'Gerar relevo e rios').click();
  await gerado(page);
  await page.screenshot({ path: test.info().outputPath('crostaUnica.png') });
});

test('gera o relevo dentro das metas', async ({ page }, info) => {
  await sortearTudo(page);
  await page.getByText('Desempenho').click();
  // Maior intervalo em que a tela deixou de responder.
  await page.evaluate(() => {
    const w = window as unknown as { pior: number };
    w.pior = 0;
    let antes = performance.now();
    setInterval(() => { const t = performance.now(); w.pior = Math.max(w.pior, t - antes); antes = t; }, 5);
  });
  await botao(page, 'Gerar relevo e rios').click();
  await gerado(page);
  const trava = await page.evaluate(() => (window as unknown as { pior: number }).pior);
  await botao(page, 'Girar globo').click(); // parado, o globo não é redesenhado
  await page.waitForTimeout(3500);
  const r = {
    previa: await numero(page, 'previa'), completo: await numero(page, 'completo'),
    quadros: await numero(page, 'quadros'), trava: Math.round(trava),
    video: await medida(page, 'video').innerText(),
  };
  await page.getByText('Limites das placas').click();
  await page.waitForTimeout(2500);
  const comPlacas = await numero(page, 'quadros');
  await page.getByText('Limites das placas').click();
  console.log(JSON.stringify({ ...r, comPlacas }));
  await page.screenshot({ path: info.outputPath('relevo.png') });
  expect(r.previa).toBeLessThan(1);
  expect(r.completo).toBeLessThan(4);
  expect(r.trava).toBeLessThan(100);
  const meta = /intel/i.test(r.video) ? 30 : 58;
  expect(r.quadros).toBeGreaterThanOrEqual(meta);
  expect(comPlacas).toBeGreaterThanOrEqual(meta);
});

test('salva sozinho, reabre igual e começa outro sem perder o desfazer', async ({ page }) => {
  await sortearTudo(page);
  await botao(page, 'Gerar relevo e rios').click();
  await gerado(page);
  await page.waitForTimeout(600);
  await salvo(page);
  const resumo = await page.locator('[data-resumo]').innerText();

  await page.reload();
  await gerado(page); // o relevo não é salvo, é refeito
  expect(await page.locator('[data-resumo]').innerText()).toBe(resumo);

  await botao(page, 'Novo planeta').click();
  await botao(page, 'Começar novo').click();
  await expect.poll(() => placas(page)).toBe(0);
  await botao(page, 'Desfazer').click();
  await expect.poll(() => placas(page)).toBeGreaterThan(5);
});

test('cancelar interrompe, e mudar o desenho pede um relevo novo', async ({ page }) => {
  await sortearTudo(page);
  await botao(page, 'Gerar relevo e rios').click();
  await botao(page, 'Cancelar').click();
  await expect(botao(page, 'Gerar relevo e rios')).toBeVisible();
  await expect(medida(page, 'completo')).toHaveText('–');
  await botao(page, 'Gerar relevo e rios').click();
  await gerado(page);
  await page.getByText('Ilhas vulcânicas').click();
  await expect(page.locator('[data-aviso="mudou"]')).toBeVisible();
});
