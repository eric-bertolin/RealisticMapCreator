/**
 * Temperatura mês a mês, ao nível do mar, por balanço de energia: a luz
 * absorvida, o calor emitido e o que passa para as células vizinhas
 * (Vladilo et al., 2015, levado de faixas de latitude para o globo inteiro).
 */
import { CLIMA, type CondicoesDoPlaneta } from './constantes';
import { limitar } from './esfera';
import { suavizar, type Malha } from './fluxo';
import type { Radiacao } from './radiacao';
import type { Tarefa } from './tarefa';

const ANO_S = 365.25 * 86400, PASSOS = 24, KELVIN = 273.15;

export interface Superficie {
  /** Parte de terra da célula, de 0 a 1. */
  terra: Float32Array;
  /** Altura média da terra, em metros. */
  altura: Float32Array;
}

/** Parte coberta por gelo conforme a temperatura em °C (Vladilo, 2015, eq. 27). */
export const parteDeGelo = (t: number): number => Math.max(0, 1 - Math.exp(t / 10));

/** Luz média do dia (parte da constante solar) e ângulo médio da estrela enquanto ela está no céu, em graus. */
export function luzDoDia(senoDaLatitude: number, senoDaDeclinacao: number): readonly [luz: number, angulo: number] {
  const cosLat = Math.sqrt(Math.max(1e-9, 1 - senoDaLatitude ** 2)), cosDec = Math.sqrt(Math.max(1e-9, 1 - senoDaDeclinacao ** 2));
  const meioDia = Math.acos(limitar((-senoDaLatitude * senoDaDeclinacao) / (cosLat * cosDec), -1, 1));
  const luz = (meioDia * senoDaLatitude * senoDaDeclinacao + cosLat * cosDec * Math.sin(meioDia)) / Math.PI;
  if (luz <= 1e-6) return [0, 90];
  return [luz, (Math.acos(limitar((luz * Math.PI) / meioDia, 0, 1)) * 180) / Math.PI];
}

/** Seno da declinação no momento do ano (0 a 1, a partir de 1º de janeiro). O norte tem o inverno na virada do ano. */
export const declinacao = (inclinacaoGraus: number, momento: number): number =>
  -Math.sin((inclinacaoGraus * Math.PI) / 180) * Math.cos(2 * Math.PI * (momento + 10 / 365));

export interface EntradaDaTemperatura {
  malha: Malha;
  superficie: Superficie;
  condicoes: CondicoesDoPlaneta;
  radiacao: Radiacao;
  anos: number;
}

/** Devolve 12 meses em sequência, em °C. */
export function* calcularTemperatura(o: EntradaDaTemperatura): Tarefa<Float32Array<ArrayBuffer>> {
  const { malha: m, condicoes: c, radiacao } = o, { total, viz, d, area } = m;
  const { terra, altura } = o.superficie;
  const ar = CLIMA.calorDoAr * (c.pressao / c.gravidade);
  const calorTerra = CLIMA.calorDaTerra + ar, calorMar = CLIMA.calorDoMar + ar, calorGelo = calorTerra + CLIMA.calorDoMar / 5;
  const porAltura = (CLIMA.quedaPorKm * c.gravidade) / 1000;
  const dt = ANO_S / PASSOS;

  // Troca de calor entre vizinhas. É maior no lado mais iluminado (Vladilo, 2015, seção 2.1).
  const troca = CLIMA.troca * c.raio ** -1.2 * (c.pressao / c.gravidade) ** 0.4 * c.rotacao ** -0.8;
  const ligacao = new Float64Array(4 * total), soma = new Float64Array(total);
  const modular = (k: number) => {
    const s = d[3 * k + 1]!;
    return CLIMA.trocaNoPolo + (CLIMA.trocaNoEquador - CLIMA.trocaNoPolo) * (1 - s * s);
  };
  for (let k = 0; k < total; k++)
    for (let v = 0; v < 4; v++) {
      const q = 4 * k + v;
      const chao = 1 + (CLIMA.trocaNaTerra - 1) * 0.5 * (terra[k]! + terra[viz[q]!]!);
      ligacao[q] = (troca * chao * (modular(k) + modular(viz[q]!)) * 0.5 * m.borda[q]!) / m.distancia[q]!;
      soma[k]! += ligacao[q]!;
    }

  const t = new Float64Array(total);
  for (let k = 0; k < total; k++) t[k] = 28 - 45 * d[3 * k + 1]! ** 2;
  const meses = new Float32Array(12 * total);
  const diagonal = new Float64Array(total), lado = new Float64Array(total);
  const resolver = criarGradienteConjugado(total, viz, ligacao, diagonal, soma);

  for (let ano = 0; ano < o.anos; ano++) {
    const ultimo = ano === o.anos - 1;
    for (let passo = 0; passo < PASSOS; passo++) {
      const dec = declinacao(c.inclinacao, (passo + 0.5) / PASSOS);
      for (let k = 0; k < total; k++) {
        const [luz, angulo] = luzDoDia(d[3 * k + 1]!, dec);
        const f = terra[k]!, nivelDoMar = t[k]!, noAlto = nivelDoMar - porAltura * altura[k]!;
        const geloTerra = parteDeGelo(noAlto), geloMar = parteDeGelo(nivelDoMar - CLIMA.congelamentoDoMar);
        const mu = Math.cos((angulo * Math.PI) / 180);
        const refleteMar = limitar(0.026 / (1.1 * mu ** 1.7 + 0.065) + 0.15 * (mu - 0.1) * (mu - 0.5) * (mu - 1), 0, 1);
        const nuvem = Math.max(0, CLIMA.nuvemBase + CLIMA.nuvemPorGrau * angulo);
        // Nuvens sobre gelo refletem como o próprio gelo, então só contam na parte livre.
        const reflete = (cobertura: number, chao: number, gelo: number, branco: number) =>
          gelo * branco + (1 - gelo) * (cobertura * nuvem + (1 - cobertura) * chao);
        const chao = f * reflete(CLIMA.nuvensNaTerra, CLIMA.reflexoDaTerra, geloTerra, CLIMA.reflexoDaNeve)
          + (1 - f) * reflete(CLIMA.nuvensNoMar, refleteMar, geloMar, CLIMA.reflexoDoGelo);
        const nuvens = f * CLIMA.nuvensNaTerra + (1 - f) * CLIMA.nuvensNoMar;
        const [emitido, porGrau] = radiacao.emitir(nivelDoMar + KELVIN);
        const entra = luz > 0 ? c.luz * luz * (1 - radiacao.refletir(nivelDoMar + KELVIN, angulo, chao)) : 0;
        const sai = emitido - (CLIMA.calorPresoPorNuvens * nuvens) / CLIMA.nuvensMedias 
          + CLIMA.ajusteDoCalor + CLIMA.ajustePorGrau * nivelDoMar;
        const inercia = f * (geloTerra * (noAlto > -10 && noAlto < 0 ? calorGelo : calorTerra) + (1 - geloTerra) * calorTerra)
          + (1 - f) * (geloMar * (nivelDoMar > -10 ? calorGelo : calorTerra) + (1 - geloMar) * calorMar);
        const a = area[k]!, b = Math.max(0.5, porGrau + CLIMA.ajustePorGrau);
        diagonal[k] = a * (inercia / dt + b);
        lado[k] = a * ((inercia / dt + b) * nivelDoMar + entra - sai);
      }
      resolver(t, lado);
      if (ultimo) {
        const mes = passo >> 1;
        for (let k = 0; k < total; k++) meses[mes * total + k]! += t[k]! / 2;
      }
    }
    yield (ano + 1) / o.anos;
  }
  return meses;
}

/**
 * Passa da média da coluna de ar para a superfície da terra. Terra seca esquenta
 * mais, porque não gasta calor evaporando água; no interior e sem sol, o ar frio
 * se acumula junto ao chão. `chuva`: 12 meses, em mm por dia.
 */
export function ajustarSuperficie(
  m: Malha, temperatura: Float32Array, chuva: Float32Array, terra: Float32Array, c: CondicoesDoPlaneta,
): Float32Array<ArrayBuffer> {
  const { total } = m, saida = new Float32Array(temperatura);
  const interior = suavizar(m, terra, CLIMA.alcanceDoInterior);
  for (let mes = 0; mes < 12; mes++) {
    const dec = declinacao(c.inclinacao, (mes + 0.5) / 12), antes = ((mes + 11) % 12) * total;
    for (let k = 0; k < total; k++) {
      if (!terra[k]) continue;
      const luz = luzDoDia(m.d[3 * k + 1]!, dec)[0] / 0.4;
      // O solo guarda parte da água do mês anterior.
      const agua = 0.5 * (chuva[mes * total + k]! + chuva[antes + k]!);
      const quente = CLIMA.calorDaSeca * Math.exp(-agua / CLIMA.chuvaQueRefresca) * luz;
      const frio = CLIMA.frioDoInverno * interior[k]! ** 2 * Math.max(0, 1 - luz / 0.4);
      saida[mes * total + k]! += terra[k]! * (quente - frio);
    }
  }
  return saida;
}

/** Resolve (diagonal + soma)·t − Σ ligacao·t da vizinha = lado. Parte do valor atual de `t`. */
function criarGradienteConjugado(
  total: number, viz: Int32Array, ligacao: Float64Array, diagonal: Float64Array, soma: Float64Array,
) {
  const r = new Float64Array(total), p = new Float64Array(total), ap = new Float64Array(total);
  const aplicar = (x: Float64Array, y: Float64Array) => {
    for (let k = 0; k < total; k++) {
      const q = 4 * k;
      y[k] = (diagonal[k]! + soma[k]!) * x[k]! - ligacao[q]! * x[viz[q]!]! - ligacao[q + 1]! * x[viz[q + 1]!]!
        - ligacao[q + 2]! * x[viz[q + 2]!]! - ligacao[q + 3]! * x[viz[q + 3]!]!;
    }
  };
  return (t: Float64Array, lado: Float64Array): void => {
    aplicar(t, r);
    let rz = 0;
    for (let k = 0; k < total; k++) {
      r[k] = lado[k]! - r[k]!;
      const z = r[k]! / (diagonal[k]! + soma[k]!);
      p[k] = z;
      rz += r[k]! * z;
    }
    const alvo = rz * 1e-6;
    for (let volta = 0; volta < 80 && rz > alvo && rz > 1e-18; volta++) {
      aplicar(p, ap);
      let pap = 0;
      for (let k = 0; k < total; k++) pap += p[k]! * ap[k]!;
      const alfa = rz / pap;
      let novo = 0;
      for (let k = 0; k < total; k++) {
        t[k]! += alfa * p[k]!;
        r[k]! -= alfa * ap[k]!;
        novo += (r[k]! * r[k]!) / (diagonal[k]! + soma[k]!);
      }
      const beta = novo / rz;
      rz = novo;
      for (let k = 0; k < total; k++) p[k] = r[k]! / (diagonal[k]! + soma[k]!) + beta * p[k]!;
    }
  };
}
