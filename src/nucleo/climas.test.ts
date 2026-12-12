import { describe, expect, it } from 'vitest';
import { CLIMAS, classificar } from './climas';

/** Médias mensais aproximadas de cidades reais, de janeiro a dezembro. */
const CIDADES: Record<string, [sigla: string, t: number[], p: number[]]> = {
  Manaus: ['Af', [26, 26, 26, 26, 26, 27, 27, 28, 28, 28, 27, 27], [288, 288, 314, 300, 256, 114, 88, 70, 82, 126, 183, 217]],
  Brasília: ['Aw', [22, 22, 22, 22, 20, 19, 19, 21, 22, 22.5, 22, 22], [247, 218, 181, 124, 39, 9, 12, 13, 55, 167, 231, 246]],
  Cairo: ['BWh', [14, 15, 18, 22, 25, 28, 28, 28, 27, 24, 19, 15], [5, 4, 4, 1, 0, 0, 0, 0, 0, 1, 4, 6]],
  Roma: ['Csa', [7, 8, 10, 13, 18, 22, 25, 25, 21, 16, 11, 8], [67, 73, 58, 81, 53, 34, 19, 37, 73, 113, 115, 81]],
  Londres: ['Cfb', [5, 5, 8, 10, 13, 16, 19, 18, 16, 12, 8, 6], [55, 41, 42, 44, 49, 45, 45, 50, 49, 69, 59, 55]],
  Sydney: ['Cfa', [23, 23, 22, 19, 16, 13, 13, 14, 16, 18, 20, 22], [101, 119, 131, 126, 119, 133, 97, 80, 68, 76, 84, 77]],
  Moscou: ['Dfb', [-7, -6, -1, 7, 13, 17, 19, 17, 11, 6, -1, -5], [52, 41, 35, 37, 49, 80, 85, 82, 67, 71, 55, 52]],
  Yakutsk: ['Dfd', [-39, -34, -20, -5, 7, 16, 19, 15, 6, -8, -28, -38.5], [9, 8, 6, 10, 20, 35, 39, 37, 31, 18, 16, 10]],
  Vostok: ['EF', [-32, -44, -58, -65, -66, -65, -67, -68, -66, -57, -43, -32], [1, 1, 2, 2, 3, 2, 2, 2, 2, 2, 1, 1]],
};

describe('climas de Köppen-Geiger', () => {
  for (const [nome, [sigla, t, p]] of Object.entries(CIDADES))
    it(`${nome} é ${sigla}`, () => expect(CLIMAS[classificar(t, p)]).toBe(sigla));

  it('trocar os hemisférios não muda o clima', () => {
    const girar = (v: number[]) => [...v.slice(6), ...v.slice(0, 6)];
    for (const [, t, p] of Object.values(CIDADES)) expect(classificar(girar(t), girar(p))).toBe(classificar(t, p));
  });
});
