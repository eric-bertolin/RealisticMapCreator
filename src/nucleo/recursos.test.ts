import { describe, expect, it } from 'vitest';
import { lerTerra, montarClima } from './apoioDeTeste';
import { CLIMAS } from './climas';
import { DIAS_DO_MES, evaporacaoDoAno } from './clima';
import { CLIMA, SOLO } from './constantes';
import { areasDaFace, celulaDaDirecao, comMoldura, criarAmostra, ler, localizar, tabelas, totalDeCelulas } from './grade';
import {
  FERTILIDADE, GEMAS, MINERAIS, ROCHAS, SOLOS, faixasDasPlacas, gemasDe, mineraisDe, produtividade, rochaDe, soloDe, type LugarDaCrosta, type LugarDoSolo,
} from './recursos';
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

describe('rocha, minerais e gemas', () => {
  const crosta = (mudancas: Partial<LugarDaCrosta>): LugarDaCrosta => ({
    continental: true, altura: 600, costa: 200, limite: 400, arco: 0, choque: 0, dorsal: 0, serraGasta: 0, pontoQuente: 0, umidade: 1,
    media: 12, chuva: 800, latitude: 40, idade: 100, vida: true, ...mudancas,
  });
  const chance = (l: LugarDaCrosta, m: (typeof MINERAIS)[number]) => mineraisDe(l)[MINERAIS.indexOf(m)]!;
  const gema = (l: LugarDaCrosta, g: (typeof GEMAS)[number]) => gemasDe(l)[GEMAS.indexOf(g)]!;
  const rocha = (l: LugarDaCrosta) => ROCHAS[rochaDe(l)];
  // Lugares típicos.
  const arco = crosta({ arco: 0.9, limite: 150 }), escudo = crosta({ limite: 3000, costa: 1500 });
  const choque = crosta({ choque: 0.9, limite: 200 }), sutura = crosta({ choque: 1, limite: 10 });
  const dorsal = crosta({ continental: false, altura: -2500, dorsal: 1, idade: 1 });
  const baciaSeca = crosta({ altura: 50, umidade: 0.1 }), baciaUmida = crosta({ altura: 50, umidade: 2, latitude: 25 });
  const rift = crosta({ dorsal: 0.8, limite: 50 }), tropico = crosta({ media: 26, chuva: 2200, umidade: 1.6, latitude: 8 });
  const abissal = crosta({ continental: false, altura: -5000, costa: -1500, idade: 80 });

  it('liga cada mineral ao lugar onde se forma', () => {
    for (const m of ['cobre', 'molibdenio', 'ouro', 'prata'] as const) expect(chance(arco, m), m).toBeGreaterThan(0.4);
    for (const m of ['cobre', 'zinco'] as const) expect(chance(dorsal, m), m).toBeGreaterThan(0.5);
    for (const m of ['ouro', 'estanho', 'tungstenio'] as const) expect(chance(choque, m), m).toBeGreaterThan(0.4);
    for (const m of ['ferro', 'ouro', 'platina'] as const) expect(chance(escudo, m), m).toBeGreaterThan(0.2);
    expect(chance(sutura, 'cromo')).toBeGreaterThan(0.5);
    expect(chance(tropico, 'aluminio')).toBeGreaterThan(0.6);
    expect(chance(crosta({}), 'aluminio')).toBe(0);
    expect(chance(abissal, 'manganes')).toBeGreaterThan(0.4);
    expect(chance(rift, 'terrasRaras')).toBeGreaterThan(0.4);
    expect(chance(crosta({ arco: 0.4, umidade: 0.05, altura: 3500 }), 'litio')).toBeGreaterThan(0.6);
    expect(chance(crosta({ costa: 20 }), 'titanio')).toBeGreaterThan(0.3);
    for (const m of ['sal', 'gipsita', 'potassio'] as const) expect(chance(baciaSeca, m), m).toBeGreaterThan(0.3);
    expect(chance(baciaUmida, 'carvao')).toBeGreaterThan(0.3);
    expect(chance(crosta({ altura: 50, latitude: 20 }), 'fosfato')).toBeGreaterThan(0.3);
    expect(chance(crosta({ altura: 50, latitude: 60 }), 'fosfato')).toBe(0);
    expect(chance(crosta({}), 'ferro')).toBe(0);
  });

  it('o níquel de laterita precisa de rocha ultramáfica e clima tropical', () => {
    const quente = { media: 26, chuva: 2200 };
    expect(chance(crosta({ ...quente, choque: 1, limite: 10 }), 'niquel')).toBeGreaterThan(chance(sutura, 'niquel'));
  });

  it('sem vida, não há carvão, petróleo, gás, fosfato, grafite nem âmbar', () => {
    const semVida = (l: LugarDaCrosta) => ({ ...l, vida: false });
    for (const m of ['carvao', 'petroleo', 'gas', 'fosfato'] as const) {
      expect(chance(semVida(baciaUmida), m), m).toBe(0);
      expect(chance(baciaUmida, m), m).toBeGreaterThan(0);
    }
    expect(chance(semVida(escudo), 'grafite')).toBe(0);
    expect(gema(semVida(crosta({ altura: 50, costa: 100, umidade: 1.5 })), 'ambar')).toBe(0);
    expect(gema(crosta({ altura: 50, costa: 100, umidade: 1.5 }), 'ambar')).toBeGreaterThan(0);
  });

  it('liga cada gema ao lugar onde se forma', () => {
    expect(gema(escudo, 'diamante')).toBeGreaterThan(0.3);
    expect(gema(crosta({}), 'diamante')).toBe(0);
    expect(gema(choque, 'rubi')).toBeGreaterThan(0.3);
    expect(gema(crosta({ pontoQuente: 1 }), 'safira')).toBeGreaterThan(0.4);
    for (const g of ['esmeralda', 'jade'] as const) expect(gema(sutura, g), g).toBeGreaterThan(0.4);
    for (const g of ['turmalina', 'aguaMarinha', 'topazio', 'granada'] as const) expect(gema(choque, g), g).toBeGreaterThan(0.3);
    expect(gema(crosta({ altura: 50, umidade: 0.1 }), 'opala')).toBeGreaterThan(0.3);
    expect(gema(crosta({ pontoQuente: 1 }), 'ametista')).toBeGreaterThan(0.4);
    expect(gema(crosta({ arco: 0.9, umidade: 0.05 }), 'turquesa')).toBeGreaterThan(0.4);
    expect(gema(crosta({ arco: 0.9, umidade: 2 }), 'turquesa')).toBe(0);
    expect(gema(crosta({ pontoQuente: 1 }), 'peridoto')).toBeGreaterThan(0.3);
  });

  it('na Terra calculada, a bauxita fica nos lugares onde ela existe', () => {
    const n = 128, { altura } = lerTerra(), clima = montarClima(altura, n);
    const g = Math.round(Math.sqrt(clima.ar.temperatura.length / 72)), origem = totalDeCelulas(g);
    const meses = (campo: Float32Array) => Array.from({ length: 12 }, (_, m) => comMoldura(campo.subarray(m * origem, (m + 1) * origem), g));
    const t = meses(clima.ar.temperatura), p = meses(clima.chuva), a = criarAmostra(), mes = new Float64Array(12);
    const bauxita = (lat: number, lon: number) => {
      const r = Math.PI / 180, x = Math.cos(lat * r) * Math.cos(lon * r), y = Math.sin(lat * r), z = -Math.cos(lat * r) * Math.sin(lon * r);
      const h = Math.max(1, altura[celulaDaDirecao(n, x, y, z)]!);
      localizar(g, x, y, z, a);
      let media = 0, ano = 0;
      for (let m = 0; m < 12; m++) {
        mes[m] = ler(t[m]!, a) - (CLIMA.quedaPorKm * h) / 1000;
        media += mes[m]! / 12; ano += Math.max(0, ler(p[m]!, a)) * DIAS_DO_MES;
      }
      const l = crosta({ altura: h, media, chuva: ano, umidade: ano / Math.max(60, evaporacaoDoAno(mes)), latitude: Math.abs(lat) });
      return chance(l, 'aluminio');
    };
    // Grandes distritos de bauxita: Boké (Guiné), Jamaica e Trombetas (Pará). Weipa (Austrália) fica de fora: ali o clima calculado
    // dá 711 mm de chuva no ano, e o real passa de 1700 mm.
    const onde = { guine: bauxita(11, -14), jamaica: bauxita(18.2, -77.3), para: bauxita(-1.5, -56.4) };
    const fora = { saara: bauxita(23, 10), europa: bauxita(48, 10), siberia: bauxita(60, 100), patagonia: bauxita(-45, -69) };
    if (process.env.MOSTRAR) console.log('Bauxita na Terra calculada:', onde, fora);
    for (const [lugar, v] of Object.entries(onde)) expect(v, lugar).toBeGreaterThan(0.3);
    for (const [lugar, v] of Object.entries(fora)) expect(v, lugar).toBe(0);
  });

  it('nenhuma chance passa da máxima', () => {
    for (const l of [arco, escudo, choque, sutura, dorsal, baciaSeca, baciaUmida, rift, tropico, abissal]) {
      for (const v of mineraisDe(l)) expect(v).toBeLessThanOrEqual(0.9 + 1e-6);
      for (const v of gemasDe(l)) expect(v).toBeLessThanOrEqual(0.9 + 1e-6);
    }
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
    expect(rocha(dorsal)).toBe('basaltoOceanico');
    expect(rocha(crosta({ continental: false, altura: -3000, costa: -800 }))).toBe('vasaCalcaria');
    expect(rocha(abissal)).toBe('argilaVermelha');
    expect(rocha({ ...abissal, latitude: 65 })).toBe('vasaSilicosa');
    expect(rocha({ ...abissal, altura: -3000, vida: false })).toBe('argilaVermelha');
    expect(rocha(arco)).toBe('andesito');
    expect(rocha(crosta({ pontoQuente: 1 }))).toBe('basalto');
    expect(rocha(rift)).toBe('basalto');
    expect(rocha(sutura)).toBe('peridotito');
    expect(rocha(choque)).toBe('gnaisse');
    expect(rocha(crosta({ choque: 0.6 }))).toBe('xisto');
    expect(rocha(crosta({ choque: 0.35 }))).toBe('ardosia');
    expect(rocha(escudo)).toBe('gnaisse');
    expect(rocha(crosta({ altura: 50, umidade: 0.1 }))).toBe('evaporito');
    expect(rocha(crosta({ altura: 50, umidade: 0.4 }))).toBe('arenito');
    expect(rocha(crosta({ altura: 50, media: 25 }))).toBe('calcario');
    expect(rocha(crosta({ altura: 50 }))).toBe('folhelho');
    expect(rocha(crosta({ altura: -100, media: 25 }))).toBe('calcario');
    expect(rocha(crosta({ umidade: 0.1 }))).toBe('arenito');
    expect(rocha(crosta({}))).toBe('granito');
  });
});
