/**
 * O que o usuário escolheu para o planeta, e a passagem disso para o save.
 * Cada mudança cria outro objeto; os mapas nunca são alterados no lugar.
 */
import {
  VERSAO_DOS_CALCULOS, adicionarBloco, criarSave,
  type Bloco, type Blocos, type CamadaDaFoto, type FotoDoPlaneta, type RefBloco, type Save,
} from '../armazenamento/formato';
import type { Desenho } from '../nucleo/campos';
import type { Continentes } from '../nucleo/continentes';
import { GRADE_MEDIA } from '../nucleo/grade';
import { calcularEstrela, SOL, type Estrela } from '../nucleo/estrela';
import { calcularMundo, condicoesDe, TERRA_DE_HOJE, type Corpo } from '../nucleo/mundo';
import { PLANETA, type CondicoesDoPlaneta } from '../nucleo/constantes';
import type { Giro, Placas } from '../nucleo/placas';

export interface Escolhas {
  readonly estrela: Estrela;
  readonly corpo: Corpo;
  /** O usuário já confirmou a estrela e o planeta. */
  readonly estrelaCriada: boolean;
  readonly corpoCriado: boolean;
  readonly semente: string;
  readonly crostaUnica: boolean;
  readonly quantidadeDePlacas: number;
  readonly placas: Placas | null;
  readonly giros: readonly Giro[];
  readonly continentes: Continentes | null;
  /** Em oceanos da Terra. */
  readonly agua: number;
  readonly ilhas: boolean;
}

export type Foto = Partial<Record<CamadaDaFoto, Bloco>>;

export const novaSemente = (): string => crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36);

export const escolhasIniciais = (): Escolhas => ({
  estrela: SOL, corpo: TERRA_DE_HOJE, estrelaCriada: false, corpoCriado: false,
  semente: novaSemente(), crostaUnica: false, quantidadeDePlacas: 12, placas: null, giros: [],
  continentes: null, agua: 1, ilhas: true,
});

const ZONA_DO_SOL = calcularEstrela(SOL).zona.interna;

/** Enquanto o planeta não é criado, ele acompanha a estrela, no mesmo lugar da zona habitável em que a Terra está. */
export function trocarEstrela(e: Escolhas, estrela: Estrela): Partial<Escolhas> {
  if (e.corpoCriado) return { estrela };
  const distancia = Math.min(PLANETA.distanciaMaxima, Number((calcularEstrela(estrela).zona.interna / ZONA_DO_SOL).toPrecision(3)));
  return { estrela, corpo: { ...e.corpo, distancia } };
}

export function condicoesDasEscolhas({ estrela, corpo }: Pick<Escolhas, 'estrela' | 'corpo'>): CondicoesDoPlaneta {
  const dados = calcularEstrela(estrela);
  return condicoesDe(corpo, dados, calcularMundo(corpo, estrela, dados));
}

function mesmasCondicoes(a: Escolhas, b: Escolhas): boolean {
  if (a.estrela === b.estrela && a.corpo === b.corpo) return true;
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
  return a.semente === b.semente && a.crostaUnica === b.crostaUnica && a.continentes === b.continentes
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
    const historico: FotoDoPlaneta[] = foto ? [{
      momentoMa: 0, n: GRADE_MEDIA,
      camadas: Object.fromEntries(Object.entries(foto).map(([nome, bloco]) => [nome, guardar(bloco)])),
    }] : [];
    const sistema = this.#save.sistemas[0] ?? { id: crypto.randomUUID(), nome: nomes.sistema, planetas: [] };
    const planeta = sistema.planetas[0] ?? { id: crypto.randomUUID(), nome: nomes.planeta };
    this.#save = {
      ...this.#save, alteradoEm: new Date().toISOString(),
      sistemas: [{
        ...sistema, estrela: { ...e.estrela, criada: e.estrelaCriada }, planetas: [{
          ...planeta, corpo: { ...e.corpo, criado: e.corpoCriado }, semente: e.semente, versaoDosCalculos: VERSAO_DOS_CALCULOS, momentoMa: 0, historico,
          desenho: {
            n: GRADE_MEDIA, crostaUnica: e.crostaUnica, quantidadeDePlacas: e.quantidadeDePlacas,
            placas: e.placas && guardar(e.placas), giros: [...e.giros],
            continentes: e.continentes && guardar(e.continentes), agua: e.agua, ilhas: e.ilhas,
          },
        }],
      }],
    };
    return { save: this.#save, blocos };
  }

  /** Lê o planeta do save aberto. `relevo` diz se ele já tinha sido gerado. */
  deSave(blocos: Blocos): { escolhas: Escolhas; relevo: boolean; formulasAntigas: boolean } | null {
    const sistema = this.#save.sistemas[0], planeta = sistema?.planetas[0], d = planeta?.desenho;
    if (!planeta || !d) return null;
    const { criada: estrelaCriada, ...estrela } = sistema!.estrela, { criado: corpoCriado, ...corpo } = planeta.corpo;
    const ler = (ref: RefBloco | null) => {
      const bloco = ref && blocos.get(ref.id);
      if (ref && bloco) this.#refs.set(bloco, ref);
      return (bloco ?? null) as Uint8Array<ArrayBuffer> | null;
    };
    return {
      relevo: planeta.historico.length > 0,
      formulasAntigas: planeta.versaoDosCalculos < VERSAO_DOS_CALCULOS,
      escolhas: {
        estrela, estrelaCriada, corpo, corpoCriado, semente: planeta.semente, crostaUnica: d.crostaUnica, quantidadeDePlacas: d.quantidadeDePlacas,
        placas: ler(d.placas), giros: d.giros, continentes: ler(d.continentes), agua: d.agua, ilhas: d.ilhas,
      },
    };
  }
}
