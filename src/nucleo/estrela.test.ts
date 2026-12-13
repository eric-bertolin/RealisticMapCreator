import { describe, expect, it } from 'vitest';
import { ajustarEstrela, avaliarEstrela, calcularEstrela, idadeMaxima, limitesDaEstrela, SOL, sortearEstrela } from './estrela';
import { criarSorteio } from './sorteio';

describe('estrela', () => {
  it('o Sol sai igual ao real', () => {
    const s = calcularEstrela(SOL);
    expect(s.luminosidade).toBeCloseTo(1, 6);
    expect(s.raio).toBeCloseTo(1, 6);
    expect(s.temperatura).toBeCloseTo(5772, 3);
    expect(s.vida).toBeCloseTo(10, 6);
    expect(s.erupcoes).toBe('fracas');
    // Kopparapu et al. (2014): 0,95 a 1,68 UA.
    expect(s.zona.interna).toBeCloseTo(0.95, 2);
    expect(s.zona.externa).toBeCloseTo(1.68, 2);
    expect(avaliarEstrela(SOL)).toEqual({ permite: true, motivos: [] });
  });

  it('o Sol jovem era uns 30% menos brilhante e um pouco mais frio', () => {
    const jovem = calcularEstrela({ ...SOL, idade: 0.05 });
    expect(jovem.luminosidade).toBeGreaterThan(0.69);
    expect(jovem.luminosidade).toBeLessThan(0.75);
    expect(jovem.temperatura).toBeLessThan(5772);
    expect(jovem.erupcoes).toBe('fortes');
  });

  it('brilho, temperatura e raio crescem com a massa, sem degraus, e a vida encurta', () => {
    const em = (massa: number) => calcularEstrela({ massa, idade: Math.min(13, idadeMaxima(massa)) / 2, metais: 0 });
    let antes = em(0.18);
    for (let x = Math.log10(0.18) + 0.005; x <= Math.log10(30); x += 0.005) {
      const agora = em(10 ** x);
      expect(agora.luminosidade).toBeGreaterThan(antes.luminosidade);
      expect(agora.luminosidade / antes.luminosidade, `massa ${10 ** x}`).toBeLessThan(1.15);
      expect(agora.temperatura).toBeGreaterThan(antes.temperatura * 0.995);
      expect(Math.abs(agora.raio / antes.raio - 1), `massa ${10 ** x}`).toBeLessThan(0.06);
      expect(agora.vida).toBeLessThan(antes.vida);
      antes = agora;
    }
  });

  it('fica perto de estrelas conhecidas', () => {
    // Sirius A: 2,06 massas, 0,24 bilhão de anos, 25 vezes o brilho do Sol, 9.940 K.
    const sirius = calcularEstrela({ massa: 2.06, idade: 0.24, metais: 0 });
    expect(sirius.luminosidade).toBeGreaterThan(15); expect(sirius.luminosidade).toBeLessThan(33);
    expect(sirius.temperatura).toBeGreaterThan(8000); expect(sirius.temperatura).toBeLessThan(10_500);
    // 61 Cygni A: 0,70 massa, 0,15 do brilho, 4.450 K.
    const cygni = calcularEstrela({ massa: 0.7, idade: 6, metais: 0 });
    expect(cygni.luminosidade).toBeGreaterThan(0.08); expect(cygni.luminosidade).toBeLessThan(0.2);
    expect(Math.abs(cygni.temperatura - 4450)).toBeLessThan(300);
  });

  it('avisa sem impedir, e o dado earthlike só dá estrelas que permitem vida', () => {
    expect(avaliarEstrela({ massa: 5, idade: 0.05, metais: 0 }).permite).toBe(false);
    expect(avaliarEstrela({ massa: 0.2, idade: 1, metais: -0.8 }).motivos.map((m) => m.motivo))
      .toEqual(['erupcoes', 'faceTravada', 'metais']);
    for (let i = 0; i < 200; i++) {
      const e = sortearEstrela(criarSorteio(`s${i}`, 'estrela'), true);
      expect(avaliarEstrela(e).permite).toBe(true);
      expect(ajustarEstrela(e, true)).toEqual(e);
      const livre = sortearEstrela(criarSorteio(`s${i}`, 'estrela'), false), l = limitesDaEstrela(livre.massa, false);
      expect(livre.idade).toBeGreaterThanOrEqual(l.idade[0]); expect(livre.idade).toBeLessThanOrEqual(l.idade[1]);
      for (const v of Object.values(calcularEstrela(livre))) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
    }
  });
});
