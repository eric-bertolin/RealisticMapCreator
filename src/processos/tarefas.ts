/** Lista dos cálculos que podem rodar fora da tela principal. */
import { deArquivo, paraArquivo } from '../armazenamento/arquivo';
import { ErroDeSave, type Blocos, type MotivoDoErro, type Save } from '../armazenamento/formato';
import {
  DIAS_DO_MES, GRADE_DO_CLIMA, acharCo2, aguaDoPlaneta, aguaDosRios, calcularAr, calcularBase, chuvaDoMes, estimarClima, levar, reduzir, resumirClima,
  zonasDeFuracao,
  type ArDoMes, type MesesDoAr, type PedidoDaBase, type ResumoDoClima, type Terreno,
} from '../nucleo/clima';
import { CLIMA, type CondicoesDoPlaneta } from '../nucleo/constantes';
import { calcularCampos, type Desenho } from '../nucleo/campos';
import { desempacotar, empacotar } from '../nucleo/empacotar';
import { exportarPlaneta, type PedidoDeExportacao } from '../nucleo/exportacao';
import { fazerPng } from '../nucleo/png';
import { calcularRecursos, paraTela, type PedidoDeRecursos, type RecursosParaTela } from '../nucleo/mapaDeRecursos';
import { envelhecer } from '../nucleo/envelhecer';
import { simularGravidade, type PedidoDeGravidade } from '../nucleo/gravidade';
import { ajeitarCostas, parteDeMar, sortearContinentes, type Continentes } from '../nucleo/continentes';
import { TECTONICA } from '../nucleo/constantes';
import { GRADE_MEDIA, comMoldura, tabelas, totalDeCelulas } from '../nucleo/grade';
import { sortearPlacas, type Giro, type Placas } from '../nucleo/placas';
import type { EstadoDaAgua } from '../nucleo/mundo';
import type { TabelasDeRadiacao } from '../nucleo/radiacao';
import { calcularFace, type PedidoDeFace } from '../nucleo/relevo';
import { resumir, type ResumoDoRelevo } from '../nucleo/resumo';
import { cavarRios, somarAltura } from '../nucleo/retoques';
import { baixarMar, calcularRios, trechosDeRio } from '../nucleo/rios';
import { calcularSuperficie, type PedidoDaSuperficie, type Superficie } from '../nucleo/superficie';
import type { Tarefa } from '../nucleo/tarefa';
import { avancarCiclo, editar, iniciar, retratar, type Edicao, type Estado, type Evento } from '../nucleo/tectonica';

export interface RelevoParaTela {
  n: number;
  /** Dois números por ponto, altura e profundidade do lago em metros, com moldura. */
  superficie: Float32Array<ArrayBuffer>;
  rios: Float32Array<ArrayBuffer>;
  /** Altura da superfície em cada célula, com os lagos cheios, sem moldura. */
  nivel: Float32Array<ArrayBuffer>;
  /** Altura média na grade média, para a foto do histórico. */
  alturaMedia: Int16Array<ArrayBuffer>;
  /** Área que escorre por cada célula, em km², sem moldura. Só para a exportação. */
  drenagem: Float32Array<ArrayBuffer>;
  resumo: ResumoDoRelevo;
}

/** Camadas mensais: 12 meses e a média do ano, para cada face. */
export const CAMADAS_POR_FACE = 13;

export interface ClimaParaTela {
  n: number;
  /** Com moldura. Cor (raiz) com vegetação e, no quarto número, o clima. */
  vida: Uint8Array<ArrayBuffer>;
  esteril: Uint8Array<ArrayBuffer>;
  /**
   * Grade média com moldura, em números de 16 bits: temperatura ao nível do mar,
   * chuva em mm por mês e zona de furacão. Ordem: face, mês.
   */
  mensal: Uint16Array<ArrayBuffer>;
  /** Na grade do clima, para desenhar linhas e consultar pontos. */
  temperatura: Float32Array<ArrayBuffer>;
  chuva: Float32Array<ArrayBuffer>;
  vento: Float32Array<ArrayBuffer>;
  corrente: Float32Array<ArrayBuffer>;
  resumo: ResumoDoClima;
  /** Para a foto do histórico, na grade média. */
  foto: { temperaturaMedia: Int16Array<ArrayBuffer>; chuvaAnual: Uint16Array<ArrayBuffer>; clima: Uint8Array<ArrayBuffer> };
}

/** Placas de um momento depois do começo, e o que o usuário redesenhou nele. */
export interface MomentoSalvo { estado: Uint8Array; edicao: Edicao | null }

export interface PedidoDeAvanco {
  /** Sem `momento`, parte deste desenho. */
  desenho: Desenho & { placas: Placas };
  momento: MomentoSalvo | null;
  /** Em Ma: até quando, e de quanto em quanto tempo guardar uma foto. */
  ate: number;
  cada: number;
}

export interface FotoNova {
  momentoMa: number;
  estado: Uint8Array<ArrayBuffer>;
  placas: Placas;
  giros: Giro[];
  continentes: Continentes;
  /** Parte da superfície. */
  terra: number;
  eventos: Evento[];
}

/** Abre o estado guardado e aplica o que o usuário mudou nele. */
function abrirMomento({ estado, edicao }: MomentoSalvo, o: Desenho): Estado {
  const e = desempacotar(estado);
  return edicao ? editar(e, edicao, o) : e;
}

export interface PedidoDeRios {
  semente: string;
  /** Parte da água que ainda existe. Com menos, o nível do mar cai. */
  restante: number;
  altura: Float32Array<ArrayBuffer>;
  n: number;
  /** Em relação à Terra. Sem ele, vale 1. */
  raio?: number;
  /** Sem ele, a chuva é igual em todo o planeta. */
  clima?: { temperatura: Float32Array; chuva: Float32Array; terreno: Terreno; condicoes: CondicoesDoPlaneta };
  /** Rios desenhados no God Mode. */
  cursos?: readonly Float32Array[];
}

export interface PedidoDeTexturas {
  n: number;
  faces: Superficie[];
  ar: MesesDoAr;
  chuva: Float32Array<ArrayBuffer>;
  corrente: Float32Array<ArrayBuffer>;
  terreno: Terreno;
  nivel: Float32Array;
  condicoes: CondicoesDoPlaneta;
}

export const tarefas = {
  /** Cria as tabelas fixas da grade antes de serem necessárias. Não calcula nada do planeta. */
  *preparar(o: { grades: readonly number[] }): Tarefa<null> {
    for (const n of o.grades) { tabelas.vizinhas8(n); yield 0; }
    return null;
  },

  *fazerArquivo(o: { save: Save; blocos: Blocos }): Tarefa<Uint8Array> { return paraArquivo(o.save, o.blocos); },

  /** Um arquivo que não pode ser aberto devolve o motivo, porque erros perdem os detalhes no caminho até a tela. */
  *lerArquivo(o: { bytes: Uint8Array }): Tarefa<{ save: Save; blocos: Blocos } | { motivo: MotivoDoErro }> {
    try { return deArquivo(o.bytes); } catch (e) { return { motivo: e instanceof ErroDeSave ? e.motivo : 'invalido' }; }
  },

  *placas(o: { semente: string; quantidade: number; n: number }): Tarefa<Placas> {
    return sortearPlacas(o.semente, o.quantidade, o.n);
  },

  *continentes(o: { semente: string; mar: number; placas: Placas | null; n: number }) {
    return sortearContinentes(o.semente, o.mar, o.placas, o.n);
  },

  *costas(o: { continentes: Continentes; n: number; semente: string; raio: number }): Tarefa<Continentes> {
    return ajeitarCostas(o.continentes, o.n, o.semente, o.raio);
  },

  *campos({ momento, ...o }: Desenho & { momento?: MomentoSalvo | null }) {
    if (!momento) return yield* calcularCampos(o);
    const { placas, giros, passado } = retratar(abrirMomento(momento, o));
    return yield* calcularCampos({ ...o, placas, giros, passado });
  },

  /** Faz as placas andarem e devolve as fotos do caminho. */
  *avancar({ desenho: o, momento, ate, cada }: PedidoDeAvanco): Tarefa<FotoNova[]> {
    const e = momento ? abrirMomento(momento, o) : yield* iniciar(o), de = e.momentoMa, fotos: FotoNova[] = [];
    let eventos: Evento[] = [], conhecidos: Parameters<typeof avancarCiclo>[2];
    while (e.momentoMa < ate) {
      const feito = (e.momentoMa - de) / (ate - de), ciclo = avancarCiclo(e, o, conhecidos);
      let passo = ciclo.next();
      for (; !passo.done; passo = ciclo.next()) yield feito + (passo.value * TECTONICA.ciclo) / (ate - de);
      conhecidos = passo.value.limites;
      eventos = [...eventos, ...e.eventos];
      if ((e.momentoMa - de) % cada && e.momentoMa < ate) continue;
      const { placas, giros, continentes } = retratar(e, passo.value.superficie);
      fotos.push({ momentoMa: e.momentoMa, estado: empacotar(e), placas, giros, continentes, terra: 1 - parteDeMar(continentes, e.n), eventos });
      eventos = [];
    }
    return fotos;
  },
  /** Mapas de uma foto, para mostrar na tela. */
  *abrirFoto(o: { estado: Uint8Array }) {
    const { placas, continentes } = retratar(desempacotar(o.estado));
    return { placas, continentes };
  },
  envelhecer: (o: Parameters<typeof envelhecer>[0]) => envelhecer(o),
  gravidade: (o: PedidoDeGravidade) => simularGravidade(o),

  /** `retoque`: altura somada no God Mode, de `alturaParaLer`. */
  *face({ retoque, ...o }: PedidoDeFace & { retoque?: Float32Array | null }): Tarefa<Float32Array<ArrayBuffer>> {
    const altura = yield* calcularFace(o);
    if (retoque) somarAltura(altura, o.n, o.face, retoque);
    return altura;
  },

  estimativa: (o: { condicoes: CondicoesDoPlaneta; terra: number; tabelas: TabelasDeRadiacao }) => estimarClima(o),
  co2: (o: Parameters<typeof acharCo2>[0]) => acharCo2(o),
  base: (o: PedidoDaBase) => calcularBase(o),
  *ar(o: { coluna: Float32Array; altura: Float32Array; n: number; chuva: Float32Array | null; condicoes: CondicoesDoPlaneta }): Tarefa<MesesDoAr> {
    return calcularAr(o.coluna, o.altura, o.n, o.chuva, o.condicoes);
  },
  *agua(o: { temperatura: Float32Array; terreno: Terreno; condicoes: CondicoesDoPlaneta }): Tarefa<EstadoDaAgua> {
    return aguaDoPlaneta(o.temperatura, o.terreno, o.condicoes);
  },
  *chuva(o: { mes: ArDoMes; terreno: Terreno; condicoes: CondicoesDoPlaneta }): Tarefa<Float32Array<ArrayBuffer>> {
    return chuvaDoMes(o.mes, o.terreno, o.condicoes);
  },
  superficie: (o: PedidoDaSuperficie) => calcularSuperficie(o),
  texturas: (o: PedidoDeTexturas) => montarTexturas(o),
  exportar: (o: PedidoDeExportacao) => exportarPlaneta(o),
  png: (o: { largura: number; altura: number; rgba: Uint8Array }) => fazerPng(o.largura, o.altura, o.rgba, 'rgba'),
  *recursos(o: PedidoDeRecursos): Tarefa<RecursosParaTela> { return paraTela(yield* calcularRecursos(o)); },

  *rios(o: PedidoDeRios): Tarefa<RelevoParaTela> {
    const c = o.clima;
    const agua = c && aguaDosRios(c.temperatura, c.chuva, c.terreno.altura, o.n, c.condicoes);
    let entrada = baixarMar(o.altura, o.n, o.restante);
    if (o.cursos?.length && entrada === o.altura) entrada = Float32Array.from(entrada);
    const nascentes = o.cursos?.length ? cavarRios(entrada, o.n, o.cursos) : [];
    const r = yield* calcularRios(entrada, o.n, agua, o.raio, nascentes);
    const altura = comMoldura(r.altura, o.n), lago = comMoldura(r.lago, o.n);
    const superficie = new Float32Array(2 * altura.length);
    for (let k = 0; k < altura.length; k++) { superficie[2 * k] = altura[k]!; superficie[2 * k + 1] = lago[k]!; }
    return {
      n: o.n, superficie, rios: trechosDeRio(o.semente, o.n, r, o.raio), nivel: r.altura.map((h, k) => h + r.lago[k]!),
      alturaMedia: Int16Array.from(reduzir(r.altura, o.n, GRADE_MEDIA), Math.round), resumo: resumir(r, o.n, o.raio),
      drenagem: Float32Array.from(r.drenagem),
    };
  },
};

/** Reúne as faces e os meses no formato que a placa de vídeo lê. */
function* montarTexturas(o: PedidoDeTexturas): Tarefa<ClimaParaTela> {
  const { n, faces, ar, chuva, terreno, condicoes } = o, porFace = n * n;
  const origem = tabelas.origemComMoldura(n);
  const vida = new Uint8Array(4 * origem.length), esteril = new Uint8Array(4 * origem.length);
  for (let q = 0; q < origem.length; q++) {
    const c = origem[q]!, f = faces[Math.floor(c / porFace)]!, k = c % porFace;
    for (let e = 0; e < 3; e++) { vida[4 * q + e] = f.vida[3 * k + e]!; esteril[4 * q + e] = f.esteril[3 * k + e]!; }
    vida[4 * q + 3] = f.clima[k]!;
    // O quarto número da cor sem vida guarda o bioma forçado no God Mode: 255 é o calculado.
    esteril[4 * q + 3] = f.forcado?.[k] ? f.forcado[k]! - 1 : 255;
  }
  yield 0.4;

  const g = GRADE_DO_CLIMA, total = totalDeCelulas(g), media = GRADE_MEDIA, m = media + 2, lado = m * m;
  const furacao = zonasDeFuracao(ar, terreno.terra);
  const mensal = new Uint16Array(6 * CAMADAS_POR_FACE * lado * 4);
  const anual = [new Float32Array(6 * lado), new Float32Array(6 * lado), new Float32Array(6 * lado)];
  const gravar = (mes: number, parte: number, campo: Float32Array) => {
    for (let face = 0; face < 6; face++)
      for (let k = 0, s = 4 * (face * CAMADAS_POR_FACE + mes) * lado + parte; k < lado; k++, s += 4)
        mensal[s] = meio(campo[face * lado + k]!);
  };
  for (let mes = 0; mes < 12; mes++) {
    const a = mes * total, b = a + total;
    [ar.temperatura.subarray(a, b), chuva.subarray(a, b).map((v) => Math.max(0, v) * DIAS_DO_MES), Float32Array.from(furacao.subarray(a, b))]
      .forEach((campo, parte) => {
        const pronto = comMoldura(levar(campo, g, media), media), ano = anual[parte]!;
        for (let k = 0; k < pronto.length; k++) ano[k]! += pronto[k]! / 12;
        gravar(mes, parte, pronto);
      });
    yield 0.4 + (0.5 * (mes + 1)) / 12;
  }
  anual.forEach((campo, parte) => gravar(12, parte, campo));

  const clima = new Uint8Array(6 * porFace);
  faces.forEach((f, face) => clima.set(f.clima, face * porFace));
  const somar = (campo: Float32Array) => {
    const s = new Float32Array(total);
    for (let k = 0; k < campo.length; k++) s[k % total]! += campo[k]!;
    return levar(s, g, media);
  };
  const t = somar(ar.temperatura), p = somar(chuva), nivel = reduzir(o.nivel.map((h) => Math.max(0, h)), n, media);
  const porMetro = (CLIMA.quedaPorKm * condicoes.gravidade) / 1000;
  return {
    n, vida, esteril, mensal, temperatura: ar.temperatura, chuva, vento: ar.vento, corrente: o.corrente,
    resumo: resumirClima(ar.temperatura, chuva, terreno, clima, n, condicoes),
    foto: {
      temperaturaMedia: Int16Array.from(t, (v, k) => Math.round(10 * (v / 12 - porMetro * nivel[k]!))),
      chuvaAnual: Uint16Array.from(p, (v) => Math.min(65535, Math.round(Math.max(0, v) * DIAS_DO_MES))),
      clima: climaMaisComum(clima, n),
    },
  };
}

/** Para a foto: o clima que ocupa mais pontos de cada célula da grade média. */
function climaMaisComum(clima: Uint8Array, n: number): Uint8Array<ArrayBuffer> {
  const razao = n / GRADE_MEDIA, saida = new Uint8Array(totalDeCelulas(GRADE_MEDIA));
  for (let k = 0; k < saida.length; k++) {
    const face = Math.floor(k / GRADE_MEDIA ** 2), resto = k - face * GRADE_MEDIA ** 2;
    const contagem = new Uint16Array(31);
    for (let b = 0; b < razao; b++)
      for (let a = 0; a < razao; a++)
        contagem[clima[face * n * n + (Math.floor(resto / GRADE_MEDIA) * razao + b) * n + (resto % GRADE_MEDIA) * razao + a]!]!++;
    saida[k] = contagem.indexOf(Math.max(...contagem));
  }
  return saida;
}

const numero = new Float32Array(1), bits = new Uint32Array(numero.buffer);
/** Número de 16 bits com vírgula, o formato leve que a placa de vídeo mistura sem perder a suavidade. */
function meio(valor: number): number {
  numero[0] = valor;
  const x = bits[0]!, sinal = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112;
  if (e <= 0) return sinal;
  return e >= 31 ? sinal | 0x7bff : sinal | (e << 10) | ((x >>> 13) & 0x3ff);
}

export type Tarefas = typeof tarefas;
export type NomeDeTarefa = keyof Tarefas;
export type Parametros<N extends NomeDeTarefa> = Parameters<Tarefas[N]>[0];
export type Resultado<N extends NomeDeTarefa> =
  ReturnType<Tarefas[N]> extends Generator<number, infer R, void> ? R : never;

export type Pedido =
  | { tipo: 'executar'; id: number; nome: NomeDeTarefa; parametros: unknown }
  | { tipo: 'cancelar'; id: number };

export type Resposta =
  | { tipo: 'progresso'; id: number; valor: number }
  | { tipo: 'resultado'; id: number; valor: unknown }
  | { tipo: 'erro'; id: number; mensagem: string };
