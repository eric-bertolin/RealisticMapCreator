import { describe, expect, it } from 'vitest';
import { montarMundo, sortearDesenho } from './apoioDeTeste';
import { calcularCampos, type Desenho } from './campos';
import { MAR } from './constantes';
import { aguaParaMar, ajeitarCostas, faixaDeMar, parteDeMar, pintar, sortearContinentes } from './continentes';
import { comMoldura, criarAmostra, direcoes, ler, localizar, tabelas, totalDeCelulas } from './grade';
import { resumir } from './resumo';
import { trechosDeRio } from './rios';
import { concluir } from './tarefa';

const N = 128;
const d = direcoes(N), total = totalDeCelulas(N);

/**
 * Duas placas separadas pelo plano x = 0, e cada lado com a parte de terra
 * pedida. A da direita (x > 0) fica parada e a outra anda a `v` cm/ano para ela.
 */
function duasPlacas(v: number, terra: (x: number) => boolean): Desenho {
  return {
    semente: 'teste', n: N, crostaUnica: false, ilhas: true,
    placas: Uint8Array.from({ length: total }, (_, k) => (d[3 * k]! > 0 ? 0 : 1)),
    giros: [[0, 0, 0], [0, v, 0]],
    continentes: Uint8Array.from({ length: total }, (_, k) => (terra(d[3 * k]!) ? 1 : 0)),
  };
}
/** Maior e menor altura perto do limite, no lado +z, onde o encontro é de frente. */
function pertoDoLimite(altura: Float32Array, lado: 1 | -1, km = 700) {
  let maior = -Infinity, menor = Infinity;
  for (let k = 0; k < total; k++) {
    const x = d[3 * k]! * lado;
    if (d[3 * k + 2]! < 0.8 || x < 0 || x * 6371 > km) continue;
    maior = Math.max(maior, altura[k]!); menor = Math.min(menor, altura[k]!);
  }
  return { maior, menor };
}

describe('leitura suave entre grades', () => {
  it('mantém um campo constante e segue de perto um campo suave, até nas bordas', () => {
    const m = criarAmostra();
    const igual = comMoldura(new Float32Array(total).fill(7), N);
    const suave = comMoldura(Float32Array.from({ length: total }, (_, k) => d[3 * k]! + 2 * d[3 * k + 1]!), N);
    const fina = direcoes(37);
    for (let k = 0; k < fina.length; k += 3) {
      localizar(N, fina[k]!, fina[k + 1]!, fina[k + 2]!, m);
      expect(ler(igual, m)).toBeCloseTo(7, 5);
      expect(Math.abs(ler(suave, m) - fina[k]! - 2 * fina[k + 1]!)).toBeLessThan(0.02);
    }
  });
});

describe('encontro de placas', () => {
  it('continente com continente ergue uma cordilheira alta', () => {
    const { maior } = pertoDoLimite(montarMundo(duasPlacas(6, () => true), N).bruta, 1);
    const parado = pertoDoLimite(montarMundo(duasPlacas(0, () => true), N).bruta, 1);
    expect(maior).toBeGreaterThan(4500);
    expect(parado.maior).toBeLessThan(3500);
  });

  it('oceano com continente forma fossa de um lado e montanhas do outro', () => {
    const altura = montarMundo(duasPlacas(8, (x) => x > 0), N).bruta;
    expect(pertoDoLimite(altura, -1, 200).menor).toBeLessThan(-7000);
    expect(pertoDoLimite(altura, 1).maior).toBeGreaterThan(3000);
  });

  it('oceano com oceano forma fossa, e ilhas só quando permitidas', () => {
    const desenho = duasPlacas(8, () => false);
    const com = montarMundo(desenho, N).bruta, sem = montarMundo({ ...desenho, ilhas: false }, N).bruta;
    expect(com.reduce((a, h) => Math.min(a, h), 0)).toBeLessThan(-8000);
    expect(com.some((h) => h > 0)).toBe(true);
    expect(sem.every((h) => h < 0)).toBe(true);
  });

  it('afastamento cria fundo jovem e raso, que envelhece e afunda com a distância', () => {
    const { idade } = concluir(calcularCampos(duasPlacas(-6, () => false)));
    const media = (de: number, ate: number) => {
      let s = 0, q = 0;
      for (let k = 0; k < total; k++) {
        const km = Math.abs(d[3 * k]!) * 6371;
        if (d[3 * k + 2]! > 0.8 && km >= de && km < ate) { s += idade[k]!; q++; }
      }
      return s / q;
    };
    // Metade de 6 cm/ano em cada lado: 30 km por Ma.
    expect(media(50, 150)).toBeLessThan(8);
    expect(media(850, 950)).toBeGreaterThan(25);
    expect(media(850, 950)).toBeLessThan(35);
    expect(MAR.profundidade(0)).toBe(2500);
    expect(MAR.profundidade(19.999)).toBeCloseTo(MAR.profundidade(20), -2);
    expect(MAR.profundidade(100)).toBeGreaterThan(5500);
  });
});

describe('relevo completo', () => {
  const desenho = sortearDesenho('mundo'), mundo = montarMundo(desenho, N);

  it('a mesma semente gera o mesmo planeta', () => {
    expect(montarMundo(sortearDesenho('mundo'), N).altura).toEqual(mundo.altura);
    expect(montarMundo({ ...desenho, semente: 'outra' }, N).altura).not.toEqual(mundo.altura);
  });

  it('respeita o desenho, que só muda a menos de uma célula e meia da costa', () => {
    const { altura } = montarMundo({ ...desenho, ilhas: false }, N);
    const viz = tabelas.vizinhas8(N);
    let longe = 0;
    for (let k = 0; k < total; k++) {
      const c = desenho.continentes[k];
      if (viz.subarray(8 * k, 8 * k + 8).every((o) => desenho.continentes[o] === c)) {
        if (altura[k]! > 0 !== (c === 1)) longe++;
      }
    }
    expect(longe / total).toBeLessThan(0.002);
    expect(resumir({ altura, lago: mundo.lago }, N).mar).toBeCloseTo(parteDeMar(desenho.continentes, N), 1);
  });

  it('fica perto da Terra: altura média, profundidade média e água', () => {
    const r = ['a', 'b', 'c', 'd'].map((s) => {
      const m = montarMundo(sortearDesenho(s), N);
      return resumir(m, N);
    });
    const media = (f: (x: (typeof r)[number]) => number) => r.reduce((s, x) => s + f(x), 0) / r.length;
    expect(media((x) => x.alturaMedia)).toBeGreaterThan(450);
    expect(media((x) => x.alturaMedia)).toBeLessThan(1150);
    expect(media((x) => x.profundidadeMedia)).toBeGreaterThan(3400);
    expect(media((x) => x.profundidadeMedia)).toBeLessThan(4900);
    expect(media((x) => x.oceanos)).toBeGreaterThan(0.8);
    expect(media((x) => x.oceanos)).toBeLessThan(1.4);
  });

  it('não tem valores inválidos, mesmo nos casos extremos', () => {
    const casos: Desenho[] = [
      { ...desenho, continentes: new Uint8Array(total) },
      { ...desenho, continentes: new Uint8Array(total).fill(1) },
      { ...desenho, crostaUnica: true, placas: null, giros: [] },
      { ...desenho, placas: new Uint8Array(total), giros: [[0, 20, 0]] },
      { ...desenho, giros: desenho.giros.map(() => [0, 0, 0] as const) },
      { ...desenho, giros: desenho.giros.map(([x, y, z]) => [x * 100, y * 100, z * 100] as const) },
    ];
    for (const caso of casos) {
      const m = montarMundo(caso, N);
      for (const h of m.altura) if (!(h >= -11_000 && h <= 10_000)) throw new Error(`altura ${h}`);
      for (const valor of Object.values(resumir(m, N))) expect(Number.isFinite(valor)).toBe(true);
    }
  });
});

describe('rios', () => {
  const mundo = montarMundo(sortearDesenho('rios'), N);

  it('todo rio desce e termina no mar', () => {
    const { altura, lago, destino } = mundo, chega = new Uint8Array(total);
    for (let k = 0; k < total; k++) {
      const caminho: number[] = [];
      let c = k;
      while (!chega[c] && destino[c]! >= 0) {
        const o = destino[c]!;
        if (altura[o]! + lago[o]! > altura[c]! + lago[c]! + 1e-3) throw new Error(`sobe em ${c}`);
        caminho.push(c);
        if (caminho.length > total) throw new Error('dá voltas');
        c = o;
      }
      if (destino[c] === -1 && altura[c]! > 0) throw new Error(`para em terra em ${c}`);
      for (const p of caminho) chega[p] = 1;
    }
  });

  it('a água se conserva: o que chega ao mar é a área de toda a terra', () => {
    const terra = (1 - resumir(mundo, N).mar) * 4 * Math.PI * 6371 ** 2;
    let chega = 0;
    mundo.destino.forEach((o, k) => { if (o >= 0 && mundo.destino[o] === -1) chega += mundo.drenagem[k]!; });
    expect(chega / terra).toBeCloseTo(1, 3);
  });

  it('os trechos para desenhar ficam sobre a esfera', () => {
    const t = trechosDeRio('rios', N, mundo);
    expect(t.length).toBeGreaterThan(900);
    for (let k = 0; k < t.length; k += 9) {
      expect(Math.hypot(t[k]!, t[k + 1]!, t[k + 2]!)).toBeCloseTo(1, 5);
      expect(Math.hypot(t[k]! - t[k + 4]!, t[k + 1]! - t[k + 5]!, t[k + 2]! - t[k + 6]!)).toBeLessThan(0.06);
    }
  });
});

describe('continentes e água', () => {
  it('o pincel pinta a área certa e a borracha apaga', () => {
    const c = new Uint8Array(total);
    pintar(c, N, [0, 1, 0], [0, 1, 0], 0.5, true);
    expect(1 - parteDeMar(c, N)).toBeCloseTo((1 - Math.cos(0.5)) / 2, 2);
    pintar(c, N, [0, 1, 0], [1, 0, 0], 0.6, false);
    expect(parteDeMar(c, N)).toBe(1);
  });

  it('o sorteio deixa a parte de mar pedida', () => {
    for (const mar of [0.1, 0.5, 0.9])
      expect(parteDeMar(sortearContinentes('x', mar, null, N), N)).toBeCloseTo(mar, 3);
  });

  it('ajeitar as costas recorta as bordas, mas mantém o formato e a área de terra', () => {
    // Um continente redondo, desenhado à mão, com a borda lisa.
    const c = new Uint8Array(total);
    pintar(c, N, [0, 0, 1], [0, 0, 1], 0.7, true);
    const viz = tabelas.vizinhas(N);
    const bordas = (m: Uint8Array) => { let b = 0; for (let k = 0; k < total; k++) for (let v = 0; v < 4; v++) if (m[viz[4 * k + v]!] !== m[k]) b++; return b; };
    const novo = ajeitarCostas(c, N, 'x', 1);
    expect(parteDeMar(novo, N)).toBeCloseTo(parteDeMar(c, N), 3);
    expect(bordas(novo)).toBeGreaterThan(1.3 * bordas(c));
    // Longe da costa (mais de 1000 km, ou 0,16 radiano), nada muda.
    for (let k = 0; k < total; k++) {
      const angulo = Math.acos(Math.max(-1, Math.min(1, d[3 * k + 2]!)));
      if (Math.abs(angulo - 0.7) > 0.16) expect(novo[k]).toBe(c[k]);
    }
    // Cada sorteio dá um jeito diferente, e a mesma semente dá o mesmo.
    expect(ajeitarCostas(c, N, 'x', 1)).toEqual(novo);
    expect(ajeitarCostas(c, N, 'y', 1)).not.toEqual(novo);
  });

  it('a água da Terra aceita o mar da Terra; mais água, mais mar', () => {
    const f = faixaDeMar(1);
    expect(f.minima).toBeLessThan(0.71);
    expect(f.maxima).toBeGreaterThan(0.71);
    expect(f.esperada).toBeCloseTo(0.71, 2);
    expect(faixaDeMar(0.2).maxima).toBeLessThan(f.minima);
    expect(faixaDeMar(10).minima).toBe(1);
  });
});

describe('tamanho e gravidade', () => {
  it('mais gravidade dá montanhas e mares mais rasos, e planeta menor precisa de menos água', () => {
    const desenho = sortearDesenho('mundo');
    const de = (raio: number, gravidade: number) => {
      const m = montarMundo({ ...desenho, raio, gravidade }, N);
      for (const v of m.altura) if (!Number.isFinite(v)) throw new Error('valor inválido');
      return resumir(m, N, raio);
    };
    const terra = de(1, 1), pesado = de(1.5, 1.8), leve = de(0.53, 0.38);
    expect(pesado.maisAlto).toBeLessThan(0.8 * terra.maisAlto);
    expect(pesado.profundidadeMedia).toBeLessThan(0.7 * terra.profundidadeMedia);
    expect(leve.maisAlto).toBeGreaterThan(1.3 * terra.maisAlto);
    expect(leve.oceanos).toBeLessThan(terra.oceanos);
    // O mar continua no mesmo lugar do desenho.
    expect(Math.abs(pesado.mar - terra.mar)).toBeLessThan(0.05);
    expect(Math.abs(leve.mar - terra.mar)).toBeLessThan(0.05);
  });

  it('a faixa de mar acompanha o tamanho do planeta', () => {
    const grande = { raio: 1.5, gravidade: 1.8 };
    expect(faixaDeMar(1, { raio: 1, gravidade: 1 })).toEqual(faixaDeMar(1));
    expect(faixaDeMar(1, { raio: 1.5, gravidade: 1 }).esperada).toBeLessThan(faixaDeMar(1).esperada);
    const f = faixaDeMar(aguaParaMar(0.6, grande), grande);
    expect(f.minima).toBeLessThanOrEqual(0.6); expect(f.maxima).toBeGreaterThanOrEqual(0.6);
  });
});
