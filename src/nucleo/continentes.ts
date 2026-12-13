/** Desenho dos continentes e a água que ele pede. Usa sempre a grade média. */
import { AGUA } from './constantes';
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
