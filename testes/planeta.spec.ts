import { expect, test, type Page } from '@playwright/test';

const medida = (page: Page, nome: string) => page.locator(`[data-medida="${nome}"]`);
const numero = async (page: Page, nome: string) =>
  Number(((await medida(page, nome).textContent()) ?? '').replace(' s', '').replace(',', '.'));
const botao = (page: Page, nome: string) => page.getByRole('button', { name: nome });
/** Etapa no alto do painel. O nome inclui o número ou o "pronta". */
const aba = (page: Page, nome: string) => page.locator('nav button', { hasText: nome });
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
  await aba(page, 'Continentes').click();
  await botao(page, 'Sortear terras').click();
  await expect.poll(() => mar(page)).toBeLessThan(0.8);
  await aba(page, 'Relevo').click();
}
/** Do começo até o painel de um planeta ainda não confirmado. */
async function novoPlaneta(page: Page) {
  if (await botao(page, 'Criar estrela').isVisible()) await botao(page, 'Criar estrela').click();
  await botao(page, 'Criar planeta').click();
  await expect(page.locator('#distancia')).toBeVisible();
}
async function ateAsPlacas(page: Page) {
  await novoPlaneta(page);
  await botao(page, 'Criar planeta').click();
  await expect(botao(page, 'Sortear placas')).toBeVisible();
}
const naLista = (page: Page, nome: string) => page.locator('[data-planetas] button', { hasText: nome });
const planetas = (page: Page) => page.locator('[data-planetas]').getAttribute('data-planetas').then(Number);
async function abrirPlaneta(page: Page, nome = 'Planeta 1') {
  await naLista(page, nome).click();
  await botao(page, 'Abrir planeta').click();
}
const gerado = (page: Page) =>
  expect(medida(page, 'completo')).not.toHaveText('–', { timeout: 30_000 });

const exato = (page: Page, nome: string) => page.getByRole('button', { name: nome, exact: true });
const tela = (page: Page) => page.locator('canvas').first();
/** Passa o mouse pela galáxia, da esquerda para o centro, até achar um lugar do nível pedido, e clica. */
async function escolherLugar(page: Page, nivel: 'bom' | 'medio' | 'ruim' = 'bom') {
  await exato(page, 'Criar sistema').click();
  const caixa = (await tela(page).boundingBox())!;
  for (let x = caixa.x + 0.12 * caixa.width; x < caixa.x + 0.5 * caixa.width; x += 12) {
    await page.mouse.move(x, caixa.y + 0.55 * caixa.height);
    if (await page.locator(`[data-lugar="${nivel}"]`).isVisible()) {
      await page.mouse.click(x, caixa.y + 0.55 * caixa.height);
      await expect(exato(page, 'Continuar para a estrela')).toBeEnabled();
      return;
    }
  }
  throw new Error(`nenhum lugar ${nivel}`);
}
/** Da tela inicial até a estrela de um sistema novo, igual ao Sol. */
async function novaGalaxia(page: Page, tipo = 'espiral') {
  await exato(page, 'Novo').click();
  await page.locator(`[data-tipo="${tipo}"]`).click();
  await exato(page, 'Criar galáxia').click();
}
async function novoSistema(page: Page) {
  await escolherLugar(page);
  await exato(page, 'Continuar para a estrela').click();
  await exato(page, 'Usar o Sol').click();
  await expect(botao(page, 'Criar estrela')).toBeVisible();
}
/** Recarrega a página e volta ao sistema pela lista de galáxias. */
async function reabrir(page: Page, sistema = 'Sistema 1') {
  await page.reload();
  await exato(page, 'Carregar').click();
  await exato(page, 'Abrir').first().click();
  await page.locator('[data-sistemas] button', { hasText: sistema }).click();
  await exato(page, 'Abrir sistema').click();
}
const quadrosPorSegundo = (page: Page) => page.evaluate(() => new Promise<number>((pronto) => {
  let n = 0;
  const inicio = performance.now();
  const contar = (t: number) => { n++; if (t - inicio < 2000) requestAnimationFrame(contar); else pronto(Math.round((n * 1000) / (t - inicio))); };
  requestAnimationFrame(contar);
}));

test.beforeEach(async ({ page }, info) => {
  page.on('pageerror', (e) => { throw e; });
  page.on('console', (m) => { if (m.type() === 'error') throw new Error(m.text()); });
  await page.goto('./');
  if (info.titlePath.some((t) => t.startsWith('galáxia'))) return;
  await novaGalaxia(page);
  await novoSistema(page);
});

test('nada é gerado sem pedir', async ({ page }) => {
  await ateAsPlacas(page);
  await page.waitForTimeout(500);
  expect(await placas(page)).toBe(0);
  await aba(page, 'Continentes').click();
  expect(await mar(page)).toBe(1);
  await aba(page, 'Relevo').click();
  await expect(botao(page, 'Gerar planeta')).toBeDisabled();
});

test('desenha placas com o lápis, edita o movimento, junta e desfaz', async ({ page }) => {
  await ateAsPlacas(page);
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

test('desenha placas e continentes no mapa plano', async ({ page }) => {
  await ateAsPlacas(page);
  await botao(page, 'Ver mapa plano').click();
  await expect(botao(page, 'Girar globo')).toBeHidden();
  await expect(page.locator('.rodape')).toContainText('botão direito para mover o mapa');

  // Barra de escala: redonda, entre 48 e 120 px, e menor ao aproximar. Longe do equador, diz a latitude.
  const escala = page.locator('[data-escala]');
  const medir = async () => ({
    km: Number(await escala.getAttribute('data-escala')),
    px: await escala.locator('.barra').evaluate((e) => e.getBoundingClientRect().width),
  });
  await expect(escala).toBeVisible();
  const inteiro = await medir();
  expect(inteiro.px).toBeGreaterThanOrEqual(47);
  expect(inteiro.px).toBeLessThanOrEqual(121);
  expect(String(inteiro.km)).toMatch(/^[125]0*$/);
  await expect(escala).not.toContainText('latitude');
  await page.mouse.move(CENTRO.x, CENTRO.y - 250);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await medir()).km).toBeLessThan(inteiro.km);
  await expect(escala).toContainText(/na latitude \d+° N/);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 300);
  await expect.poll(async () => (await medir()).km).toBe(inteiro.km);

  // Uma linha de lado a lado do mapa segue um paralelo e separa o norte do sul.
  await arrastar(page, [[-760, -120], [-300, -110], [300, -130], [760, -120]]);
  await expect.poll(() => placas(page)).toBe(2);
  await arrastar(page, circulo(150).map(([x, y]) => [x - 250, y + 150] as [number, number]));
  await expect.poll(() => placas(page)).toBeGreaterThan(2);
  const total = await placas(page);

  // O botão direito move o mapa sem desenhar.
  await page.mouse.move(CENTRO.x, CENTRO.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(CENTRO.x + 300, CENTRO.y, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  expect(await placas(page)).toBe(total);

  await page.getByRole('radio', { name: 'Movimento', exact: true }).check();
  await arrastar(page, [[200, 200], [320, 200]]);
  await expect(page.locator('label[for="velocidade"] output')).toContainText('cm/ano');
  await page.screenshot({ path: test.info().outputPath('placas-no-mapa.png') });

  await aba(page, 'Continentes').click();
  await expect(botao(page, 'Ver globo')).toBeVisible();
  const antes = await mar(page);
  await arrastar(page, [[-400, 100], [-200, 150], [0, 100]]);
  await expect.poll(() => mar(page)).toBeLessThan(antes);
  await page.screenshot({ path: test.info().outputPath('continentes-no-mapa.png') });

  // Ajeitar as costas recorta as bordas sem mudar a área de terra; Desfazer volta.
  const pintado = await mar(page);
  await botao(page, 'Ajeitar as costas').click();
  await expect(botao(page, 'Desfazer')).toHaveAttribute('title', 'Desfazer: ajeitar as costas');
  expect(Math.abs((await mar(page)) - pintado)).toBeLessThan(0.002);
  await page.screenshot({ path: test.info().outputPath('costas-ajeitadas.png') });
  await botao(page, 'Desfazer').click();
  await expect(botao(page, 'Desfazer')).not.toHaveAttribute('title', 'Desfazer: ajeitar as costas');

  // A etapa Planeta mostra a prévia no globo, sem o botão do mapa.
  await aba(page, 'Planeta').click();
  await expect(botao(page, 'Ver globo')).toBeHidden();
  await expect(botao(page, 'Girar globo')).toBeVisible();
  await aba(page, 'Placas').click();
  await botao(page, 'Ver globo').click();
  await expect(botao(page, 'Ver mapa plano')).toBeVisible();
});

test('pinta e apaga continentes, e avisa quando a água não combina', async ({ page }) => {
  await ateAsPlacas(page);
  await page.getByRole('radio', { name: 'Crosta única', exact: true }).check();
  await aba(page, 'Continentes').click();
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

  await aba(page, 'Relevo').click();
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await page.screenshot({ path: test.info().outputPath('crostaUnica.png') });
});

test('gera o planeta dentro das metas', async ({ page }, info) => {
  await ateAsPlacas(page);
  await sortearTudo(page);
  await page.getByText('Desempenho').click();
  // Maior intervalo em que a tela deixou de responder.
  await page.evaluate(() => {
    const w = window as unknown as { pior: number };
    w.pior = 0;
    let antes = performance.now();
    setInterval(() => { const t = performance.now(); w.pior = Math.max(w.pior, t - antes); antes = t; }, 5);
  });
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  const trava = await page.evaluate(() => (window as unknown as { pior: number }).pior);
  await botao(page, 'Girar globo').click(); // parado, o globo não é redesenhado
  await page.waitForTimeout(3500);
  const r = {
    previa: await numero(page, 'previa'), relevo: await numero(page, 'relevo'), completo: await numero(page, 'completo'),
    quadros: await numero(page, 'quadros'), trava: Math.round(trava),
    video: await medida(page, 'video').innerText(),
  };
  await page.getByText('Limites das placas').click();
  await page.waitForTimeout(2500);
  const comPlacas = await numero(page, 'quadros');
  await page.getByText('Limites das placas').click();
  // Com o clima, a pior tela é a natural com neve; o aviso de quadros só aparece na etapa do relevo.
  await botao(page, 'Ver clima').click();
  await page.waitForTimeout(500);
  const comClima = await page.evaluate(() => new Promise<number>((pronto) => {
    let quadros = 0;
    const inicio = performance.now();
    const contar = (t: number) => { quadros++; if (t - inicio < 2000) requestAnimationFrame(contar); else pronto(Math.round((quadros * 1000) / (t - inicio))); };
    requestAnimationFrame(contar);
  }));
  console.log(JSON.stringify({ ...r, comPlacas, comClima }));
  await page.screenshot({ path: info.outputPath('relevo.png') });
  expect(r.previa).toBeLessThan(1);
  expect(r.completo).toBeLessThan(15);
  expect(r.trava).toBeLessThan(100);
  const meta = /intel/i.test(r.video) ? 30 : 58;
  expect(r.quadros).toBeGreaterThanOrEqual(meta);
  expect(comPlacas).toBeGreaterThanOrEqual(meta);
  expect(comClima).toBeGreaterThanOrEqual(meta);
});

// `LARGURA=8192` mede o tamanho maior, que leva mais tempo e não tem a meta de 30 s.
test('exporta o planeta com os mapas, o histórico e as imagens', async ({ page }, info) => {
  const grande = Number(process.env.LARGURA) > 2048;
  if (grande) test.setTimeout(400_000);
  await ateAsPlacas(page);
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await exato(page, 'Ajustes').click();
  // `LARGURA=1024 npx playwright test -g exporta` mede outro tamanho; sem nada, o maior.
  await page.getByLabel('Largura dos mapas em latitude e longitude').selectOption(process.env.LARGURA ?? '2048');
  await page.evaluate(() => {
    const w = window as unknown as { pior: number };
    w.pior = 0;
    let antes = performance.now();
    setInterval(() => { const t = performance.now(); w.pior = Math.max(w.pior, t - antes); antes = t; }, 5);
  });
  const inicio = Date.now(), espera = page.waitForEvent('download', { timeout: grande ? 300_000 : 120_000 });
  await exato(page, 'Exportar planeta').click();
  const baixado = await espera, segundos = (Date.now() - inicio) / 1000;
  const trava = await page.evaluate(() => (window as unknown as { pior: number }).pior);
  expect(baixado.suggestedFilename()).toMatch(/\.zip$/);
  const caminho = info.outputPath('planeta.zip');
  await baixado.saveAs(caminho);
  const { readFileSync } = await import('node:fs'), { unzipSync, strFromU8 } = await import('fflate');
  const arquivos = unzipSync(new Uint8Array(readFileSync(caminho)));
  const json = JSON.parse(strFromU8(arquivos['planeta.json']!)) as { arquivos: { caminho: string }[]; planeta: { raioKm: number }; estrelas: unknown[] };
  for (const a of json.arquivos) expect(arquivos[a.caminho], a.caminho).toBeDefined();
  expect(json.planeta.raioKm).toBe(6371);
  expect(json.estrelas.length).toBe(1);
  for (const nome of ['grade/altura.bin', 'latlon/solo.bin', 'grade/mensal/temperatura.bin', 'imagens/natural.png', 'imagens/mapaDeAltura.png', 'LEIA-ME.txt', 'latlon/agua.bin', 'latlon/declividade.bin', 'rios.json'])
    expect(arquivos[nome], nome).toBeDefined();
  // A imagem natural tem mar e terra: não é de uma cor só.
  const natural = arquivos['imagens/natural.png']!;
  const tamanho = readFileSync(caminho).byteLength / 1e6;
  console.log(JSON.stringify({ exportacao: segundos, trava: Math.round(trava), mb: Number(tamanho.toFixed(1)), arquivos: Object.keys(arquivos).length, natural: natural.byteLength }));
  expect(natural.byteLength).toBeGreaterThan(50_000);
  const largura = Number(process.env.LARGURA ?? 2048);
  for (const nome of Object.keys(arquivos).filter((a) => a.endsWith('.png'))) expect(Buffer.from(arquivos[nome]!).readUInt32BE(16), nome).toBe(largura);
  expect(arquivos['latlon/altura.bin']!.byteLength).toBe(2 * Math.min(largura, 2048) ** 2);
  expect(segundos).toBeLessThan(grande ? 180 : 30);
  // As imagens saem da placa de vídeo em faixas, uma por quadro; a montagem do arquivo roda fora da tela.
  expect(trava).toBeLessThan(200);
});

test('mostra minerais, rochas, gemas, solo, fertilidade e produtividade no globo antes de exportar', async ({ page }, info) => {
  test.setTimeout(120_000);
  await ateAsPlacas(page);
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await page.evaluate(() => {
    const w = window as unknown as { pior: number };
    w.pior = 0;
    let antes = performance.now();
    setInterval(() => { const t = performance.now(); w.pior = Math.max(w.pior, t - antes); antes = t; }, 5);
  });
  const inicio = Date.now();
  await aba(page, 'Recursos').click();
  await expect(page.locator('[data-mineral="ouro"]')).toBeVisible({ timeout: 60_000 });
  const segundos = (Date.now() - inicio) / 1000, trava = await page.evaluate(() => (window as unknown as { pior: number }).pior);
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('recursos-minerais.png') });

  // Trocar de mineral muda o globo; o lugar clicado lista o que há nele.
  await page.locator('[data-mineral="cobre"]').click();
  await expect(page.locator('[data-recurso="cobre"]')).toBeVisible();
  await page.mouse.click(CENTRO.x, CENTRO.y);
  await expect(page.locator('[data-ponto-recursos]')).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('recursos-cobre.png') });

  await page.getByRole('radio', { name: 'Rochas' }).check({ force: true });
  const partes = await page.locator('[data-legenda-rochas] li b').allTextContents();
  const soma = partes.reduce((t, p) => t + Number(p.replace('%', '').replace(',', '.')), 0);
  expect(soma).toBeGreaterThan(97);
  expect(soma).toBeLessThan(103);
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('recursos-rochas.png') });

  await page.getByRole('radio', { name: 'Gemas' }).check({ force: true });
  await page.locator('[data-gema="esmeralda"]').click();
  await expect(page.locator('[data-recurso="esmeralda"]')).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('recursos-gemas.png') });

  await page.getByRole('radio', { name: 'Fertilidade' }).check({ force: true });
  await expect(page.locator('[data-media="fertilidade"]')).toContainText('de 100');
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath('recursos-fertilidade.png') });
  await exato(page, 'Produtividade').click();
  await expect(page.locator('[data-media="produtividade"]')).toContainText('g/m²/ano');
  await exato(page, 'Solo').click();
  await expect(page.locator('[data-legenda-solos] li').first()).toBeVisible();
  await exato(page, 'Ver mapa plano').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('recursos-solo-mapa.png') });
  await exato(page, 'Ver globo').click();

  // Ao sair da aba, o globo volta à cor natural; ao voltar, os recursos já estão prontos.
  await aba(page, 'Clima').click();
  await aba(page, 'Recursos').click();
  await expect(page.locator('[data-legenda-solos]')).toBeVisible();
  console.log(JSON.stringify({ recursos: segundos, travaRecursos: Math.round(trava) }));
  expect(segundos).toBeLessThan(15);
  expect(trava).toBeLessThan(200);
});

test('salva sozinho, reabre igual e cria outro planeta sem mexer no primeiro', async ({ page }) => {
  await ateAsPlacas(page);
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await page.waitForTimeout(600);
  await salvo(page);
  const resumo = await page.locator('[data-resumo]').innerText();

  await reabrir(page);
  await abrirPlaneta(page);
  await gerado(page); // o relevo não é salvo, é refeito
  expect(await page.locator('[data-resumo]').innerText()).toBe(resumo);

  await botao(page, 'Ver sistema').click();
  await ateAsPlacas(page);
  expect(await placas(page)).toBe(0);
  await botao(page, 'Sortear placas').click();
  await expect.poll(() => placas(page)).toBeGreaterThan(5);
  await botao(page, 'Ver sistema').click();
  expect(await planetas(page)).toBe(2);
  await abrirPlaneta(page);
  await gerado(page);
  expect(await page.locator('[data-resumo]').innerText()).toBe(resumo);

  // A última ação foi no outro planeta: desfazer mostra qual.
  await botao(page, 'Desfazer').click();
  await expect(page.getByRole('heading', { name: 'Planeta 2' })).toBeVisible();
  await expect.poll(() => placas(page)).toBe(0);
});

test('cancelar interrompe, e mudar o desenho pede um relevo novo', async ({ page }) => {
  await ateAsPlacas(page);
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await botao(page, 'Cancelar').click();
  await expect(botao(page, 'Gerar planeta')).toBeVisible();
  await expect(medida(page, 'completo')).toHaveText('–');
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await page.getByText('Ilhas vulcânicas').click();
  await expect(page.locator('[data-aviso="mudou"]')).toBeVisible();
});

test('mostra as camadas do clima no globo e no mapa, e o clima do lugar clicado', async ({ page }, info) => {
  await ateAsPlacas(page);
  await sortearTudo(page);
  await aba(page, 'Clima').click();
  await expect(page.getByText('Gere o planeta na etapa Relevo')).toBeVisible();
  await aba(page, 'Relevo').click();
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await botao(page, 'Ver clima e biomas').click();

  /** Texto de um ponto, para comparar o globo com o mapa. */
  const ponto = page.locator('[data-ponto]');
  const clicar = (x: number, y: number) => page.mouse.click(CENTRO.x + x, CENTRO.y + y);
  await clicar(0, 0);
  await expect(ponto).toContainText('Chuva por ano');
  await botao(page, 'Ver mapa plano').click();
  await clicar(0, 0);
  const equador = await ponto.innerText();
  expect(equador).toMatch(/0° N, 0° L/);

  for (const nome of ['Natural', 'Altitude', 'Temperatura', 'Chuva', 'Ventos', 'Correntes', 'Climas', 'Biomas', 'Furacões']) {
    await page.getByRole('radio', { name: nome, exact: true }).check({ force: true });
    await page.waitForTimeout(450);
    await page.screenshot({ path: info.outputPath(`mapa-${nome}.png`) });
  }
  const soma = async () => (await page.locator('[data-legenda] b').allInnerTexts())
    .reduce((s, v) => s + (v.startsWith('<') ? 0.5 : parseFloat(v)), 0);
  await page.getByRole('radio', { name: 'Climas', exact: true }).check({ force: true });
  expect(Math.abs(await soma() - 100)).toBeLessThan(8); // cada linha é arredondada

  // O mês muda a cor do mapa, e a média do ano volta ao início.
  await page.getByRole('radio', { name: 'Temperatura', exact: true }).check({ force: true });
  const imagem = async () => { await page.waitForTimeout(600); return (await page.screenshot({ clip: { x: 100, y: 200, width: 1300, height: 700 } })).toString('base64'); };
  await page.locator('#mes').fill('0');
  const janeiro = await imagem();
  await page.locator('#mes').fill('6');
  expect(await imagem()).not.toBe(janeiro);
  await botao(page, 'Passar os meses').click();
  await expect(page.locator('[data-mes]')).not.toHaveText('Julho');
  await botao(page, 'Parar').click();

  // Arrastar move o mapa: o mesmo lugar da tela passa a ser outro lugar do planeta.
  await arrastar(page, [[0, 0], [-200, 0]]);
  expect(await ponto.innerText()).toBe(equador); // arrastar não escolhe outro lugar
  await clicar(0, 0);
  expect(await ponto.innerText()).not.toBe(equador);

  await page.getByRole('radio', { name: 'Natural', exact: true }).check({ force: true });
  await botao(page, 'Ver globo').click();
  await page.waitForTimeout(400);
  const comVida = await imagem();
  await page.getByText('Vegetação que o clima permite').click();
  expect(await imagem()).not.toBe(comVida);
});

const momento = (page: Page) => page.locator('[data-momento]').getAttribute('data-momento').then(Number);
const imagemDoGlobo = async (page: Page) =>
  (await page.screenshot({ clip: { x: 300, y: 100, width: 950, height: 900 } })).toString('base64');
/** Espera a geração pedida pela linha do tempo acabar. */
const refeito = async (page: Page) => {
  await aba(page, 'Relevo').click();
  await expect(botao(page, 'Ver clima e biomas')).toBeVisible({ timeout: 40_000 });
};

test('avança 500 milhões de anos, volta, edita o passado e reabre', async ({ page }, info) => {
  test.setTimeout(240_000);
  await ateAsPlacas(page);
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  const comeco = await page.locator('[data-resumo]').innerText();
  await aba(page, 'Tempo').click();
  expect(await momento(page)).toBe(0);
  await page.screenshot({ path: info.outputPath('tempo-0.png') });
  await page.evaluate(() => {
    const w = window as unknown as { pior: number };
    w.pior = 0;
    let antes = performance.now();
    setInterval(() => { const t = performance.now(); w.pior = Math.max(w.pior, t - antes); antes = t; }, 5);
  });
  await page.locator('#salto').selectOption('500');
  await botao(page, 'Avançar no tempo').click();
  await expect(medida(page, 'avanco')).toBeAttached({ timeout: 90_000 });
  const avanco = await numero(page, 'avanco'), trava = Math.round(await page.evaluate(() => (window as unknown as { pior: number }).pior));
  expect(await momento(page)).toBe(500);
  await refeito(page);
  console.log(JSON.stringify({ avancar500Ma: avanco, trava }));
  expect(avanco).toBeLessThan(40);
  const fim = await page.locator('[data-resumo]').innerText();
  expect(fim).not.toBe(comeco);
  await aba(page, 'Tempo').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('tempo-500.png') });

  // Fechar e abrir: o mesmo planeta, no mesmo momento.
  await page.waitForTimeout(600);
  await salvo(page);
  const tamanho = await page.evaluate(async () => Math.round(((await navigator.storage.estimate()).usage ?? 0) / 1e6));
  await reabrir(page);
  await abrirPlaneta(page);
  await refeito(page);
  expect(await page.locator('[data-resumo]').innerText()).toBe(fim);

  // Arrastar mostra os continentes andando; soltar leva até lá.
  await aba(page, 'Tempo').click();
  const espera = await page.evaluate(async () => {
    const c = document.querySelector<HTMLInputElement>('#momento')!, inicio = performance.now();
    c.value = '250';
    c.dispatchEvent(new Event('input', { bubbles: true }));
    while (document.querySelector('[data-momento]')!.getAttribute('data-momento') !== '250') await new Promise((r) => setTimeout(r, 5));
    return Math.round(performance.now() - inicio);
  });
  console.log(JSON.stringify({ abrirFotoMs: espera, bancoMB: tamanho }));
  await page.waitForTimeout(200);
  await page.screenshot({ path: info.outputPath('tempo-250-desenho.png') });
  await page.locator('#momento').dispatchEvent('change');
  await refeito(page);

  // Mudar o passado avisa. Recusar não muda nada; aceitar apaga o que vem depois.
  await aba(page, 'Continentes').click();
  const antes = await mar(page);
  await arrastar(page, [[-150, 0], [150, 0]]);
  await expect(page.getByRole('dialog')).toContainText('500 milhões');
  await page.screenshot({ path: info.outputPath('tempo-aviso.png') });
  await botao(page, 'Manter como está').click();
  expect(await mar(page)).toBe(antes);
  await page.locator('#tamanho').fill('4000');
  await arrastar(page, [[-200, 0], [200, 0]]);
  await botao(page, 'Mudar').click();
  expect(await mar(page)).not.toBe(antes);
  await aba(page, 'Tempo').click();
  await expect(page.locator('#momento')).toHaveAttribute('max', '250');
  await expect(page.locator('[data-aviso="refazer"]')).toBeVisible();
  await page.waitForTimeout(400);
  const editado = await imagemDoGlobo(page);
  await botao(page, 'Desfazer').click();
  await expect(page.locator('#momento')).toHaveAttribute('max', '500');
  await botao(page, 'Refazer').click();
  await page.waitForTimeout(400);
  expect(await imagemDoGlobo(page)).toBe(editado);

  await page.locator('#salto').selectOption('10');
  await botao(page, 'Avançar no tempo').click();
  await expect.poll(() => momento(page), { timeout: 20_000 }).toBe(260);
  await refeito(page);
  await aba(page, 'Tempo').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('tempo-260-editado.png') });

  // O começo continua igual ao que o usuário desenhou.
  await botao(page, 'Voltar ao começo').click();
  await refeito(page);
  expect(await page.locator('[data-resumo]').innerText()).toBe(comeco);
});

const retocado = (page: Page) => page.locator('[data-retoques]').getAttribute('data-retoques');
const ferramenta = (page: Page, nome: string) => page.getByRole('radio', { name: nome, exact: true }).check({ force: true });

test('God Mode: solta os limites e edita montanhas, rios e biomas no globo e no mapa', async ({ page }, info) => {
  test.setTimeout(300_000);
  await ateAsPlacas(page);
  // Sem God Mode, não há edição, e a massa para no limite físico.
  await expect(aba(page, 'Editar')).toHaveCount(0);
  await aba(page, 'Planeta').click();
  await levar(page, 'massa', 1000);
  await expect(page.locator('label[for="massa"] output')).toHaveText('8 × a Terra');
  await exato(page, 'Ajustes').click();
  await page.getByLabel('Ativar o God Mode').check();
  await exato(page, 'Fechar').click();
  await levar(page, 'massa', 1000);
  await expect(page.locator('label[for="massa"] output')).toHaveText('20 × a Terra');
  await exato(page, 'Usar a Terra').click();

  await aba(page, 'Placas').click();
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  const calculado = await page.locator('[data-resumo]').innerText();
  await aba(page, 'Editar').click();
  expect(await retocado(page)).toBe('000');

  // Montanha no globo: o planeta é refeito com ela.
  await page.locator('#tamanho-do-pincel').fill('3000');
  await page.locator('#forca').fill('5000');
  await arrastar(page, circulo(60));
  await refeito(page);
  // A medida fica num quadro fechado: o texto é lido sem aparecer.
  const tempo = Number((await medida(page, 'completo').textContent())!.replace(' s', '').replace(',', '.'));
  const montanha = await page.locator('[data-resumo]').innerText();
  expect(montanha).not.toBe(calculado);
  await aba(page, 'Editar').click();
  expect(await retocado(page)).toBe('100');
  await page.screenshot({ path: info.outputPath('deus-montanha.png') });

  // Bioma forçado e rio desenhado.
  await ferramenta(page, 'Bioma');
  await page.getByRole('combobox', { name: 'Bioma' }).selectOption({ label: 'Deserto quente' });
  await arrastar(page, circulo(40));
  await refeito(page);
  // Só o bioma mudou: o relevo e o clima ficam, e só a superfície é refeita.
  const soBioma = Number((await medida(page, 'completo').textContent())!.replace(' s', '').replace(',', '.'));
  expect(await page.locator('[data-resumo]').innerText()).toBe(montanha);
  await aba(page, 'Editar').click();
  expect(await retocado(page)).toBe('110');
  await ferramenta(page, 'Rio');
  await arrastar(page, [[-180, -60], [-90, -30], [0, 0], [90, 30], [180, 60]]);
  await refeito(page);
  await aba(page, 'Editar').click();
  expect(await retocado(page)).toBe('111');
  await page.screenshot({ path: info.outputPath('deus-rio-e-bioma.png') });

  // No mapa plano, o pincel também edita.
  await botao(page, 'Ver mapa plano').click();
  await ferramenta(page, 'Descer');
  await arrastar(page, [[-300, 100], [-200, 100]]);
  await refeito(page);
  const final = await page.locator('[data-resumo]').innerText();
  expect(final).not.toBe(montanha);
  await aba(page, 'Clima').click();
  await page.getByRole('radio', { name: 'Biomas', exact: true }).check({ force: true });
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('deus-mapa-biomas.png') });
  await botao(page, 'Ver globo').click();

  // Desfazer tira a última edição e refaz o planeta; Refazer a traz de volta.
  await botao(page, 'Desfazer').click();
  await refeito(page);
  expect(await page.locator('[data-resumo]').innerText()).not.toBe(final);
  await botao(page, 'Refazer').click();
  await refeito(page);
  expect(await page.locator('[data-resumo]').innerText()).toBe(final);

  // Fechar e abrir: as edições voltam iguais.
  await page.waitForTimeout(600);
  await salvo(page);
  await reabrir(page);
  await abrirPlaneta(page);
  await refeito(page);
  expect(await page.locator('[data-resumo]').innerText()).toBe(final);
  await aba(page, 'Editar').click();
  expect(await retocado(page)).toBe('111');

  // Mudar os continentes por baixo pergunta se as edições ficam.
  await aba(page, 'Continentes').click();
  await arrastar(page, [[-150, 0], [150, 0]]);
  await expect(page.getByRole('dialog')).toContainText('Manter as edições do God Mode?');
  await botao(page, 'Apagar as edições').click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await aba(page, 'Relevo').click();
  await expect(page.locator('[data-aviso="mudou"]')).toBeVisible();
  console.log(JSON.stringify({ refazerComEdicao: tempo, soBioma }));
  expect(tempo).toBeGreaterThan(0);
  expect(soBioma).toBeLessThan(3);
  expect(tempo).toBeLessThan(15);
});

test('cancelar o avanço guarda o que já foi feito, e a crosta única só envelhece', async ({ page }) => {
  await ateAsPlacas(page);
  await sortearTudo(page);
  await aba(page, 'Tempo').click();
  await page.locator('#salto').selectOption('500');
  await botao(page, 'Avançar no tempo').click();
  await expect.poll(() => page.locator('progress').first().getAttribute('value').then(Number), { timeout: 30_000 }).toBeGreaterThan(0.15);
  await botao(page, 'Cancelar').click();
  await expect.poll(() => momento(page), { timeout: 10_000 }).toBeGreaterThan(0);
  expect(await momento(page)).toBeLessThan(500);

  // Trocar o tipo de crosta vale desde o começo.
  await aba(page, 'Placas').click();
  await page.getByRole('radio', { name: 'Crosta única', exact: true }).check({ force: true });
  await botao(page, 'Mudar').click();
  await aba(page, 'Tempo').click();
  expect(await momento(page)).toBe(0);
  await page.locator('#salto').selectOption('1000');
  await botao(page, 'Avançar no tempo').click();
  await expect.poll(() => momento(page), { timeout: 30_000 }).toBe(1000);
  await expect(page.locator('[data-dados-do-tempo]')).toContainText('5,6 bilhões');
});

const nivel = (page: Page, nome: string) => page.locator(`[data-parecer="${nome}"]`).getAttribute('data-nivel');
const media = (page: Page) => page.locator('[data-media]').getAttribute('data-media').then(Number);
/** Leva um controle a uma posição de 0 a 1000. */
const levar = (page: Page, id: string, posicao: number) => page.locator(`#${id}`).fill(String(posicao));

test('cria uma estrela e um planeta earthlike do zero', async ({ page }, info) => {
  expect(await nivel(page, 'estrela')).toBe('bom'); // começa pelo Sol
  await page.screenshot({ path: info.outputPath('sol.png') });
  await levar(page, 'massa', 900);
  await expect.poll(() => nivel(page, 'estrela')).toBe('grave');
  await page.screenshot({ path: info.outputPath('estrela-azul.png') });
  await page.getByLabel('Só earthlike').check();
  await expect.poll(() => nivel(page, 'estrela')).not.toBe('grave');
  for (let i = 0; i < 4; i++) {
    await botao(page, 'Sortear estrela').click();
    expect(await nivel(page, 'estrela')).not.toBe('grave');
  }
  await levar(page, 'massa', 600);
  await novoPlaneta(page);

  for (let i = 0; i < 3; i++) {
    await botao(page, 'Sortear planeta').click();
    await expect(botao(page, 'Ajustar o CO₂')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(300);
    expect(await nivel(page, 'vida')).not.toBe('grave');
  }
  await page.screenshot({ path: info.outputPath('planeta-earthlike.png') });
  const estimada = await media(page);
  await botao(page, 'Criar planeta').click();
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await botao(page, 'Ver clima e biomas').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('earthlike.png') });
  await aba(page, 'Planeta').click();
  expect(Math.abs(await media(page) - estimada)).toBeLessThan(6); // o clima completo confirma a estimativa
  expect(await nivel(page, 'vida')).not.toBe('grave');

  // Tudo volta igual ao reabrir.
  const dados = await page.locator('[data-dados-do-planeta]').innerText();
  await salvo(page);
  await reabrir(page);
  await abrirPlaneta(page);
  await gerado(page);
  await aba(page, 'Planeta').click();
  expect(await page.locator('[data-dados-do-planeta]').innerText()).toBe(dados);
});

test('cria um planeta hostil, com avisos e sem impedimento', async ({ page }, info) => {
  await novoPlaneta(page);
  await expect.poll(() => nivel(page, 'vida')).toBe('bom');
  expect(await nivel(page, 'humanos')).toBe('bom');
  await page.screenshot({ path: info.outputPath('planeta-terra.png') });

  // Tempo entre mexer em um controle e a temperatura mudar.
  const espera = await page.evaluate(async () => {
    const c = document.querySelector<HTMLInputElement>('#distancia')!, tempos: number[] = [];
    const ler = () => document.querySelector('[data-media]')!.getAttribute('data-media');
    for (let i = 1; i <= 12; i++) {
      const antes = ler(), inicio = performance.now();
      c.value = String(426 + 4 * i);
      c.dispatchEvent(new Event('input', { bubbles: true }));
      while (ler() === antes && performance.now() - inicio < 2000) await new Promise((r) => setTimeout(r, 2));
      tempos.push(performance.now() - inicio);
    }
    return Math.round(tempos.sort((a, b) => a - b)[6]!);
  });
  console.log(JSON.stringify({ estimativaMs: espera }));
  expect(espera).toBeLessThan(150);

  await levar(page, 'distancia', 368);
  await levar(page, 'co2', 1000);
  await expect.poll(() => nivel(page, 'vida')).toBe('grave');
  expect(await nivel(page, 'humanos')).not.toBe('bom');
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('planeta-quente.png') });
  await botao(page, 'Criar planeta').click();
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await botao(page, 'Ver clima e biomas').click();
  await expect(page.locator('[data-aviso="vapor"]')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('hostil.png') });

  // Mudar o planeta pede outro cálculo; desfazer traz o de antes.
  await aba(page, 'Planeta').click();
  await botao(page, 'Usar a Terra').click();
  await aba(page, 'Relevo').click();
  await expect(page.locator('[data-aviso="mudou"]')).toBeVisible();
  await botao(page, 'Desfazer').click();
  await expect(page.locator('[data-aviso="mudou"]')).toBeHidden();

  // Face travada: sem controle de mês.
  await aba(page, 'Planeta').click();
  await botao(page, 'Usar a Terra').click();
  await page.getByRole('radio', { name: 'Face fixa', exact: true }).check();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('planeta-travado.png') });
  await aba(page, 'Relevo').click();
  await botao(page, 'Gerar planeta').click();
  await expect(page.locator('[data-aviso="mudou"]')).toBeHidden({ timeout: 30_000 });
  await expect(botao(page, 'Ver clima e biomas')).toBeVisible({ timeout: 30_000 });
  await botao(page, 'Ver clima e biomas').click();
  await page.getByRole('radio', { name: 'Temperatura', exact: true }).check({ force: true });
  await expect(page.locator('#mes')).toBeHidden();
  await botao(page, 'Ver mapa plano').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('travado.png') });
});

const passou = (page: Page) => page.locator('[data-passou]').getAttribute('data-passou').then(Number);
/** Posição de uma distância no controle, que é logarítmico, de 0,01 a 500 UA. */
const distancia = (ua: number) => Math.round((1000 * Math.log(ua / 0.01)) / Math.log(50_000));

test('monta um sistema estável, com órbitas, escala real, nomes e exclusão', async ({ page }, info) => {
  test.setTimeout(120_000);
  await botao(page, 'Criar estrela').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('sistema-vazio.png') });
  for (let i = 0; i < 6; i++) {
    await botao(page, 'Criar planeta').click();
    if (i) await botao(page, 'Sortear planeta').click();
    await expect(page.locator('[data-aviso="orbita"]')).toBeHidden();
    await botao(page, 'Criar planeta').click();
    await botao(page, 'Ver sistema').click();
  }
  expect(await planetas(page)).toBe(6);
  await expect(page.locator('[data-problema]')).toHaveCount(0);

  const antes = await passou(page);
  await expect.poll(() => passou(page)).toBeGreaterThan(antes);
  await page.waitForTimeout(600);
  await page.screenshot({ path: info.outputPath('sistema.png') });
  const quadros = await page.evaluate(() => new Promise<number>((pronto) => {
    let n = 0;
    const inicio = performance.now();
    const contar = (t: number) => { n++; if (t - inicio < 2000) requestAnimationFrame(contar); else pronto(Math.round((n * 1000) / (t - inicio))); };
    requestAnimationFrame(contar);
  }));
  console.log(JSON.stringify({ quadrosDoSistema: quadros }));
  expect(quadros).toBeGreaterThanOrEqual(30);
  await botao(page, 'Pausar').click();
  await page.waitForTimeout(300);
  const parado = await passou(page);
  await page.waitForTimeout(600);
  expect(await passou(page)).toBe(parado);

  await naLista(page, 'Planeta 1').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('sistema-escolhido.png') });
  await page.getByRole('radio', { name: 'Real', exact: true }).check({ force: true });
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('sistema-real.png') });
  await page.mouse.move(CENTRO.x, CENTRO.y);
  for (let i = 0; i < 60; i++) await page.mouse.wheel(0, -400);
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('sistema-real-perto.png') });

  await page.locator('#nome').fill('Azul');
  await page.locator('#nome').press('Enter');
  await expect(naLista(page, 'Azul')).toBeVisible();
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await expect.poll(() => planetas(page)).toBe(5);
  await botao(page, 'Desfazer').click();
  await expect.poll(() => planetas(page)).toBe(6);
  await page.waitForTimeout(600);
  await salvo(page);
  await reabrir(page);
  await expect(naLista(page, 'Azul')).toBeVisible();
  expect(await planetas(page)).toBe(6);
});

test('um sistema instável termina em colisão, e Desfazer e Corrigir consertam', async ({ page }, info) => {
  await ateAsPlacas(page);
  await sortearTudo(page);
  await botao(page, 'Ver sistema').click();
  await novoPlaneta(page);
  await levar(page, 'distancia', distancia(1.03));
  await expect(page.locator('[data-aviso="orbita"]')).toContainText('Planeta 1');
  await page.screenshot({ path: info.outputPath('instavel-painel.png') });
  await botao(page, 'Criar planeta').click();
  await expect(page.getByRole('dialog')).toContainText('Órbita instável');
  await page.screenshot({ path: info.outputPath('instavel-dialogo.png') });
  await botao(page, 'Criar mesmo assim').click();

  await expect(page.locator('[data-simulacao="filme"]')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('colisao-filme.png') });
  await expect(page.locator('[data-noticia="colisao"]')).toBeVisible({ timeout: 40_000 });
  await page.screenshot({ path: info.outputPath('colisao-fim.png') });
  expect(await planetas(page)).toBe(1);
  await abrirPlaneta(page, 'Planeta');
  await aba(page, 'Placas').click();
  expect(await placas(page)).toBe(0);
  await botao(page, 'Ver sistema').click();

  await page.getByRole('banner').getByRole('button', { name: 'Desfazer' }).click();
  await expect.poll(() => planetas(page)).toBe(2);
  await expect(page.locator('[data-problema="perto"], [data-problema="cruzam"]')).toBeVisible();
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath('instavel-sistema.png') });
  await botao(page, 'mover Planeta 2').click();
  await expect(page.locator('[data-problema]')).toHaveCount(0);
  await abrirPlaneta(page);
  await aba(page, 'Placas').click();
  expect(await placas(page)).toBeGreaterThan(5); // o desenho voltou inteiro
});

test('com planetas, a estrela só muda depois de dois avisos', async ({ page }, info) => {
  await ateAsPlacas(page);
  await botao(page, 'Ver sistema').click();
  await botao(page, 'Ver estrela').click();
  await expect(page.locator('#massa')).toBeDisabled();
  await expect(botao(page, 'Sortear estrela')).toBeDisabled();
  await page.screenshot({ path: info.outputPath('estrela-bloqueada.png') });
  await botao(page, 'Desbloquear a edição').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.locator('#massa')).toBeDisabled();
  await botao(page, 'Desbloquear a edição').click();
  await expect(page.getByRole('dialog')).toContainText('Planeta 1');
  await page.getByRole('dialog').getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByRole('dialog')).toContainText('Tem certeza');
  await page.getByRole('dialog').getByRole('button', { name: 'Desbloquear' }).click();
  await expect(page.locator('#massa')).toBeEnabled();
  await levar(page, 'massa', 600);
  await botao(page, 'Ver sistema').click();
  await botao(page, 'Ver estrela').click();
  await expect(page.locator('#massa')).toBeDisabled(); // sair da tela bloqueia de novo
});

test('o tempo é do sistema inteiro, e cada planeta o alcança ao ser aberto', async ({ page }, info) => {
  test.setTimeout(180_000);
  await ateAsPlacas(page);
  await sortearTudo(page);
  await botao(page, 'Gerar planeta').click();
  await gerado(page);
  await botao(page, 'Ver sistema').click();
  await ateAsPlacas(page);
  await botao(page, 'Ver sistema').click();

  await page.locator('#salto-do-sistema').selectOption('50');
  await botao(page, 'Avançar no tempo').click();
  await expect(page.locator('[data-momento-do-sistema="50"]')).toBeVisible();
  // O que já tinha sido gerado avança sozinho; o que não tem desenho só avisa.
  await abrirPlaneta(page);
  await aba(page, 'Tempo').click();
  await expect.poll(() => momento(page), { timeout: 60_000 }).toBe(50);
  await refeito(page);
  await botao(page, 'Ver sistema').click();
  await abrirPlaneta(page, 'Planeta 2');
  await sortearTudo(page);
  await aba(page, 'Tempo').click();
  await expect(page.locator('[data-aviso="atrasado"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath('atrasado.png') });
  await page.locator('[data-aviso="atrasado"] button').click();
  await expect.poll(() => momento(page), { timeout: 60_000 }).toBe(50);
  await botao(page, 'Ver sistema').click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('sistema-50.png') });
  await page.locator('#momento-do-sistema').fill('0');
  await expect(page.locator('[data-momento-do-sistema="0"]')).toBeVisible();
  await abrirPlaneta(page);
  await aba(page, 'Tempo').click();
  await expect.poll(() => momento(page)).toBe(0);
});

const dado = (page: Page, nome: string) => page.locator(`[data-${nome}]`).first().getAttribute(`data-${nome}`);
const tipo = (page: Page, nome: string) => page.getByRole('radio', { name: nome, exact: true }).check({ force: true });

test('cria um gigante gasoso com satélites e anéis, e um planeta anão', async ({ page }, info) => {
  test.setTimeout(120_000);
  await novoPlaneta(page);
  await tipo(page, 'Gasoso');
  await botao(page, 'Usar Júpiter').click();
  await levar(page, 'distancia', distancia(5.2));
  await expect.poll(() => dado(page, 'classe')).toBe('amonia');
  expect(Number(await dado(page, 'faixas'))).toBeGreaterThan(8);
  await expect(page.locator('[data-parecer="vida"]')).toHaveAttribute('data-nivel', 'grave');
  await botao(page, 'Criar planeta').click();
  await expect(page.getByText('Tipo: Gasoso')).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('gasoso.png') });

  // Satélite pequeno (como Io): começa no lugar certo e mostra o calor de maré.
  await botao(page, 'Adicionar satélite').click();
  await expect(page.locator('[data-satelite-de="Planeta 1"]')).toBeVisible();
  await expect(page.locator('[data-aviso="orbita"]')).toBeHidden();
  await botao(page, 'Criar satélite').click();
  await expect(page.locator('[data-mare]')).toBeVisible();
  await botao(page, 'Ver Planeta 1').click();
  await expect(page.locator('[data-satelites="1"]')).toBeVisible();

  await botao(page, 'Adicionar anéis').click();
  await expect(page.locator('#anel-externo')).toBeVisible();
  await levar(page, 'anel-externo', 966); // 3,9 raios
  await expect(page.locator('[data-aviso="aneis"]')).toBeVisible();
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('gasoso-aneis.png') });

  await botao(page, 'Ver sistema').click();
  await expect(page.locator('[data-lua]')).toHaveCount(1);
  await page.waitForTimeout(600);
  await page.screenshot({ path: info.outputPath('sistema-aneis-e-estrela.png') });
  await naLista(page, 'Planeta 1').first().click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('sistema-com-luas.png') });
  const quadros = await quadrosPorSegundo(page);
  console.log(JSON.stringify({ quadrosComSatelitesEAneis: quadros }));
  expect(quadros).toBeGreaterThanOrEqual(30);

  // Planeta anão, longe: fica redondo e sem clima.
  await novoPlaneta(page);
  await tipo(page, 'Anão');
  await botao(page, 'Usar Plutão').click();
  await levar(page, 'distancia', distancia(39));
  await expect.poll(() => dado(page, 'forma')).toBe('redondo');
  await botao(page, 'Criar planeta').click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('anao.png') });
  await botao(page, 'Ver sistema').click();
  expect(await planetas(page)).toBe(2);

  await page.waitForTimeout(600);
  await salvo(page);
  await reabrir(page);
  expect(await planetas(page)).toBe(2);
  await expect(page.locator('[data-lua]')).toHaveCount(1);
});

test('cinturões, cometas e marés', async ({ page }, info) => {
  test.setTimeout(120_000);
  await ateAsPlacas(page);
  await botao(page, 'Ver sistema').click();

  // O cinturão nasce no lugar do principal, longe da Terra, e Corrigir o tira de perto dela.
  await botao(page, 'Adicionar cinturão').click();
  await expect(page.locator('[data-cinturoes="1"]')).toBeVisible();
  await expect(page.locator('[data-aviso-pequeno]')).toHaveCount(0);
  const posicao = (ua: number, [a, b]: [number, number]) => Math.round((1000 * Math.log(ua / a)) / Math.log(b / a));
  await levar(page, 'cinturao-interno', posicao(0.8, [0.03, 500]));
  await expect(page.locator('[data-aviso-pequeno="espalha"]')).toContainText('Planeta 1');
  await botao(page, 'Encolher para a parte livre').click();
  await expect(page.locator('[data-aviso-pequeno]')).toHaveCount(0);

  // O primeiro cometa é como o Halley: tem cauda e cruza a órbita da Terra.
  await botao(page, 'Adicionar cometa').click();
  await expect(page.locator('[data-cometas="1"]')).toBeVisible();
  await expect(page.locator('[data-cauda="sim"]')).toBeVisible();
  await expect(page.locator('[data-aviso-pequeno="cruza"]')).toContainText('Planeta 1');
  await botao(page, 'Pausar').click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: info.outputPath('cinturao-e-cometa.png') });
  await botao(page, 'Continuar').click();
  const quadros = await quadrosPorSegundo(page);
  console.log(JSON.stringify({ quadrosComCinturaoECometa: quadros }));
  expect(quadros).toBeGreaterThanOrEqual(30);
  await levar(page, 'cometa-periastro', posicao(40, [0.005, 100]));
  await expect(page.locator('[data-cauda="nao"]')).toBeVisible();
  await botao(page, 'Desfazer').first().click();
  await expect(page.locator('[data-cauda="sim"]')).toBeVisible();

  // Marés: só o Sol, e depois um satélite perto.
  await abrirPlaneta(page);
  await aba(page, 'Planeta').click();
  expect(Number(await dado(page, 'mares'))).toBeCloseTo(0.16, 1);
  await botao(page, 'Adicionar satélite').click();
  await botao(page, 'Criar satélite').click();
  await botao(page, 'Ver Planeta 1').click();
  await aba(page, 'Planeta').click();
  await expect.poll(async () => Number(await dado(page, 'mares'))).toBeGreaterThan(1);
  await expect(page.locator('[data-partes-da-mare]')).toContainText('Planeta 1 I');

  await page.waitForTimeout(600);
  await salvo(page);
  await reabrir(page);
  await expect(page.locator('[data-cinturoes="1"]')).toBeVisible();
  await expect(page.locator('[data-cometas="1"]')).toBeVisible();
});

test('duas e três estrelas, anã branca e buraco negro', async ({ page }, info) => {
  test.setTimeout(120_000);
  const companheira = (letra: string) => page.locator(`[data-companheira="${letra}"]`);
  const tipoDela = (letra: string, nome: string) => companheira(letra).getByRole('radio', { name: nome, exact: true }).check({ force: true });

  // Uma companheira tão perto e tão alongada que encosta: aviso grave, e o Corrigir a afasta.
  await botao(page, 'Adicionar estrela').click();
  await expect(companheira('B')).toBeVisible();
  await levar(page, 'alongamento-B', 1000);
  await levar(page, 'distancia-B', 0);
  await expect(companheira('B').locator('[data-aviso-estrelas="tocam"]')).toBeVisible();
  await companheira('B').getByRole('button', { name: 'Afastar até ficar estável' }).click();
  // Sem o grave; perto assim, as duas ainda trocam matéria, e isso fica como aviso.
  await expect(companheira('B').locator('[data-aviso-estrelas="tocam"]')).toHaveCount(0);
  await expect(companheira('B').locator('[data-aviso-estrelas="trocam"]')).toBeVisible();
  await levar(page, 'alongamento-B', 200);
  await levar(page, 'distancia-B', 233); // 0,5 UA
  await expect(companheira('B').locator('[data-aviso-estrelas]')).toHaveCount(0);
  await tipoDela('B', 'Anã branca');
  await expect(companheira('B').locator('[data-dados-da-companheira="B"]')).toContainText('anã branca');
  await tipoDela('B', 'Buraco negro');
  await expect(companheira('B').locator('[data-dados-da-companheira="B"]')).toContainText('Buraco negro');

  // A terceira, perto do par, seria expulsa; o Corrigir a leva para longe.
  await botao(page, 'Adicionar estrela').click();
  await expect(companheira('C')).toBeVisible();
  await levar(page, 'distancia-C', 0);
  await expect(companheira('C').locator('[data-aviso-estrelas]').first()).toBeVisible();
  await companheira('C').getByRole('button', { name: 'Afastar até ficar estável' }).click();
  await expect(companheira('C').locator('[data-aviso-estrelas]')).toHaveCount(0);
  // Bem longe, para sobrar lugar em volta do par.
  await levar(page, 'distancia-C', 900);
  await page.screenshot({ path: info.outputPath('tres-estrelas-painel.png') });

  // Um planeta em volta do par A e B fica perto demais das duas, até o Corrigir.
  await novoPlaneta(page);
  await tipo(page, 'Par A e B');
  await expect(page.locator('[data-aviso="orbita"]')).toBeVisible();
  await page.locator('[data-aviso="orbita"]').getByRole('button').click();
  await expect(page.locator('[data-aviso="orbita"]')).toHaveCount(0);
  await botao(page, 'Criar planeta').click();
  await botao(page, 'Ver sistema').click();
  await expect(page.locator('[data-estrelas]')).toContainText('Buraco negro');
  await page.waitForTimeout(800);
  await page.screenshot({ path: info.outputPath('tres-estrelas.png') });
  const quadros = await quadrosPorSegundo(page);
  console.log(JSON.stringify({ quadrosComTresEstrelas: quadros }));
  expect(quadros).toBeGreaterThanOrEqual(30);

  // O cinturão também escolhe em volta de quem gira.
  await botao(page, 'Adicionar cinturão').click();
  const emB = page.locator('section[data-escolhido]').getByRole('radio', { name: 'Estrela B', exact: true });
  await emB.check({ force: true });
  await expect(emB).toBeChecked();

  // A zona habitável some pelo painel, e os Ajustes mostram a mesma escolha.
  await page.getByRole('checkbox', { name: 'Mostrar a zona habitável', exact: true }).uncheck();
  await exato(page, 'Ajustes').click();
  await expect(page.getByRole('checkbox', { name: 'Mostrar a zona habitável no sistema' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Mostrar a zona habitável no sistema' }).check();
  await exato(page, 'Fechar').click();
  await expect(page.getByRole('checkbox', { name: 'Mostrar a zona habitável', exact: true })).toBeChecked();
  // Ver galáxia só na vista do sistema, e não na da estrela já criada.
  await expect(exato(page, 'Ver galáxia')).toBeVisible();
  await botao(page, 'Ver estrela').click();
  await expect(exato(page, 'Ver galáxia')).toHaveCount(0);
  await exato(page, 'Ver sistema').click();

  await page.waitForTimeout(600);
  await salvo(page);
  await reabrir(page);
  await expect(page.locator('[data-estrelas]')).toContainText('Buraco negro');
  expect(await planetas(page)).toBe(1);
  await page.locator('[data-pequeno]').first().click();
  await expect(page.locator('section[data-escolhido]').getByRole('radio', { name: 'Estrela B', exact: true })).toBeChecked();
});

test.describe('galáxia e tela inicial', () => {
  const sistemas = (page: Page) => page.locator('[data-sistemas]').getAttribute('data-sistemas').then(Number);
  const galaxias = (page: Page) => page.locator('[data-galaxias]').getAttribute('data-galaxias').then(Number);
  /** Maior travada da tela principal enquanto `fazer` roda. */
  async function travada(page: Page, fazer: () => Promise<void>) {
    await page.evaluate(() => {
      const w = window as unknown as { maior: number };
      w.maior = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries()) w.maior = Math.max(w.maior, e.duration); }).observe({ type: 'longtask' });
    });
    await fazer();
    await page.waitForTimeout(300);
    return page.evaluate(() => Math.round((window as unknown as { maior: number }).maior));
  }

  test('galáxia: cria, avisa, posiciona, resume e reabre dois sistemas', async ({ page }, info) => {
    await expect(exato(page, 'Carregar')).toBeDisabled(); // nada salvo ainda
    await page.waitForTimeout(1500);
    const quadrosNoInicio = await quadrosPorSegundo(page);
    await page.screenshot({ path: info.outputPath('inicio.png') });

    // Galáxia impossível: aviso e popup, sem impedimento.
    await exato(page, 'Novo').click();
    await page.screenshot({ path: info.outputPath('tipos.png') });
    await page.locator('[data-tipo="irregular"]').click();
    await levar(page, 'metais-da-galaxia', 0);
    await expect(page.locator('[data-parecer-da-galaxia="impossivel"]')).toBeVisible();
    await exato(page, 'Criar galáxia').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Voltar' }).click();
    await expect(page.locator('#nome-da-galaxia')).toBeVisible();
    await exato(page, 'Voltar').click();

    // Mudar a forma remonta a galáxia na tela principal.
    await page.locator('[data-tipo="espiral"]').click();
    const trava = await travada(page, async () => {
      for (const v of [100, 900, 300, 700]) { await levar(page, 'forma-bracos', v); await page.waitForTimeout(150); }
      await levar(page, 'diametro', 800);
    });
    await page.locator('#nome-da-galaxia').fill('Andrômeda de teste');
    await exato(page, 'Criar galáxia').click();
    await expect(page.locator('[data-sistemas="0"]')).toBeAttached();

    // Primeiro sistema, num lugar ruim, com estrela fora do esperado.
    await escolherLugar(page, 'ruim');
    await page.screenshot({ path: info.outputPath('regiao.png') });
    await exato(page, 'Continuar para a estrela').click();
    await levar(page, 'metais', 0);
    await expect(page.locator('[data-aviso="metais"]')).toBeVisible();
    await exato(page, 'Usar o esperado').click();
    await expect(page.locator('[data-aviso="metais"]')).toBeHidden();
    await novoPlaneta(page);
    await botao(page, 'Criar planeta').click();
    await exato(page, 'Ver sistema').click();
    await exato(page, 'Ver galáxia').click();
    await expect(page.locator('[data-planetas-do-sistema="1"]')).toBeVisible();
    await page.locator('#nome-do-sistema').fill('Perto do centro');
    await page.locator('#nome-do-sistema').press('Enter');
    await expect(page.locator('[data-resumo-do-sistema="Perto do centro"]')).toBeVisible();

    // Segundo sistema.
    await novoSistema(page);
    await botao(page, 'Criar estrela').click();
    await exato(page, 'Ver galáxia').click();
    await expect.poll(() => sistemas(page)).toBe(2);
    await page.waitForTimeout(800);
    await page.screenshot({ path: info.outputPath('galaxia.png') });
    const quadrosNaGalaxia = await quadrosPorSegundo(page);

    // Excluir avisa e apaga; reabrir traz o que sobrou.
    await page.locator('[data-sistemas] button', { hasText: 'Sistema' }).click();
    await exato(page, 'Excluir').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await expect.poll(() => sistemas(page)).toBe(1);
    await salvo(page);
    const inicio = Date.now();
    await reabrir(page, 'Perto do centro');
    await expect(page.locator('[data-planetas]')).toBeVisible();
    const abrir = (Date.now() - inicio) / 1000;
    expect(await planetas(page)).toBeGreaterThanOrEqual(1);
    console.log(JSON.stringify({ quadrosNoInicio, quadrosNaGalaxia, travadaNaForma: trava, reabrirSistema: abrir }));
    expect(quadrosNoInicio).toBeGreaterThanOrEqual(30);
    expect(trava).toBeLessThan(400); // medição; a meta de 0,1 s vale para a tela principal parada
  });

  test('galáxia: duplica planeta, sistema e galáxia, força vida no God Mode e guarda as preferências', async ({ page }, info) => {
    test.setTimeout(180_000);
    await novaGalaxia(page);
    await novoSistema(page);
    await novoPlaneta(page);
    // Um planeta quente demais, que o God Mode vai chamar de earthlike.
    await levar(page, 'distancia', 368);
    await levar(page, 'co2', 1000);
    await expect.poll(() => nivel(page, 'vida')).toBe('grave');
    await botao(page, 'Criar planeta').click();
    await expect(page.getByText('Considerar earthlike (God Mode)')).toHaveCount(0);
    await exato(page, 'Ajustes').click();
    await page.getByText('Ativar o God Mode').click();
    await exato(page, 'Fechar').click();
    await aba(page, 'Planeta').click();
    await page.getByText('Considerar earthlike (God Mode)').click();
    await expect.poll(() => nivel(page, 'vida')).toBe('bom');
    await expect(page.locator('[data-parecer="vida"]')).toContainText('forçado no God Mode');

    // Duplicar o planeta: entra no sistema numa órbita sem problemas; Desfazer tira a cópia.
    await exato(page, 'Ver sistema').click();
    await naLista(page, 'Planeta 1').click();
    await exato(page, 'Duplicar').click();
    await expect(page.getByRole('dialog')).toContainText('A história da linha do tempo não vai junto');
    await page.getByRole('dialog').getByRole('button', { name: 'Duplicar' }).click();
    await expect.poll(() => planetas(page)).toBe(2);
    await expect(page.locator('[data-escolhido="Planeta 1 (cópia)"]')).toBeVisible();
    await expect(page.locator('[data-problema]')).toHaveCount(0);
    await botao(page, 'Desfazer').click();
    await expect.poll(() => planetas(page)).toBe(1);
    await botao(page, 'Refazer').click();
    await expect.poll(() => planetas(page)).toBe(2);
    await page.waitForTimeout(400);
    await page.screenshot({ path: info.outputPath('duplicar-planeta.png') });

    // Duplicar o sistema: a cópia fica ao lado, com os dois planetas, e a vida forçada vai junto.
    await exato(page, 'Ver galáxia').click();
    await exato(page, 'Duplicar').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Duplicar' }).click();
    await expect.poll(() => sistemas(page)).toBe(2);
    await expect(page.locator('[data-resumo-do-sistema="Sistema 1 (cópia)"]')).toBeVisible();
    await expect(page.locator('[data-planetas-do-sistema="2"]')).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: info.outputPath('duplicar-sistema.png') });
    await exato(page, 'Abrir sistema').click();
    await abrirPlaneta(page, 'Planeta 1 (cópia)');
    await aba(page, 'Planeta').click();
    await expect.poll(() => nivel(page, 'vida')).toBe('bom');
    await expect(page.locator('[data-parecer="vida"]')).toContainText('forçado no God Mode');

    // Duplicar a galáxia na tela inicial.
    await salvo(page);
    await exato(page, 'Ver sistema').click();
    await exato(page, 'Ver galáxia').click();
    await exato(page, 'Tela inicial').click();
    await exato(page, 'Carregar').click();
    await expect.poll(() => galaxias(page)).toBe(1);
    await exato(page, 'Duplicar').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Duplicar' }).click();
    await expect.poll(() => galaxias(page)).toBe(2);
    await expect(page.locator('[data-galaxias] h2', { hasText: '(cópia)' })).toBeVisible();

    // Preferências: unidades americanas e qualidade baixa, guardadas no navegador.
    await exato(page, 'Voltar').click();
    await exato(page, 'Ajustes').click();
    await page.getByLabel('Unidades').selectOption('imperial');
    await page.getByLabel('Qualidade do visual').selectOption('baixa');
    await page.getByLabel('Órbitas ao abrir um sistema').selectOption('parada');
    await page.screenshot({ path: info.outputPath('ajustes.png') });
    await exato(page, 'Fechar').click();
    await reabrir(page, 'Sistema 1 (cópia)');
    await expect(exato(page, 'Continuar')).toBeVisible(); // órbitas paradas
    await naLista(page, 'Planeta 1 (cópia)').click();
    await expect(page.locator('[data-escolhido="Planeta 1 (cópia)"]')).toContainText('°F');
    const nitidez = await page.evaluate(() => { const c = document.querySelector('canvas')!; return c.width / c.clientWidth; });
    expect(nitidez).toBeCloseTo(0.75, 2);
    await page.screenshot({ path: info.outputPath('qualidade-baixa.png') });
  });

  test('galáxia: baixa, carrega, resolve o conflito, renomeia, exclui e recusa arquivo inválido', async ({ page }) => {
    await novaGalaxia(page);
    await novoSistema(page);
    await botao(page, 'Criar estrela').click();
    await exato(page, 'Ver galáxia').click();
    await salvo(page);
    const baixando = page.waitForEvent('download');
    await exato(page, 'Baixar galáxia').click();
    const arquivo = await baixando;
    expect(arquivo.suggestedFilename()).toMatch(/\.galaxia$/);
    const caminho = await arquivo.path();

    await exato(page, 'Tela inicial').click();
    await page.locator('[data-arquivo]').setInputFiles(caminho);
    await expect(page.getByRole('dialog')).toContainText('já está salva aqui');
    await exato(page, 'Guardar as duas').click();
    await expect(page.locator('[data-sistemas="1"]')).toBeVisible();
    await exato(page, 'Tela inicial').click();
    await exato(page, 'Carregar').click();
    await expect.poll(() => galaxias(page)).toBe(2);
    await expect(page.locator('[data-galaxias] h2', { hasText: '(cópia)' })).toBeVisible();

    // Substituir não cria outra.
    await page.locator('[data-arquivo]').setInputFiles(caminho);
    await exato(page, 'Substituir').click();
    await expect(page.locator('[data-sistemas="1"]')).toBeVisible();
    await exato(page, 'Tela inicial').click();
    await exato(page, 'Carregar').click();
    await expect.poll(() => galaxias(page)).toBe(2);

    await exato(page, 'Renomear').first().click();
    await page.getByLabel('Nome da galáxia').fill('Renomeada');
    await exato(page, 'Salvar nome').click();
    await expect(page.locator('[data-galaxias] h2', { hasText: 'Renomeada' })).toBeVisible();
    await exato(page, 'Excluir').first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
    await expect.poll(() => galaxias(page)).toBe(1);

    await page.locator('[data-arquivo]').setInputFiles({ name: 'estragado.galaxia', mimeType: 'application/zip', buffer: Buffer.from('não é uma galáxia') });
    await expect(page.getByRole('alert')).toContainText('não é uma galáxia salva');
    expect(await galaxias(page)).toBe(1);
  });
});
