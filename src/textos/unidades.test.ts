import { afterEach, describe, expect, it } from 'vitest';
import { pt } from './pt';
import { unidades } from './unidades.svelte';

describe('unidades na tela', () => {
  afterEach(() => { unidades.sistema = 'metrico'; });

  it('métricas por padrão, e americanas convertidas quando escolhidas', () => {
    expect(pt.mundo.graus(20)).toBe('20 °C');
    expect(pt.mundo.km(6371)).toBe('6.371 km');
    expect(pt.relevo.metros(8848)).toBe('8.848 m');
    expect(pt.clima.mm(254)).toBe('254 mm');
    unidades.sistema = 'imperial';
    expect(pt.mundo.graus(20)).toBe('68 °F');
    expect(pt.mundo.graus(-40)).toBe('-40 °F');
    expect(pt.mundo.graus(100)).toBe('207 °F ou mais');
    expect(pt.mundo.km(6371)).toBe('3.959 mi');
    expect(pt.relevo.metros(8848)).toBe('29.029 pés');
    expect(pt.clima.mm(254)).toBe('10 pol');
    expect(pt.clima.grausCurtos(0)).toBe('32°');
    expect(pt.clima.gelo).toContain('32 °F');
  });
});
