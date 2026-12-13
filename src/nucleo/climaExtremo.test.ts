/** O clima não pode quebrar em planetas muito diferentes da Terra. */
import { describe, expect, it } from 'vitest';
import { lerTabelas, lerTerra, montarClima } from './apoioDeTeste';
import { estimarClima, GRADE_DO_CLIMA } from './clima';
import { concluir } from './tarefa';
import { malhaDe } from './fluxo';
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
    ['face travada em volta de uma anã vermelha', real.altura, { travada: true, rotacao: 0.06, corDaEstrela: 3200, ano: 0.06 }],
    ['parecido com Marte', real.altura, { luz: 589, pressao: 0.01, co2: 0.95, gravidade: 0.38, raio: 0.53, ano: 1.88 }],
    ['parecido com Vênus', real.altura, { luz: 2600, pressao: 20, co2: 0.96, rotacao: 0.004, ano: 0.6 }],
    ['ano de dois dias e órbita muito alongada', real.altura, { ano: 0.005, excentricidade: 0.8, gravidade: 2, raio: 1.7 }],
    ['estrela azul e neblina', real.altura, { corDaEstrela: 34_000, nevoa: 1, metano: 5, co2: 0.01 }],
  ];
  for (const [nome, altura, mudancas] of casos)
    it(`${nome}: nenhum valor inválido`, () => {
      const c = montarClima(altura, N, { ...TERRA, ...mudancas });
      for (const campo of [c.ar.temperatura, c.ar.vento, c.corrente, c.chuva])
        for (const v of campo) if (!Number.isFinite(v)) throw new Error('valor inválido');
      for (const v of c.chuva) if (v < 0) throw new Error('chuva negativa');
      expect(c.resumo.temperatura).toBeGreaterThan(-150);
      expect(c.resumo.temperatura).toBeLessThan(120);
    });

  it('com a face travada, o lado do dia é quente e úmido, e o vento da superfície vai para ele', () => {
    const c = montarClima(real.altura, N, { ...TERRA, travada: true, rotacao: 0.06, corDaEstrela: 3400, luz: 1250 });
    const { total, d } = malhaDe(GRADE_DO_CLIMA), soma = { dia: 0, noite: 0, chuvaDia: 0, chuvaNoite: 0, rumo: 0 };
    for (let k = 0; k < total; k++) {
      const x = d[3 * k]!, v = 3 * k;
      if (x > 0.7) { soma.dia += c.ar.temperatura[k]! / total; soma.chuvaDia += c.chuva[k]!; }
      if (x < -0.7) { soma.noite += c.ar.temperatura[k]! / total; soma.chuvaNoite += c.chuva[k]!; }
      if (Math.abs(x) < 0.6) soma.rumo += c.ar.vento[v]!; // componente para o ponto com a estrela a pino
    }
    expect(soma.dia).toBeGreaterThan(soma.noite);
    expect(soma.chuvaDia).toBeGreaterThan(5 * soma.chuvaNoite);
    expect(soma.rumo).toBeGreaterThan(0);
    // Sem estações, todos os meses são iguais.
    expect(Math.max(...c.ar.temperatura.subarray(0, total).map((t, k) => Math.abs(t - c.ar.temperatura[6 * total + k]!)))).toBeLessThan(0.5);
  });

  it('fica perto de modelos 3D publicados de planetas com a face travada', () => {
    const media = (m: Partial<CondicoesDoPlaneta>) => concluir(estimarClima({
      condicoes: { ...TERRA, travada: true, rotacao: 0.16, corDaEstrela: 3000, luz: 900, raio: 0.92, gravidade: 0.93, ...m }, terra: 0, tabelas: lerTabelas(),
    })).media;
    // THAI (Sergeev et al., 2022): com 1 bar de CO₂, 14 °C. O método simples erra cerca de 15 °C, e a tela avisa.
    expect(Math.abs(media({ co2: 0.95 }) - 14)).toBeLessThan(18);
    expect(media({})).toBeLessThan(-10);
  });

  it('a estimativa rápida acerta a média do clima completo', () => {
    for (const m of [{}, { luz: 1225 }, { pressao: 2 }, { co2: 0.01 }, { corDaEstrela: 4500 }, { travada: true, rotacao: 0.06, corDaEstrela: 3400 }]) {
      const condicoes = { ...TERRA, ...m };
      const rapida = concluir(estimarClima({ condicoes, terra: 0.29, tabelas: lerTabelas() })), completo = montarClima(real.altura, N, condicoes).resumo;
      expect(Math.abs(rapida.media - completo.termometro.media), JSON.stringify(m)).toBeLessThan(4);
      expect(rapida.agua).toBe(completo.agua);
    }
  }, 60_000);

  it('é sempre igual, e esquenta com mais luz ou mais CO₂', () => {
    const fazer = (m: Partial<CondicoesDoPlaneta>) => montarClima(real.altura, N, { ...TERRA, ...m });
    const terra = fazer({});
    expect(fazer({}).chuva).toEqual(terra.chuva);
    expect(fazer({ luz: 1400 }).resumo.temperatura).toBeGreaterThan(terra.resumo.temperatura);
    expect(fazer({ co2: 8.4e-4 }).resumo.temperatura).toBeGreaterThan(terra.resumo.temperatura + 1);
  });
});
