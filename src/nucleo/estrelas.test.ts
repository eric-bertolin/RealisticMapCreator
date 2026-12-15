import { describe, expect, it } from 'vitest';
import { RESTO } from './constantes';
import {
  ajustarEstrela, avaliarEstrelas as parecerDasEstrelas, brilhoDaAnaBranca, calcularEstrela, massaDaAnaBranca, origemDaAnaBranca, raioDaAnaBranca, SOL,
  type Companheira, type Estrela,
} from './estrela';
import {
  avaliarComEstrelas, avaliarEstrelas, dadosDoHospedeiro, distanciaDaCompanheira, faixaDoHospedeiro, hospedeiroSemCompanheira, lugaresDasEstrelas,
  luzesEm, razaoDaTripla, zonaDoHospedeiro,
} from './estrelas';
import { saidaDoHospedeiro, simularGravidade } from './gravidade';
import { calcularMundo, TERRA_DE_HOJE } from './mundo';
import type { Astro } from './orbitas';
import { concluir } from './tarefa';

const par = (massa: number, distancia: number, excentricidade: number, extra: Partial<Companheira> = {}): Companheira =>
  ({ tipo: 'estrela', massa, distancia, excentricidade, periastro: 0, posicao: 0, plano: 0, no: 0, ...extra });
const com = (e: Estrela, ...companheiras: Companheira[]): Estrela => ({ ...e, companheiras });

describe('restos de estrelas', () => {
  it('anã branca: massa de Cummings, raio de Nauenberg e brilho de Mestel batem com Sirius B', () => {
    expect(massaDaAnaBranca(1)).toBeCloseTo(0.569, 3);
    expect(origemDaAnaBranca(massaDaAnaBranca(3.2))).toBeCloseTo(3.2, 6);
    expect(raioDaAnaBranca(1.018)).toBeGreaterThan(0.007);
    expect(raioDaAnaBranca(1.018)).toBeLessThan(0.0085);
    const s = RESTO.siriusB;
    expect(brilhoDaAnaBranca(s.massa, s.resfriamento)).toBeCloseTo(s.raio ** 2 * (s.temperatura / 5772) ** 4, 6);
  });

  it('anã branca de 0,6 M☉ com 3 Ga de resfriamento tem a zona habitável a cerca de 0,01 UA (Agol, 2011)', () => {
    const origem = origemDaAnaBranca(0.6), idade = calcularEstrela({ massa: origem, idade: 0, metais: 0 }).vida + 3;
    const d = calcularEstrela({ massa: 0.6, idade, metais: 0, tipo: 'anaBranca' });
    expect(d.resfriamento).toBeCloseTo(3, 6);
    expect(d.luminosidade).toBeGreaterThan(1e-4);
    expect(d.luminosidade).toBeLessThan(3e-4);
    expect(d.zona.interna).toBeGreaterThan(0.005);
    expect(d.zona.externa).toBeLessThan(0.03);
    expect(parecerDasEstrelas({ massa: 0.6, idade, metais: 0, tipo: 'anaBranca' }).permite).toBe(true);
  });

  it('buraco negro e estrela de nêutrons não dão luz, e sozinhos não permitem earthlike', () => {
    const buraco = calcularEstrela({ massa: 10, idade: 1, metais: 0, tipo: 'buracoNegro' });
    expect(buraco.luminosidade).toBe(0);
    expect(buraco.raio * 695_700).toBeCloseTo(29.53, 1);
    expect(buraco.borda).toBeCloseTo(3 * buraco.raio, 12);
    expect(parecerDasEstrelas({ massa: 10, idade: 1, metais: 0, tipo: 'buracoNegro' }).permite).toBe(false);
    // Com uma companheira como o Sol, permite.
    expect(parecerDasEstrelas(com({ massa: 10, idade: 4.6, metais: 0, tipo: 'buracoNegro' }, par(1, 30, 0))).permite).toBe(true);
    expect(calcularEstrela({ massa: 1.4, idade: 1, metais: 0, tipo: 'neutrons' }).raio * 695_700).toBeCloseTo(12, 6);
  });

  it('ajusta a massa ao tipo e as companheiras à idade', () => {
    expect(ajustarEstrela({ massa: 1, idade: 4, metais: 0, tipo: 'buracoNegro' }, false).massa).toBe(RESTO.buracoMinimo);
    // Uma companheira de 5 M☉ não vive 4,6 Ga: a massa cai até a que ainda vive.
    const ajustada = ajustarEstrela(com(SOL, par(5, 30, 0)), false).companheiras![0]!;
    expect(ajustada.massa).toBeLessThan(1.5);
    expect(calcularEstrela({ massa: ajustada.massa, idade: 0, metais: 0 }).vida).toBeGreaterThanOrEqual(SOL.idade * 0.999);
  });
});

describe('duas e três estrelas', () => {
  it('sem companheiras, tudo fica como era', () => {
    const d = calcularEstrela(SOL);
    expect(dadosDoHospedeiro(SOL, 'A')).toEqual(d);
    expect(zonaDoHospedeiro(SOL, 'A')).toEqual(d.zona);
    expect(faixaDoHospedeiro(SOL, 'A')).toEqual([0, Infinity]);
    expect(lugaresDasEstrelas(SOL, 12)).toEqual([[0, 0, 0]]);
  });

  it('Kepler-16: em volta do par, estável a partir de 0,65 UA; o planeta real está em 0,70 (Holman e Wiegert, 1999)', () => {
    const e = com({ massa: 0.69, idade: 3, metais: 0 }, par(0.2, 0.224, 0.159));
    expect(faixaDoHospedeiro(e, 'AB')[0]).toBeCloseTo(0.644, 2);
    const kepler16b = { id: 'b', massa: 105, raio: 8.4, densidade: 0.18, distancia: 0.7048, excentricidade: 0.007, periastro: 0, posicao: 0, plano: 0, no: 0, em: 'AB' as const };
    expect(avaliarComEstrelas([kepler16b], e)).toEqual([]);
    expect(avaliarComEstrelas([{ ...kepler16b, distancia: 0.5 }], e)).toEqual([{ tipo: 'estrelas', nivel: 'grave', ids: ['b'], lado: 'dentro' }]);
  });

  it('α Centauri: um planeta em volta de A fica estável até cerca de 2,8 UA', () => {
    const e = com({ massa: 1.1, idade: 5, metais: 0.2 }, par(0.907, 23.4, 0.52));
    expect(faixaDoHospedeiro(e, 'A')[1]).toBeCloseTo(2.77, 1);
    expect(faixaDoHospedeiro(e, 'B')[1]).toBeLessThan(faixaDoHospedeiro(e, 'A')[1]);
  });

  it('a luz da companheira soma, e a zona habitável conta as duas', () => {
    const e = com(SOL, par(1, 20, 0)), terra = calcularMundo(TERRA_DE_HOJE, e, calcularEstrela(SOL));
    expect(terra.luz).toBeCloseTo(1 + 1 / 400, 3);
    expect(luzesEm(e, 'AB', 100, 0).map((l) => l.luz)).toEqual([1e-4, 1e-4]);
    // Em volta do par igual, a zona fica √2 vezes mais longe.
    expect(zonaDoHospedeiro(e, 'AB').interna / calcularEstrela(SOL).zona.interna).toBeCloseTo(Math.SQRT2, 6);
    // A órbita de 1 ano fica mais curta em volta de duas estrelas.
    expect(calcularMundo({ ...TERRA_DE_HOJE, distancia: 100, em: 'AB' }, e, calcularEstrela(SOL)).ano).toBeCloseTo(1000 / Math.SQRT2, 0);
  });

  it('três estrelas: critério de Mardling e Aarseth e o Corrigir da terceira', () => {
    const e = com(SOL, par(1, 1, 0), par(1, 2, 0));
    expect(razaoDaTripla(e)).toBeCloseTo(2.8 * 1.5 ** 0.4, 6);
    expect(avaliarEstrelas(e)).toContainEqual({ tipo: 'tripla', nivel: 'grave', estrela: 2 });
    const longe = distanciaDaCompanheira(e, 2)!;
    expect(longe).toBeGreaterThanOrEqual(razaoDaTripla(e));
    expect(avaliarEstrelas(com(SOL, par(1, 1, 0), par(1, longe, 0)))).toEqual([]);
  });

  it('estrelas que se encostam ou trocam matéria', () => {
    expect(avaliarEstrelas(com(SOL, par(1, 0.005, 0)))).toEqual([{ tipo: 'tocam', nivel: 'grave', estrela: 1 }]);
    expect(avaliarEstrelas(com(SOL, par(1, 0.012, 0)))).toEqual([{ tipo: 'trocam', nivel: 'aviso', estrela: 1 }]);
  });

  it('quem gira em volta de quem quando uma companheira sai', () => {
    expect(hospedeiroSemCompanheira('B', 1)).toBeNull();
    expect(hospedeiroSemCompanheira('AB', 1)).toBe('A');
    expect(hospedeiroSemCompanheira('C', 1)).toBe('B');
    expect(hospedeiroSemCompanheira('ABC', 1)).toBe('AB');
    expect(hospedeiroSemCompanheira('ABC', 2)).toBe('AB');
    expect(hospedeiroSemCompanheira('C', 2)).toBeNull();
  });

  it('na gravidade, a outra estrela arranca um planeta longe demais da dele', () => {
    const e = com(SOL, par(1, 3, 0));
    const terra: Astro = { id: 't', massa: 1, raio: 1, densidade: 1, distancia: 1.2, excentricidade: 0, periastro: 0, posicao: 0, plano: 0, no: 0 };
    expect(avaliarComEstrelas([terra], e)[0]).toMatchObject({ tipo: 'estrelas', lado: 'fora' });
    const d = concluir(simularGravidade({ massaDaEstrela: 1, raioDaEstrela: 1, astros: [terra], anos: 0, fugaEm: saidaDoHospedeiro(e, 'A'), estrelas: { estrela: e, em: 'A' } }));
    expect(['fuga', 'queda']).toContain(d.tipo);
    expect(d.anos).toBeLessThan(200);
  });
});
