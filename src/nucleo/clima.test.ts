/** O clima calculado para a Terra real. Metas na nota da etapa 3, seção 7. */
import { describe, expect, it } from 'vitest';
import { lerTabelas, lerTerra, montarClima } from './apoioDeTeste';
import { DIAS_DO_MES, GRADE_DO_CLIMA, aguaDosRios, zonasDeFuracao } from './clima';
import { CLIMAS } from './climas';
import { TERRA } from './constantes';
import { malhaDe } from './fluxo';
import { celulaDaDirecao, type Vetor } from './grade';
import { prepararRadiacao } from './radiacao';
import { calcularRios } from './rios';
import { concluir } from './tarefa';

const N = 128, G = GRADE_DO_CLIMA, total = 6 * G * G, area = malhaDe(G).area;
const direcao = (latitude: number, longitude: number): Vetor => {
  const a = (latitude * Math.PI) / 180, b = (longitude * Math.PI) / 180;
  return [Math.cos(a) * Math.cos(b), Math.sin(a), -Math.cos(a) * Math.sin(b)];
};
const graus = (k: number) => {
  const d = malhaDe(G).d;
  return [(Math.asin(d[3 * k + 1]!) * 180) / Math.PI, (Math.atan2(-d[3 * k + 2]!, d[3 * k]!) * 180) / Math.PI] as const;
};
/** Média de `valor` nas células de terra (ou de mar) de um retângulo de latitude e longitude. */
function naRegiao([sul, oeste, norte, leste]: number[], terra: Float32Array, valor: (k: number) => number, emTerra = true) {
  let soma = 0, peso = 0;
  for (let k = 0; k < total; k++) {
    const [a, b] = graus(k);
    if (a < sul! || a > norte! || b < oeste! || b > leste! || terra[k]! >= 0.5 !== emTerra) continue;
    soma += valor(k) * area[k]!; peso += area[k]!;
  }
  return soma / peso;
}

describe('a Terra real', () => {
  const real = lerTerra(), c = montarClima(real.altura, N), { terra } = c.terreno;
  const porAno = (k: number) => {
    let s = 0;
    for (let m = 0; m < 12; m++) s += c.chuva[m * total + k]! * DIAS_DO_MES;
    return s;
  };
  const chuva = (...regiao: number[]) => naRegiao(regiao, terra, porAno);

  it('tem temperatura média de 15 ± 2 °C e cerca de 1.000 mm de chuva por ano', () => {
    expect(Math.abs(c.resumo.temperatura - 15)).toBeLessThan(2);
    expect(c.resumo.chuva).toBeGreaterThan(800);
    expect(c.resumo.chuva).toBeLessThan(1250);
  });

  it('acerta o grupo principal de Köppen em pelo menos 60% da terra', () => {
    const areas = malhaDe(N).area, tabela: Record<string, Record<string, number>> = {};
    let certo = 0, exato = 0, tudo = 0;
    for (let k = 0; k < c.clima.length; k++) {
      const a = CLIMAS[real.clima[k]!]!, b = CLIMAS[c.clima[k]!]!;
      if (!a || !b) continue;
      tudo += areas[k]!;
      if (a[0] === b[0]) certo += areas[k]!;
      if (a === b) exato += areas[k]!;
      (tabela[a[0]!] ??= {})[b[0]!] = (tabela[a[0]!]![b[0]!] ?? 0) + areas[k]!;
    }
    if (process.env.MOSTRAR) console.log(certo / tudo, exato / tudo, c.resumo, tabela);
    expect(certo / tudo).toBeGreaterThan(0.6);
  });

  it('tem desertos e florestas nos lugares certos', () => {
    const saara = chuva(20, -5, 28, 28), amazonia = chuva(-8, -70, 2, -52), congo = chuva(-4, 14, 4, 27);
    const antartida = chuva(-90, -180, -75, 180), indonesia = chuva(-4, 98, 4, 116);
    if (process.env.MOSTRAR) console.log({ saara, amazonia, congo, antartida, indonesia, india: chuva(18, 74, 27, 84), china: chuva(25, 108, 33, 118), arabia: chuva(18, 42, 28, 54), eua: chuva(32, -92, 42, -78) });
    expect(saara).toBeLessThan(300);
    expect(antartida).toBeLessThan(200);
    for (const molhado of [amazonia, congo, indonesia]) expect(molhado).toBeGreaterThan(1000);
  });

  it('as montanhas deixam um lado seco', () => {
    // Himalaia: planície do Ganges e planalto do Tibete. Andes do sul: Chile e Patagônia.
    expect(chuva(24, 80, 27, 90)).toBeGreaterThan(1.5 * chuva(32, 80, 36, 90));
    expect(chuva(-48, -76, -40, -72)).toBeGreaterThan(1.3 * chuva(-48, -70, -40, -65));
  });

  it('as correntes são mais fortes no lado oeste do Atlântico e do Pacífico Norte', () => {
    const v = (k: number) => Math.hypot(c.corrente[3 * k]!, c.corrente[3 * k + 1]!, c.corrente[3 * k + 2]!);
    const mar = (...r: number[]) => naRegiao(r, terra, v, false);
    expect(mar(27, -81, 38, -70)).toBeGreaterThan(2 * mar(27, -30, 38, -15));
    expect(mar(27, 123, 36, 145)).toBeGreaterThan(2 * mar(27, -140, 36, -122));
  });

  it('o verão troca de mês entre os hemisférios, e os furacões acompanham', () => {
    const t = (mes: number, a: number, b: number) => c.ar.temperatura[mes * total + celulaDaDirecao(G, ...direcao(a, b))]!;
    expect(t(6, 50, 60)).toBeGreaterThan(t(0, 50, 60) + 15);
    expect(t(0, -25, 135)).toBeGreaterThan(t(6, -25, 135) + 5);
    const zonas = zonasDeFuracao(c.ar, terra);
    const parte = (mes: number, norte: boolean) => {
      let s = 0;
      for (let k = 0; k < total; k++) if (graus(k)[0] > 0 === norte) s += zonas[mes * total + k]! * area[k]!;
      return s;
    };
    expect(parte(8, true)).toBeGreaterThan(parte(1, true));
    expect(parte(1, false)).toBeGreaterThan(parte(8, false));
  });

  it('os rios seguem a chuva', () => {
    const agua = aguaDosRios(c.ar.temperatura, c.chuva, c.terreno.altura, N, TERRA);
    const em = (a: number, b: number) => agua.escoamento[celulaDaDirecao(N, ...direcao(a, b))]!;
    expect(em(-3, -62)).toBeGreaterThan(10 * em(24, 10));
    const r = concluir(calcularRios(real.altura, N, agua));
    for (const h of r.altura) if (!Number.isFinite(h)) throw new Error('altura inválida');
  });
});

describe('radiação', () => {
  it('dobrar o CO₂ segura perto de 3,7 W/m²', () => {
    const t = lerTabelas(), emite = (co2: number) => prepararRadiacao(t, { ...TERRA, co2 }).emitir(288)[0];
    const segura = emite(2.8e-4) - emite(5.6e-4);
    expect(segura).toBeGreaterThan(3);
    expect(segura).toBeLessThan(5);
  });
  it('reflete entre 0 e 1, e mais sobre gelo do que sobre mar', () => {
    const r = prepararRadiacao(lerTabelas(), TERRA);
    for (const kelvin of [150, 260, 288, 350]) for (const angulo of [0, 45, 80, 90]) {
      const mar = r.refletir(kelvin, angulo, 0.06), gelo = r.refletir(kelvin, angulo, 0.6);
      expect(mar).toBeGreaterThanOrEqual(0);
      expect(gelo).toBeLessThanOrEqual(1);
      expect(gelo).toBeGreaterThan(mar);
    }
  });
});
