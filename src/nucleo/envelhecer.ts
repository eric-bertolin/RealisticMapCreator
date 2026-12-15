/**
 * Envelhecimento do planeta: a estrela clareia, o vulcanismo diminui, o
 * desgaste das rochas ajusta o CO₂, e o calor demais leva os mares embora.
 */
import { estimarClima } from './clima';
import { IDADE as I, PLANETA } from './constantes';
import { limitar, mistura } from './esfera';
import { calcularEstrela, type Estrela } from './estrela';
import { calcularMundo, condicoesDe, mudarGas, type Centro, type Corpo } from './mundo';
import type { TabelasDeRadiacao } from './radiacao';
import type { Tarefa } from './tarefa';

/** O ar e a água em um momento. */
export interface Envelhecido {
  momentoMa: number;
  /** Parte do ar. */
  co2: number;
  /** Temperatura média estimada, em °C. */
  temperatura: number;
  /** Água perdida desde o começo, em oceanos da Terra. */
  perdida: number;
}

/** Tempo entre duas contas, em Ma. Entre elas, o ar muda quase em linha reta. */
const ENTRE_CONTAS = 50;

export const estrelaEm = (e: Estrela, momentoMa: number): Estrela =>
  momentoMa ? { ...e, idade: e.idade + momentoMa / 1000 } : e;

/** O vulcanismo em relação ao começo. Planetas maiores esfriam mais devagar. */
export const vulcanismoEm = (massa: number, crostaUnica: boolean, momentoMa: number): number =>
  Math.exp(-momentoMa / 1000 / ((crostaUnica ? I.vulcanismoCrostaUnica : I.vulcanismo) * massa ** I.expoenteDaMassa));

interface Pedido { corpo: Corpo; estrela: Estrela; crostaUnica: boolean; terra: number; ate: number; tabelas: TabelasDeRadiacao; centro?: Centro | null }

/** Contas de 50 em 50 Ma, sempre a partir do começo: o resultado não depende de quantas vezes o usuário avançou. */
export function* envelhecer({ corpo, estrela, crostaUnica, terra, ate, tabelas, centro = null }: Pedido): Tarefa<Envelhecido[]> {
  const medir = (co2: number, momentoMa: number) => {
    const e = estrelaEm(estrela, momentoMa), dados = calcularEstrela(e), c = co2 === corpo.co2 ? corpo : mudarGas(corpo, 'co2', co2);
    return estimarClima({ condicoes: condicoesDe(c, calcularMundo(c, e, dados, centro)), terra, tabelas });
  };
  const inicio = yield* medir(corpo.co2, 0), contas = Math.ceil(ate / ENTRE_CONTAS);
  const saida: Envelhecido[] = [{ momentoMa: 0, co2: corpo.co2, temperatura: inicio.media, perdida: 0 }];
  // Sem água líquida, as rochas não guardam CO₂: ele fica como está.
  const regula = inicio.agua === 'liquida';
  const [menor, maior] = [Math.min(I.co2Minimo, corpo.co2), Math.max(I.co2Maximo, corpo.co2)].map(Math.log) as [number, number];
  const u0 = Math.log(corpo.co2);
  for (let i = 1; i <= contas; i++) {
    const momentoMa = i * ENTRE_CONTAS, antes = saida[i - 1]!, alvo = Math.log(vulcanismoEm(corpo.massa, crostaUnica, momentoMa));
    let u = Math.log(antes.co2), temperatura = 0;
    if (!regula) temperatura = (yield* medir(corpo.co2, momentoMa)).media;
    else {
      // O desgaste cresce com o CO₂ e com o calor: um só valor iguala o vulcanismo.
      let a = menor, b = maior, anterior: { u: number; f: number } | null = null;
      for (let volta = 0; volta < 12; volta++) {
        temperatura = (yield* medir(Math.exp(u), momentoMa)).media;
        const dT = temperatura - inicio.media;
        const f = I.expoenteDoCo2 * (u - u0) + I.porGrau * dT + I.expoenteDaChuva * Math.log(Math.max(0.05, 1 + I.chuvaPorGrau * dT)) - alvo;
        if (f > 0) b = u; else a = u;
        const inclina: number = anterior && Math.abs(u - anterior.u) > 1e-9 ? (f - anterior.f) / (u - anterior.u) : 0.9;
        let proximo: number = u - f / (inclina > 0.2 ? inclina : 0.9);
        if (proximo <= a || proximo >= b) proximo = (a + b) / 2;
        if (Math.abs(proximo - u) < 0.004) break;
        anterior = { u, f };
        u = proximo;
      }
    }
    const perde = (t: number) => I.oceanosPorGa * limitar((t - I.comecaAPerder) / (PLANETA.marSePerde - I.comecaAPerder), 0, 1);
    saida.push({
      momentoMa, co2: regula ? Math.exp(u) : corpo.co2, temperatura,
      perdida: antes.perdida + ((perde(antes.temperatura) + perde(temperatura)) / 2) * (ENTRE_CONTAS / 1000),
    });
    yield i / contas;
  }
  return saida;
}

/** Lê um momento entre duas contas. O CO₂ muda em potências. */
export function lerIdade(contas: readonly Envelhecido[], momentoMa: number): Envelhecido {
  const i = Math.min(contas.length - 1, Math.floor(momentoMa / ENTRE_CONTAS)), a = contas[i]!, b = contas[i + 1] ?? a;
  const x = b === a ? 0 : (momentoMa - a.momentoMa) / ENTRE_CONTAS;
  return {
    momentoMa, co2: x ? Number(Math.exp(mistura(Math.log(a.co2), Math.log(b.co2), x)).toPrecision(5)) : Number(a.co2.toPrecision(5)),
    temperatura: mistura(a.temperatura, b.temperatura, x), perdida: mistura(a.perdida, b.perdida, x),
  };
}
