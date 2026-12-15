import { describe, expect, it } from 'vitest';
import { lerTabelas } from './apoioDeTeste';
import { acharCo2, estimarClima } from './clima';
import { METANO, TERRA } from './constantes';
import { avaliarEstrela, calcularEstrela, SOL, sortearEstrela, type Estrela } from './estrela';
import {
  ajustarCorpo, avaliarHumanos, avaliarVida, calcularMundo, calorDoMetano, condicoesDe, estadoDaAgua, fervura, limitesDoCorpo, mudarGas,
  nitrogenio, sortearCorpo, TERRA_DE_HOJE, type Corpo,
} from './mundo';
import { criarSorteio } from './sorteio';
import { concluir } from './tarefa';

const terra = 0.29;
function avaliar(corpo: Corpo, estrela: Estrela = SOL) {
  const dados = calcularEstrela(estrela), mundo = calcularMundo(corpo, estrela, dados), condicoes = condicoesDe(corpo, mundo);
  const termometro = concluir(estimarClima({ condicoes, terra, tabelas: lerTabelas() }));
  const s = { corpo, estrela, dados, mundo, agua: 1, crostaUnica: false, termometro };
  return { mundo, condicoes, termometro, vida: avaliarVida(s, avaliarEstrela(estrela, dados).permite), humanos: avaliarHumanos(s) };
}
const mundoDe = (m: Partial<Corpo>, estrela: Estrela = SOL) => calcularMundo({ ...TERRA_DE_HOJE, ...m }, estrela, calcularEstrela(estrela));

describe('planeta', () => {
  it('Sol e Terra de hoje dão exatamente as condições usadas para calibrar o clima', () => {
    const r = avaliar(TERRA_DE_HOJE);
    expect(r.condicoes).toEqual(TERRA);
    expect(r.vida).toEqual({ nivel: 'bom', motivos: [] });
    expect(r.humanos).toEqual({ nivel: 'bom', motivos: [] });
    expect(r.mundo.campo).toBe('forte');
  });

  it('raio, gravidade e ano ficam perto dos planetas reais', () => {
    const marte = mundoDe({ massa: 0.107, ferro: 0.22, distancia: 1.524 });
    expect(marte.raio).toBeGreaterThan(0.5); expect(marte.raio).toBeLessThan(0.6); // real: 0,532
    expect(Math.abs(marte.gravidade - 0.38)).toBeLessThan(0.05);
    expect(marte.ano).toBeCloseTo(1.881, 2);
    const venus = mundoDe({ massa: 0.815, distancia: 0.723 });
    expect(venus.raio).toBeCloseTo(0.95, 1);
    expect(venus.luz).toBeCloseTo(1.91, 1);
    // Trappist-1e fica abaixo do limite de massa das estrelas; Kepler-1649c recebe 0,75 da luz em 19,5 dias.
    const kepler = mundoDe({ distancia: 0.0827 }, { massa: 0.198, idade: 5, metais: 0 });
    expect(kepler.ano * 365.25).toBeCloseTo(19.5, 0);
  });

  it('a maré trava planetas perto de anãs vermelhas, e não a Terra', () => {
    expect(mundoDe({}).tempoParaTravar).toBeGreaterThan(100);
    const perto = mundoDe({ distancia: 0.08 }, { massa: 0.2, idade: 5, metais: 0 });
    expect(perto.travada).toBe(true);
    expect(perto.tempoParaTravar).toBeLessThan(0.01);
    expect(perto.giro).toBeCloseTo(perto.ano * 8766, 3);
    expect(mundoDe({ distancia: 0.08, giro: 'livre' }, { massa: 0.2, idade: 5, metais: 0 }).travada).toBe(false);
    expect(mundoDe({ giro: 'travado' }).travada).toBe(true);
  });

  it('os gases somam sempre 100%', () => {
    const c = mudarGas(TERRA_DE_HOJE, 'co2', 0.96);
    expect(c.co2).toBe(0.96);
    expect(c.oxigenio + c.argonio + c.co2 + c.metano).toBeCloseTo(1, 9);
    expect(nitrogenio(c)).toBeCloseTo(0, 9);
    expect(mudarGas(TERRA_DE_HOJE, 'co2', 0.01).oxigenio).toBe(TERRA_DE_HOJE.oxigenio);
  });

  it('o metano esquenta como no artigo e, demais em ar sem oxigênio, vira neblina', () => {
    expect(calorDoMetano(1e-4, 1)).toBeCloseTo(7.2, 6);
    expect(calorDoMetano(1e-4, 0.5)).toBeCloseTo(6.2, 6);
    expect(calorDoMetano(METANO.daTerra, 1)).toBeLessThan(calorDoMetano(1e-5, 1));
    expect(mundoDe({ oxigenio: 0, co2: 0.01, metano: 0.003 }).nevoa).toBe(1);
    expect(mundoDe({ co2: 0.01, metano: 0.003 }).nevoa).toBe(0);
  });

  it('a água ferve antes com pouco ar', () => {
    expect(fervura(1.013)).toBeCloseTo(100, 1);
    expect(fervura(0.0061)).toBeLessThan(4);
    expect(estadoDaAgua(15, 30, 1)).toBe('liquida');
    expect(estadoDaAgua(15, 30, 0.01)).toBe('vapor');
    expect(estadoDaAgua(-30, -5, 1)).toBe('gelo');
    expect(estadoDaAgua(80, 90, 1)).toBe('vapor');
  });

  it('reconhece planetas hostis', () => {
    const marte = avaliar({ ...TERRA_DE_HOJE, massa: 0.107, ferro: 0.22, distancia: 1.524, pressao: 0.01, oxigenio: 0.001, co2: 0.95 });
    expect(marte.vida.nivel).toBe('grave');
    expect(marte.humanos.nivel).toBe('aviso');
    expect(marte.humanos.motivos.map((m) => m.motivo)).toContain('semAr');
    const venus = avaliar({ ...TERRA_DE_HOJE, massa: 0.815, distancia: 0.723, pressao: 20, oxigenio: 0, co2: 0.96 });
    expect(venus.vida.motivos.map((m) => m.motivo)).toEqual(expect.arrayContaining(['quente', 'ferve']));
    expect(venus.humanos.nivel).toBe('grave');
    expect(avaliar({ ...TERRA_DE_HOJE, massa: 8 }).vida.motivos.map((m) => m.motivo)).toContain('massaAlta');
    expect(avaliar({ ...TERRA_DE_HOJE, distancia: 1.3 }).vida.motivos.map((m) => m.motivo)).toContain('congela');
  });

  it('o dado earthlike sempre dá um planeta earthlike, dentro dos limites', () => {
    for (let i = 0; i < 25; i++) {
      const s = criarSorteio(`p${i}`, 'corpo'), estrela = sortearEstrela(s, true), dados = calcularEstrela(estrela);
      const sorteado = sortearCorpo(s, dados, true);
      const corpo = mudarGas(sorteado, 'co2', concluir(acharCo2({ corpo: sorteado, estrela, terra, tabelas: lerTabelas() })));
      const r = avaliar(corpo, estrela);
      expect(r.vida.nivel, JSON.stringify({ estrela, corpo, ...r })).not.toBe('grave');
      const l = limitesDoCorpo(corpo, dados, true);
      for (const [nome, [menor, maior]] of Object.entries(l)) {
        if (nome === 'gelo') continue; // só os anões têm parte de gelo
        const v = corpo[nome as keyof typeof l];
        expect(v, nome).toBeGreaterThanOrEqual(menor * 0.999); expect(v, nome).toBeLessThanOrEqual(maior * 1.001);
      }
      expect(ajustarCorpo(sorteado, dados, true)).toEqual(sorteado);
    }
  }, 60_000);

  it('nenhum canto dos controles dá valores inválidos', () => {
    for (const massaDaEstrela of [0.18, 30]) {
      const estrela = { massa: massaDaEstrela, idade: 0.005, metais: 0 }, dados = calcularEstrela(estrela);
      const l = limitesDoCorpo(TERRA_DE_HOJE, dados, false), nomes = Object.keys(l) as (keyof typeof l)[];
      for (let i = 0; i < 24; i++) {
        const s = criarSorteio(`canto${i}`, 'corpo');
        let corpo: Corpo = { ...TERRA_DE_HOJE, giro: (['auto', 'livre', 'travado'] as const)[i % 3]! };
        for (const nome of nomes) {
          const valor = l[nome][s.proximo() < 0.5 ? 0 : 1];
          corpo = nome === 'oxigenio' || nome === 'argonio' || nome === 'co2' || nome === 'metano' ? mudarGas(corpo, nome, valor) : { ...corpo, [nome]: valor };
        }
        const r = avaliar(corpo, estrela);
        for (const v of [...Object.values(r.mundo), ...Object.values(r.condicoes), r.termometro.media, r.termometro.minima, r.termometro.maxima, ...r.termometro.faixas])
          if (typeof v === 'number') expect(Number.isFinite(v), JSON.stringify(corpo)).toBe(true);
      }
    }
  }, 60_000);
});
