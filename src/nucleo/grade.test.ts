import { describe, expect, it } from 'vitest';
import {
  FACES, areasDaFace, celulaDaDirecao, celulaNaGradeMenor, comMoldura, direcaoDaCelula, direcoes,
  totalDeCelulas, vizinhas,
} from './grade';

describe('grade do planeta', () => {
  it('tem faces voltadas para fora', () => {
    for (const { n, u, v } of FACES)
      expect([
        u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0],
      ].map((x) => x + 0)).toEqual([...n]);
  });

  it('cada direção volta para a própria célula', () => {
    for (const n of [4, 32, 128]) {
      const d = direcoes(n);
      for (let k = 0; k < totalDeCelulas(n); k++) {
        if (celulaDaDirecao(n, d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!) !== k)
          throw new Error(`n=${n}, célula ${k}`);
      }
    }
  });

  it('a vizinhança é recíproca e próxima, inclusive nas bordas', () => {
    const n = 32;
    const viz = vizinhas(n), d = direcoes(n);
    for (let k = 0; k < totalDeCelulas(n); k++) {
      const minhas = viz.subarray(4 * k, 4 * k + 4);
      expect(new Set(minhas).size).toBe(4);
      for (const m of minhas) {
        expect(viz.subarray(4 * m, 4 * m + 4)).toContain(k);
        const cos = d[3 * k]! * d[3 * m]! + d[3 * k + 1]! * d[3 * m + 1]! + d[3 * k + 2]! * d[3 * m + 2]!;
        expect(Math.acos(Math.min(1, cos))).toBeLessThan((1.1 * Math.PI) / 2 / n);
      }
    }
  });

  it('as áreas somam a esfera inteira', () => {
    const areas = areasDaFace(128);
    expect(6 * areas.reduce((a, b) => a + b, 0)).toBeCloseTo(4 * Math.PI, 9);
    expect(Math.max(...areas) / Math.min(...areas)).toBeLessThan(1.5);
  });

  it('as grades se encaixam: cada célula menor recebe 16 maiores', () => {
    const contagem = new Map<number, number>();
    const d: [number, number, number] = [0, 0, 0];
    for (let face = 0; face < 6; face++)
      for (let j = 0; j < 128; j++)
        for (let i = 0; i < 128; i++) {
          const pai = celulaNaGradeMenor(face * 16384 + j * 128 + i, 128, 32);
          direcaoDaCelula(128, face, i, j, d);
          expect(pai).toBe(celulaDaDirecao(32, ...d));
          contagem.set(pai, (contagem.get(pai) ?? 0) + 1);
        }
    expect(contagem.size).toBe(6144);
    expect(new Set(contagem.values())).toEqual(new Set([16]));
  });

  it('a moldura traz o valor da célula vizinha', () => {
    const n = 16, m = n + 2;
    const campo = Float32Array.from({ length: totalDeCelulas(n) }, (_, k) => k);
    const saida = comMoldura(campo, n), viz = vizinhas(n);
    for (let face = 0; face < 6; face++)
      for (let j = 0; j < n; j++) {
        const celula = face * n * n + j * n;
        const linha = face * m * m + (j + 1) * m;
        expect(saida[linha]).toBe(viz[4 * celula]);
        expect(saida[linha + 1]).toBe(celula);
        expect(saida[linha + n + 1]).toBe(viz[4 * (celula + n - 1) + 1]);
      }
  });
});
