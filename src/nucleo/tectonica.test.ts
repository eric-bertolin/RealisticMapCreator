import { beforeAll, describe, expect, it } from 'vitest';
import { montarMundo, sortearDesenho } from './apoioDeTeste';
import { parteDeMar } from './continentes';
import { desempacotar, empacotar } from './empacotar';
import { arco } from './esfera';
import { aplicar, giroEm, inverso, juntar, matriz } from './giros';
import { medirPlacas, mudarMovimento, radianosPorMa } from './placas';
import { concluir } from './tarefa';
import { avancarCiclo, editar, iniciar, retratar, type Estado, type Evento, type Origem } from './tectonica';

const desenho = sortearDesenho('mundo') as ReturnType<typeof sortearDesenho> & Origem;
const avancar = (e: Estado, ciclos: number, o: Origem = desenho): Evento[] => {
  const eventos: Evento[] = [];
  let conhecidos: Parameters<typeof avancarCiclo>[2];
  for (let i = 0; i < ciclos; i++) { conhecidos = concluir(avancarCiclo(e, o, conhecidos)).limites; eventos.push(...e.eventos); }
  return eventos;
};
const copia = (e: Estado) => desempacotar(empacotar(e));

describe('giros', () => {
  it('juntar dois giros é aplicar um depois do outro, e o inverso desfaz', () => {
    const a = giroEm([1, 2, 3], 0.7), b = giroEm([-2, 1, 0], 1.9), p = [0, 0.6, 0.8] as const;
    const m = new Float64Array(36);
    [a, b, juntar(a, b), juntar(juntar(inverso(b), inverso(a)), juntar(a, b))].forEach((q, i) => matriz(q, m, 9 * i));
    const depois = aplicar(m, 0, aplicar(m, 9, p)), junto = aplicar(m, 18, p), volta = aplicar(m, 27, p);
    for (let i = 0; i < 3; i++) { expect(junto[i]).toBeCloseTo(depois[i]!, 12); expect(volta[i]).toBeCloseTo(p[i]!, 12); }
  });
});

describe('placas em movimento', () => {
  let e0: Estado, e: Estado, eventos: Evento[];
  beforeAll(() => {
    e0 = concluir(iniciar(desenho));
    e = copia(e0);
    eventos = avancar(e, 20);
  }, 60_000);

  it('o momento 0 é o desenho, sem mudar nenhuma célula', () => {
    const r = retratar(copia(e0));
    expect(r.placas).toEqual(desenho.placas);
    expect(r.continentes).toEqual(desenho.continentes);
    expect(r.giros).toEqual(desenho.giros);
  });

  it('avançar aos poucos, salvando e abrindo, dá o mesmo que avançar de uma vez', () => {
    let outro = copia(e0);
    for (let i = 0; i < 4; i++) { avancar(outro, i === 3 ? 11 : 3); outro = copia(outro); }
    expect(Buffer.from(empacotar(outro)).equals(Buffer.from(empacotar(e)))).toBe(true);
  }, 60_000);

  it('os continentes andam sem perder nem ganhar muita terra', () => {
    const r = retratar(e), antes = 1 - parteDeMar(desenho.continentes, 128), depois = 1 - parteDeMar(r.continentes, 128);
    expect(Math.abs(depois - antes)).toBeLessThan(0.03);
    let iguais = 0;
    r.continentes.forEach((c, k) => { if (c && desenho.continentes[k]) iguais++; });
    expect(iguais / r.continentes.reduce((a, b) => a + b, 0)).toBeLessThan(0.8);
  });

  it('o resultado tem sentido: placas, idades e montanhas dentro do esperado', () => {
    const { placas, passado, continentes, giros } = retratar(e), medidas = medirPlacas(placas, 128);
    expect(e.momentoMa).toBe(200);
    expect(medidas.length).toBe(giros.length);
    expect(giros.length).toBeGreaterThan(4);
    expect(giros.length).toBeLessThanOrEqual(40);
    expect(medidas.every((m) => m.parte > 0)).toBe(true);
    expect(passado.idade.every((v) => v >= 0)).toBe(true);
    expect(passado.serra.every((v, k) => v >= 0 && v <= 10_000 && (!!continentes[k] || v === 0))).toBe(true);
    expect(passado.bloco.every((b) => b < e.blocos.length)).toBe(true);
    // Há mar recém-nascido nas dorsais.
    expect(passado.idade.some((v, k) => !continentes[k] && v <= 10)).toBe(true);
    expect(eventos.some((v) => v.tipo === 'colisao')).toBe(true);
  });

  it('uma placa sozinha no giro anda na velocidade certa', () => {
    const giro = desenho.giros[0]!, q = giroEm(giro, radianosPorMa(giro) * 10), m = new Float64Array(9);
    matriz(q, m);
    const eixo = Math.hypot(...giro), p = [-giro[1] / eixo, giro[0] / eixo, 0] as const, t = Math.hypot(...p);
    const a = [p[0] / t, p[1] / t, 0] as const;
    // 1 cm/ano são 10 km por milhão de anos.
    expect(arco(a, aplicar(m, 0, a)) * 6371).toBeCloseTo(eixo * 100, 0);
  });

  it('o relevo de um momento segue o desenho dos continentes e guarda as montanhas', () => {
    const { placas, giros, continentes, passado } = retratar(e), n = 64;
    const r = montarMundo({ ...desenho, ilhas: false, placas, giros, continentes, passado }, n);
    expect(r.altura.every(Number.isFinite)).toBe(true);
    const terra = r.altura.reduce((s, h) => s + (h > 0 ? 1 : 0), 0) / r.altura.length;
    expect(Math.abs(terra - (1 - parteDeMar(continentes, 128)))).toBeLessThan(0.03);
    expect(Math.max(...r.altura)).toBeGreaterThan(3000);
  });

  it('editar um momento vale na hora, e o que não mudou guarda a história', () => {
    const antes = retratar(copia(e)), continentes = antes.continentes.slice();
    for (let k = 0; k < 5000; k++) continentes[k] = 1 - continentes[k]!;
    const giros = antes.giros.map((g, i) => (i === 0 ? mudarMovimento(g, medirPlacas(antes.placas, 128)[0]!.centro, 90, 6) : g));
    const depois = retratar(editar(copia(e), { placas: antes.placas, giros, continentes }, desenho));
    expect(depois.giros).toEqual(giros);
    let erradas = 0, historia = 0;
    continentes.forEach((c, k) => {
      if (depois.continentes[k] !== c) erradas++;
      if (k >= 5000 && depois.passado.serra[k] !== antes.passado.serra[k]) historia++;
    });
    expect(erradas / continentes.length).toBeLessThan(0.002);
    expect(historia / continentes.length).toBeLessThan(0.002);
    const novo = editar(copia(e), { placas: antes.placas, giros, continentes }, desenho);
    avancar(novo, 3);
    expect(novo.momentoMa).toBe(230);
  }, 60_000);

  it('aguenta casos extremos', () => {
    const total = desenho.placas.length;
    for (const [nome, o] of [
      ['uma placa', { ...desenho, placas: new Uint8Array(total), giros: [[0, 5, 0]] }],
      ['só mar', { ...desenho, continentes: new Uint8Array(total) }],
      ['só terra', { ...desenho, continentes: new Uint8Array(total).fill(1) }],
      ['paradas', { ...desenho, giros: desenho.giros.map(() => [0, 0, 0] as const) }],
      ['planeta pequeno', { ...desenho, raio: 0.5 }],
    ] as [string, Origem][]) {
      const x = concluir(iniciar(o));
      avancar(x, 3, o);
      const r = retratar(x);
      expect(r.placas.every((p) => p < r.giros.length), nome).toBe(true);
      expect(r.passado.idade.every(Number.isFinite), nome).toBe(true);
      if (nome === 'paradas') expect(r.continentes).toEqual(desenho.continentes);
    }
  }, 60_000);
});
