import { describe, expect, it } from 'vitest';
import { andar, NUMEROS_POR_ASTRO, simularGravidade, Simulacao } from './gravidade';
import { GM_DO_SOL, movimentoEm, ORBITA_PLANA, posicaoEm, type Astro } from './orbitas';
import { concluir } from './tarefa';

const planeta = (id: string, distancia: number, massa = 1, mais: Partial<Astro> = {}): Astro =>
  ({ id, massa, raio: massa ** 0.27, densidade: 1, distancia, excentricidade: 0, ...ORBITA_PLANA, ...mais });
const sistema = (...astros: Astro[]) => ({ massaDaEstrela: 1, raioDaEstrela: 1, astros, anos: 0 });

describe('gravidade passo a passo', () => {
  it('um planeta sozinho segue a fórmula de Kepler', () => {
    const t = planeta('a', 1, 1, { excentricidade: 0.6, plano: 20, periastro: 50 }), { p, v } = movimentoEm(t, 1, 0);
    const x = Float64Array.from(p), y = Float64Array.from(v);
    for (let i = 0; i < 37; i++) andar(x, y, 0, GM_DO_SOL, 0.11);
    posicaoEm(t, 1, 37 * 0.11).forEach((q, k) => expect(x[k]).toBeCloseTo(q, 9));
  });

  it('a energia se conserva, inclusive com encontros próximos', () => {
    const erro = (passos: number, ...astros: Astro[]) => {
      const s = new Simulacao(sistema(...astros)), antes = s.energia();
      let pior = 0;
      for (let i = 0; i < passos && !s.fim; i++) { s.passo(); pior = Math.max(pior, Math.abs(s.energia() / antes - 1)); }
      return pior;
    };
    expect(erro(60_000, planeta('a', 1, 5), planeta('b', 1.4, 5, { posicao: 90 }), planeta('c', 2.2, 8, { excentricidade: 0.1 }))).toBeLessThan(1e-6);
    for (const posicao of [60, 120, 200]) expect(erro(60_000, planeta('a', 1, 5), planeta('b', 1.05, 8, { posicao }))).toBeLessThan(2e-5);
  });

  it('planetas separados continuam onde estavam', () => {
    const s = new Simulacao(sistema(planeta('a', 1), planeta('b', 1.5, 1, { posicao: 200 })));
    for (let i = 0; i < 30_000; i++) { s.passo(); if (i % 64 === 0) s.ajustarPasso(); }
    expect(s.fim).toBeNull();
    expect(s.trajeto(0).distancia).toBeCloseTo(1, 3);
    expect(s.trajeto(1).distancia).toBeCloseTo(1.5, 3);
  });

  it('planetas na mesma região colidem, e viram um só', () => {
    const astros = [planeta('a', 1, 3), planeta('b', 1.02, 1, { posicao: 60 })], d = concluir(simularGravidade(sistema(...astros)));
    expect(d.tipo).toBe('colisao');
    expect(d.envolvidos).toEqual(['a', 'b']); // o maior primeiro
    expect(d.restantes.map((r) => r.id)).toEqual(['a']);
    expect(d.restantes[0]!.trajeto.distancia).toBeGreaterThan(0.95);
    expect(d.restantes[0]!.trajeto.distancia).toBeLessThan(1.07);
    // Os últimos quadros terminam com os dois encostados.
    const n = 2 * NUMEROS_POR_ASTRO, f = d.final.estados.subarray(d.final.estados.length - n);
    expect(Math.hypot(f[0]! - f[6]!, f[1]! - f[7]!, f[2]! - f[8]!)).toBeLessThan(1e-3);
    expect(d.final.anos.at(-1)).toBe(d.anos);
    expect(d.resumo.estados.length).toBe(d.resumo.anos.length * n);
    // A mesma configuração dá sempre o mesmo fim.
    expect(concluir(simularGravidade(sistema(...astros))).anos).toBe(d.anos);
  });

  it('longe da estrela, um planeta pesado lança o outro para fora', () => {
    const d = concluir(simularGravidade(sistema(planeta('grande', 10, 900), planeta('leve', 12, 300, { posicao: 220, plano: 3 }))));
    expect(d.tipo).toBe('fuga');
    expect(d.envolvidos).toEqual(['leve']);
    expect(d.restantes.map((r) => r.id)).toEqual(['grande']);
  });

  it('uma órbita que encosta na estrela termina em queda', () => {
    const d = concluir(simularGravidade(sistema(planeta('a', 0.1, 1, { excentricidade: 0.95, posicao: 180 }), planeta('b', 1))));
    expect(d.tipo).toBe('queda');
    expect(d.envolvidos).toEqual(['a']);
    expect(d.anos).toBeLessThan(0.1);
  });
});
