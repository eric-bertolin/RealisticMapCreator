import { describe, expect, it } from 'vitest';
import { areasDaFace } from './grade';
import { gerarRelevoDeTeste } from './relevoDeTeste';
import { criarSorteio } from './sorteio';
import { concluir } from './tarefa';

const gerar = (semente: string, agua = 0.7, n = 64) =>
  concluir(gerarRelevoDeTeste({ semente, n, agua })).altura;

describe('sorteio', () => {
  it('repete com a mesma semente e muda com outra semente ou outro uso', () => {
    const lista = (s: string, u: string) => {
      const q = criarSorteio(s, u);
      return Array.from({ length: 5 }, () => q.proximo());
    };
    expect(lista('terra', 'a')).toEqual(lista('terra', 'a'));
    expect(lista('terra', 'a')).not.toEqual(lista('terra', 'b'));
    expect(lista('terra', 'a')).not.toEqual(lista('marte', 'a'));
  });

  it('é uniforme e respeita os limites', () => {
    const q = criarSorteio('x', 'y');
    const caixas = new Array(10).fill(0);
    for (let i = 0; i < 100_000; i++) caixas[q.inteiro(0, 9)]++;
    for (const c of caixas) expect(Math.abs(c - 10_000)).toBeLessThan(500);
  });
});

describe('relevo de teste', () => {
  it('a mesma semente gera o mesmo planeta', () => {
    expect(gerar('abc')).toEqual(gerar('abc'));
    expect(gerar('abc')).not.toEqual(gerar('abd'));
  });

  it('respeita a água pedida e não tem valores inválidos', () => {
    const areas = areasDaFace(64);
    for (const agua of [0, 0.3, 0.7, 1]) {
      const h = gerar('mundo', agua);
      let molhada = 0;
      h.forEach((v, k) => {
        if (!Number.isFinite(v) || Math.abs(v) > 12_000) throw new Error(`altura ${v}`);
        if (v <= 0) molhada += areas[k % 4096]!;
      });
      expect(molhada / (4 * Math.PI)).toBeCloseTo(agua, 1);
    }
  });
});
