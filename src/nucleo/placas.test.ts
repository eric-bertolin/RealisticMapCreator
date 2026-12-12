import { describe, expect, it } from 'vitest';
import { PLACAS } from './constantes';
import { arco, avancar, girar, lesteNorte, ponto, soma, tamanho, unitario } from './esfera';
import { celulaDaDirecao, tabelas, type Vetor } from './grade';
import {
  desenharPlaca, lerMovimento, medirPlacas, mudarMovimento, quantasPlacas, saoVizinhas, sortearGiros, sortearPlacas,
  unirPlacas, velocidadeEm, type Placas,
} from './placas';

const n = 64;
const graus = (g: number) => (g * Math.PI) / 180;
/** Círculo em torno de um ponto, de `de` a `ate` graus. */
const circulo = (centro: Vetor, raio: number, de = 0, ate = 360): Vetor[] => {
  const { leste } = lesteNorte(centro), p = avancar(centro, leste, graus(raio));
  return Array.from({ length: 73 }, (_, i) => girar(p, centro, graus(de + ((ate - de) * i) / 72)));
};
const emQual = (placas: Placas, p: Vetor) => placas[celulaDaDirecao(n, ...p)]!;

/** Cada placa é um pedaço só, e os números não têm falhas. */
function conferir(placas: Placas) {
  const viz = tabelas.vizinhas(n), visto = new Uint8Array(placas.length), partes = new Array(quantasPlacas(placas)).fill(0);
  for (let k = 0; k < placas.length; k++) {
    if (visto[k]) continue;
    partes[placas[k]!]++;
    const pilha = [k];
    visto[k] = 1;
    while (pilha.length) {
      const c = pilha.pop()!;
      for (let v = 0; v < 4; v++) {
        const o = viz[4 * c + v]!;
        if (!visto[o] && placas[o] === placas[c]) { visto[o] = 1; pilha.push(o); }
      }
    }
  }
  expect(partes).toEqual(partes.map(() => 1));
}

describe('sorteio de placas', () => {
  it('gera a quantidade pedida, sem pedaços soltos, e repete com a mesma semente', () => {
    for (const quantidade of [PLACAS.minimo, 12, PLACAS.maximo]) {
      const placas = sortearPlacas(`s${quantidade}`, quantidade, n);
      conferir(placas);
      expect(quantasPlacas(placas)).toBeGreaterThanOrEqual(quantidade - 1);
      expect(quantasPlacas(placas)).toBeLessThanOrEqual(quantidade);
      expect(sortearPlacas(`s${quantidade}`, quantidade, n)).toEqual(placas);
    }
  });

  it('sorteia velocidades perto da mediana da Terra, dentro do limite', () => {
    const placas = sortearPlacas('a', 20, n), medidas = medirPlacas(placas, n), v: number[] = [];
    for (let s = 0; s < 30; s++)
      sortearGiros(`g${s}`, placas, n).forEach((g, i) => v.push(lerMovimento(g, medidas[i]!.centro).velocidade));
    v.sort((a, b) => a - b);
    expect(v[v.length >> 1]).toBeGreaterThan(3);
    expect(v[v.length >> 1]).toBeLessThan(5);
    expect(v.at(-1)).toBeLessThanOrEqual(PLACAS.maximaContinental + 1e-6);
  });
});

describe('desenho de placas', () => {
  const polo: Vetor = [0, 1, 0];

  it('uma linha fechada separa uma placa', () => {
    const placas = desenharPlaca(null, circulo(polo, 40), n)!;
    expect(quantasPlacas(placas)).toBe(2);
    expect(emQual(placas, polo)).not.toBe(emQual(placas, [0, -1, 0]));
    // Um círculo de 40° cobre (1 − cos 40°) / 2 da esfera.
    expect(medirPlacas(placas, n)[1]!.parte).toBeCloseTo((1 - Math.cos(graus(40))) / 2, 1);
    conferir(placas);
  });

  it('completa uma linha aberta', () => {
    expect(quantasPlacas(desenharPlaca(null, circulo(polo, 40, 0, 300), n)!)).toBe(2);
  });

  it('leva as pontas até o limite próximo, e só corta a placa atravessada', () => {
    const duas = desenharPlaca(null, circulo(polo, 50), n)!;
    const corte = Array.from({ length: 30 }, (_, i): Vetor => {
      const a = graus(-44 + (88 * i) / 29);
      return [Math.sin(a), Math.cos(a), 0];
    });
    const tres = desenharPlaca(duas, corte, n)!;
    expect(quantasPlacas(tres)).toBe(3);
    expect(emQual(tres, unitario([0, 1, 0.4]))).not.toBe(emQual(tres, unitario([0, 1, -0.4])));
    expect(emQual(tres, [0, -1, 0])).toBe(emQual(duas, [0, -1, 0]));
    conferir(tres);
  });

  it('recusa um rabisco que não separa nada', () => {
    expect(desenharPlaca(null, [polo, unitario([0.02, 1, 0])], n)).toBeNull();
    expect(desenharPlaca(null, [polo], n)).toBeNull();
  });

  it('junta vizinhas e mantém os números em ordem', () => {
    const placas = sortearPlacas('b', 8, n), total = quantasPlacas(placas);
    const b = Array.from({ length: total }, (_, i) => i).find((i) => i > 0 && saoVizinhas(placas, n, 0, i))!;
    const r = unirPlacas(placas, 0, b);
    expect(quantasPlacas(r.placas)).toBe(total - 1);
    expect(r.antigas).toHaveLength(total - 1);
    expect(r.antigas).not.toContain(b);
    conferir(r.placas);
  });
});

describe('movimento', () => {
  it('direção e velocidade voltam iguais depois de mudadas', () => {
    const centro = unitario([0.3, 0.5, -0.8]);
    for (const [d, v] of [[0, 4], [90, 10], [225, 0.5]] as const) {
      const lido = lerMovimento(mudarMovimento([1, 2, 3], centro, d, v), centro);
      expect(lido.velocidade).toBeCloseTo(v, 9);
      expect(Math.cos(graus(lido.direcao - d))).toBeCloseTo(1, 9);
    }
  });

  it('é paralelo à superfície, e leste é para onde o planeta gira', () => {
    const p = unitario([0.2, 0.7, 0.4]);
    expect(ponto(velocidadeEm([1, 2, 3], p), p)).toBeCloseTo(0, 12);
    const { leste, norte } = lesteNorte(p);
    expect(norte[1]).toBeGreaterThan(0);
    expect(tamanho(soma(unitario(velocidadeEm([0, 1, 0], p)), leste, -1))).toBeCloseTo(0, 9);
    expect(arco(p, girar(p, [0, 1, 0], 0))).toBe(0);
  });
});
