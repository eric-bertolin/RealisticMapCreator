/** Desenho dos continentes e a água que ele pede. Usa sempre a grade média. */
import { AGUA, COSTAS, RAIO_DA_TERRA_KM } from './constantes';
import { limitar } from './esfera';
import { areasDaFace, tabelas, totalDeCelulas, type Vetor } from './grade';
import { quantasPlacas, type Placas } from './placas';
import { criarRuido, fractal } from './ruido';
import { criarSorteio } from './sorteio';

/** 1 em terra, 0 no mar. */
export type Continentes = Uint8Array<ArrayBuffer>;

/** Pinta no próprio `alvo` uma faixa arredondada entre dois pontos. `raio` em radianos. */
export function pintar(alvo: Continentes, n: number, de: Vetor, ate: Vetor, raio: number, terra: boolean): void {
  const d = tabelas.direcoes(n);
  const [ax, ay, az] = de, bx = ate[0] - ax, by = ate[1] - ay, bz = ate[2] - az;
  const comprimento = bx * bx + by * by + bz * bz;
  const limite = (2 * Math.sin(raio / 2)) ** 2, valor = terra ? 1 : 0;
  for (let k = 0, q = 0; k < alvo.length; k++, q += 3) {
    const x = d[q]! - ax, y = d[q + 1]! - ay, z = d[q + 2]! - az;
    const t = comprimento > 0 ? limitar((x * bx + y * by + z * bz) / comprimento, 0, 1) : 0;
    const e = (x - t * bx) ** 2 + (y - t * by) ** 2 + (z - t * bz) ** 2;
    if (e <= limite) alvo[k] = valor;
  }
}

/** Parte da superfície coberta pelo mar, de 0 a 1. */
export function parteDeMar(continentes: Continentes, n: number): number {
  const areas = areasDaFace(n), porFace = n * n;
  let mar = 0, terra = 0;
  for (let k = 0; k < continentes.length; k++)
    if (continentes[k]) terra += areas[k % porFace]!; else mar += areas[k % porFace]!;
  return mar / (mar + terra);
}

/**
 * Quanto da superfície o mar cobriria, conforme a água do planeta. O volume é
 * dividido pela profundidade média das bacias, que varia com a idade do fundo.
 */
export function faixaDeMar(oceanos: number, { raio, gravidade } = { raio: 1, gravidade: 1 }): { minima: number; esperada: number; maxima: number } {
  // Planeta maior espalha a água; com mais gravidade, as bacias ficam mais rasas (Cowan e Abbot, 2014).
  const camada = (oceanos * AGUA.camadaDaTerraKm * gravidade) / raio ** 2;
  return {
    minima: Math.min(1, camada / AGUA.baciaFundaKm),
    esperada: limitar(camada / AGUA.baciaDaTerraKm, 0.05, 0.95),
    maxima: Math.min(1, camada / AGUA.baciaRasaKm),
  };
}

/** Água, em oceanos da Terra, que cobriria essa parte da superfície. */
export const aguaParaMar = (mar: number, { raio, gravidade }: { raio: number; gravidade: number }): number =>
  (mar * AGUA.baciaDaTerraKm * raio ** 2) / (AGUA.camadaDaTerraKm * gravidade);

/** Sorteia continentes que deixam a parte de mar pedida. Com placas, algumas ficam mais continentais. */
export function sortearContinentes(semente: string, mar: number, placas: Placas | null, n: number): Continentes {
  const forma = criarRuido(criarSorteio(semente, 'continentes/forma'));
  const torcao = criarRuido(criarSorteio(semente, 'continentes/torcao'));
  const sorteio = criarSorteio(semente, 'continentes/placas');
  const tendencia = Array.from({ length: placas ? quantasPlacas(placas) : 0 }, () => sorteio.entre(-0.22, 0.22));
  const d = tabelas.direcoes(n), viz = tabelas.vizinhas(n), total = totalDeCelulas(n);

  let peso = Float32Array.from({ length: total }, (_, k) => (placas ? tendencia[placas[k]!]! : 0));
  for (let volta = 0; volta < 14; volta++) peso = media(peso, viz);

  const valor = new Float32Array(total);
  for (let k = 0; k < total; k++) {
    const x = d[3 * k]!, y = d[3 * k + 1]!, z = d[3 * k + 2]!, t = 0.4;
    const tx = fractal(torcao, x * 1.7 + 5.2, y * 1.7, z * 1.7, 4);
    const ty = fractal(torcao, x * 1.7, y * 1.7 + 9.1, z * 1.7, 4);
    const tz = fractal(torcao, x * 1.7, y * 1.7, z * 1.7 + 2.8, 4);
    valor[k] = peso[k]! + fractal(forma, (x + t * tx) * 1.35, (y + t * ty) * 1.35, (z + t * tz) * 1.35, 6);
  }
  const areas = areasDaFace(n), porFace = n * n;
  const ordem = Array.from({ length: total }, (_, k) => k).sort((a, b) => valor[a]! - valor[b]!);
  const alvo = mar * 4 * Math.PI;
  const saida = new Uint8Array(total).fill(1);
  let soma = 0;
  for (const k of ordem) {
    if (soma >= alvo) break;
    soma += areas[k % porFace]!;
    saida[k] = 0;
  }
  return saida;
}

/** Média de cada célula com as 4 vizinhas. */
export function media(campo: Float32Array, viz: Int32Array): Float32Array<ArrayBuffer> {
  const saida = new Float32Array(campo.length);
  for (let k = 0; k < campo.length; k++)
    saida[k] = (2 * campo[k]! + campo[viz[4 * k]!]! + campo[viz[4 * k + 1]!]!
      + campo[viz[4 * k + 2]!]! + campo[viz[4 * k + 3]!]!) / 6;
  return saida;
}

/**
 * Deixa as bordas do desenho com o jeito de costas reais: baías, cabos e ilhas perto da costa. A costa
 * só se move até `COSTAS.alcanceKm`, e a área de terra fica igual, então o formato e a água não mudam.
 * `raio` em raios da Terra.
 */
export function ajeitarCostas(continentes: Continentes, n: number, semente: string, raio: number): Continentes {
  const d = tabelas.direcoes(n), viz = tabelas.vizinhas(n), total = totalDeCelulas(n);
  const alcance = COSTAS.alcanceKm / (RAIO_DA_TERRA_KM * raio); // em radianos
  const celula = Math.PI / 2 / n;
  const faixa = Math.max(3 * celula, 2.5 * alcance);

  // Distância até a costa: cada célula herda o ponto de costa mais próximo da vizinha (busca em largura).
  const fonte = new Int32Array(total).fill(-1), fila = new Int32Array(total);
  let fim = 0;
  for (let k = 0; k < total; k++)
    for (let v = 0; v < 4; v++)
      if (continentes[viz[4 * k + v]!] !== continentes[k]) { fonte[k] = k; fila[fim++] = k; break; }
  if (fim === 0) return continentes.slice();
  const distancia = new Float32Array(total).fill(faixa);
  const angulo = (a: number, b: number) =>
    Math.acos(limitar(d[3 * a]! * d[3 * b]! + d[3 * a + 1]! * d[3 * b + 1]! + d[3 * a + 2]! * d[3 * b + 2]!, -1, 1));
  for (let i = 0; i < fim; i++) {
    const k = fila[i]!;
    const longe = (distancia[k] = fonte[k] === k ? celula / 2 : angulo(k, fonte[k]!));
    if (longe >= faixa) continue;
    for (let v = 0; v < 4; v++) {
      const m = viz[4 * k + v]!;
      if (fonte[m] >= 0) continue;
      fonte[m] = fonte[k]!;
      fila[fim++] = m;
    }
  }

  // Largura de cada lugar: a maior distância até a costa por perto, do mesmo lado. Num istmo ou num estreito,
  // a costa anda menos, para o desenho não se partir nem se fechar.
  let largura = distancia.slice();
  for (let passo = 0; passo < Math.ceil(alcance / celula) + 1; passo++) {
    const proxima = largura.slice();
    for (let k = 0; k < total; k++)
      for (let v = 0; v < 4; v++) {
        const m = viz[4 * k + v]!;
        if (continentes[m] === continentes[k] && largura[m]! > proxima[k]!) proxima[k] = largura[m]!;
      }
    largura = proxima;
  }

  // Ruído fractal com a força de cada oitava dada pela dimensão das costas, torcido para curvar as baías.
  const ruido = criarRuido(criarSorteio(semente, 'costas/forma'));
  const torcer = criarRuido(criarSorteio(semente, 'costas/torcao'));
  const forca = 2 ** -(2 - COSTAS.dimensao);
  const base = 1 / (COSTAS.maiorKm / (RAIO_DA_TERRA_KM * raio));
  const oitavas = Math.max(1, Math.ceil(Math.log2(COSTAS.maiorKm / (RAIO_DA_TERRA_KM * raio) / celula)) + 1);
  const fractalDaCosta = (x: number, y: number, z: number) => {
    let soma = 0, peso = 1, total = 0, f = base;
    for (let o = 0; o < oitavas; o++) {
      soma += peso * ruido(x * f + o * 19.37, y * f - o * 7.91, z * f + o * 3.53);
      total += peso; peso *= forca; f *= 2;
    }
    return soma / total;
  };

  const areas = areasDaFace(n), porFace = n * n;
  const valor = new Float32Array(total);
  const perto: number[] = [];
  let terraNaFaixa = 0;
  for (let k = 0; k < total; k++) {
    const sinal = continentes[k] ? 1 : -1;
    if (distancia[k]! >= faixa) continue;
    if (continentes[k]) terraNaFaixa += areas[k % porFace]!;
    const x = d[3 * k]!, y = d[3 * k + 1]!, z = d[3 * k + 2]!, t = COSTAS.torcao * alcance;
    const w = base * 0.5;
    const tx = torcer(x * w + 5.2, y * w, z * w), ty = torcer(x * w, y * w + 9.1, z * w), tz = torcer(x * w, y * w, z * w + 2.8);
    // A soma das oitavas fica quase sempre entre ±0,25; multiplicada por 4, a costa anda até cerca do alcance.
    valor[k] = sinal * distancia[k]! + 4 * Math.min(alcance, COSTAS.estreito * largura[k]!) * fractalDaCosta(x + t * tx, y + t * ty, z + t * tz);
    perto.push(k);
  }

  // A terra da faixa fica com a mesma área: entram primeiro os valores mais altos.
  perto.sort((a, b) => valor[b]! - valor[a]!);
  const saida = continentes.slice();
  let soma = 0;
  for (const k of perto) {
    const terra = soma < terraNaFaixa;
    if (terra) soma += areas[k % porFace]!;
    saida[k] = terra ? 1 : 0;
  }
  return saida;
}
