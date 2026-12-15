import { describe, expect, it } from 'vitest';
import { GALAXIA } from './constantes';
import {
  avaliarGalaxia, avaliarLugar, GALAXIAS, galaxiaValida, longeDoCentro, LUGAR_DO_SOL, metaisDaEstrela, metaisEm, metaisEstranhos, perigoEm,
  sortearGalaxia, TIPOS_DE_GALAXIA, VIA_LACTEA,
} from './galaxia';

const kpc = (v: number) => v / GALAXIA.raioDaViaLactea;
const lugares = Array.from({ length: 111 }, (_, i) => 0.05 + i / 100);

describe('lugares da galáxia', () => {
  it('no lugar do Sol, os metais e o perigo são os do Sol', () => {
    const x = longeDoCentro(LUGAR_DO_SOL);
    expect(x * GALAXIA.raioDaViaLactea).toBeCloseTo(8.5, 2);
    expect(metaisEm(VIA_LACTEA, x)).toBeCloseTo(0, 3);
    expect(perigoEm(VIA_LACTEA, x)).toBeCloseTo(1, 2);
    expect(metaisDaEstrela(VIA_LACTEA, LUGAR_DO_SOL)).toBeCloseTo(0, 5);
    expect(avaliarLugar(VIA_LACTEA, x)).toMatchObject({ nivel: 'bom', motivos: [] });
  });

  it('na espiral há um anel favorável, com centro perigoso e borda pobre em metais', () => {
    expect(avaliarLugar(VIA_LACTEA, kpc(3))).toMatchObject({ nivel: 'ruim', chance: 0, motivos: ['supernovas', 'muitosMetais'] });
    expect(avaliarLugar(VIA_LACTEA, kpc(14.5)).motivos).toEqual(['poucosMetais']);
    const bons = lugares.filter((x) => avaliarLugar(VIA_LACTEA, x).nivel === 'bom').map((x) => x * GALAXIA.raioDaViaLactea);
    expect(Math.min(...bons)).toBeGreaterThan(6.5);
    expect(Math.min(...bons)).toBeLessThan(8.5);
    expect(Math.max(...bons)).toBeGreaterThan(10);
    expect(Math.max(...bons)).toBeLessThan(14);
  });

  it('uma galáxia maior estica o anel junto', () => {
    const grande = { ...VIA_LACTEA, raio: 45 };
    for (const x of lugares) expect(avaliarLugar(grande, x)).toEqual(avaliarLugar(VIA_LACTEA, x));
  });

  it('nenhum tipo impede earthlike, e só a irregular começa pobre em metais', () => {
    for (const tipo of TIPOS_DE_GALAXIA) {
      expect(avaliarGalaxia(GALAXIAS[tipo])).toBe(tipo === 'irregular' ? 'pobre' : 'boa');
      expect(Math.max(...lugares.map((x) => avaliarLugar(GALAXIAS[tipo], x).chance))).toBeGreaterThan(0.25);
    }
    expect(avaliarGalaxia({ ...VIA_LACTEA, metais: -1.5 })).toBe('impossivel');
    expect(avaliarGalaxia({ ...GALAXIAS.irregular, metais: -1.2 })).toBe('impossivel');
  });

  it('a chance vai de 0 a 1 e muda aos poucos, para as cores serem graduais', () => {
    for (const tipo of TIPOS_DE_GALAXIA) for (const metais of [-1.5, -0.5, 0, 0.4]) {
      const c = lugares.map((x) => avaliarLugar({ ...GALAXIAS[tipo], metais }, x).chance);
      expect(c.every((v) => v >= 0 && v <= 1)).toBe(true);
      for (let i = 1; i < c.length; i++) expect(Math.abs(c[i]! - c[i - 1]!)).toBeLessThan(0.06);
    }
  });

  it('avisa quando os metais da estrela não combinam com o lugar', () => {
    expect(metaisEstranhos(VIA_LACTEA, LUGAR_DO_SOL, 0.3)).toBeNull();
    expect(metaisEstranhos(VIA_LACTEA, LUGAR_DO_SOL, 0.4)).toBe('muitos');
    expect(metaisEstranhos(VIA_LACTEA, LUGAR_DO_SOL, -0.8)).toBe('poucos');
    expect(metaisDaEstrela({ ...VIA_LACTEA, metais: -1.5 }, LUGAR_DO_SOL)).toBe(-1); // limite da estrela
  });

  it('o dado dá sempre galáxias válidas, e a mesma semente dá a mesma', () => {
    for (const tipo of TIPOS_DE_GALAXIA) for (let i = 0; i < 50; i++) {
      const g = sortearGalaxia(tipo, `s${i}`);
      expect(galaxiaValida(g)).toBe(true);
      expect(avaliarGalaxia(g)).not.toBe('impossivel');
      expect(sortearGalaxia(tipo, `s${i}`)).toEqual(g);
      expect(g.raio).toBeGreaterThanOrEqual(GALAXIA.raio[0]);
      expect(g.raio).toBeLessThanOrEqual(GALAXIA.raio[1]);
    }
    expect(galaxiaValida({ ...VIA_LACTEA, corDoCentro: 'url(x)' })).toBe(false);
    expect(galaxiaValida({ ...VIA_LACTEA, bracos: 1e9 })).toBe(false);
  });
});
