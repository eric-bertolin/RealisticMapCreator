import { describe, expect, it } from 'vitest';
import { criarSorteio } from './sorteio';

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
