import { describe, expect, it } from 'vitest';
import { medidaRedonda, radianosPorPixelNoGlobo } from './escala';

describe('barra de escala', () => {
  it('escolhe 1, 2 ou 5 vezes uma potência de 10 que caiba', () => {
    expect(medidaRedonda(10, 120)).toEqual({ valor: 1000, px: 100 });
    expect(medidaRedonda(39, 120)).toEqual({ valor: 2000, px: 2000 / 39 });
    expect(medidaRedonda(4.5, 120)).toEqual({ valor: 500, px: 500 / 4.5 });
    expect(medidaRedonda(0.0083, 120)).toEqual({ valor: 0.5, px: 0.5 / 0.0083 });
    expect(medidaRedonda(10, 100)).toEqual({ valor: 1000, px: 100 });
  });

  it('sem medida possível, não mostra nada', () => {
    expect(medidaRedonda(0, 120)).toBeNull();
    expect(medidaRedonda(Number.NaN, 120)).toBeNull();
    expect(medidaRedonda(Infinity, 120)).toBeNull();
  });

  it('no globo, o pixel do centro cresce com a distância da câmera', () => {
    // Câmera a 2 raios do centro: a superfície fica a 1 raio, e a tela inteira mostra 2·tan(16°) raios.
    const r = radianosPorPixelNoGlobo(2, 32, 600);
    expect(r * 600).toBeCloseTo(2 * Math.tan((16 * Math.PI) / 180), 10);
    expect(radianosPorPixelNoGlobo(4, 32, 600)).toBeCloseTo(3 * r, 10);
  });
});
