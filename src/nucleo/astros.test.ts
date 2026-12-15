import { describe, expect, it } from 'vitest';
import { lerTabelas } from './apoioDeTeste';
import {
  aneisIniciais, calorDeMare, classeDoGasoso, limiteDosAneis, limiteDosSatelites, raioDoAnao, raioDoGasoso, redondo, ventosDoGasoso,
} from './astros';
import { estimarClima } from './clima';
import { RAIO_DA_TERRA_KM } from './constantes';
import { avaliarEstrela, calcularEstrela, SOL } from './estrela';
import { avaliarHumanos, avaliarVida, calcularMundo, condicoesDe, TERRA_DE_HOJE, type Centro, type Corpo } from './mundo';
import { concluir } from './tarefa';

const KM_POR_UA = 1.496e8;
const dados = calcularEstrela(SOL);
const jupiter: Corpo = { ...TERRA_DE_HOJE, tipo: 'gasoso', massa: 317.8, distancia: 5.203, excentricidade: 0.048, dia: 9.93, inclinacao: 3.1 };
const centroDe = (c: Corpo): Centro => ({ id: 'p', massa: c.massa, distancia: c.distancia, excentricidade: c.excentricidade });
/** Satélite de rocha, pequeno e sem ar, à distância em km do planeta. */
const lua = (massa: number, km: number, excentricidade: number): Corpo =>
  ({ ...TERRA_DE_HOJE, tipo: 'anao', gelo: 0, ferro: 0, massa, distancia: km / KM_POR_UA, excentricidade, pressao: 0.001, oxigenio: 0 });

describe('gigantes gasosos', () => {
  it('Júpiter, Saturno e Netuno têm o raio medido', () => {
    expect(raioDoGasoso(317.8)).toBeCloseTo(11.21, 2);
    expect(raioDoGasoso(95.16)).toBeCloseTo(9.449, 2);
    expect(raioDoGasoso(17.15)).toBeCloseTo(3.883, 2);
    // Fora dos pontos, segue Chen e Kipping (2017): mais massa quase não muda o raio.
    expect(raioDoGasoso(3000)).toBeGreaterThan(10);
    expect(raioDoGasoso(3000)).toBeLessThan(11.21);
    expect(raioDoGasoso(5)).toBeLessThan(3.883);
  });

  it('Júpiter fica a cerca de 110 K, com faixas de amônia e duas dezenas de faixas', () => {
    const m = calcularMundo(jupiter, SOL, dados);
    expect(m.equilibrio).toBeGreaterThan(105);
    expect(m.equilibrio).toBeLessThan(115);
    expect(classeDoGasoso(m.equilibrio, jupiter.massa)).toBe('amonia');
    const { vento, faixas } = ventosDoGasoso(m.raio, m.giro, m.equilibrio);
    expect(vento).toBeCloseTo(30, 0);
    expect(faixas).toBeGreaterThan(15);
    expect(faixas).toBeLessThan(25);
    expect(m.campo).toBe('forte');
  });

  it('classes de Sudarsky: Netuno é de gelo, e um Júpiter quente perde as faixas', () => {
    const netuno = calcularMundo({ ...jupiter, massa: 17.15, distancia: 30.07, dia: 16.1 }, SOL, dados);
    expect(classeDoGasoso(netuno.equilibrio, 17.15)).toBe('gelo');
    const quente = calcularMundo({ ...jupiter, distancia: 0.05 }, SOL, dados);
    expect(quente.travada).toBe(true);
    expect(classeDoGasoso(quente.equilibrio, jupiter.massa)).toBe('escuro');
    expect(ventosDoGasoso(quente.raio, quente.giro, quente.equilibrio).faixas).toBeLessThan(4);
  });

  it('não é earthlike nem tem chão', () => {
    const mundo = calcularMundo(jupiter, SOL, dados);
    const s = { corpo: jupiter, estrela: SOL, dados, mundo, agua: 0, crostaUnica: false, termometro: null };
    expect(avaliarVida(s, true).motivos).toContainEqual({ motivo: 'gasoso', nivel: 'grave' });
    expect(avaliarHumanos(s).nivel).toBe('grave');
  });
});

describe('planetas anões', () => {
  it('Plutão e Ceres têm o tamanho certo e são redondos; um corpo de 100 km não é', () => {
    const plutao = raioDoAnao(0.0022, 0.6) * RAIO_DA_TERRA_KM, ceres = raioDoAnao(0.00016, 0.25) * RAIO_DA_TERRA_KM;
    expect(plutao).toBeGreaterThan(1100);
    expect(plutao).toBeLessThan(1300);
    expect(ceres).toBeGreaterThan(400);
    expect(ceres).toBeLessThan(520);
    expect(redondo(plutao, 0.6)).toBe(true);
    expect(redondo(ceres, 0.25)).toBe(true);
    expect(redondo(100, 0.5)).toBe(false);
  });
});

describe('satélites', () => {
  it('Io recebe cerca de 2 W/m² de calor de maré, e isso o enche de vulcões', () => {
    const io = lua(0.015, 421_700, 0.0041);
    // Fórmula pura, com o raio de Io (1821 km) e o k₂/Q dele (Lainey et al., 2009).
    expect(calorDeMare(317.8, 1821 / RAIO_DA_TERRA_KM, io.distancia, 0.0041, 0.015)).toBeGreaterThan(1.5);
    expect(calorDeMare(317.8, 1821 / RAIO_DA_TERRA_KM, io.distancia, 0.0041, 0.015)).toBeLessThan(3);
    const mundo = calcularMundo(io, SOL, dados, centroDe(jupiter));
    expect(mundo.mare).toBeGreaterThan(1);
    expect(mundo.travada).toBe(true);
    expect(mundo.giro).toBeCloseTo(42.5, 0); // 1,77 dia
    expect(mundo.ano).toBeCloseTo(calcularMundo(jupiter, SOL, dados).ano, 5);
  });

  it('a Lua tem calor de maré desprezível, e Io e a Lua ficam dentro do limite de Domingos et al. (2006)', () => {
    const terra = { ...TERRA_DE_HOJE }, luaDaTerra = lua(0.0123, 384_400, 0.0549);
    expect(calcularMundo(luaDaTerra, SOL, dados, centroDe(terra)).mare).toBeLessThan(0.01);
    expect(luaDaTerra.distancia).toBeLessThan(limiteDosSatelites(terra, 1, 0.0549));
    expect(lua(0.015, 421_700, 0).distancia).toBeLessThan(limiteDosSatelites(jupiter, 1, 0.0041));
    // Calisto, a 1,88 milhão de km, também; a 30 milhões de km Júpiter já não segura nada.
    expect(1.883e6 / KM_POR_UA).toBeLessThan(limiteDosSatelites(jupiter, 1, 0.007));
    expect(3e7 / KM_POR_UA).toBeGreaterThan(limiteDosSatelites(jupiter, 1, 0));
  });

  it('um satélite do tamanho da Terra, em volta de um Júpiter na zona habitável, pode ser earthlike', () => {
    const quente = { ...jupiter, distancia: 1 }, corpo: Corpo = { ...TERRA_DE_HOJE, distancia: 1e6 / KM_POR_UA, excentricidade: 0.001 };
    const centro = centroDe(quente), mundo = calcularMundo(corpo, SOL, dados, centro);
    expect(mundo.travada).toBe(true);
    expect(mundo.faceParaEstrela).toBe(false); // trava no planeta, então tem dia e noite
    const condicoes = condicoesDe(corpo, mundo);
    const termometro = concluir(estimarClima({ condicoes, terra: 0.29, tabelas: lerTabelas() }));
    const vida = avaliarVida({ corpo, estrela: SOL, dados, mundo, agua: 1, crostaUnica: false, termometro, centro }, avaliarEstrela(SOL, dados).permite);
    expect(vida.nivel).not.toBe('grave');
  });
});

describe('anéis', () => {
  it('os de gelo de Saturno ficam dentro do limite de Roche, a cerca de 2,2 raios', () => {
    const saturno = calcularMundo({ ...jupiter, massa: 95.16, distancia: 9.54, dia: 10.6 }, SOL, dados);
    const limite = limiteDosAneis(saturno.densidade, 1);
    expect(limite).toBeGreaterThan(2);
    expect(limite).toBeLessThan(2.5);
    const a = aneisIniciais(saturno.densidade);
    expect(a.externo).toBeLessThanOrEqual(limite);
    expect(a.interno).toBeLessThan(a.externo);
    // Anéis de rocha, mais densos, só existem mais perto.
    expect(limiteDosAneis(saturno.densidade, 0)).toBeLessThan(limite);
  });
});
