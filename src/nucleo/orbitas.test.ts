import { describe, expect, it } from 'vitest';
import { calcularEstrela, SOL } from './estrela';
import { TERRA_DE_HOJE } from './mundo';
import {
  anoDe, anomalia, astroDe, avaliarOrbitas, distanciaEstavel, folgaEntre, GM_DO_SOL, limiteDaEstrela, movimentoEm, ORBITA_PLANA, posicaoEm, trajetoDe, type Astro,
} from './orbitas';

const planeta = (id: string, distancia: number, massa = 1, excentricidade = 0): Astro =>
  ({ id, massa, raio: massa ** 0.27, densidade: 1, distancia, excentricidade, ...ORBITA_PLANA });
const sol = [1, 1] as const;

describe('órbitas', () => {
  it('a equação de Kepler fecha, mesmo em órbitas muito alongadas', () => {
    for (const e of [0, 0.2, 0.8, 0.97]) for (let m = -3.1; m < 3.14; m += 0.31) {
      const E = anomalia(m, e);
      expect(E - e * Math.sin(E)).toBeCloseTo(m, 10);
    }
  });

  it('depois de um ano, o planeta volta ao mesmo lugar, e passa pelo ponto mais próximo e pelo mais distante', () => {
    const t = { ...planeta('a', 2, 1, 0.5), periastro: 40, no: 70, plano: 30 }, ano = anoDe(2, 1), r = (anos: number) => Math.hypot(...posicaoEm(t, 1, anos));
    posicaoEm(t, 1, ano).forEach((v, k) => expect(v).toBeCloseTo(posicaoEm(t, 1, 0)[k]!, 9));
    expect(ano).toBeCloseTo(2.828, 3);
    expect(r(0)).toBeCloseTo(1, 9);
    expect(r(ano / 2)).toBeCloseTo(3, 9);
  });

  it('posição e velocidade devolvem a mesma órbita', () => {
    for (const t of [
      { distancia: 1.3, excentricidade: 0.4, periastro: 200, posicao: 100, plano: 25, no: 300 },
      { distancia: 0.2, excentricidade: 0.05, periastro: 10, posicao: 350, plano: 0, no: 0 },
    ]) {
      const volta = trajetoDe(movimentoEm(t, 1, 0), GM_DO_SOL);
      for (const [nome, v] of Object.entries(t)) expect(volta[nome as keyof typeof t]).toBeCloseTo(v, 5);
    }
    // Rápido demais para ficar preso.
    expect(trajetoDe({ p: [1, 0, 0], v: [0, 10, 0] }, GM_DO_SOL).distancia).toBeLessThan(0);
  });

  it('os planetas rochosos do Sistema Solar são estáveis', () => {
    const reais = [planeta('Mercúrio', 0.387, 0.055, 0.2056), planeta('Vênus', 0.723, 0.815, 0.007), planeta('Terra', 1, 1, 0.017), planeta('Marte', 1.524, 0.107, 0.093)];
    expect(avaliarOrbitas(reais, ...sol)).toEqual([]);
    // Júpiter e Saturno, estáveis, dão só o aviso leve.
    const grandes = [...reais, planeta('Júpiter', 5.2, 318, 0.049), planeta('Saturno', 9.58, 95, 0.052)];
    expect(avaliarOrbitas(grandes, ...sol).map((p) => [p.tipo, ...p.ids])).toEqual([['apertado', 'Júpiter', 'Saturno']]);
  });

  it('reconhece órbitas próximas, cruzadas e perto demais da estrela', () => {
    const tipos = (...a: Astro[]) => avaliarOrbitas(a, ...sol).map((p) => p.tipo);
    expect(folgaEntre(planeta('a', 1), planeta('b', 1.0442), 1)).toBeCloseTo(3.44, 1);
    expect(tipos(planeta('a', 1), planeta('b', 1.04))).toEqual(['perto']);
    expect(tipos(planeta('a', 1), planeta('b', 1.07))).toEqual([]); // dois planetas, longe o bastante
    expect(tipos(planeta('a', 1), planeta('b', 1.07), planeta('c', 2))).toEqual(['apertado']);
    expect(tipos(planeta('a', 1), planeta('b', 1.5, 1, 0.5))).toEqual(['cruzam']);
    // Uma órbita muito alongada alcança até quem não é vizinho.
    expect(tipos(planeta('a', 1), planeta('b', 2), planeta('c', 4, 1, 0.8))).toEqual(['cruzam', 'cruzam']);
    expect(tipos(planeta('a', 0.006))).toEqual(['estrela']);
    expect(limiteDaEstrela(1, 1, 1) / 0.00465).toBeCloseTo(1.55, 1);
  });

  it('corrigir acha a distância estável mais próxima', () => {
    const astros = [planeta('a', 1), planeta('b', 1.03), planeta('c', 1.5)], d = distanciaEstavel(astros, 'b', ...sol, [0.01, 500])!;
    const corrigidos = astros.map((a) => (a.id === 'b' ? { ...a, distancia: d } : a));
    expect(avaliarOrbitas(corrigidos, ...sol)).toEqual([]);
    expect(Math.abs(d - 1.03)).toBeLessThan(0.2);
    expect(distanciaEstavel(astros, 'b', ...sol, [1, 1.05])).toBeNull();
    expect(distanciaEstavel(astros, 'c', ...sol, [0.01, 500])).toBe(1.5);
  });

  it('o ano é o mesmo da tela do planeta', () => {
    const a = astroDe('t', TERRA_DE_HOJE, ORBITA_PLANA, SOL, calcularEstrela(SOL));
    expect(anoDe(a.distancia, SOL.massa)).toBe(1);
    expect(a.raio).toBe(1);
  });
});
