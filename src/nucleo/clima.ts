/**
 * Junta as partes do clima na ordem em que uma depende da outra:
 * temperatura → ventos → correntes → chuva. A chuva muda a temperatura da
 * terra (terra seca esquenta mais), então o vento e a chuva são refeitos uma vez.
 *
 * A temperatura usa a grade grossa; correntes e chuva, uma grade com o dobro
 * de pontos por lado (145 km na Terra).
 */
import { calcularChuva, evaporacaoPossivel } from './chuva';
import { calcularCorrentes, calcularVentos } from './circulacao';
import { CLIMAS } from './climas';
import { CLIMA, type CondicoesDoPlaneta } from './constantes';
import { malhaDe } from './fluxo';
import {
  GRADE_GROSSA, areasDaFace, celulaNaGradeMenor, comMoldura, criarAmostra, ler, localizar, tabelas, totalDeCelulas,
} from './grade';
import { calcularEstrela, type Estrela } from './estrela';
import { calcularMundo, condicoesDe, estadoDaAgua, mudarGas, type Centro, type Corpo, type EstadoDaAgua, type Termometro } from './mundo';
import { prepararRadiacao, type TabelasDeRadiacao } from './radiacao';
import type { AguaDoClima } from './rios';
import type { Tarefa } from './tarefa';
import { ajustarSuperficie, calcularTemperatura } from './temperatura';

export const GRADE_DO_CLIMA = 64;
const ANOS = 10;
export const DIAS_DO_MES = 365.25 / 12;

/** Parte de terra e altura média dela, em metros, em uma grade menor. */
export interface Terreno { terra: Float32Array; altura: Float32Array }

export function resumirTerreno(altura: ArrayLike<number>, de: number, para: number): Terreno {
  const total = totalDeCelulas(para), terra = new Float32Array(total), media = new Float32Array(total);
  const porCelula = (de / para) ** 2;
  for (let k = 0; k < altura.length; k++) {
    if (altura[k]! <= 0) continue;
    const c = celulaNaGradeMenor(k, de, para);
    terra[c]! += 1; media[c]! += altura[k]!;
  }
  for (let c = 0; c < total; c++) {
    if (terra[c]) media[c]! /= terra[c]!;
    terra[c]! /= porCelula;
  }
  return { terra, altura: media };
}

/** Leva `partes` números por célula para outra grade, com leitura suave. */
export function levar(campo: Float32Array, de: number, para: number, partes = 1): Float32Array<ArrayBuffer> {
  const origem = totalDeCelulas(de), total = totalDeCelulas(para), d = tabelas.direcoes(para);
  const saida = new Float32Array(partes * total), a = criarAmostra(), separada = new Float32Array(origem);
  const faces: Float32Array[] = [];
  for (let p = 0; p < partes; p++) {
    for (let k = 0; k < origem; k++) separada[k] = campo[partes * k + p]!;
    faces.push(comMoldura(separada, de));
  }
  for (let k = 0; k < total; k++) {
    localizar(de, d[3 * k]!, d[3 * k + 1]!, d[3 * k + 2]!, a);
    for (let p = 0; p < partes; p++) saida[partes * k + p] = ler(faces[p]!, a);
  }
  return saida;
}

/** Repete `levar` para os 12 meses guardados em sequência. */
function levarMeses(campo: Float32Array, de: number, para: number, partes = 1): Float32Array<ArrayBuffer> {
  const origem = partes * totalDeCelulas(de), destino = partes * totalDeCelulas(para);
  const saida = new Float32Array(12 * destino);
  for (let m = 0; m < 12; m++) saida.set(levar(campo.subarray(m * origem, (m + 1) * origem), de, para, partes), m * destino);
  return saida;
}

export interface BaseDoClima {
  /** Temperatura da coluna de ar, ao nível do mar, 12 meses na grade grossa. */
  coluna: Float32Array<ArrayBuffer>;
  /** Velocidade da água, 3 números por célula, na grade do clima, em m/s. */
  corrente: Float32Array<ArrayBuffer>;
}

export interface PedidoDaBase {
  /** Altura em metros na grade `n`; zero ou menos é mar. */
  altura: Float32Array;
  n: number;
  condicoes: CondicoesDoPlaneta;
  tabelas: TabelasDeRadiacao;
}

/** A parte que não depende da chuva: temperatura do ar e correntes. */
export function* calcularBase(o: PedidoDaBase): Tarefa<BaseDoClima> {
  const { condicoes: c } = o;
  const malha = malhaDe(GRADE_GROSSA), superficie = resumirTerreno(o.altura, o.n, GRADE_GROSSA);
  const radiacao = prepararRadiacao(o.tabelas, c);
  const passos = calcularTemperatura({ malha, superficie, condicoes: c, radiacao, anos: ANOS });
  let coluna: Float32Array<ArrayBuffer>;
  for (;;) {
    const p = passos.next();
    if (p.done) { coluna = p.value; break; }
    yield 0.85 * p.value;
  }
  const { vento } = calcularVentos(malha, coluna, superficie.terra, c);
  yield 0.87;
  const fina = GRADE_DO_CLIMA, { terra } = resumirTerreno(o.altura, o.n, fina);
  const { corrente, desvio } = calcularCorrentes(
    malhaDe(fina), levarMeses(vento, GRADE_GROSSA, fina, 3), levarMeses(coluna, GRADE_GROSSA, fina), terra, c);
  const reduzido = reduzir(desvio, fina, GRADE_GROSSA);
  for (let k = 0; k < coluna.length; k++) coluna[k]! += reduzido[k % reduzido.length]!;
  return { coluna, corrente };
}

export interface Estimativa extends Termometro {
  /** Média do ano em faixas iguais, do polo sul ao norte. Com a face travada, do meio da noite ao meio do dia. */
  faixas: Float32Array<ArrayBuffer>;
  agua: EstadoDaAgua;
}
const GRADE_DA_ESTIMATIVA = 8;
export const FAIXAS_DA_ESTIMATIVA = 12;

/** Prévia rápida da temperatura, sem ventos nem relevo: a mesma conta do clima em uma grade pequena, com terra espalhada por igual. */
export function* estimarClima(o: { condicoes: CondicoesDoPlaneta; terra: number; tabelas: TabelasDeRadiacao }): Tarefa<Estimativa> {
  const malha = malhaDe(GRADE_DA_ESTIMATIVA), { total, d, area } = malha, c = o.condicoes;
  const superficie = { terra: new Float32Array(total).fill(o.terra), altura: new Float32Array(total).fill(500) };
  const t = yield* calcularTemperatura({ malha, superficie, condicoes: c, radiacao: prepararRadiacao(o.tabelas, c), anos: ANOS });
  const termometro = medirTemperatura(t, malha, () => 0);
  const faixas = new Float32Array(FAIXAS_DA_ESTIMATIVA), areas = new Float32Array(FAIXAS_DA_ESTIMATIVA);
  for (let k = 0; k < total; k++) {
    const lado = Math.asin(Math.max(-1, Math.min(1, d[3 * k + (c.travada ? 0 : 1)]!))) / Math.PI + 0.5;
    const f = Math.min(FAIXAS_DA_ESTIMATIVA - 1, Math.floor(lado * FAIXAS_DA_ESTIMATIVA));
    for (let m = 0; m < 12; m++) faixas[f]! += (t[m * total + k]! * area[k]!) / 12;
    areas[f]! += area[k]!;
  }
  return { ...termometro, faixas: faixas.map((s, f) => s / areas[f]!), agua: estadoDaAgua(termometro.media, termometro.maxima, c.pressao) };
}

/** Escolha: temperatura média procurada, em °C, perto da Terra, e CO₂ máximo que a busca usa. */
const MEDIA_BOA = 15, CO2_DA_BUSCA = [1e-6, 0.3] as const;

/** CO₂ que deixa o planeta com clima ameno. Sem solução, devolve o valor que chega mais perto. */
export function* acharCo2(o: { corpo: Corpo; estrela: Estrela; terra: number; tabelas: TabelasDeRadiacao; centro?: Centro | null }): Tarefa<number> {
  const dados = calcularEstrela(o.estrela), VOLTAS = 9;
  let [a, b] = CO2_DA_BUSCA.map(Math.log) as [number, number];
  for (let volta = 0; volta < VOLTAS; volta++) {
    const meio = (a + b) / 2, corpo = mudarGas(o.corpo, 'co2', Math.exp(meio));
    const { media } = yield* estimarClima({
      condicoes: condicoesDe(corpo, calcularMundo(corpo, o.estrela, dados, o.centro)), terra: o.terra, tabelas: o.tabelas,
    });
    if (media < MEDIA_BOA) a = meio; else b = meio;
  }
  return Number(Math.exp((a + b) / 2).toPrecision(3));
}

/** Média do planeta e médias do ano no lugar mais frio e no mais quente, em °C. `esfria`: quanto a altitude tira em cada célula. */
export function medirTemperatura(t: Float32Array, { total, area }: { total: number; area: Float32Array }, esfria: (k: number) => number): Termometro {
  const r = { media: 0, minima: Infinity, maxima: -Infinity };
  for (let k = 0; k < total; k++) {
    let ano = -esfria(k);
    for (let m = 0; m < 12; m++) ano += t[m * total + k]! / 12;
    r.media += (ano * area[k]!) / (4 * Math.PI);
    r.minima = Math.min(r.minima, ano); r.maxima = Math.max(r.maxima, ano);
  }
  return r;
}

const quedaNoChao = (terreno: Terreno, c: CondicoesDoPlaneta) =>
  (k: number) => ((CLIMA.quedaPorKm * c.gravidade) / 1000) * terreno.altura[k]! * terreno.terra[k]!;

/** Estado da água da superfície, pela temperatura já calculada. */
export function aguaDoPlaneta(temperatura: Float32Array, terreno: Terreno, c: CondicoesDoPlaneta): EstadoDaAgua {
  const t = medirTemperatura(temperatura, malhaDe(GRADE_DO_CLIMA), quedaNoChao(terreno, c));
  return estadoDaAgua(t.media, t.maxima, c.pressao);
}

export interface MesesDoAr {
  /** Tudo em 12 meses, na grade do clima. Temperatura da superfície, ao nível do mar, em °C. */
  temperatura: Float32Array<ArrayBuffer>;
  /** m/s, 3 números por célula. */
  vento: Float32Array<ArrayBuffer>;
  descida: Float32Array<ArrayBuffer>;
  cisalhamento: Float32Array<ArrayBuffer>;
}

/** Temperatura da superfície e ventos, conforme a chuva. Sem ela, supõe terra úmida. */
export function calcularAr(
  coluna: Float32Array, altura: Float32Array, n: number, chuva: Float32Array | null, c: CondicoesDoPlaneta,
): MesesDoAr {
  const grossa = GRADE_GROSSA, fina = GRADE_DO_CLIMA, malha = malhaDe(grossa), { terra } = resumirTerreno(altura, n, grossa);
  const porDia = new Float32Array(12 * malha.total).fill(2.5);
  if (chuva) for (let m = 0; m < 12; m++)
    porDia.set(reduzir(chuva.subarray(m * totalDeCelulas(fina), (m + 1) * totalDeCelulas(fina)), fina, grossa), m * malha.total);
  const t = ajustarSuperficie(malha, coluna, porDia, terra, c);
  const { vento, descida, cisalhamento } = calcularVentos(malha, t, terra, c);
  return {
    temperatura: levarMeses(t, grossa, fina), vento: levarMeses(vento, grossa, fina, 3),
    descida: levarMeses(descida, grossa, fina), cisalhamento: levarMeses(cisalhamento, grossa, fina),
  };
}

/** Chuva de um mês, em mm por dia, na grade do clima. */
export function chuvaDoMes(mes: ArDoMes, terreno: Terreno, c: CondicoesDoPlaneta): Float32Array<ArrayBuffer> {
  const malha = malhaDe(GRADE_DO_CLIMA);
  return calcularChuva({
    malha, ...mes, terra: terreno.terra, altura: terreno.altura.map((h, k) => h * terreno.terra[k]!), condicoes: c,
  });
}

export type ArDoMes = Pick<MesesDoAr, 'temperatura' | 'vento' | 'descida'>;
/** Cópia de um só mês, leve para enviar a outro processo. */
export function umMes(ar: MesesDoAr, mes: number): ArDoMes {
  const total = totalDeCelulas(GRADE_DO_CLIMA);
  const de = (campo: Float32Array<ArrayBuffer>, partes = 1) => campo.slice(partes * mes * total, partes * (mes + 1) * total);
  return { temperatura: de(ar.temperatura), vento: de(ar.vento, 3), descida: de(ar.descida) };
}

/**
 * Meses em que cada ponto do mar pode ter furacões: água quente, longe do
 * equador e pouca diferença de vento entre a superfície e o alto.
 */
export function zonasDeFuracao(ar: MesesDoAr, terra: Float32Array): Uint8Array<ArrayBuffer> {
  const { total, d } = malhaDe(GRADE_DO_CLIMA), saida = new Uint8Array(12 * total);
  const minimo = Math.sin((CLIMA.latitudeDoFuracao * Math.PI) / 180);
  for (let m = 0; m < 12; m++)
    for (let k = 0; k < total; k++)
      if (terra[k]! < 0.5 && Math.abs(d[3 * k + 1]!) >= minimo && ar.temperatura[m * total + k]! >= CLIMA.mornoParaFuracao
        && ar.cisalhamento[m * total + k]! < CLIMA.cisalhamentoDoFuracao) saida[m * total + k] = 1;
  return saida;
}

/** Evaporação possível no ano, em mm, para 12 temperaturas mensais. */
export function evaporacaoDoAno(t: ArrayLike<number>): number {
  let soma = 0;
  for (let m = 0; m < 12; m++) soma += evaporacaoPossivel(t[m]!);
  return soma * DIAS_DO_MES;
}

/** Parte da chuva do ano que escorre, em mm (Turc, 1954). */
export function escoamentoDoAno(chuva: number, media: number): number {
  const limite = media > -10 ? Math.max(60, 300 + 25 * media + 0.05 * media ** 3) : 60;
  return Math.max(0, chuva - chuva / Math.sqrt(0.9 + (chuva / limite) ** 2));
}

/** Média das células que formam cada uma da grade menor. */
export function reduzir(campo: ArrayLike<number>, de: number, para: number): Float32Array<ArrayBuffer> {
  const saida = new Float32Array(totalDeCelulas(para)), porCelula = (de / para) ** 2;
  for (let k = 0; k < campo.length; k++) saida[celulaNaGradeMenor(k, de, para)]! += campo[k]! / porCelula;
  return saida;
}

/** Água que alimenta rios e lagos, levada para a grade `n`. */
export function aguaDosRios(temperatura: Float32Array, chuva: Float32Array, altura: Float32Array, n: number, c: CondicoesDoPlaneta): AguaDoClima {
  const total = totalDeCelulas(GRADE_DO_CLIMA), porMetro = (CLIMA.quedaPorKm * c.gravidade) / 1000;
  const escoamento = new Float32Array(total), perdaNoLago = new Float32Array(total), t = new Float64Array(12);
  for (let k = 0; k < total; k++) {
    let ano = 0, media = 0;
    for (let m = 0; m < 12; m++) {
      t[m] = temperatura[m * total + k]! - porMetro * altura[k]!;
      media += t[m]! / 12; ano += chuva[m * total + k]! * DIAS_DO_MES;
    }
    escoamento[k] = escoamentoDoAno(ano, media);
    perdaNoLago[k] = evaporacaoDoAno(t) - ano;
  }
  return { escoamento: levar(escoamento, GRADE_DO_CLIMA, n), perdaNoLago: levar(perdaNoLago, GRADE_DO_CLIMA, n) };
}

export interface ResumoDoClima {
  /** Média do planeta na superfície, em °C, e chuva média, em mm por ano. */
  temperatura: number;
  chuva: number;
  /** Mês mais quente e mais frio de qualquer ponto, em °C. */
  maxima: number;
  minima: number;
  /** Médias do ano no planeta, no lugar mais frio e no mais quente. */
  termometro: Termometro;
  agua: EstadoDaAgua;
  /** Parte da terra em cada clima, na ordem de CLIMAS. */
  climas: number[];
}

/** `clima` está na grade `n`; o resto, na grade do clima. */
export function resumirClima(
  temperatura: Float32Array, chuva: Float32Array, terreno: Terreno, clima: Uint8Array, n: number, c: CondicoesDoPlaneta,
): ResumoDoClima {
  const { total, area } = malhaDe(GRADE_DO_CLIMA), porMetro = (CLIMA.quedaPorKm * c.gravidade) / 1000;
  const termometro = medirTemperatura(temperatura, malhaDe(GRADE_DO_CLIMA), quedaNoChao(terreno, c));
  const r: ResumoDoClima = {
    temperatura: 0, chuva: 0, maxima: -Infinity, minima: Infinity, climas: CLIMAS.map(() => 0),
    termometro, agua: estadoDaAgua(termometro.media, termometro.maxima, c.pressao),
  };
  for (let m = 0; m < 12; m++)
    for (let k = 0; k < total; k++) {
      const peso = area[k]! / (4 * Math.PI), noChao = temperatura[m * total + k]! - porMetro * terreno.altura[k]! * terreno.terra[k]!;
      r.temperatura += (noChao * peso) / 12;
      r.chuva += chuva[m * total + k]! * peso * DIAS_DO_MES;
      r.maxima = Math.max(r.maxima, noChao); r.minima = Math.min(r.minima, noChao);
    }
  const areas = areasDaFace(n);
  let terra = 0;
  for (let k = 0; k < clima.length; k++) {
    if (!clima[k]) continue;
    const a = areas[k % areas.length]!;
    r.climas[clima[k]!]! += a; terra += a;
  }
  if (terra) r.climas = r.climas.map((a) => a / terra);
  return r;
}
