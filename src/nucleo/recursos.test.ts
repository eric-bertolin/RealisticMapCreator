import { describe, expect, it } from 'vitest';
import { lerTerra, montarClima } from './apoioDeTeste';
import { CLIMAS } from './climas';
import { DIAS_DO_MES, evaporacaoDoAno } from './clima';
import { CLIMA, SOLO } from './constantes';
import { areasDaFace, comMoldura, criarAmostra, ler, localizar, tabelas, totalDeCelulas } from './grade';
import { FERTILIDADE, MINERAIS, SOLOS, faixasDasPlacas, mineraisDe, produtividade, rochaDe, soloDe, type LugarDaCrosta, type LugarDoSolo } from './recursos';
import { calcularRios } from './rios';
import { concluir } from './tarefa';

const codigo = (s: string) => CLIMAS.indexOf(s as never);
const lugar = (mudancas: Partial<LugarDoSolo>): LugarDoSolo => ({
  clima: codigo('Cfb'), media: 10, chuva: 800, umidade: 1.3, altura: 200, desnivel: 2, vulcao: 0, drenagem: 100, ...mudancas,
});
const nome = (s: number) => SOLOS[s];

describe('produtividade (modelo de Miami)', () => {
  it('dá os valores da fórmula de Lieth (1975)', () => {
    // Floresta tropical: limitada pela temperatura.
    expect(produtividade(25, 3000)).toBeCloseTo(3000 / (1 + Math.exp(1.315 - 0.119 * 25)), 6);
    expect(produtividade(25, 3000)).toBeCloseTo(2520.8, 0);
    // Clima temperado seco: limitado pela chuva.
    expect(produtividade(10, 500)).toBeCloseTo(3000 * (1 - Math.exp(-0.000664 * 500)), 6);
    expect(produtividade(10, 500)).toBeCloseTo(847.6, 0);
    expect(produtividade(20, 0)).toBe(0);
  });
});

describe('solo', () => {
  it('segue o clima, o relevo e os vulcões', () => {
    expect(nome(soloDe(lugar({ clima: 0 })))).toBe('');
    expect(nome(soloDe(lugar({ clima: codigo('EF') })))).toBe('rocha');
    expect(nome(soloDe(lugar({ clima: codigo('ET') })))).toBe('gelissolo');
    expect(nome(soloDe(lugar({ clima: codigo('Dfc'), media: -8 })))).toBe('gelissolo');
    expect(nome(soloDe(lugar({ vulcao: 1 })))).toBe('andissolo');
    expect(nome(soloDe(lugar({ altura: 3500 })))).toBe('inceptissolo');
    expect(nome(soloDe(lugar({ drenagem: 1e6 })))).toBe('entissolo');
    expect(nome(soloDe(lugar({ clima: codigo('BWh'), chuva: 80 })))).toBe('aridissolo');
    expect(nome(soloDe(lugar({ clima: codigo('BSk'), chuva: 350 })))).toBe('molissolo');
    expect(nome(soloDe(lugar({ clima: codigo('Af'), media: 26 })))).toBe('oxissolo');
    expect(nome(soloDe(lugar({ clima: codigo('Cfa'), media: 17 })))).toBe('ultissolo');
    expect(nome(soloDe(lugar({ clima: codigo('Dfc'), media: 0 })))).toBe('espodossolo');
    expect(nome(soloDe(lugar({})))).toBe('alfissolo');
    expect(nome(soloDe(lugar({ clima: codigo('Dfb'), umidade: 0.5 })))).toBe('molissolo');
  });

  it('tem a fertilidade na ordem das fontes', () => {
    const f = (s: string) => FERTILIDADE[SOLOS.indexOf(s as never)]!;
    expect(f('molissolo')).toBeGreaterThan(f('alfissolo'));
    expect(f('alfissolo')).toBeGreaterThan(f('ultissolo'));
    expect(f('ultissolo')).toBeGreaterThan(f('oxissolo'));
    expect(f('aridissolo')).toBeLessThan(f('alfissolo'));
    expect(f('gelissolo')).toBeLessThan(f('espodossolo'));
  });

  it('na Terra calculada, os solos ficam perto da proporção real', () => {
    // Universidade de Idaho: parte da terra sem gelo de cada ordem.
    const real: Record<string, number> = {
      entissolo: 0.18, inceptissolo: 0.15, aridissolo: 0.12, alfissolo: 0.101, gelissolo: 0.091,
      ultissolo: 0.081, oxissolo: 0.075, molissolo: 0.07, espodossolo: 0.04, andissolo: 0.01,
    };
    const n = 128, { altura } = lerTerra(), clima = montarClima(altura, n);
    const rios = concluir(calcularRios(altura, n));
    const g = Math.round(Math.sqrt(clima.ar.temperatura.length / 72)), origem = totalDeCelulas(g);
    const meses = (campo: Float32Array) => Array.from({ length: 12 }, (_, m) => comMoldura(campo.subarray(m * origem, (m + 1) * origem), g));
    const t = meses(clima.ar.temperatura), p = meses(clima.chuva), d = tabelas.direcoes(n), a = criarAmostra(), mes = new Float64Array(12);
    const areas = areasDaFace(n), soma = new Map<string, number>(), viz = tabelas.vizinhas(n), km = (Math.PI / 2) * 6371 / n;
    let total = 0;
    for (let k = 0; k < altura.length; k++) {
      const h = rios.altura[k]! + rios.lago[k]!;
      if (h <= 0 || rios.lago[k]! > 0) continue;
      localizar(g, d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!, a);
      let media = 0, ano = 0;
      for (let m = 0; m < 12; m++) {
        mes[m] = ler(t[m]!, a) - (CLIMA.quedaPorKm * h) / 1000;
        media += mes[m]! / 12; ano += Math.max(0, ler(p[m]!, a)) * DIAS_DO_MES;
      }
      let desnivel = 0;
      for (let v = 0; v < 4; v++) desnivel = Math.max(desnivel, Math.abs(h - (rios.altura[viz[4 * k + v]!]! + rios.lago[viz[4 * k + v]!]!)));
      const s = nome(soloDe({
        clima: clima.clima[k]!, media, chuva: ano, umidade: ano / Math.max(60, evaporacaoDoAno(mes)), altura: h,
        desnivel: desnivel / km, vulcao: 0, drenagem: rios.drenagem[k]!,
      }))!;
      if (s === 'rocha') continue; // o gelo da Antártida e da Groenlândia não entra na conta
      const area = areas[k % (n * n)]!;
      soma.set(s, (soma.get(s) ?? 0) + area);
      total += area;
    }
    const parte = Object.fromEntries([...soma].map(([s, v]) => [s, Number((v / total).toFixed(3))]));
    if (process.env.MOSTRAR) console.log('Solos na Terra calculada:', parte, '\nReal:', real);
    // Sem vulcões no teste, o andissolo fica de fora; os outros devem existir e não passar de 2,5 vezes o real.
    for (const [s, v] of Object.entries(real)) {
      if (s === 'andissolo') continue;
      expect(parte[s] ?? 0, s).toBeGreaterThan(v / 4);
      expect(parte[s] ?? 0, s).toBeLessThan(v * 2.5 + 0.03);
    }
  });

  it('usa os limites das constantes', () => {
    expect(nome(soloDe(lugar({ clima: codigo('Dfc'), media: SOLO.permafrost + 0.1 })))).toBe('espodossolo');
    expect(nome(soloDe(lugar({ chuva: SOLO.chuvaMinima - 1 })))).toBe('rocha');
  });
});

describe('rocha e minérios', () => {
  const crosta = (mudancas: Partial<LugarDaCrosta>): LugarDaCrosta => ({
    continental: true, altura: 600, costa: 200, limite: 400, arco: 0, choque: 0, dorsal: 0, serraGasta: 0, pontoQuente: 0, umidade: 1, ...mudancas,
  });
  const chance = (l: LugarDaCrosta, m: (typeof MINERAIS)[number], vida = true) => mineraisDe(l, vida)[MINERAIS.indexOf(m)]!;

  it('liga cada minério à história das placas', () => {
    expect(chance(crosta({ arco: 0.9 }), 'cobre')).toBeGreaterThan(0.5);
    expect(chance(crosta({ continental: false, altura: -2500, dorsal: 1 }), 'zinco')).toBeGreaterThan(0.5);
    expect(chance(crosta({ choque: 1 }), 'estanho')).toBeGreaterThan(0.4);
    expect(chance(crosta({ limite: 3000, costa: 1500 }), 'diamante')).toBeGreaterThan(0.3);
    expect(chance(crosta({}), 'diamante')).toBe(0);
    expect(chance(crosta({ altura: 50, umidade: 0.1 }), 'sal')).toBeGreaterThan(0.5);
    expect(chance(crosta({ altura: 50, umidade: 2 }), 'carvao')).toBeGreaterThan(0.3);
  });

  it('sem vida, não há carvão nem petróleo', () => {
    const bacia = crosta({ altura: 50, umidade: 2 });
    expect(chance(bacia, 'carvao', false)).toBe(0);
    expect(chance(bacia, 'petroleo', false)).toBe(0);
    expect(chance(bacia, 'petroleo', true)).toBeGreaterThan(0);
  });

  it('põe vulcões, cordilheiras e dorsais nas mesmas faixas do relevo', () => {
    expect(faixasDasPlacas(100, 1, 0, 0, 0).arco).toBeGreaterThan(0.5);
    expect(faixasDasPlacas(1500, 1, 0, 0, 0).arco).toBeLessThan(0.01);
    expect(faixasDasPlacas(50, 0, 1, 0, 0).choque).toBeGreaterThan(0.5);
    expect(faixasDasPlacas(800, 0, 1, 0, 0).choque).toBe(0);
    expect(faixasDasPlacas(500, 0, 1, 1, 0).choque).toBeGreaterThan(0.3);
    expect(faixasDasPlacas(0, 0, 0, 0, 1).dorsal).toBe(1);
    expect(faixasDasPlacas(900, 0, 0, 0, 1).dorsal).toBeLessThan(0.01);
  });

  it('classifica a rocha', () => {
    const r = (l: LugarDaCrosta) => rochaDe(l);
    expect(r(crosta({ continental: false, altura: -4000 }))).toBe(0);
    expect(r(crosta({ arco: 0.9 }))).toBe(1);
    expect(r(crosta({ choque: 0.9 }))).toBe(2);
    expect(r(crosta({ limite: 3000, costa: 1500 }))).toBe(3);
    expect(r(crosta({ altura: 50 }))).toBe(4);
    expect(r(crosta({}))).toBe(5);
  });
});
