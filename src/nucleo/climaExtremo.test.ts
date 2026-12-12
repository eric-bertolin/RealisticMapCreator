/** O clima não pode quebrar em planetas muito diferentes da Terra. */
import { describe, expect, it } from 'vitest';
import { lerTerra, montarClima } from './apoioDeTeste';
import { TERRA, type CondicoesDoPlaneta } from './constantes';

const N = 128, real = lerTerra();

describe('outros planetas', () => {
  const casos: [string, Float32Array, Partial<CondicoesDoPlaneta>][] = [
    ['só mar', new Float32Array(6 * N * N).fill(-4000), {}],
    ['só terra', new Float32Array(6 * N * N).fill(300), {}],
    ['muito frio', real.altura, { luz: 900 }],
    ['muito quente', real.altura, { luz: 1700 }],
    ['giro rápido, sem inclinação, ar denso', real.altura, { rotacao: 4, inclinacao: 0, pressao: 5, co2: 0.05 }],
    ['giro lento e muito inclinado', real.altura, { rotacao: 0.1, inclinacao: 80 }],
  ];
  for (const [nome, altura, mudancas] of casos)
    it(`${nome}: nenhum valor inválido`, () => {
      const c = montarClima(altura, N, { ...TERRA, ...mudancas });
      for (const campo of [c.ar.temperatura, c.ar.vento, c.corrente, c.chuva])
        for (const v of campo) if (!Number.isFinite(v)) throw new Error('valor inválido');
      for (const v of c.chuva) if (v < 0) throw new Error('chuva negativa');
      expect(c.resumo.temperatura).toBeGreaterThan(-120);
      expect(c.resumo.temperatura).toBeLessThan(120);
    });

  it('é sempre igual, e esquenta com mais luz ou mais CO₂', () => {
    const fazer = (m: Partial<CondicoesDoPlaneta>) => montarClima(real.altura, N, { ...TERRA, ...m });
    const terra = fazer({});
    expect(fazer({}).chuva).toEqual(terra.chuva);
    expect(fazer({ luz: 1400 }).resumo.temperatura).toBeGreaterThan(terra.resumo.temperatura);
    expect(fazer({ co2: 8.4e-4 }).resumo.temperatura).toBeGreaterThan(terra.resumo.temperatura + 1);
  });
});
