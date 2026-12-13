/**
 * O que o usuário escolheu para o planeta, e a passagem disso para o save.
 * Cada mudança cria outro objeto; os mapas nunca são alterados no lugar.
 */
import {
  VERSAO_DOS_CALCULOS, adicionarBloco, criarSave,
  type Bloco, type Blocos, type CamadaDaFoto, type FotoDoPlaneta, type RefBloco, type ResumoDoMomento, type Save,
} from '../armazenamento/formato';
import type { Desenho } from '../nucleo/campos';
import type { Continentes } from '../nucleo/continentes';
import { GRADE_MEDIA } from '../nucleo/grade';
import { estrelaEm } from '../nucleo/envelhecer';
import { calcularEstrela, SOL, type Estrela } from '../nucleo/estrela';
import { calcularMundo, condicoesDe, mudarGas, TERRA_DE_HOJE, type Corpo } from '../nucleo/mundo';
import { PLANETA, type CondicoesDoPlaneta } from '../nucleo/constantes';
import type { Giro, Placas } from '../nucleo/placas';

/** O que o usuário desenha, em um momento. */
export interface Mapas {
  readonly placas: Placas | null;
  readonly giros: readonly Giro[];
  readonly continentes: Continentes | null;
}

/** Foto de um momento depois do começo. */
export interface Instante {
  readonly momentoMa: number;
  /** Placas e crosta compactadas. Nulo na crosta única, em que nada anda. */
  readonly estado: Uint8Array<ArrayBuffer> | null;
  readonly giros: readonly Giro[];
  readonly resumo: ResumoDoMomento;
  /** O que o usuário redesenhou neste momento. */
  readonly edicao?: Mapas & { readonly continentes: Continentes };
}

/** `placas`, `giros` e `continentes` são os do momento que está na tela. Estrela, planeta e água são os do começo. */
export interface Escolhas extends Mapas {
  readonly estrela: Estrela;
  readonly corpo: Corpo;
  /** O usuário já confirmou a estrela e o planeta. */
  readonly estrelaCriada: boolean;
  readonly corpoCriado: boolean;
  readonly semente: string;
  readonly crostaUnica: boolean;
  readonly quantidadeDePlacas: number;
  /** Em oceanos da Terra. */
  readonly agua: number;
  readonly ilhas: boolean;
  /** Em milhões de anos desde o desenho dos continentes. */
  readonly momento: number;
  /** Os mapas do momento 0, quando a tela mostra outro. */
  readonly inicio: Mapas | null;
  /** Em ordem de tempo, sem o momento 0. */
  readonly fotos: readonly Instante[];
  /** Até onde a história ia antes de o usuário mudar o passado. */
  readonly refazerAte: number | null;
}

export type Foto = Partial<Record<CamadaDaFoto, Bloco>>;

export const novaSemente = (): string => crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36);

export const escolhasIniciais = (): Escolhas => ({
  estrela: SOL, corpo: TERRA_DE_HOJE, estrelaCriada: false, corpoCriado: false,
  semente: novaSemente(), crostaUnica: false, quantidadeDePlacas: 12, placas: null, giros: [],
  continentes: null, agua: 1, ilhas: true, momento: 0, inicio: null, fotos: [], refazerAte: null,
});

const ZONA_DO_SOL = calcularEstrela(SOL).zona.interna;

/** Enquanto o planeta não é criado, ele acompanha a estrela, no mesmo lugar da zona habitável em que a Terra está. */
export function trocarEstrela(e: Escolhas, estrela: Estrela): Partial<Escolhas> {
  if (e.corpoCriado) return { estrela };
  const distancia = Math.min(PLANETA.distanciaMaxima, Number((calcularEstrela(estrela).zona.interna / ZONA_DO_SOL).toPrecision(3)));
  return { estrela, corpo: { ...e.corpo, distancia } };
}

export const instanteDe = (e: Escolhas): Instante | null => e.fotos.find((f) => f.momentoMa === e.momento) ?? null;
export const ultimoMomento = (e: Escolhas): number => e.fotos.at(-1)?.momentoMa ?? 0;
export const mapasDe = ({ placas, giros, continentes }: Mapas): Mapas => ({ placas, giros, continentes });
export const mapasDoInicio = (e: Escolhas): Mapas => e.inicio ?? mapasDe(e);

/** Estrela, planeta e parte da água que resta no momento da tela. */
export function envelhecidos(e: Escolhas): { estrela: Estrela; corpo: Corpo; restante: number } {
  const i = instanteDe(e);
  if (!i) return { estrela: e.estrela, corpo: e.corpo, restante: 1 };
  return {
    estrela: estrelaEm(e.estrela, e.momento), corpo: mudarGas(e.corpo, 'co2', i.resumo.co2),
    restante: Math.max(0, 1 - i.resumo.perdida / e.agua),
  };
}

const DO_COMECO = ['estrela', 'corpo', 'semente', 'crostaUnica'] as const, DO_MOMENTO = ['placas', 'giros', 'continentes'] as const;

/**
 * Aplica uma mudança do usuário. O que vem depois dela no tempo deixa de valer:
 * `perde` diz se são só as fotos seguintes ou a história toda.
 */
export function mudarEscolhas(e: Escolhas, mudancas: Partial<Escolhas>): { novas: Escolhas; perde: 'nada' | 'depois' | 'tudo' } {
  const ultimo = ultimoMomento(e);
  const mudou = (nomes: readonly (keyof Escolhas)[]) => nomes.some((nome) =>
    nome in mudancas && mudancas[nome] !== e[nome] && (nome in SO_TEXTO ? JSON.stringify(mudancas[nome]) !== JSON.stringify(e[nome]) : true));
  if (ultimo && mudou(DO_COMECO))
    return { novas: { ...e, ...mapasDoInicio(e), momento: 0, inicio: null, fotos: [], refazerAte: ultimo, ...mudancas }, perde: 'tudo' };
  if (!ultimo || !mudou(DO_MOMENTO)) return { novas: { ...e, ...mudancas }, perde: 'nada' };
  const perde = ultimo > e.momento, novas: Escolhas = { ...e, ...mudancas }, { continentes } = novas;
  const fotos = e.fotos.filter((f) => f.momentoMa <= e.momento);
  if (e.momento && continentes) fotos[fotos.length - 1] = { ...fotos.at(-1)!, edicao: { ...mapasDe(novas), continentes } };
  return { novas: { ...novas, fotos, refazerAte: perde ? ultimo : e.refazerAte }, perde: perde ? 'depois' : 'nada' };
}
const SO_TEXTO = { estrela: 1, corpo: 1 };

export function condicoesDasEscolhas(e: Escolhas): CondicoesDoPlaneta {
  const { estrela, corpo } = envelhecidos(e), dados = calcularEstrela(estrela);
  return condicoesDe(corpo, dados, calcularMundo(corpo, estrela, dados));
}

function mesmasCondicoes(a: Escolhas, b: Escolhas): boolean {
  if (a.estrela === b.estrela && a.corpo === b.corpo && instanteDe(a) === instanteDe(b)) return true;
  const x = condicoesDasEscolhas(a), y = condicoesDasEscolhas(b);
  return (Object.keys(x) as (keyof CondicoesDoPlaneta)[]).every((nome) => x[nome] === y[nome]);
}

/** O relevo precisa de continentes e, se houver placas móveis, delas também. */
export function paraDesenho(e: Escolhas): Desenho | null {
  if (!e.continentes || (!e.crostaUnica && !e.placas)) return null;
  return {
    semente: e.semente, crostaUnica: e.crostaUnica, placas: e.crostaUnica ? null : e.placas, giros: e.giros,
    continentes: e.continentes, ilhas: e.ilhas, n: GRADE_MEDIA,
  };
}

/** As duas escolhas dão o mesmo planeta? A quantidade de água não muda a forma, só gera aviso. */
export function mesmoRelevo(a: Escolhas, b: Escolhas): boolean {
  return a.momento === b.momento && instanteDe(a)?.estado === instanteDe(b)?.estado && envelhecidos(a).restante === envelhecidos(b).restante
    && a.semente === b.semente && a.crostaUnica === b.crostaUnica && a.continentes === b.continentes
    && a.ilhas === b.ilhas && (a.crostaUnica || (a.placas === b.placas && a.giros === b.giros)) && mesmasCondicoes(a, b);
}

/** Guarda a galáxia aberta. Por enquanto, ela tem um sistema com um planeta. */
export class Conversor {
  #save: Save;
  #refs = new WeakMap<Bloco, RefBloco>();

  constructor(nome: string, save?: Save) { this.#save = save ?? criarSave(nome); }

  paraSave(e: Escolhas, foto: Foto | null, nomes: { sistema: string; planeta: string }): { save: Save; blocos: Blocos } {
    const blocos: Blocos = new Map();
    const guardar = (bloco: Bloco): RefBloco => {
      let ref = this.#refs.get(bloco);
      if (ref) blocos.set(ref.id, bloco);
      else this.#refs.set(bloco, (ref = adicionarBloco(blocos, bloco)));
      return ref;
    };
    // Os mapas prontos são os do momento da tela; os dos outros são refeitos quando o usuário vai até eles.
    const prontas = Object.fromEntries(Object.entries(foto ?? {}).map(([nome, bloco]) => [nome, guardar(bloco)]));
    const historico: FotoDoPlaneta[] = foto && !e.momento ? [{ momentoMa: 0, n: GRADE_MEDIA, camadas: prontas }] : [];
    for (const f of e.fotos) historico.push({
      momentoMa: f.momentoMa, n: GRADE_MEDIA, giros: [...f.giros], resumo: f.resumo,
      camadas: { ...(f.momentoMa === e.momento ? prontas : {}), ...(f.estado && { estado: guardar(f.estado) }) },
      ...(f.edicao && { edicao: {
        placas: f.edicao.placas && guardar(f.edicao.placas), giros: [...f.edicao.giros], continentes: guardar(f.edicao.continentes),
      } }),
    });
    const inicio = mapasDoInicio(e);
    const sistema = this.#save.sistemas[0] ?? { id: crypto.randomUUID(), nome: nomes.sistema, planetas: [] };
    const planeta = sistema.planetas[0] ?? { id: crypto.randomUUID(), nome: nomes.planeta };
    this.#save = {
      ...this.#save, alteradoEm: new Date().toISOString(),
      sistemas: [{
        ...sistema, estrela: { ...e.estrela, criada: e.estrelaCriada }, planetas: [{
          ...planeta, corpo: { ...e.corpo, criado: e.corpoCriado }, semente: e.semente, versaoDosCalculos: VERSAO_DOS_CALCULOS,
          momentoMa: e.momento, gerado: foto !== null, refazerAte: e.refazerAte, historico,
          desenho: {
            n: GRADE_MEDIA, crostaUnica: e.crostaUnica, quantidadeDePlacas: e.quantidadeDePlacas,
            placas: inicio.placas && guardar(inicio.placas), giros: [...inicio.giros],
            continentes: inicio.continentes && guardar(inicio.continentes), agua: e.agua, ilhas: e.ilhas,
          },
        }],
      }],
    };
    return { save: this.#save, blocos };
  }

  /**
   * Lê o planeta do save aberto. `relevo` diz se ele já tinha sido gerado. As escolhas vêm no momento 0;
   * `momento` é o que estava na tela, e os mapas dele ainda precisam ser abertos.
   */
  deSave(blocos: Blocos): { escolhas: Escolhas; momento: number; relevo: boolean; formulasAntigas: boolean } | null {
    const sistema = this.#save.sistemas[0], planeta = sistema?.planetas[0], d = planeta?.desenho;
    if (!planeta || !d) return null;
    const { criada: estrelaCriada, ...estrela } = sistema!.estrela, { criado: corpoCriado, ...corpo } = planeta.corpo;
    const ler = (ref: RefBloco | null) => {
      const bloco = ref && blocos.get(ref.id);
      if (ref && bloco) this.#refs.set(bloco, ref);
      return (bloco ?? null) as Uint8Array<ArrayBuffer> | null;
    };
    const fotos = planeta.historico.flatMap((f): Instante[] => {
      if (!f.momentoMa || !f.resumo) return [];
      const continentes = f.edicao && ler(f.edicao.continentes);
      return [{
        momentoMa: f.momentoMa, estado: ler(f.camadas.estado ?? null), giros: f.giros ?? [], resumo: f.resumo,
        ...(f.edicao && continentes && { edicao: { placas: ler(f.edicao.placas), giros: f.edicao.giros, continentes } }),
      }];
    });
    return {
      relevo: planeta.gerado, momento: fotos.some((f) => f.momentoMa === planeta.momentoMa) ? planeta.momentoMa : 0,
      formulasAntigas: planeta.versaoDosCalculos < VERSAO_DOS_CALCULOS,
      escolhas: {
        estrela, estrelaCriada, corpo, corpoCriado, semente: planeta.semente, crostaUnica: d.crostaUnica, quantidadeDePlacas: d.quantidadeDePlacas,
        placas: ler(d.placas), giros: d.giros, continentes: ler(d.continentes), agua: d.agua, ilhas: d.ilhas,
        momento: 0, inicio: null, fotos, refazerAte: planeta.refazerAte,
      },
    };
  }
}
