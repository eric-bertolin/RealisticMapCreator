/** Edições do God Mode: pincel, rios desenhados e biomas forçados. */
import { describe, expect, it } from 'vitest';
import { lerTerra } from './apoioDeTeste';
import { LISTA_DE_BIOMAS } from './climas';
import { RETOQUE, RIOS, TERRA } from './constantes';
import { celulaDaDirecao, comMoldura, GRADE_MEDIA, tabelas, totalDeCelulas, type Vetor } from './grade';
import { apagarRios, biomasDaFace, cavarRios, mudarAltura, mudarBioma, pincelar, somarAltura, tracarRio } from './retoques';
import { calcularRios } from './rios';
import { calcularSuperficie } from './superficie';
import { concluir } from './tarefa';

const n = GRADE_MEDIA, total = totalDeCelulas(n);
const unitario = (x: number, y: number, z: number): Vetor => { const r = Math.hypot(x, y, z); return [x / r, y / r, z / r]; };

describe('pincel', () => {
  it('é mais forte no meio, some na borda e não soma ao passar de novo', () => {
    const marcas = new Float32Array(total), p = unitario(1, 0.2, 0.1), raio = 0.05;
    pincelar(marcas, n, p, p, raio);
    expect(marcas[celulaDaDirecao(n, ...p)]).toBeGreaterThan(0.95);
    const longe = celulaDaDirecao(n, ...unitario(1, 0.2 + 2 * raio, 0.1));
    expect(marcas[longe]).toBe(0);
    const antes = Float32Array.from(marcas);
    pincelar(marcas, n, p, p, raio);
    expect(marcas).toEqual(antes);
  });

  it('cobre a faixa inteira entre dois pontos', () => {
    const marcas = new Float32Array(total), a = unitario(1, -0.1, 0), b = unitario(1, 0.1, 0);
    pincelar(marcas, n, a, b, 0.03);
    expect(marcas[celulaDaDirecao(n, ...unitario(1, 0, 0))]).toBeGreaterThan(0.9);
    expect(marcas[celulaDaDirecao(n, ...unitario(1, 0, 0.2))]).toBe(0);
  });
});

describe('camadas', () => {
  const marcas = new Float32Array(total);
  pincelar(marcas, n, unitario(0, 1, 0.1), unitario(0, 1, 0.1), 0.08);
  const meio = celulaDaDirecao(n, ...unitario(0, 1, 0.1));

  it('sobe, desce, nivela e apaga a altura, sem passar do limite', () => {
    const subiu = mudarAltura(null, marcas, 'subir', 1000, null, 0)!;
    expect(subiu[meio]).toBeGreaterThan(950);
    expect(mudarAltura(subiu, marcas, 'descer', 1000, null, 0)?.[meio] ?? 0).toBeLessThan(50);
    const atual = new Float32Array(total).fill(300);
    expect(mudarAltura(null, marcas, 'nivelar', 0, atual, 2000)![meio]).toBeGreaterThan(1600);
    expect(mudarAltura(subiu, marcas, 'apagar', 0, null, 0)?.[meio] ?? 0).toBeLessThan(50);
    let alta: Int16Array | null = null;
    for (let i = 0; i < 20; i++) alta = mudarAltura(alta, marcas, 'subir', 5000, null, 0);
    expect(alta![meio]).toBe(RETOQUE.alturaMaxima);
    // Sem nenhuma mudança, a camada some.
    expect(mudarAltura(null, new Float32Array(total), 'subir', 1000, null, 0)).toBeNull();
  });

  it('força o bioma e volta ao calculado', () => {
    const forcado = mudarBioma(null, marcas, 3)!;
    expect(forcado[meio]).toBe(4);
    expect(mudarBioma(forcado, marcas, -1)).toBeNull();
  });

  it('o traço do rio tem pontos próximos, e a borracha tira o rio', () => {
    const passo = (RETOQUE.passoDoRio * Math.PI) / 2 / n;
    const rio = tracarRio([unitario(1, 0, 0), unitario(1, 0.2, 0), unitario(1, 0.4, 0.05)])!;
    for (let p = 3; p < rio.length; p += 3) {
      const d = rio[p - 3]! * rio[p]! + rio[p - 2]! * rio[p + 1]! + rio[p - 1]! * rio[p + 2]!;
      expect(Math.acos(Math.min(1, d))).toBeLessThan(1.01 * passo);
    }
    expect(tracarRio([unitario(1, 0, 0), unitario(1, 0.001, 0)])).toBeNull();
    const borracha = new Float32Array(total);
    pincelar(borracha, n, unitario(1, 0.2, 0), unitario(1, 0.2, 0), 0.02);
    expect(apagarRios([rio], borracha, n)).toEqual([]);
    expect(apagarRios([rio], marcas, n)).toEqual([rio]);
  });

  it('a altura somada é lida suave na grade fina', () => {
    const camada = comMoldura(new Float32Array(total).fill(250), n), altura = new Float32Array(256 * 256);
    somarAltura(altura, 256, 2, camada);
    for (const v of altura) expect(v).toBeCloseTo(250, 3);
  });

  it('o bioma da grade média vale nas células finas de dentro dela', () => {
    const bioma = new Uint8Array(total);
    bioma[2 * n * n + 5 * n + 7] = 9;
    const fino = biomasDaFace(bioma, 4 * n, 2);
    expect(fino[(5 * 4 + 2) * 4 * n + 7 * 4 + 3]).toBe(9);
    expect(fino.reduce((s, v) => s + (v ? 1 : 0), 0)).toBe(16);
  });
});

describe('rio desenhado', () => {
  const terra = lerTerra();
  // Um traço pelo meio da África, de leste a oeste, longe dos rios grandes: termina no Atlântico.
  const lat = 8 * (Math.PI / 180), ponto = (lon: number): Vetor => {
    const l = (lon * Math.PI) / 180;
    return [Math.cos(lat) * Math.cos(l), Math.sin(lat), -Math.cos(lat) * Math.sin(l)];
  };
  const pontos = Array.from({ length: 31 }, (_, i) => ponto(28 - i));
  const rio = tracarRio(pontos)!;

  it('a água segue o traço desde a nascente até o mar, e o rio aparece', () => {
    const altura = Float32Array.from(terra.altura);
    const nascentes = cavarRios(altura, n, [rio]);
    expect(nascentes).toHaveLength(1);
    const r = concluir(calcularRios(altura, n, undefined, 1, nascentes));
    // Segue o destino da água a partir da nascente.
    let k = nascentes[0]!.celula, passos = 0, longe = 0;
    const caminho = new Set<number>();
    for (let p = 0; p < rio.length; p += 3) caminho.add(celulaDaDirecao(n, rio[p]!, rio[p + 1]!, rio[p + 2]!));
    const viz = tabelas.vizinhas8(n);
    while (r.destino[k]! >= 0 && passos < 10_000) {
      const perto = caminho.has(k) || Array.from({ length: 8 }, (_, v) => viz[8 * k + v]!).some((o) => caminho.has(o));
      if (!perto) longe++;
      expect(r.drenagem[k]).toBeGreaterThanOrEqual(RIOS.areaVisivel);
      k = r.destino[k]!;
      passos++;
    }
    expect(passos).toBeGreaterThan(20);
    expect(longe).toBeLessThan(3);
    expect(r.altura[k]! + r.lago[k]!).toBeLessThanOrEqual(0.5); // chegou ao mar
  });

  it('um traço que começa no mar nasce no primeiro ponto em terra', () => {
    const altura = Float32Array.from(terra.altura);
    // Do Atlântico para dentro da África, e de volta ao mar.
    const dePontos = tracarRio([...Array.from({ length: 6 }, (_, i) => ponto(-25 + i * 2)), ...pontos.slice().reverse()])!;
    const [nascente] = cavarRios(altura, n, [dePontos]);
    expect(nascente).toBeDefined();
    expect(terra.altura[nascente!.celula]).toBeGreaterThan(0);
    // Só um traço inteiro no mar não faz nada.
    expect(cavarRios(Float32Array.from(terra.altura), n, [tracarRio(Array.from({ length: 8 }, (_, i) => ponto(-35 + i)))!])).toEqual([]);
  });

  it('sem rio desenhado, nada muda', () => {
    const altura = Float32Array.from(terra.altura);
    expect(cavarRios(altura, n, [])).toEqual([]);
    expect(altura).toEqual(terra.altura);
  });
});

describe('bioma forçado na superfície', () => {
  const temperatura = new Float32Array(12 * totalDeCelulas(64)).fill(-20), chuva = new Float32Array(12 * totalDeCelulas(64)).fill(0.5);
  const pedido = { n: 64, face: 0, altura: new Float32Array(64 * 64).fill(200), temperatura, chuva, condicoes: TERRA };

  it('troca a cor com vida, guarda o bioma e deixa o clima e a cor sem vida', () => {
    const bioma = new Uint8Array(total).fill(1 + LISTA_DE_BIOMAS.indexOf('florestaTropical'));
    const livre = concluir(calcularSuperficie(pedido)), forcada = concluir(calcularSuperficie({ ...pedido, bioma }));
    expect(livre.forcado).toBeNull();
    expect(forcada.forcado![100]).toBe(1 + LISTA_DE_BIOMAS.indexOf('florestaTropical'));
    expect(forcada.clima).toEqual(livre.clima);
    expect(forcada.esteril).toEqual(livre.esteril);
    expect(forcada.vida).not.toEqual(livre.vida);
    // Floresta: verde mais forte que o vermelho.
    expect(forcada.vida[3 * 100 + 1]).toBeGreaterThan(forcada.vida[3 * 100]!);
  });

  it('no mar não há bioma forçado', () => {
    const bioma = new Uint8Array(total).fill(1);
    const r = concluir(calcularSuperficie({ ...pedido, altura: new Float32Array(64 * 64).fill(-100), bioma }));
    expect(r.forcado).toBeNull();
  });
});
